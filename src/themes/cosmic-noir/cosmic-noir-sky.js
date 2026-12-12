/**
 * Cosmic Noir — the sky at the edge of the dark.
 *
 * Out here there are few stars: the night is intergalactic. What it holds is the home galaxy,
 * rising tipped over the sea's horizon as on an old observatory plate (a bright bulge, arms wound
 * as a logarithmic spiral, knots of new stars along them and dust lanes on their inner edges, the
 * near side's lane crossing the bulge), a thin scatter of foreground stars, a deep field of far
 * galaxies no bigger than smudges, and, on the horizon under the galaxy, the next lighthouse along:
 * a point that flashes twice and goes dark, and answers ours.
 *
 * Everything is a function of a direction, so the same sky stands behind the sea's mist at the
 * horizon. Grey light, scene-linear.
 */

import {
    If,
    Loop,
    abs,
    atan,
    clamp,
    cos,
    dot,
    exp,
    float,
    floor,
    fract,
    int,
    length,
    log,
    log2,
    max,
    min,
    normalize,
    pow,
    sin,
    smoothstep,
    sqrt,
    vec2,
    vec3,
} from 'three/tsl';
import {
    DEG, GALAXY, PULSAR, cnBeam, cnHash23,
} from './cosmic-noir-tsl.js';

/**
 * The cloud: a deck this far over the eye, one tile of its shapes this many scene units across,
 * its detail on a tile this share of that, dissolving into the horizon's haze over this reach.
 */
export const CLOUD = Object.freeze({
    height: 34, tile: 230, fine: 0.29, fade: 520,
});
/** How far the cloud's two fields run a second (tiles of each, along x and z): they slide through each other, so its shapes change. */
export const CLOUD_RATES = Object.freeze([-0.0056, -0.0041, -0.019, -0.031]);
/** A fork of lightning: how high it starts (the sine of its altitude) and how far off its own bearing it is still drawn. */
const BOLT = Object.freeze({ top: 0.5, wide: 0.42 });

/** The share of a lattice cell a far star spans on a desktop frame. */
const STAR_SPREAD = 0.22;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
};

/** The galaxy's frame on the sky: where it stands, and its long and short axes there. */
export function galaxyFrame(b = GALAXY.bearing * DEG, a = GALAXY.altitude * DEG) {
    const dir = [Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a)];
    const right = unit(cross(dir, [0, 1, 0]));
    const up = cross(right, dir);
    const c = Math.cos(GALAXY.lean * DEG);
    const s = Math.sin(GALAXY.lean * DEG);
    return {
        dir,
        right,
        up,
        major: right.map((v, i) => v * c + up[i] * s),
        minor: right.map((v, i) => -v * s + up[i] * c),
    };
}

/** Far stars on one lattice of the sky: light summed over the cell a direction falls in. */
const starLayer = (dir, scale, seed, spread, phase) => {
    const p = dir.mul(scale).add(seed);
    const cell = floor(p);
    const f = fract(p).sub(0.5);
    const h = cnHash23(cell.xy.add(cell.z.mul(vec2(37.0, 17.0))));
    const g = cnHash23(cell.xy.add(cell.z.mul(vec2(-11.0, 53.0))).add(4.7));
    const at = vec3(h.x, h.y, g.x).sub(0.5).mul(0.7);
    const away = length(f.sub(at));
    // A few bright ones, a great many faint ones.
    const mag = pow(h.z, 18.0).mul(2.38).add(pow(g.y, 5.0).mul(0.037));
    const bright = smoothstep(0.91, 1.0, h.z);
    const core = float(1.0).sub(smoothstep(0.0, spread.mul(bright.mul(0.32).add(0.9)), away));
    const flicker = cos(phase.add(g.x.mul(41.0))).mul(0.24).add(0.87);
    return core.mul(core).mul(mag).mul(flicker);
};

/**
 * The deep field: in a share of one lattice's cells, a far galaxy seen as a small spindle of
 * light, each at its own tilt (a random axis in space: face-on ones are round, edge-on ones
 * needles).
 */
const deepField = (dir, scale) => {
    const p = dir.mul(scale).add(vec3(71.3, 19.7, 43.1));
    const cell = floor(p);
    const f = fract(p).sub(0.5);
    const h = cnHash23(cell.xy.add(cell.z.mul(vec2(23.0, 61.0))).add(11.0));
    const g = cnHash23(cell.xy.add(cell.z.mul(vec2(-29.0, 7.0))).add(2.3));
    const q = f.sub(vec3(h.x, h.y, g.x).sub(0.5).mul(0.5));
    const axis = vec3(g.y, g.z, h.z).sub(vec3(0.5, 0.5, 0.50001)).normalize();
    const lengthwise = dot(q, axis);
    const across2 = max(dot(q, q).sub(lengthwise.mul(lengthwise)), 0.0);
    const size = h.z.mul(0.05).add(0.035);
    const e2 = lengthwise.mul(lengthwise).add(across2.mul(9.0)).div(size.mul(size));
    const there = smoothstep(0.86, 0.9, g.z.mul(0.5).add(h.x.mul(0.5)).add(h.y.mul(0.37)));
    return exp(e2.negate()).add(exp(e2.mul(-6.0)).mul(1.4)).mul(there).mul(h.y.mul(0.03).add(0.012));
};

/**
 * The sky's light along a direction. Call inside a Fn (it branches).
 * @param {object} u       the shared uniforms
 * @param {object} ray     unit direction (a var)
 * @param {object} options
 * @param {number} options.layers   lattices of far stars
 * @param {boolean} options.detail  the galaxy's fine dust and knots, and the deep field
 * @param {boolean} options.stars   false = the air's own light only (what the sea's mist takes)
 * @param {boolean} options.weather the cloud, the lightning in it and a fork of lightning
 */
export function cnSky(u, ray, {
    layers = 3, detail = true, stars = true, weather = stars,
} = {}) {
    // The dark itself, and a faint band where the sea's mist meets it.
    // Sea haze near the horizon is silvery and interrupted by far banks.
    const band = exp(ray.y.abs().mul(-13.0)).toVar();
    const sky = float(0.0008).add(band.mul(u.night.w.mul(0.012).add(0.015))).toVar();

    if (stars) {
        for (let i = 0; i < layers; i++) {
            const scale = [150, 96, 60][i];
            const want = u.pixelAngle.mul(scale * 1.25);
            const spread = min(want, 0.4);
            const thin = min(float(STAR_SPREAD).div(want), 1.0);
            const seed = vec3(13.3 * (i + 1), 5.1 * (i + 2), 9.7 * (i + 3));
            const starsAtRay = starLayer(ray, scale, seed, spread, u.night.z.mul(i + 2));
            sky.addAssign(starsAtRay.mul(thin.mul(thin)).mul(u.stars));
        }
        if (detail) {
            sky.addAssign(deepField(ray, 31.0).mul(u.stars));
            // Faint interstellar cirrus. Thin lanes cut holes in the star field.
            const wisp = u.smokeFar(ray.mul(vec3(0.8, 1.76, 0.73))).toVar();
            const milk = u.smoke(ray.mul(2.15).add(wisp.gbr.mul(0.38))).toVar();
            const seam = ray.y.add(ray.x.mul(0.32)).sub(0.54).add(wisp.r.sub(0.5).mul(0.41));
            const mist = exp(seam.mul(seam).mul(-45.0)).mul(milk.r).mul(wisp.b);
            sky.mulAssign(milk.g.mul(0.68).add(0.56));
            sky.addAssign(mist.mul(u.stars).mul(0.094));
        }
    }

    // ── The next light, far out on the horizon: a point, its glow, and the mist round it ──
    // A chain of half-submerged skerries and the last station on the
    // horizon. The two searchlights cross on a double. Fog can swallow the
    // rocks, but the far lamp and its reflection always share a bearing.
    const delta = ray.sub(u.farDir).toVar();
    const across = ray.x.mul(u.farDir.z).sub(ray.z.mul(u.farDir.x)).toVar();
    const offLamp = length(delta).toVar();
    if (weather) {
        If(ray.y.lessThan(0.13), () => {
            const profile = u.sea(vec2(across.mul(2.84), 0.19), float(0.5)).r.toVar();
            const serration = u.sea(vec2(across.mul(16.0), 0.58), float(0.25)).r;
            const land = exp(abs(across).mul(-8)).mul(0.017)
                .add(exp(abs(across.sub(0.28)).mul(-11)).mul(0.016))
                .add(profile.mul(0.013))
                .add(serration.mul(0.004))
                .sub(0.005);
            const tower = float(1).sub(smoothstep(0.0015, 0.0028, abs(across)))
                .mul(float(1).sub(smoothstep(0.018, 0.021, ray.y)));
            const ridge = float(1).sub(smoothstep(land.sub(0.001), land.add(0.001), ray.y));
            const banks = exp(max(ray.y, 0).mul(-33)).mul(clamp(profile.mul(0.55).add(0.52), 0, 1));
            const gap = exp(abs(across).mul(-4.4)).mul(u.galaxy);
            sky.addAssign(banks.mul(gap.mul(0.085).add(u.night.w.mul(0.026))));
            sky.mulAssign(float(1).sub(max(ridge, tower).mul(0.79)));
        });
        If(u.signal.x.greaterThan(0.004).and(abs(across).lessThan(0.53)), () => {
            const d = max(across, 0.0).toVar();
            const spread = d.mul(0.042).add(0.002);
            const height = delta.y.sub(d.mul(0.52)).div(spread);
            const twin = delta.y.sub(d.mul(0.21)).div(spread);
            const fade = smoothstep(0, 0.02, d).mul(float(1).sub(smoothstep(0.16, 0.53, d)));
            sky.addAssign(exp(height.mul(height).negate()).add(exp(twin.mul(twin).negate()))
                .mul(fade).mul(u.signal.x)
                .mul(0.57));
        });
    }
    If(offLamp.lessThan(0.2), () => {
        const core = offLamp.div(u.pixelAngle.mul(1.7));
        const glow = offLamp.div(0.0045);
        sky.addAssign(u.farLamp.mul(
            exp(core.mul(core).negate()).mul(1.5)
                .add(float(0.05).div(glow.mul(glow).add(1.0)))
                .add(exp(offLamp.mul(-55.0)).mul(0.006)),
        ));
    });

    // The sea samples only the horizon haze and distant lamp. The galaxy
    // has its own reflection calculated per facet in cnSeaLight.
    if (!weather && !stars) return sky;

    // ── The galaxy ──
    const G = u.galaxyDir;
    const toward = dot(ray, G).toVar();
    If(toward.greaterThan(0.5), () => {
        const reach = Math.tan((GALAXY.span * DEG) / 2);
        const q = vec2(dot(ray, u.galaxyMajor), dot(ray, u.galaxyMinor)).div(toward).div(reach).mul(u.discScale)
            .toVar();
        const a = q.x;
        const b = q.y.div(Math.cos(GALAXY.tilt * DEG)).toVar();
        const r2 = a.mul(a).add(b.mul(b)).toVar();
        // The round bulge and the halo are measured on the sky, not in the disc.
        const rb = sqrt(q.x.mul(q.x).add(q.y.mul(q.y).mul(2.6))).toVar();
        const light = float(0.0).toVar();
        // Dust in front of the bulge: the near side's lanes cross it.
        const veil = float(0.0).toVar();
        If(r2.lessThan(3.2), () => {
            const r = sqrt(r2).toVar();
            // A disc rotating below a stationary sky. A broad density wave,
            // split into finer streamers and broken up by knots on three scales.
            const c = cos(u.night.x);
            const s = sin(u.night.x);
            const discUV = vec2(a.mul(c).sub(b.mul(s)), a.mul(s).add(b.mul(c))).toVar();
            const broad = u.smoke(vec3(discUV.mul(0.66), 0.43)).toVar();
            const phi = atan(discUV.y, discUV.x.add(1e-6));
            const bent = discUV.add(broad.rg.sub(0.5).mul(0.052)).toVar();
            const cloud = u.sea(bent.mul(1.87), float(0.42)).r.toVar();
            const phase = phi.sub(log(r.add(0.037)).mul(3.21)).mul(2)
                .add(broad.r.sub(0.5).mul(0.72)).add(cloud.mul(0.32))
                .toVar();
            const arm = cos(phase).mul(0.5).add(0.5).toVar();
            const vein = cos(phase.mul(3).add(cloud.mul(2.4)).add(r.mul(13))).mul(0.5).add(0.5);
            const inArms = smoothstep(0.055, 0.19, r).mul(float(1).sub(smoothstep(0.68, 1.32, r))).toVar();
            const disc = exp(r.mul(-3.47)).toVar();
            const crest = arm.mul(arm).mul(arm).mul(inArms).toVar();
            const lit = disc.mul(crest.mul(vein.mul(0.82).add(0.91)).add(0.105)).toVar();
            const lane = cos(phase.add(1.28).add(cloud.mul(0.67))).mul(0.5).add(0.5);
            const near = float(1).sub(smoothstep(-0.15, 0.29, b));
            const dust = smoothstep(0.5, 0.96, lane).mul(inArms).toVar();
            if (detail) {
                const spiral = bent.add(vec2(b, a.negate()).mul(cloud.mul(0.066))).toVar();
                const grit = u.sea(spiral.mul(6.7), float(0.25)).r.toVar();
                const silk = u.smoke(vec3(spiral.mul(5.1), 0.53)).toVar();
                const clouds = smoothstep(-0.28, 0.56, cloud.add(grit.mul(0.64)).add(silk.r.sub(0.5)));
                lit.mulAssign(clouds.mul(1.3).add(silk.g.mul(0.71)).add(0.34));
                dust.mulAssign(smoothstep(-0.57, 0.28, grit.mul(0.42).sub(cloud)).mul(1.6).add(0.25));
            } else {
                // Retain clumps and holes at the lowest tiers with one extra
                // filtered sample of the same field already bound for the sea.
                const knots = u.sea(bent.mul(6.7), float(0.45)).r;
                lit.mulAssign(smoothstep(-0.41, 0.53, knots.add(cloud.mul(0.64))).mul(1.47).add(0.35));
            }
            {
                // Randomly occupied cells in the plane give tiny, stable stellar nurseries.
                const field = discUV.mul(detail ? 93 : 63).add(271.0).toVar();
                const h = cnHash23(floor(field));
                const away = fract(field).sub(h.xy.mul(0.74).add(0.13));
                const rr = dot(away, away).toVar();
                const clusters = exp(rr.mul(-53)).mul(1.8).add(exp(rr.mul(-6.3)).mul(0.22))
                    .mul(pow(h.z, 6))
                    .mul(crest.mul(1.97).add(0.052));
                lit.addAssign(clusters.mul(disc.mul(5.7).add(0.42)));
            }
            const tau = dust.mul(near.mul(1.03).add(0.44)).mul(exp(r.mul(-0.88))).mul(1.98);
            veil.assign(tau);
            light.assign(lit.mul(exp(tau.negate())).mul(float(1.0).sub(smoothstep(1.0, 1.6, r))));
        });
        // A perfect clear opens the core. A tightly collimated jet and its
        // counterjet emerge perpendicular to the arms as a light front
        // overtakes the outer disc. Kept in the galaxy's own perspective.
        if (weather) {
            If(u.finale.x.greaterThan(0.001), () => {
                const axial = abs(q.y).toVar();
                const bend = sin(axial.mul(18).sub(u.finale.y.mul(24))).mul(axial).mul(0.018);
                const x = q.x.add(bend).div(axial.mul(0.066).add(0.006)).toVar();
                const reachJet = u.finale.y.mul(3.2).add(0.28);
                const jet = exp(x.mul(x).negate()).add(exp(x.mul(x).mul(-0.035)).mul(0.16))
                    .mul(float(1).sub(smoothstep(0.0, reachJet, axial)));
                const front = rb.sub(u.finale.y.mul(1.45).add(0.09)).toVar();
                const rim = exp(front.mul(front).mul(-846)).add(exp(front.mul(front).mul(-87)).mul(0.22));
                const angle = atan(q.y, q.x.add(1e-5));
                const rays = pow(cos(angle.mul(13)).mul(0.5).add(0.5), 10)
                    .mul(exp(rb.mul(-3.3)));
                light.addAssign(jet.mul(4.7).add(rim.mul(0.79)).add(rays.mul(1.28)).mul(u.finale.x));
            });
        }
        const bulge = exp(rb.mul(-10.8)).mul(1.92).add(exp(rb.mul(-45)).mul(6.7))
            .add(exp(rb.mul(-152)).mul(9.0));
        light.addAssign(bulge.mul(exp(veil.mul(-0.75))));
        light.addAssign(exp(rb.mul(-2.4)).mul(0.035));
        sky.addAssign(light.mul(GALAXY.gain).mul(u.galaxy).mul(clamp(toward.sub(0.5).mul(8.0), 0.0, 1.0)));
    });

    if (weather) {
        // ── Meteors: each a streak from its tail's end to its head, brightest at the head ──
        Loop({
            start: int(0), end: u.meteorCount, type: 'int', condition: '<', name: 'm',
        }, ({ m }) => {
            const head = u.meteors.element(m.mul(2));
            const tail = u.meteors.element(m.mul(2).add(1));
            // Intersect the ray with the chord plane before projecting onto the trail.
            const mid = head.xyz.add(tail.xyz).toVar();
            const pa = ray.mul(dot(mid, head.xyz).div(max(dot(mid, ray), 1e-4))).sub(tail.xyz).toVar();
            const ba = head.xyz.sub(tail.xyz).toVar();
            const along = clamp(dot(pa, ba).div(max(dot(ba, ba), 1e-6)), 0.0, 1.0).toVar();
            // A straight chord is inside the sphere except at its ends.
            // Project the nearest point back out to keep the whole train in view.
            const off = length(ray.sub(normalize(tail.xyz.add(ba.mul(along)).add(1e-6))));
            const wide = max(tail.w, u.pixelAngle.mul(1.2));
            const x = off.div(wide).toVar();
            const toHead = length(ray.sub(head.xyz)).div(wide.mul(1.25));
            sky.addAssign(head.w.mul(
                exp(x.mul(x).negate()).add(exp(x.mul(x).mul(-0.07)).mul(0.078))
                    .mul(along.mul(along).mul(0.77).add(along.mul(0.23)))
                    .add(exp(toHead.mul(toHead).negate()).mul(0.9)),
            ));
        });

        // ── The cloud: a deck over the sea, seen from under ──
        // Dark against the galaxy and the stars (it is a shape before it is a light), silvered
        // where it is thin near the galaxy, modelled by which way each fold faces it, lit from
        // inside by lightning, and found by the beam that searches the sky.
        If(u.cloud.greaterThan(0.01).and(ray.y.greaterThan(0.004)), () => {
            const up = max(ray.y, 0.02).toVar();
            const reach = float(CLOUD.height).div(up).toVar();
            const at = ray.xz.mul(reach).toVar();
            // (A pixel spans a long reach of the deck where it looks along it.)
            const foot = reach.mul(u.pixelAngle).div(up).toVar();
            const a = u.sea(
                at.div(CLOUD.tile).add(u.cloudDrift.xy),
                max(log2(foot.mul(u.seaSize / CLOUD.tile)), 0.0),
            ).toVar();
            const b = u.sea(
                at.div(CLOUD.tile * CLOUD.fine).add(u.cloudDrift.zw),
                max(log2(foot.mul(u.seaSize / (CLOUD.tile * CLOUD.fine))), 0.0),
            ).toVar();
            const field = a.r.mul(0.6).add(b.r.mul(0.3)).add(a.a.sub(0.5).mul(0.8)).toVar();
            const edge = float(0.66).sub(u.cloud.mul(1.42));
            const body = smoothstep(edge, edge.add(0.46), field).toVar();
            const thick = body.mul(exp(reach.div(-CLOUD.fade))).toVar();
            const through = exp(thick.mul(-3.4)).toVar();
            // Which way this fold of it faces the galaxy (the field's own slope, along the galaxy's bearing).
            const gFlat = max(length(G.xz), 0.001);
            const relief = clamp(
                a.g.mul(G.x.div(gFlat)).add(a.b.mul(G.z.div(gFlat))).mul(-0.11).add(0.5)
                    .add(b.g.mul(G.x.div(gFlat)).add(b.b.mul(G.z.div(gFlat))).mul(-0.03)),
                0.0,
                1.0,
            );
            const nearGalaxy = exp(toward.sub(1.0).mul(7.0));
            const lining = body.mul(float(1.0).sub(body)).mul(4.0);
            const offFlash = ray.sub(u.flashDir);
            const inside = exp(dot(offFlash, offFlash).mul(-5.0)).mul(1.2).add(0.07);
            // Where the beam that searches the sky finds its base.
            const base = vec3(at.x, CLOUD.height, at.y).sub(u.pulsar).toVar();
            const away = max(length(base), 1.0);
            const found = cnBeam(base.div(away), u.beam).mul(u.beamGain)
                .div(away.mul(away).div(PULSAR.beamReach * PULSAR.beamReach).add(1.0));
            const lit = u.skyGlow.mul(relief.mul(0.69).add(0.075))
                .add(u.galaxy.mul(nearGalaxy).mul(lining.mul(0.087).add(relief.mul(0.023))))
                .add(u.flash.mul(inside).mul(relief.mul(0.7).add(0.5)))
                .add(found.mul(0.02));
            sky.assign(sky.mul(through).add(lit.mul(float(1.0).sub(through))));
        });

        // ── A fork of lightning, from the cloud to the sea ──
        If(u.bolt.y.greaterThan(0.002).and(ray.y.lessThan(BOLT.top)), () => {
            const bearing = atan(ray.x, ray.z.negate());
            const off = bearing.sub(u.bolt.w).toVar();
            If(abs(off).lessThan(BOLT.wide), () => {
                const tri = (x) => fract(x).sub(0.5).abs().mul(4.0)
                    .sub(1.0);
                const fall = float(BOLT.top).sub(ray.y).toVar(); // 0 at its head, growing down to the sea
                const drift = u.sea(vec2(fall.mul(0.82), u.bolt.z), float(1.6)).r;
                const s = fall.mul(6.7).add(drift.mul(0.58)).add(u.bolt.z.mul(37.0)).toVar();
                // Its channel: a walk of three scales, wider the further it has fallen.
                const walk = drift.mul(0.088).add(tri(s).mul(0.013))
                    .add(tri(s.mul(3.31).add(1.3)).mul(0.008))
                    .add(tri(s.mul(9.1).add(0.5)).mul(0.003))
                    .mul(fall.mul(1.6).add(0.35));
                const lean = fall.mul(u.bolt.z.sub(0.5).mul(0.3));
                const wide = u.pixelAngle.mul(float(1.66).sub(fall.mul(1.45)));
                const dMain = abs(off.sub(walk).sub(lean)).toVar();
                // A fork leaves it part-way down and dies before the sea.
                const from = fall.sub(0.17).toVar();
                const forked = from.mul(u.bolt.z.sub(0.5).sign().mul(0.55).add(tri(s.mul(1.9).add(4.1)).mul(0.06)));
                const dFork = abs(off.sub(walk).sub(lean).sub(forked)).toVar();
                const alive = smoothstep(0.0, 0.02, from).mul(float(1.0).sub(smoothstep(0.12, 0.26, from)));
                const line = (d) => exp(d.mul(d).div(wide.mul(wide)).negate()).mul(5.0)
                    .add(float(0.003).div(d.add(0.004)));
                const split = max(fall.sub(0.065), 0.0);
                const branch = split.mul(tri(s.mul(2.1)).mul(0.15).add(0.68));
                const dOther = abs(off.sub(walk).sub(lean).add(branch));
                const fade = smoothstep(0.0, 0.042, split).mul(float(1.0).sub(smoothstep(0.086, 0.23, split)));
                sky.addAssign(u.bolt.y.mul(line(dMain).add(line(dFork).mul(alive).mul(0.55))
                    .add(line(dOther).mul(fade).mul(0.41))).mul(smoothstep(0.0, 0.026, fall)));
            });
        });
    }
    return sky;
}
