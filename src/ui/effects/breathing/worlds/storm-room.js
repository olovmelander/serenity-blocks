/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Electric Storm's room: where the globe stands.
 *
 * A dark room at night, far out of focus behind a macro lens. Heavy drapes hang along the far wall;
 * the globe lights their folds from the middle of the room (the faces turned toward it catch its
 * blue, the faces turned away stay dark, so the folds have form and the wall brightens and dims
 * with the breath), and the room's own lamps warm them from the sides. The lamps themselves are
 * the drifting lights: points of warm light far off, each a soft disc in the lens, wandering very
 * slowly, the nearer ones larger and softer and sliding further as the camera breathes. Smoke
 * hangs in strata in the still air. One mood swaps the drapes and lamps for a tall window onto a
 * rainy city; another hangs two neon signs on the wall.
 *
 * The polished table mirrors all of it: the room is painted once per pixel, at the point the
 * pixel shows (seen directly, through the glass, or folded about the table's far edge).
 *
 * Lamp positions are worked out on the CPU each frame (createLamps().update) on the scene clock,
 * so they slow with a held breath and stop under reduced motion, and are read by one shader loop.
 */
import { Vector4 } from 'three/webgpu';
import {
    Fn, If, Loop, cos, exp, float, floor, fract, length, max, min, mix, pow, sin, smoothstep, sqrt, step,
    uniformArray, vec2, vec3,
} from 'three/tsl';
import {
    fadeOut, fbm, gnoise, hash21, hash22, layer,
} from '../stage/breath-tsl.js';

/** Glass radius in hero units: on a landscape screen, and on a tall phone (as wide as it allows). */
export const RADIUS = [0.69, 0.88];
/** Where the table meets the far wall, in the globe's own units (glass radius 1, centre on the hero). */
export const HORIZON = -0.6;

/** A deterministic 0..1 for layout decisions (the shader's hashes are for per-pixel work). */
export const rand = (i, k) => {
    const x = Math.sin(i * 127.1 + k * 311.7 + 1.3) * 43758.5453;
    return x - Math.floor(x);
};

const smooth01 = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
/** The glass radius for a screen of half-height `extY` (the shader's own mix, for CPU work). */
export const radiusFor = (extY) => RADIUS[0] + (RADIUS[1] - RADIUS[0]) * smooth01(1.2, 2.0, extY);

/**
 * The room's lamps, far out of focus: two vec4 rows each, (x, y, size, gain) and (r, g, b, soft),
 * in screen (backdrop) space. `update` places them every frame: each wanders slowly round its own
 * spot, glows a little brighter and dimmer over tens of seconds, slides with the camera by its
 * depth, and swells a touch with the in-breath. Nothing here allocates.
 */
export function createLamps(u, M, detail) {
    const count = M.lamps.gain > 0 ? Math.round(9 + 14 * detail) : 0;
    if (!count) return { count: 0, data: null, update() {} };
    const { tints } = M.lamps;
    const lamps = Array.from({ length: count }, (_, i) => {
        // Three depths: every fourth hangs nearer the lens (larger, softer, dimmer), every fourth
        // is far across the room (a small, firmer, brighter point), the rest between.
        const near = i % 4 === 3;
        const far = i % 4 === 1;
        const raw = rand(i, 21) * 2 - 1;
        const glow = rand(i, 25) ** 2;
        let size = 0.032 + 0.05 * rand(i, 23);
        if (near) size = 0.13 + 0.1 * rand(i, 23);
        else if (far) size = 0.013 + 0.014 * rand(i, 23);
        let gain = 0.06 + 0.13 * glow;
        if (near) gain = 0.018 + 0.024 * glow;
        else if (far) gain = 0.1 + 0.16 * glow;
        let depth = 0.14 + 0.08 * rand(i, 26);
        if (near) depth = 0.5;
        else if (far) depth = 0.06;
        return {
            // The middle of the room is the globe's: the lamps keep to its sides.
            hx: Math.sign(raw || 1) * (0.34 + 0.7 * Math.abs(raw) ** 0.85),
            hy: 0.04 + 0.92 * rand(i, 22),
            size,
            soft: near ? 0.5 : 0.24,
            depth,
            tint: tints[Math.floor(rand(i, 24) * tints.length) % tints.length],
            gain: gain * M.lamps.gain,
            // Its slow wander (hero units, radians per second) and its slow pulse.
            ax: (near ? 0.11 : 0.028) * (far ? 0.5 : 1) * (0.6 + 0.8 * rand(i, 27)),
            ay: (near ? 0.06 : 0.02) * (far ? 0.5 : 1) * (0.6 + 0.8 * rand(i, 28)),
            wx: 0.11 + 0.1 * rand(i, 29),
            wy: 0.09 + 0.09 * rand(i, 30),
            wg: 0.21 + 0.2 * rand(i, 31),
            phase: rand(i, 32) * Math.PI * 2,
        };
    });
    const rows = Array.from({ length: count * 2 }, () => new Vector4(9, 9, 0.01, 0));
    const data = uniformArray(rows, 'vec4');
    /**
     * @param {{time: number, ext: {x: number, y: number}, zoom: number, pan: {x: number, y: number}, breathSoft: number}} frame
     * @param {number} level the air's lamp level (a multiplier)
     * @param {number[]} tone the air's lamp colour (a multiplier per channel)
     */
    function update(frame, level, tone) {
        const {
            time, ext, zoom, pan, breathSoft,
        } = frame;
        const horizonY = radiusFor(ext.y) * HORIZON;
        const top = ext.y - u.focus.value;
        for (let i = 0; i < count; i++) {
            const lamp = lamps[i];
            const hx = ext.x * lamp.hx + Math.sin(time * lamp.wx + lamp.phase) * lamp.ax;
            const hy = horizonY + 0.07 + (top - 0.04 - horizonY - 0.07) * lamp.hy
                + Math.sin(time * lamp.wy + lamp.phase * 1.7) * lamp.ay;
            const scale = 1 + (zoom - 1) * lamp.depth;
            const pulse = 0.84 + 0.16 * Math.sin(time * lamp.wg + lamp.phase * 2.3);
            rows[i * 2].set(
                (hx - pan.x * lamp.depth) * scale,
                (hy - pan.y * lamp.depth) * scale,
                lamp.size * scale * (1 + 0.05 * breathSoft),
                lamp.gain * level * pulse * (0.9 + 0.14 * breathSoft),
            );
            rows[i * 2 + 1].set(lamp.tint[0] * tone[0], lamp.tint[1] * tone[1], lamp.tint[2] * tone[2], lamp.soft);
        }
    }
    return { count, data, update };
}

/** The city's lights: sodium most of all, warm white windows, a few tail lights, the odd teal sign. */
const SODIUM = vec3(1.0, 0.5, 0.16);
const WARM_WHITE = vec3(1.0, 0.82, 0.6);
const TAIL_LIGHT = vec3(1.0, 0.1, 0.05);
const TEAL_SIGN = vec3(0.15, 0.8, 0.7);

/**
 * One row of a city's lights at night seen far out of focus: at most one disc per cell along x, at
 * `y0` (give or take `spread`) above the sill, each with its own size, colour and brightness. A slow
 * noise along the row gathers the lights into clusters with dark gaps between them. Every disc fits
 * inside its cell (size < 0.2 / cells), so no cell edge ever cuts one.
 */
const cityRow = /* @__PURE__ */ Fn(([p, up, y0, spread, cells, size, density, salt]) => {
    const q = p.x.mul(cells).add(salt.mul(17.3)).toVar();
    const cell = floor(q).toVar();
    const h = hash22(vec2(cell, salt)).toVar();
    const k = hash22(vec2(cell, salt.add(5.1))).toVar();
    // Many small lights, a few large ones.
    const r = size.mul(h.x.mul(h.x).mul(1.2).add(0.5)).toVar();
    const cx = fract(q).sub(0.5).sub(h.y.sub(0.5).mul(0.3)).div(cells);
    const cy = up.sub(y0.add(k.x.sub(0.5).mul(spread)));
    const d = length(vec2(cx, cy)).toVar();
    const cluster = smoothstep(0.36, 0.6, gnoise(vec2(cell.mul(0.23), salt.mul(3.7))));
    const on = step(k.y, density.mul(cluster));
    // Lens bokeh: a soft disc with a faint brighter rim.
    const disc = fadeOut(r.mul(0.6), r, d).mul(smoothstep(r.mul(0.4), r.mul(0.9), d).mul(0.3).add(0.72));
    const kind = hash21(vec2(cell.add(3.3), salt)).toVar();
    const tint = mix(
        mix(SODIUM, WARM_WHITE, step(0.6, kind)),
        mix(TAIL_LIGHT, TEAL_SIGN, step(0.975, kind)),
        step(0.93, kind),
    );
    const gain = hash21(vec2(cell.add(9.9), salt)).toVar();
    return tint.mul(disc).mul(on).mul(gain.mul(gain).mul(0.7).add(0.3));
}).setLayout({
    name: 'storm_cityRow',
    type: 'vec3',
    inputs: [
        { name: 'p', type: 'vec2' }, { name: 'up', type: 'float' }, { name: 'y0', type: 'float' },
        { name: 'spread', type: 'float' }, { name: 'cells', type: 'float' }, { name: 'size', type: 'float' },
        { name: 'density', type: 'float' }, { name: 'salt', type: 'float' },
    ],
});

/**
 * The city at night through the window, far out of focus: dark sky above, the faint sodium haze of the
 * streets near the bottom, a soft skyline of dark blocks, and its lights in a few clustered rows,
 * streets low down, lit floors on the blocks, and a few large, dim discs nearer the lens.
 * `up` is the height above the sill.
 */
function cityAt(q, up) {
    const haze = vec3(0.04, 0.017, 0.007).mul(exp(up.max(0).mul(-2.6)));
    const sky = vec3(0.0018, 0.0024, 0.0075).add(haze);
    // Blocks of different heights; the defocus softens their roofs and corners.
    const bx = q.x.mul(2.4).add(0.3);
    const block = floor(bx);
    const heightOf = (b) => {
        const hh = hash21(vec2(b, 7.7));
        return hh.mul(hh).mul(0.8).add(0.3);
    };
    const roof = mix(heightOf(block), heightOf(block.add(1)), smoothstep(0.86, 1.0, fract(bx)));
    const mass = fadeOut(roof.sub(0.03), roof.add(0.03), up).toVar();
    const building = vec3(0.0016, 0.0015, 0.0019).add(haze.mul(0.35));
    const row = (y0, spread, cells, size, density, salt) => {
        const args = [y0, spread, cells, size, density, salt].map((v) => float(v));
        // A light sits at most spread / 2 off its row and is at most 1.7 sizes in radius: farther
        // from the row than that (with a margin) the row is exactly dark, so skip it.
        const lights = vec3(0).toVar();
        If(up.sub(y0).abs().lessThan(spread / 2 + size * 1.8), () => {
            lights.assign(cityRow(q, up, ...args));
        });
        return lights;
    };
    const streets = row(0.07, 0.05, 5, 0.036, 0.9, 1).mul(0.14).add(row(0.17, 0.05, 8, 0.022, 0.75, 2).mul(0.1));
    const floors = row(0.36, 0.05, 6, 0.026, 0.6, 3).mul(0.075)
        .add(row(0.58, 0.04, 6, 0.024, 0.5, 4).mul(0.06))
        .add(row(0.82, 0.04, 6, 0.022, 0.45, 6).mul(0.05));
    const nearer = row(0.3, 0.45, 1.4, 0.12, 0.65, 5).mul(0.06).add(row(0.75, 0.5, 1.1, 0.16, 0.5, 7).mul(0.04));
    return mix(sky, building, mass).add(streets).add(floors.mul(mass)).add(nearer);
}

/**
 * Runnels on the pane: in a handful of columns a drop slides slowly down at its own pace, trailing
 * a wet line; drop and trail catch a glint on their side toward the globe (`toward`, a unit vector).
 * Returns (wet coverage, glint, dark rim).
 */
const runnels = /* @__PURE__ */ Fn(([p, t, toward]) => {
    const x = p.x.mul(3).toVar();
    const column = floor(x).toVar();
    const pick = hash21(vec2(column, 3.7)).toVar();
    // A gentle meander, not a wave: water finds its way down the glass.
    const wiggle = sin(p.y.mul(3.5).add(pick.mul(40))).mul(0.035).add(sin(p.y.mul(9).add(pick.mul(13))).mul(0.008));
    const dx = fract(x).sub(0.5).sub(pick.sub(0.5).mul(0.5)).sub(wiggle)
        .div(3)
        .toVar();
    const pace = pick.mul(0.016).add(0.012);
    const head = float(1.3).sub(fract(hash21(vec2(column, 9.1)).add(t.mul(pace))).mul(2.6)).toVar();
    const dy = p.y.sub(head).toVar();
    const dropR = vec2(dx.div(0.017), dy.div(0.024)).toVar();
    const reach = dropR.length().toVar();
    const drop = fadeOut(0.72, 1, reach).toVar();
    const dropG = dropR.sub(toward.mul(0.42));
    const along = smoothstep(0, 0.02, dy).mul(fadeOut(0.1, 1.1, dy)).toVar();
    const trail = fadeOut(0.0035, 0.006, dx.abs()).mul(along);
    // The trail's edge toward the globe holds a thin line of its light.
    const edge = fadeOut(0.002, 0.0045, dx.sub(toward.x.mul(0.003)).abs()).mul(along);
    const running = step(0.4, pick).toVar();
    const wet = drop.add(trail.mul(0.85)).min(1).mul(running);
    const shine = exp(dropG.dot(dropG).mul(-9)).mul(drop).add(trail.mul(0.35)).add(edge.mul(0.9))
        .mul(running);
    return vec3(wet, shine, smoothstep(0.45, 1, reach).mul(drop).mul(running));
}).setLayout({
    name: 'storm_runnels',
    type: 'vec3',
    inputs: [{ name: 'p', type: 'vec2' }, { name: 't', type: 'float' }, { name: 'toward', type: 'vec2' }],
});

/**
 * A tall window behind the globe on a rainy night: the city out of focus (cityAt), mullions, and rain
 * on the pane. Each bead is a tiny wide-angle lens: it shows the city small and upside down inside a
 * dark rim, and holds a glint of the globe's light on the side that faces it. The air sets how
 * bright the city is (`A.city`) and how wet the pane (`A.rain`: more beads as the rain comes on,
 * each fading in over the air's long melt), and the globe's charge how bright the glints are.
 */
function paintWindow(rp, u, {
    horizonY, K, A, charge,
}) {
    const w = layer(rp, u, 0.2).toVar();
    const sill = horizonY.add(0.035);
    const up = w.y.sub(sill).toVar();
    const pane = smoothstep(-0.004, 0.004, up).toVar();
    const city = cityAt(w, up).mul(A.city).toVar();
    // The globe stands at the origin: every drop catches its light on the side facing it.
    const toward = w.negate().div(w.length().max(1e-3)).toVar();
    const near = float(1).div(w.dot(w).mul(1.2).add(1)).toVar();
    // Beads of all sizes, anywhere in their cell; how many of the cells hold one is the air's.
    const rq = w.add(vec2(0, u.seed.mul(3))).mul(7).toVar();
    const cell = floor(rq).toVar();
    const r = pow(hash21(cell.add(7.3)), float(1.5)).mul(0.26).add(0.1).toVar();
    const o = fract(rq).sub(0.5).sub(hash22(cell.add(3.1)).sub(0.5).mul(float(0.9).sub(r.mul(2)))).toVar();
    const d = length(vec2(o.x, o.y.mul(1.12))).toVar();
    const wet = mix(float(0.9), float(0.5), A.rain);
    const bead = fadeOut(r.mul(0.8), r, d).mul(smoothstep(wet, wet.add(0.08), hash21(cell.add(41.7)))).toVar();
    const rim = smoothstep(r.mul(0.55), r, d).mul(bead);
    const g = o.sub(toward.mul(r.mul(0.4)));
    const glint = exp(g.dot(g).div(r.mul(r).mul(0.11)).negate()).mul(bead);
    const view = city.toVar();
    If(bead.greaterThan(0.001), () => {
        // Seen through the bead, the city is inverted and drawn in from far around it.
        const seen = w.sub(o.div(7).mul(8)).toVar();
        view.assign(mix(view, cityAt(seen, seen.y.sub(sill)).mul(A.city).mul(1.7), bead.mul(0.9)));
    });
    const run = runnels(w.add(vec2(0, u.seed.mul(3))), u.time, toward).toVar();
    view.assign(mix(view, city.mul(1.7), run.x));
    view.mulAssign(float(1).sub(rim.add(run.z).min(1).mul(0.7)));
    // Beads and runnels hold the globe's light: a glint on the near side, a faint glow through them.
    const lit = glint.add(run.y).add(bead.add(run.x).min(1).mul(0.06));
    view.addAssign(mix(K.MAGENTA, K.VIOLET, 0.8).mul(lit.mul(near.mul(0.7).add(0.15)).mul(charge.mul(0.5).add(0.3))));
    // Mullions and a transom high up (a tall screen sees it), lit along their edges by the globe.
    const mx = min(w.x.abs().sub(1.12).abs(), up.sub(1.25).abs()).toVar();
    const bar = fadeOut(0.03, 0.036, mx);
    const lip = mx.sub(0.033).div(0.004);
    const frame = vec3(0.0014, 0.0014, 0.002).add(K.VIOLET.mul(exp(lip.mul(lip).negate()).mul(charge.mul(0.03))));
    view.assign(mix(view, frame, bar));
    // Below the pane: the sill, its top edge catching the globe's light.
    const edge = up.div(0.005);
    return mix(vec3(0.0012, 0.0012, 0.0018), view, pane)
        .add(K.VIOLET.mul(exp(edge.mul(edge).negate()).mul(charge.mul(0.03))));
}

/**
 * The far wall, by the light that falls on it: heavy drapes, and in the studio a tall casement
 * they are drawn back from. The folds are a slow wave across the wall, gathered closer here and
 * wider there, pinched in their valleys; the wave's slope is the cloth's normal. The globe, in
 * front of them at the middle, lights the faces turned toward it (so the shading flips from one
 * side of the room to the other, as light from a point does) with a satin sheen where a face looks
 * straight at it, falling off with distance; the lamps light the cloth from the sides in their own
 * warm colour. The casement holds what is left of the evening (`A.key`): a deep blue that pales
 * toward its sill, behind soft glazing bars.
 */
function paintWall(rp, u, {
    horizonY, K, M, A, charge,
}) {
    const w = layer(rp, u, 0.22).toVar();
    const wx = w.x.add(u.seed.mul(3.7)).toVar();
    const gather = gnoise(vec2(wx.mul(1.1), 3.3));
    const s = wx.mul(13).add(gather.mul(13))
        // They lean a little as they fall, and barely stir.
        .add(sin(w.y.mul(0.9).add(wx.mul(1.3))).mul(0.28))
        .add(sin(u.time.mul(0.05).add(wx.mul(0.9))).mul(0.1))
        .toVar();
    const height = sin(s).add(sin(s.mul(2)).mul(0.175)).toVar();
    const slope = cos(s).add(cos(s.mul(2)).mul(0.35)).toVar();
    const lean = float(1).div(sqrt(slope.mul(slope).mul(1.2).add(1))).toVar();
    // Less light finds its way into the valleys between two folds.
    const open = height.mul(0.28).add(0.72).toVar();
    // The globe stands this far in front of the cloth.
    const stand = 0.75;
    const away = float(1).div(sqrt(w.x.mul(w.x).add(w.y.mul(w.y).mul(0.7)).add(stand * stand))).toVar();
    const facing = slope.mul(w.x).mul(1.1).add(stand).mul(away)
        .mul(lean)
        .max(0)
        .toVar();
    const facing2 = facing.mul(facing);
    const sheen = facing2.mul(facing2).mul(facing2);
    const fall = away.mul(away).mul(stand * stand);
    const cool = mix(K.VIOLET, K.BLUE, 0.45)
        .mul(facing.mul(0.62).add(sheen.mul(0.7)).add(0.1).mul(open)
            .mul(fall)
            .mul(charge)
            .mul(A.wall)
            .mul(0.11 * M.drapes));
    // The lamps stand out to the sides: each side of the room is lit from its own edge.
    const side = w.x.div(sqrt(w.x.mul(w.x).add(0.25)));
    const lit = slope.mul(side).mul(-0.55).add(0.7).mul(lean)
        .max(0);
    // Their light pools at their own height and thins toward the ceiling and the floor.
    const pooled = gnoise(vec2(wx.mul(0.9).add(5.1), w.y.mul(0.8))).mul(0.9).add(0.35);
    const reach = smoothstep(0.15, 0.85, w.x.abs().div(u.ext.x)).mul(exp(w.y.sub(0.15).mul(w.y.sub(0.15)).mul(-0.9)))
        .mul(pooled);
    const warm = vec3(...M.lamps.wash).mul(lit.mul(open).mul(reach).mul(A.warm).mul(0.03 * M.drapes));
    const wall = cool.add(warm).toVar();
    if (M.casement) {
        const cx = u.ext.x.mul(M.casement.x);
        const half = u.ext.x.mul(M.casement.half);
        const sill = horizonY.add(0.3);
        const ox = w.x.sub(cx).toVar();
        const up = w.y.sub(sill).toVar();
        // The drapes are drawn back to either side of it, their edge following the folds.
        const pane = fadeOut(half.mul(0.55), half.mul(1.05), ox.abs().add(height.mul(0.05)))
            .mul(smoothstep(-0.06, 0.06, up));
        const bars = float(1).sub(exp(ox.mul(ox).mul(-700)).mul(0.6))
            .mul(float(1).sub(exp(up.sub(0.62).mul(up.sub(0.62)).mul(-700)).mul(0.6)))
            .mul(float(1).sub(exp(up.sub(1.3).mul(up.sub(1.3)).mul(-700)).mul(0.6)));
        // The last of the evening: pale and a little green low over the roofs, deep blue above.
        const sky = mix(vec3(0.028, 0.05, 0.085), vec3(0.005, 0.01, 0.045), smoothstep(0, 1.2, up));
        // The moon, far out of focus, in the upper panes: it climbs and sinks too slowly to see, and
        // shows the more the darker the evening has grown.
        const moonAt = vec2(half.mul(0.42), sin(u.air.mul(0.004)).mul(0.07).add(0.8));
        const md = length(vec2(ox, up).sub(moonAt));
        const moon = fadeOut(0.034, 0.062, md).mul(smoothstep(0, 0.06, md).mul(0.3).add(0.75));
        const night = vec3(0.036, 0.042, 0.055).mul(moon);
        wall.assign(mix(wall, sky.mul(A.key).add(night).mul(bars), pane));
    }
    return wall;
}

/**
 * The dark room: its air and the smoke hanging in it, the drapes (or the window), the lamps.
 * `A` are the air's uniforms (see AIRS in storm.js), `charge` the globe's own light now.
 * Returns the room's colour and how thick the smoke is here (the globe lights it).
 */
export function paintRoom(rp, u, {
    lamps, octaves, horizonY, K, M, A, charge,
}) {
    const { NIGHT, BLUE } = K;
    const at = rp.toVar();
    // The smoke lifts a little as the lungs fill and sinks back as they empty.
    const air = layer(at, u, 0.3).add(vec2(u.seed.mul(11.3), u.seed.mul(4.7).sub(u.breathSoft.mul(0.035)))).toVar();
    const drift = u.time.mul(0.012 * M.smoke.speed);
    const haze = fbm(air.mul(vec2(0.7, 1.25)).add(vec2(drift, drift.mul(0.4).add(3.1))), octaves).toVar();
    const col = NIGHT.mul(haze.mul(0.9).add(0.55)).toVar();
    col.addAssign(BLUE.mul(haze.sub(0.4).max(0).mul(0.012)));
    // Smoke hanging in still air settles into strata; the broad haze bends them (a cheap warp).
    const strata = fbm(air.mul(vec2(1.3, 3.2)).add(vec2(drift.mul(1.6), haze.mul(1.4))), octaves).toVar();
    const smoke = smoothstep(0.46, 0.78, strata).mul(A.haze).toVar();
    col.addAssign(BLUE.mul(smoke.mul(0.003 * M.smoke.gain)));
    if (M.window) {
        col.addAssign(paintWindow(at, u, {
            horizonY, K, A, charge,
        }));
    } else if (M.drapes > 0) {
        col.addAssign(paintWall(at, u, {
            horizonY, K, M, A, charge,
        }));
    }
    if (lamps.count) {
        Loop(lamps.count, ({ i }) => {
            const place = lamps.data.element(i.mul(2)).toVar();
            const o = at.sub(place.xy).toVar();
            // `dist` is at least 0.97 of the larger of |o.x| and |o.y|: past 1.04 sizes along either
            // axis the disc is exactly 0, so the rest of the room skips this light.
            If(max(o.x.abs(), o.y.abs()).lessThan(place.z.mul(1.04)), () => {
                const tone = lamps.data.element(i.mul(2).add(1)).toVar();
                // A six-bladed aperture rounds every point of light into a soft hexagon.
                const hex = max(o.x.abs().mul(0.866).add(o.y.abs().mul(0.5)), o.y.abs());
                const dist = mix(length(o), hex.mul(1.06), 0.22).div(place.z).toVar();
                const disc = fadeOut(float(1).sub(tone.w), 1, dist);
                // Out of focus, a point of light becomes a disc: a little fuller toward its edge,
                // with a fine brighter ring just inside it, and lit a touch more from above (the
                // lens cuts the far side of every disc a little).
                const ring = dist.sub(float(1).sub(tone.w.mul(0.75))).div(0.09);
                const fill = smoothstep(0, 0.95, dist).mul(0.3).add(0.62)
                    .add(exp(ring.mul(ring).negate()).mul(0.42))
                    .mul(o.y.div(place.z).mul(0.12).add(1));
                col.addAssign(tone.rgb.mul(disc.mul(fill).mul(place.w)));
            });
        });
    }
    if (M.neon) {
        // Neon signs on the far wall, far out of focus: a ring and a bar, each a soft tube of light
        // with a wide glow round it. The air turns one up as it turns the other down.
        const far = layer(at, u, 0.12).toVar();
        const top = u.ext.y.sub(u.focus);
        const ringO = far.sub(vec2(u.ext.x.mul(-0.74), top.mul(0.55).add(0.1)));
        const ringD = length(ringO).sub(0.15).abs();
        const barX = far.x.sub(u.ext.x.mul(0.7)).abs().sub(u.ext.x.mul(0.13)).max(0);
        const barD = length(vec2(barX, far.y.sub(top.mul(0.62).add(0.08))));
        const tube = (dist, tint) => {
            const d2 = dist.mul(dist);
            return vec3(...tint).mul(exp(d2.mul(-520)).mul(0.06).add(exp(d2.mul(-40)).mul(0.012)));
        };
        col.addAssign(tube(ringD, M.neon[0]).mul(A.signA).add(tube(barD, M.neon[1]).mul(A.signB)));
    }
    return { col, smoke };
}

/**
 * The polished table: black lacquer that mirrors the room more and more toward its far edge (where
 * it meets the room without a seam), lit round the base by the globe in table coordinates, so the
 * pool of light lies flat and fades into the distance. `foot` is the table's height under the base.
 */
export function paintTable(g, charge, foot, K, M) {
    const { VIOLET, MAGENTA } = K;
    const below = float(HORIZON).sub(g.y).max(1e-3).toVar();
    // Perspective: the table's depth behind each pixel, 1 under the base; and the point it shows.
    const depth = float(HORIZON - foot).div(below).min(30).toVar();
    const tx = g.x.mul(depth).toVar();
    const tz = depth.sub(1).toVar();
    const reflect = mix(float(0.42), float(0.9), exp(below.mul(-3))).toVar();
    const grain = gnoise(vec2(tx.mul(1.3), depth.mul(5.5)));
    const diffuse = vec3(...M.lacquer).mul(grain.mul(0.5).add(0.75)).toVar();
    // The globe's light lies on the lacquer in a wide soft pool, and far along the table's depth.
    const pool = exp(tx.mul(tx).mul(-0.3).sub(tz.mul(tz).mul(5)));
    // The lacquer's soft gloss lobe: a tighter sheen of the globe's light right round the foot.
    const sheen = exp(tx.mul(tx).mul(-1.4).sub(tz.mul(tz).mul(40)));
    diffuse.addAssign(VIOLET.mul(pool.mul(0.085)).add(MAGENTA.mul(sheen.mul(0.05))).mul(charge));
    // The table's far edge: a thin dark line where the lacquer turns down, out of the light.
    const lip = below.div(0.014);
    const seam = float(1).sub(exp(lip.mul(lip).negate()).mul(0.7));
    // What the lacquer reflects it does not scatter: at the far edge it is nearly all mirror.
    return { diffuse: diffuse.mul(float(1).sub(reflect).mul(1.6).min(1)), reflect: reflect.mul(seam) };
}
