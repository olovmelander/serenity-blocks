/**
 * Synthwave Sunset — the pleasure pier: a timber deck on bents of piles running from the
 * promenade out to the wheel's platform, white railings and lamp posts, an entrance arch with a
 * sunburst of bulbs, and onion-dome pavilions with lit arched windows.
 *
 * Two draws: the STRUCTURE (one merged static mesh; `aPier.x` picks the material: timber, white
 * paint, pastel walls, striped domes, neon tubes) and the BULBS (synthwave-sunset-bulbs.js). The
 * eye stands below the deck, so what it sees of the pier is the fascia, the railings, the piles
 * and their cross-bracing against the bright sea, and the buildings' walls and domes; the deck top
 * is never seen.
 *
 * Nothing tall stands on the outer 40 m of the pier: the sun sets behind the wheel's lower half
 * there and must stay visible through the spokes.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    dot,
    exp,
    float,
    fract,
    fwidth,
    max,
    mix,
    normalWorld,
    normalize,
    positionWorld,
    select,
    sin,
    smoothstep,
    sqrt,
    pow3,
    step,
    vec3,
} from 'three/tsl';
import { RIG, linearColor, rgb } from './synthwave-sunset-tsl.js';
import { PIER, PIER_HEAD, pierFrame } from './synthwave-sunset-layout.js';
import {
    box, lathe, makeOut, strut, toGeometry, tube,
} from './synthwave-sunset-geo.js';
import { BULB, createBulbField } from './synthwave-sunset-bulbs.js';

const KIND = {
    timber: 0, paint: 1, wall: 2, dome: 3, neon: 4, sign: 5,
};

/** The buildings: where they stand (metres from the wheel's end), size, colours. */
export const PAVILIONS = Object.freeze([
    {
        s: 148.65, along: 10, across: 8.2, height: 5.2, dome: 3.95, wall: 0, stripes: 0,
    },
    {
        s: 112, along: 9, across: 7.4, height: 4.6, dome: 3.6, wall: 1, stripes: 1,
    },
    {
        s: 93, along: 7, across: 6.2, height: 4.0, dome: 3.0, wall: 2, stripes: 0,
    },
]);

/**
 * The pylon sign at the land end: a tall neon slab beside the pier's entrance, its face turned to
 * the camera (an arch across the deck would be seen edge-on from the beach), a starburst on top.
 */
const PYLON = Object.freeze({
    s: 155, across: 7.2, height: 19, width: 3.4, depth: 1.1,
});

/** The pylon's frame: centre at half height, a basis whose z faces the rest camera. */
function pylonFrame(frame) {
    const base = frame.at(PYLON.s, PYLON.across, 0);
    const toCam = new THREE.Vector3(RIG.x - base.x, 0, RIG.z - base.z).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const x = new THREE.Vector3().crossVectors(up, toCam);
    return { base, basis: { x, y: up, z: toCam } };
}

const WALL_COLORS = [0xf2dcc6, 0xbfe6da, 0xf2c6d6];
const NEON_COLORS = [0xff4fa0, 0x4ff0c8, 0xffe45a, 0xb48cff];

function buildPier(frame) {
    const out = makeOut();
    const { deckY, deckThickness, width } = PIER;
    const L = frame.length;
    const half = width / 2;
    const timber = [KIND.timber, 0, 0, 0];
    const paint = [KIND.paint, 0, 0, 0];
    const B = frame.basis;

    // ── Deck slab and its fascia ──
    box(out, frame.at(L / 2, 0, deckY - deckThickness / 2), new THREE.Vector3(L / 2, deckThickness / 2, half), timber, B);

    // ── The pier head: the deck turns square into a T under the wheel, on its own piles ──
    const H = PIER_HEAD;
    const hw = H.halfAcross;
    box(
        out,
        frame.at((H.s0 + H.s1) / 2, 0, deckY - deckThickness / 2),
        new THREE.Vector3((H.s1 - H.s0) / 2, deckThickness / 2, hw),
        timber,
        B,
    );
    const headRows = [H.s0 + 1.2, (H.s0 + H.s1) / 2, H.s1 - 1.2];
    const headPiles = [];
    for (let k = 0; k <= 8; k += 1) headPiles.push(-hw + 0.8 + ((2 * hw - 1.6) * k) / 8);
    headRows.forEach((s, row) => {
        headPiles.forEach((c) => strut(out, frame.at(s, c, -3.0), frame.at(s, c, deckY - deckThickness), 0.38, 7, timber));
        box(out, frame.at(s, 0, deckY - deckThickness - 0.3), new THREE.Vector3(0.45, 0.3, hw + 0.2), timber, B);
        for (let k = 0; k < headPiles.length - 1; k += 1) {
            const [a, b] = (k + row) % 2 ? [headPiles[k], headPiles[k + 1]] : [headPiles[k + 1], headPiles[k]];
            strut(out, frame.at(s, a, 0.4), frame.at(s, b, deckY - deckThickness - 0.5), 0.13, 4, timber);
        }
    });
    // Its railing: the seaward front, both ends, and the landward edges either side of the pier.
    const headEdges = [
        [[H.s0 + 0.15, -hw + 0.15], [H.s0 + 0.15, hw - 0.15]],
        [[H.s0 + 0.15, hw - 0.15], [H.s1 - 0.15, hw - 0.15]],
        [[H.s0 + 0.15, -hw + 0.15], [H.s1 - 0.15, -hw + 0.15]],
        [[H.s1 - 0.15, half], [H.s1 - 0.15, hw - 0.15]],
        [[H.s1 - 0.15, -half], [H.s1 - 0.15, -hw + 0.15]],
    ];
    headEdges.forEach(([[sa, ca], [sb, cb]]) => {
        const n = Math.max(1, Math.round(Math.hypot(sb - sa, cb - ca) / 2.5));
        for (let k = 0; k <= n; k += 1) {
            const f = k / n;
            const s = sa + (sb - sa) * f;
            const c = ca + (cb - ca) * f;
            strut(out, frame.at(s, c, deckY), frame.at(s, c, deckY + 1.15), 0.06, 4, paint);
        }
        tube(out, [frame.at(sa, ca, deckY + 1.15), frame.at(sb, cb, deckY + 1.15)], 0.07, 5, false, paint);
        tube(out, [frame.at(sa, ca, deckY + 0.6), frame.at(sb, cb, deckY + 0.6)], 0.045, 4, false, paint);
    });
    // Lamps at its four corners.
    const lampPost = (s, c, globeC) => {
        const h = deckY + 4.8;
        strut(out, frame.at(s, c, deckY), frame.at(s, c, h), 0.095, 6, paint);
        strut(out, frame.at(s, c, deckY), frame.at(s, c, deckY + 0.62), 0.19, 6, paint);
        if (globeC !== c) {
            tube(out, [frame.at(s, c, h - 0.56), frame.at(s, c, h), frame.at(s, globeC, h)], 0.069, 5, false, paint);
        }
        lathe(
            out,
            frame.at(s, globeC, h),
            [[0.08, -0.13], [0.26, 0.02], [0.33, 0.18], [0.15, 0.46], [0.04, 0.52]],
            8,
            () => [KIND.neon, 2, 0, 0],
        );
        return { s, c: globeC, h: h + 0.18 };
    };
    const headLamps = [];
    for (const s of [H.s0 + 0.7, H.s1 - 0.7]) {
        for (const sign of [-1, 1]) {
            const c = sign * (hw - 0.7);
            headLamps.push(lampPost(s, c, c));
        }
    }

    // ── Bents: three piles, a cap beam, an X-brace between the outer piles ──
    for (let s = H.s1 + 2; s < L; s += PIER.bentSpacing) {
        const piles = [-half + 0.6, 0, half - 0.6];
        piles.forEach((c) => {
            strut(out, frame.at(s, c, -3.0), frame.at(s, c, deckY - deckThickness), 0.36, 7, timber);
            if (c === 0) return;
            for (const h of [0.62, 2.85]) {
                strut(out, frame.at(s, c, h), frame.at(s, c, h + 0.17), 0.42, 8, paint);
            }
            if (s + PIER.bentSpacing < L) {
                strut(out, frame.at(s, c, 0.38), frame.at(s + PIER.bentSpacing, c, 3.18), 0.115, 4, timber);
            }
        });
        box(out, frame.at(s, 0, deckY - deckThickness - 0.3), new THREE.Vector3(0.4, 0.3, half + 0.2), timber, B);
        strut(out, frame.at(s, piles[0], 0.4), frame.at(s, piles[2], deckY - deckThickness - 0.5), 0.13, 4, timber);
        strut(out, frame.at(s, piles[2], 0.4), frame.at(s, piles[0], deckY - deckThickness - 0.5), 0.13, 4, timber);
    }

    // ── Railings: posts every 2.5 m, a top rail and a mid rail, both sides ──
    for (const c of [half - 0.15, -half + 0.15]) {
        for (let s = H.s1 + 1; s < L - 0.5; s += 2.5) {
            strut(out, frame.at(s, c, deckY), frame.at(s, c, deckY + 1.15), 0.06, 4, paint);
        }
        tube(out, [frame.at(H.s1 - 0.15, c, deckY + 1.15), frame.at(L - 0.3, c, deckY + 1.15)], 0.07, 5, false, paint);
        tube(out, [frame.at(H.s1 - 0.15, c, deckY + 0.6), frame.at(L - 0.3, c, deckY + 0.6)], 0.045, 4, false, paint);
    }

    // ── Lamp posts every 12 m, alternating sides ──
    const lamps = [];
    let side = 1;
    for (let s = H.s1 + 6; s < L - 4; s += 12) {
        const c = side * (half - 0.4);
        lamps.push(lampPost(s, c, c - side * 0.62));
        side = -side;
    }

    // ── The pylon sign: a dark slab with neon edges and bands, a ball and spike on top ──
    lamps.forEach((lamp, i) => {
        if (i >= 2) tube(out, garland(frame, lamps[i - 2], lamp), 0.035, 3, false, timber);
    });
    const py = pylonFrame(frame);
    const P = (x, y, z) => py.base.clone().addScaledVector(py.basis.x, x).addScaledVector(py.basis.y, y)
        .addScaledVector(py.basis.z, z);
    box(out, P(0, PYLON.height / 2, 0), new THREE.Vector3(PYLON.width / 2, PYLON.height / 2, PYLON.depth / 2), [KIND.sign, 0, 0, 0], py.basis);
    box(out, P(0, 0.6, 0), new THREE.Vector3(PYLON.width / 2 + 0.6, 0.6, PYLON.depth / 2 + 0.6), paint, py.basis);
    const wf = PYLON.width / 2 + 0.12;
    const zf = PYLON.depth / 2 + 0.12;
    const outline = [P(-wf, 1.4, zf), P(wf, 1.4, zf), P(wf, PYLON.height - 0.2, zf), P(-wf, PYLON.height - 0.2, zf)];
    tube(out, outline, 0.11, 5, true, [KIND.neon, 0, 0, 0]);
    // Bent neon spelling PIER, with the chase bulbs round the outside.
    const bowl = [[-0.77, -1.32], [-0.77, 1.32], [0.36, 1.32], [0.77, 0.93], [0.77, 0.32], [0.38, 0], [-0.77, 0]];
    const letters = [
        [bowl],
        [[[-0.62, 1.32], [0.62, 1.32]], [[0, 1.32], [0, -1.32]], [[-0.62, -1.32], [0.62, -1.32]]],
        [[[0.77, 1.32], [-0.77, 1.32], [-0.77, -1.32], [0.77, -1.32]], [[-0.77, 0], [0.52, 0]]],
        [bowl, [[-0.15, 0], [0.8, -1.32]]],
    ];
    letters.forEach((paths, i) => paths.forEach((path) => {
        const points = path.map(([x, y]) => P(x, PYLON.height - 2.9 - i * 4 + y, zf));
        tube(out, points, 0.102, 5, false, [KIND.neon, i % 2 ? 1 : 2, 0, 0]);
    }));
    const crown = P(0, PYLON.height + 1.6, 0);
    lathe(out, P(0, PYLON.height, 0), [[0.5, 0], [1.25, 0.9], [1.35, 1.6], [1.0, 2.4], [0.2, 3.1], [0.05, 3.2]], 16, () => [KIND.paint, 0, 0, 0]);
    strut(out, P(0, PYLON.height + 3.1, 0), P(0, PYLON.height + 5.4, 0), 0.07, 4, paint);

    // ── Pavilions: a box with arched windows, a cornice, an onion dome and a finial ──
    const domes = [];
    PAVILIONS.forEach((pv, i) => {
        const c0 = 0;
        const center = frame.at(pv.s, c0, deckY + pv.height / 2);
        const metaWall = (f, k, p) => {
            // Along-wall coordinate for the window pattern: faces ±along use the across axis.
            const rel = p.clone().sub(frame.far);
            const span = f < 2 ? pv.across : pv.along;
            const distance = f < 2 ? rel.dot(frame.across) : rel.dot(frame.along) - pv.s;
            const coord = (distance / span + 0.5) * Math.round(span / 2.15);
            return [KIND.wall, coord, p.y - deckY, pv.wall];
        };
        box(out, center, new THREE.Vector3(pv.along / 2, pv.height / 2, pv.across / 2), metaWall, B);
        box(out, frame.at(pv.s, c0, deckY + pv.height + 0.25), new THREE.Vector3(pv.along / 2 + 0.35, 0.25, pv.across / 2 + 0.35), paint, B);
        const eaves = (lift, outset, kind) => {
            const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
            tube(out, corners.map(([a, b]) => frame.at(
                pv.s + a * (pv.along / 2 + outset),
                b * (pv.across / 2 + outset),
                deckY + pv.height + lift,
            )), 0.078, 5, true, [KIND.neon, kind, 0, 0]);
        };
        eaves(0.39, 0.42, 0);
        eaves(0.03, 0.39, 1);
        for (const a of [-1, 1]) {
            for (const b of [-1, 1]) {
                const s = pv.s + a * (pv.along / 2);
                const c = b * (pv.across / 2);
                strut(out, frame.at(s, c), frame.at(s, c, deckY + pv.height), 0.18, 8, paint);
            }
        }
        const r = pv.dome;
        const profile = [
            [r * 0.78, 0], [r * 0.95, r * 0.35], [r, r * 0.6], [r * 0.9, r * 0.95], [r * 0.62, r * 1.3],
            [r * 0.3, r * 1.62], [r * 0.1, r * 1.88], [0.06, r * 2.05],
        ];
        const domeBase = frame.at(pv.s, c0, deckY + pv.height + 0.5);
        lathe(out, domeBase, profile, 48, (af, hf) => [KIND.dome, af, hf, pv.stripes]);
        for (let k = 0; k < 8; k += 1) {
            const a = k * (Math.PI / 4);
            const rib = profile.map(([rad, y]) => {
                const offset = new THREE.Vector3(Math.cos(a) * (rad + 0.034), y, Math.sin(a) * (rad + 0.034));
                return domeBase.clone().add(offset);
            });
            tube(out, rib, 0.055, 4, false, [KIND.neon, pv.stripes ? 1 : 0, 0, 0]);
        }
        const tip = domeBase.clone().add(new THREE.Vector3(0, r * 2.05, 0));
        strut(out, tip, tip.clone().add(new THREE.Vector3(0, 1.6, 0)), 0.08, 4, paint);
        domes.push({
            base: domeBase, profile, tip: tip.clone().add(new THREE.Vector3(0, 1.7, 0)), pv, index: i,
        });
    });

    return {
        out, lamps, domes, pylon: { P, crown }, head: { edges: headEdges, lamps: headLamps },
    };
}

function createPierMaterial(u, frame) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'SynthwavePier';
    material.fog = false;
    const meta = attribute('aPier', 'vec4');

    material.colorNode = Fn(() => {
        const kind = meta.x;
        const p = positionWorld;
        const V = normalize(p.sub(cameraPosition)).toVar();
        const N = normalize(normalWorld).toVar();
        const facing = abs(dot(N, V));
        const duskLight = u.ambient;
        // Dusk light: a lilac sky from above, the sunset behind as a warm rim.
        const sky = rgb(0x8a7aa8, 0.3).mul(float(0.55).add(max(N.y, 0.0).mul(0.45))).mul(duskLight);
        const rim = pow3(float(1.0).sub(facing)).mul(max(dot(N, u.sunDir), 0.0).mul(0.8).add(0.2))
            .mul(u.sunBand.mul(0.5)).mul(mix(float(1.0), float(0.35), u.dusk));
        // The railing bulbs wash the fascia and the walls just above the deck in warm light.
        const h = p.y.sub(PIER.deckY);
        const wash = exp(abs(h.sub(0.6)).mul(-0.9)).mul(rgb(0xffb070, 0.32)).mul(u.pierGlow).mul(u.pierPower);

        // A pulse of light running out along the pier (a hard drop's, a level's: u.pulse<i> =
        // (start time, strength, pier lengths a second, width), u.pulseCol<i>) washes the deck's
        // edge, the railings and the foot of the walls as it passes.
        let pulseLight = vec3(0.0);
        if (u.pulse0) {
            const far = vec3(frame.far.x, frame.far.y, frame.far.z);
            const alongPier = dot(p.sub(far), vec3(frame.along.x, 0.0, frame.along.z)).div(frame.length);
            const near = exp(abs(h.sub(0.4)).mul(-0.55));
            for (let i = 0; u[`pulse${i}`]; i += 1) {
                const pulse = u[`pulse${i}`];
                const age = u.time.sub(pulse.x);
                const off = alongPier.sub(float(1.0).sub(age.mul(pulse.z))).div(pulse.w);
                const band = exp(off.mul(off).negate()).mul(pulse.y).mul(step(0.0, age));
                pulseLight = pulseLight.add(u[`pulseCol${i}`].mul(band));
            }
            pulseLight = pulseLight.mul(near).mul(0.9).toVar();
        }

        const wet = float(1).sub(smoothstep(0.1, 2.8, p.y));
        const waterLight = mix(u.wheelNeon.mul(0.013), u.sunGlint.mul(0.11), max(N.z, 0));
        const timberCol = rgb(0x372340).mul(sky.add(wash.mul(0.7))).add(rim.mul(0.62))
            .add(waterLight.mul(wet).mul(facing))
            .add(pulseLight.mul(0.37));
        const paintCol = rgb(0xe8dce0).mul(sky.add(wash).add(pulseLight)).add(rim);

        // Walls: pastel with rows of lit arched windows.
        const wallIdx = meta.w;
        const wallAlb = select(wallIdx.lessThan(0.5), rgb(WALL_COLORS[0]), select(wallIdx.lessThan(1.5), rgb(WALL_COLORS[1]), rgb(WALL_COLORS[2])));
        const wu = meta.y;
        const cell = fract(wu).sub(0.5);
        const wv = meta.z;
        const fwU = max(fwidth(wu), 1e-3);
        const fwV = max(fwidth(wv), 1e-3);
        // Signed distance to an arch. A recessed frame, mullion and
        // semicircular fanlight stay aligned even on the short end walls.
        const dx = abs(cell).mul(2.15);
        const dy = max(wv.sub(2.68), 0);
        const edge = max(sqrt(dx.mul(dx).add(dy.mul(dy))).sub(0.69), float(0.78).sub(wv));
        const aa = max(fwV, fwU.mul(2.15)).mul(0.73);
        const pane = float(1).sub(smoothstep(aa.negate(), aa, edge));
        const mullion = smoothstep(0.018, aa.add(0.06), dx);
        const transom = smoothstep(0.018, fwV.add(0.05), abs(wv.sub(2.68)));
        const fan = abs(dx.sub(dy)).mul(0.7);
        const spoke = smoothstep(0.012, aa.add(0.05), fan);
        const glazing = mullion.mul(transom).mul(spoke).mul(0.94).add(0.06);
        const winCol = mix(rgb(0xff612f), rgb(0xffdf8e, 1.42), smoothstep(0.72, 2.78, wv))
            .mul(u.pierGlow).mul(u.pierPower.mul(0.55).add(0.45)).mul(glazing);
        const frameLight = exp(abs(edge.sub(0.105)).mul(-11)).mul(u.pierGlow);
        const stucco = wallAlb.mul(sky.add(wash).add(pulseLight)).add(rim)
            .add(rgb(0xff9254).mul(frameLight).mul(0.37))
            .add(u.wheelNeon.mul(0.035).mul(smoothstep(3, 5, wv)));
        const dance = smoothstep(-0.2, 0.95, sin(wu.mul(1.72).sub(u.time.mul(6.6))))
            .mul(u.midway.w);
        const party = rgb(0x66ffde, 2.4).mul(dance).mul(glazing);
        const wallCol = mix(stucco, winCol.add(party), pane);

        // Domes: stripes round the bulb, a warm uplight from the cornice bulbs.
        const stripe = fract(meta.y.mul(16.0));
        const fwS = max(fwidth(meta.y.mul(16.0)), 1e-3);
        const band = smoothstep(0.5, float(0.5).add(fwS), stripe).mul(float(1.0).sub(smoothstep(float(1.0).sub(fwS), 1.0, stripe)));
        const pair = meta.w;
        const stripeA = select(pair.lessThan(0.5), rgb(0xe0608c), rgb(0x5fd2b8));
        const stripeB = rgb(0xf2d2bc);
        const uplight = exp(max(meta.z, 0).mul(-2.2)).mul(rgb(0xff9070, 0.52)).mul(u.pierGlow).mul(u.pierPower);
        const domeCol = mix(stripeA, stripeB, band).mul(sky.mul(1.5).add(uplight).add(u.wheelNeon.mul(0.026))).add(rim)
            .add(rgb(0xffb962, 1.1).mul(u.midway.x).mul(band));

        const ni = meta.y;
        const neonHue = select(ni.lessThan(0.5), rgb(NEON_COLORS[0]), select(
            ni.lessThan(1.5),
            rgb(NEON_COLORS[1]),
            select(ni.lessThan(2.5), rgb(NEON_COLORS[2]), rgb(NEON_COLORS[3])),
        ));
        const neonCol = neonHue.mul(2.25).mul(u.pierGlow).mul(u.pierPower.mul(0.57).add(0.43)).add(pulseLight);
        // The sign's face: deep navy enamel, lit pink by its own neon.
        const signCol = rgb(0x1c2c52).mul(sky.add(rgb(0xff4fa0, 0.25).mul(u.pierGlow).mul(u.pierPower))).add(rim.mul(0.5));

        return select(kind.lessThan(0.5), timberCol, select(
            kind.lessThan(1.5),
            paintCol,
            select(kind.lessThan(2.5), wallCol, select(
                kind.lessThan(3.5),
                domeCol,
                select(kind.lessThan(4.5), neonCol, signCol),
            )),
        ));
    })();
    return material;
}

/** Cable and bulbs share the same sag and anchors. */
function garland(frame, a, b) {
    const start = frame.at(a.s, a.c, a.h - 0.26);
    const end = frame.at(b.s, b.c, b.h - 0.26);
    return Array.from({ length: 23 }, (_, j) => {
        const f = j / 22;
        const p = start.clone().lerp(end, f);
        p.y -= 4 * f * (1 - f) * 1.46;
        return p;
    });
}

/** The bulbs: railing strings, garlands between the lamps, lamp globes, the arch, the domes. */
function pierBulbs(frame, lamps, domes, pylon, head) {
    const rows = [];
    const { deckY, width } = PIER;
    const half = width / 2;
    const L = frame.length;
    const warm = linearColor(0xffd88a);
    const pink = linearColor(0xff6fae);
    const mint = linearColor(0x7ff0d4);
    const lemon = linearColor(0xffe46a);
    const along = (s) => s / L;

    // The pier head: a string round its railing, globes on its corner lamps.
    let hi = 0;
    head.edges.forEach(([[sa, ca], [sb, cb]]) => {
        const n = Math.max(1, Math.round(Math.hypot(sb - sa, cb - ca)));
        for (let k = 0; k <= n; k += 1) {
            const f = k / n;
            rows.push({
                p: frame.at(sa + (sb - sa) * f, ca + (cb - ca) * f, deckY + 1.32),
                size: 0.24,
                color: hi % 4 === 3 ? pink : warm,
                program: BULB.chase,
                index: hi,
                count: 120,
                along: 0.02,
                level: 0.95,
            });
            hi += 1;
        }
    });
    head.lamps.forEach((lp) => rows.push({
        p: frame.at(lp.s, lp.c, lp.h),
        size: 0.84,
        color: linearColor(0xffefb5),
        program: BULB.globe,
        along: 0.02,
        level: 1.2,
    }));

    // Railing strings on both rails (the near one brighter), every metre.
    for (const [c, level] of [[half - 0.15, 1.0], [-half + 0.15, 0.7]]) {
        let i = 0;
        for (let s = PIER_HEAD.s1 + 0.6; s < L - 0.6; s += 1.0) {
            const color = i % 4 === 3 ? pink : warm;
            rows.push({
                p: frame.at(s, c, deckY + 1.32), size: 0.24, color, program: BULB.steady, index: i, count: 160, along: along(s), level,
            });
            i += 1;
        }
    }
    // Garlands swagged between neighbouring lamp tops on the near side, and the globes.
    lamps.forEach((lp, k) => {
        rows.push({
            p: frame.at(lp.s, lp.c, lp.h),
            size: 0.84,
            color: linearColor(0xffefb5),
            program: BULB.globe,
            along: along(lp.s),
            level: 1.2,
        });
        const next = lamps[k + 2];
        if (!next) return;
        const string = garland(frame, lp, next);
        const n = string.length - 1;
        for (let j = 1; j < n; j += 1) {
            const pnt = string[j];
            const color = [pink, mint, lemon, warm][j % 4];
            rows.push({
                p: pnt,
                size: 0.34,
                color,
                program: BULB.chase,
                index: k * n + j,
                count: lamps.length * n,
                along: along(pnt.clone().sub(frame.far).dot(frame.along)),
                level: 0.9,
            });
        }
    });
    // The pylon: a chase down its face and a starburst round the ball on top.
    const { P, crown } = pylon;
    const pylonAlong = along(PYLON.s);
    for (let k = 0; k < 26; k += 1) {
        rows.push({
            p: P(k % 2 ? -1.45 : 1.45, 1.8 + k * ((PYLON.height - 2.6) / 25), PYLON.depth / 2 + 0.2),
            size: 0.34,
            color: k % 2 ? warm : lemon,
            program: BULB.chase,
            index: 25 - k,
            count: 26,
            along: pylonAlong,
            level: 1.1,
        });
    }
    rows.push({
        p: crown, size: 1.1, color: linearColor(0xfff0e0), program: BULB.globe, along: pylonAlong, level: 1.3,
    });
    for (let r = 0; r < 12; r += 1) {
        const a = (r / 12) * Math.PI * 2;
        for (let j = 1; j <= 2; j += 1) {
            const d = 1.15 + j * 0.45;
            rows.push({
                p: crown.clone().addScaledVector(pylon.basisX, Math.cos(a) * d).add(new THREE.Vector3(0, Math.sin(a) * d, 0)),
                size: 0.3,
                color: j % 2 ? pink : lemon,
                program: BULB.chase,
                index: j,
                count: 3,
                along: pylonAlong,
                level: 1.0,
            });
        }
    }
    // Domes: eight ribs of bulbs and a bulb on the finial; the cornice outlined.
    domes.forEach((d) => {
        for (let rib = 0; rib < 8; rib += 1) {
            const a = (rib / 8) * Math.PI * 2;
            d.profile.forEach(([r, h], j) => {
                if (j === 0) return;
                rows.push({
                    p: d.base.clone().add(new THREE.Vector3(Math.cos(a) * (r + 0.12), h, Math.sin(a) * (r + 0.12))),
                    size: 0.24,
                    color: rib % 2 ? warm : mint,
                    program: BULB.chase,
                    index: rib * 8 + j,
                    count: 64,
                    along: along(d.pv.s),
                    level: 0.9,
                });
            });
        }
        rows.push({
            p: d.tip, size: 0.74, color: pink, program: BULB.sparkle, along: along(d.pv.s), level: 1.2,
        });
        // The cornice: a string of bulbs round the roof's edge.
        const { along: la, across: lc } = d.pv;
        const s0 = d.pv.s - la / 2 - 0.4;
        const c0 = -lc / 2 - 0.4;
        const corners = [[s0, c0], [s0 + la + 0.8, c0], [s0 + la + 0.8, c0 + lc + 0.8], [s0, c0 + lc + 0.8]];
        const top = PIER.deckY + d.pv.height + 0.55;
        let k = 0;
        corners.forEach(([sa, ca], e) => {
            const [sb, cb] = corners[(e + 1) % 4];
            const n = Math.max(2, Math.round(Math.hypot(sb - sa, cb - ca) / 0.9));
            for (let j = 0; j < n; j += 1) {
                const f = j / n;
                rows.push({
                    p: frame.at(sa + (sb - sa) * f, ca + (cb - ca) * f, top), size: 0.22, color: warm, program: BULB.steady, index: k, count: 40, along: along(d.pv.s), level: 0.9,
                });
                k += 1;
            }
        });
    });
    return rows;
}

/**
 * @param {object} u  world uniforms
 * @param {object} [opts]
 * @param {number} [opts.mirrorLayer]
 * @returns {THREE.Group}
 */
export function createPier(u, opts = {}) {
    const frame = pierFrame();
    const {
        out, lamps, domes, pylon, head,
    } = buildPier(frame);
    pylon.basisX = pylonFrame(frame).basis.x;
    const group = new THREE.Group();
    group.name = 'SynthwavePier';
    const structure = new THREE.Mesh(toGeometry(out, 'aPier'), createPierMaterial(u, frame));
    structure.name = 'SynthwavePierStructure';
    structure.renderOrder = -7;
    structure.frustumCulled = false;
    const bulbs = createBulbField(u, pierBulbs(frame, lamps, domes, pylon, head), { name: 'SynthwavePierBulbs', mirrorLayer: opts.mirrorLayer, pulses: true });
    group.add(structure, bulbs);
    if (Number.isInteger(opts.mirrorLayer)) structure.layers.enable(opts.mirrorLayer);
    group.userData.meshes = [structure, bulbs];
    return group;
}
