/**
 * Painted Ages — the shadows of the people on the walk.
 *
 * Each person near enough for it to be seen has a tile in one small map: their figure as the sun
 * sees it, every texel how far toward the sun it stands. Whatever lies behind it (the planks, a
 * tread, the rail, the shrine, the person's own chest under a hat brim) reads the tile and is in
 * shadow where the figure stands before it. A tile is a couple of centimetres a texel wherever
 * the sun is, so a shadow keeps its arms and its staff at any hour, long at evening, short at noon.
 *
 * Under each foot there is also a soft darkening of the timber that needs no sun: it is what
 * holds a figure to the ground in shade and at night.
 *
 * The table (`rows`, two a tile: the figure's middle and reach; its feet and size) and the sun's
 * frame are written by painted-ages-pilgrims.js, which also draws the map.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, abs, clamp, dot, exp, float, floor, fract, int, max, smoothstep, texture, uniform, uniformArray, vec2,
} from 'three/tsl';

/** Tiles along an edge of the map, a tile's texels, and how many people can have one. */
export const TILES = 4;
export const TILE = 128;
export const SHADES = TILES * TILES;
/** How far a figure reaches from its middle (metres at life size): the half edge of its tile. */
export const REACH = 1.32;
/** How far from the eye people still have a tile (metres). */
export const SHADE_FAR = 135;

export function createPilgrimShade() {
    const size = TILES * TILE;
    const target = new THREE.RenderTarget(size, size, {
        type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false, stencilBuffer: false, samples: 0,
    });
    target.texture.name = 'painted-ages-pilgrim-shade';
    target.texture.wrapS = THREE.ClampToEdgeWrapping;
    target.texture.wrapT = THREE.ClampToEdgeWrapping;
    target.texture.magFilter = THREE.LinearFilter;
    target.texture.minFilter = THREE.LinearFilter;
    target.texture.generateMipmaps = false;
    target.texture.colorSpace = THREE.NoColorSpace;
    const table = Array.from({ length: SHADES * 2 }, () => new THREE.Vector4(0, -1e5, 0, 1));
    const across = new THREE.Vector3(1, 0, 0);
    const along = new THREE.Vector3(0, 0, 1);
    const up = new THREE.Vector3(0, 1, 0);
    return {
        target,
        texture: target.texture,
        table,
        rows: uniformArray(table, 'vec4'),
        /** How many tiles are in use, and how much of the sun a figure keeps off (0: the map is not drawn). */
        count: uniform(0, 'int'),
        depth: uniform(0),
        /** The sun's frame: to its right and up its disc, as seen from the ground. */
        across: uniform(across),
        along: uniform(along),
        /** Turn the frame to the sun (`sun`: the unit way to it). */
        face(sun) {
            across.crossVectors(up, sun);
            if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
            across.normalize();
            along.crossVectors(sun, across).normalize();
        },
        dispose() { target.dispose(); },
    };
}

/** Where in the map tile `slot` (float) shows the point `st` (-1..1 across the tile). */
export const tileUv = (slot, st) => {
    const col = fract(slot.div(TILES)).mul(TILES);
    const row = floor(slot.div(TILES));
    return vec2(col, row).add(st.mul(0.5).add(0.5)).div(TILES);
};

/** Where a reader looks round its point (texels, times the edge's softness): eight, on two rings. */
const TAPS = Object.freeze([
    [-0.92, -0.38], [0.38, -0.92], [0.92, 0.38], [-0.38, 0.92], [-0.12, -0.46], [0.46, -0.12], [0.12, 0.46], [-0.46, 0.12],
]);

/** How much of tile `slot` stands between the sun and a point `st` across it, `h` toward the sun (0..1 through it). */
const covered = (shade, slot, st, h, bias) => {
    const at = tileUv(slot, st).toVar();
    // Sharp under the foot, softer the farther the shadow falls.
    const soft = clamp(float(0.62).sub(h), 0.0, 2.2).mul(1.5).add(0.62);
    const spread = soft.div(TILES * TILE).toVar();
    const tap = (x, y) => {
        const s = texture(shade.texture, at.add(vec2(x, y).mul(spread))).level(0).x.toVar();
        return smoothstep(0.012, 0.05, s).mul(smoothstep(bias, bias + 0.02, s.sub(h)));
    };
    let sum = tap(TAPS[0][0], TAPS[0][1]);
    for (let i = 1; i < TAPS.length; i++) sum = sum.add(tap(TAPS[i][0], TAPS[i][1]));
    return sum.div(TAPS.length);
};

/**
 * What the people take from a surface at `P` (a var) with normal `N`: vec2(sunlight left, sky
 * left). `far` metres from the eye there are no tiles, so nothing is read there.
 */
export function pilgrimShadeAt(shade, u, P, N) {
    return Fn(() => {
        const out = vec2(1.0, 1.0).toVar();
        If(shade.count.greaterThan(int(0)).and(dot(P.sub(u.eye), P.sub(u.eye)).lessThan(SHADE_FAR * SHADE_FAR * 1.1)), () => {
            Loop(shade.count, ({ i }) => {
                const body = shade.rows.element(i.mul(2)).toVar();
                const feet = shade.rows.element(i.mul(2).add(1)).toVar();
                const d = P.sub(body.xyz).div(body.w).toVar();
                const st = vec2(dot(d, shade.across), dot(d, shade.along)).toVar();
                const h = dot(d, u.sunDir).mul(0.5).add(0.5).toVar();
                If(max(abs(st.x), abs(st.y)).lessThan(0.97).and(h.lessThan(0.98)), () => {
                    out.x.mulAssign(covered(shade, float(i), st, h, 0.012).mul(shade.depth).oneMinus());
                });
                const e = P.sub(feet.xyz).div(feet.w).toVar();
                const near = exp(dot(e.xz, e.xz).mul(-11.0)).mul(smoothstep(0.32, 0.0, abs(e.y))).mul(clamp(N.y, 0.0, 1.0));
                out.y.mulAssign(near.mul(0.62).oneMinus());
            });
        });
        return out;
    })();
}

/** A person's own shadow on themselves: their tile at a point of their body (0..1 of the sun is left). */
export function ownShadeAt(shade, u, slot, body, P) {
    const d = P.sub(body.xyz).div(body.w).toVar();
    const st = vec2(dot(d, shade.across), dot(d, shade.along)).toVar();
    const h = dot(d, u.sunDir).mul(0.5).add(0.5).toVar();
    // (The tile holds the far mesh: a hand's breadth of play keeps a near one from shading itself.)
    return covered(shade, slot, clamp(st, vec2(-0.97), vec2(0.97)), h, 0.022).mul(shade.depth).oneMinus();
}

/** Draw `scene` into the map with the renderer's own state put back after; true when it was drawn. */
export function drawShade(renderer, shade, scene, camera) {
    const able = renderer && ['setRenderTarget', 'setClearColor', 'clear', 'render'].every((name) => typeof renderer[name] === 'function');
    if (!able) return false;
    const previous = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
    const { autoClear } = renderer;
    const colour = drawShade.colour || (drawShade.colour = new THREE.Color());
    renderer.getClearColor?.(colour);
    const alpha = renderer.getClearAlpha?.() ?? 1;
    const stats = renderer.info?.render;
    const before = stats?.drawCalls;
    renderer.setRenderTarget(shade.target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    renderer.setClearColor(colour, alpha);
    renderer.setRenderTarget(previous);
    return typeof before !== 'number' || stats.drawCalls !== before;
}
