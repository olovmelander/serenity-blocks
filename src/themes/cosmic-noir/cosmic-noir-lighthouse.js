/**
 * The sea and the foot of the lighthouse share one distance comparison.
 * The two masonry courses sit inside the rock field. Above them is the
 * indexed tower, drawn separately with depth testing (cosmic-noir-beacon).
 */

import {
    Break,
    Fn,
    If,
    Loop,
    abs,
    atan,
    clamp,
    dot,
    exp,
    float,
    fract,
    int,
    length,
    max,
    min,
    mix,
    normalize,
    pow,
    reflect,
    sin,
    smoothstep,
    step,
    vec3,
    vec4,
} from 'three/tsl';
import {
    CAGE, PULSAR, SEA, TOWER, cnBall, cnBeam, cnCage, cnUpright,
} from './cosmic-noir-tsl.js';
import { ROCK_BEDS, ROCK_BOX } from './cosmic-noir-rock.js';

/** Heights from the lamp (the field's own frame: the lamp at the origin, y up). */
const Y_FOOT = SEA.level + TOWER.footLift - PULSAR.height;
const Y_SEA = SEA.level - PULSAR.height;
const Y_FLOOR = -TOWER.galleryDrop;
/** The galaxy's light on the lighthouse and the rock: their key light, low and from behind. */
const GALAXY_KEY = 0.36;
/** What the lantern and the gallery let fall on the rock under them (a share of the lamp's own light). */
const FALL_LIGHT = 0.28;
/** How white the water running off the rock is. */
const ROCK_FOAM = 1.16;
/** The rock's normal is read no finer than this (about a cell of its volume), then roughened by this much. */
const ROCK_SOFT = 0.046;
const ROCK_BUMP = 0.32;

/** The plinth the tower stands on: dressed stone, two courses. */
const PLINTH = Object.freeze({ radius: TOWER.footRadius + 0.3, height: 0.5 });

/** The bounds the field is walked inside (the same frame). */
export const TOWER_BOUNDS = Object.freeze({
    radius: TOWER.galleryRadius + 0.2,
    y0: Y_FOOT - 0.6,
    y1: Y_FOOT + PLINTH.height,
    rock: Object.freeze([0.9, Y_SEA + 0.2, 0.2]),
    rockRadius: 5.6,
});

/** The rock's volume: its middle, its size, and how short the walk steps on what it reads (it is carved: not a true distance). */
const BOX_MID = ROCK_BOX.min.map((lo, k) => (lo + ROCK_BOX.max[k]) * 0.5);
const BOX_SIZE = ROCK_BOX.min.map((lo, k) => ROCK_BOX.max[k] - lo);
const ROCK_RELAX = 0.72;

/**
 * The rock's distance at a point `q` in the lamp's frame: its baked volume inside its box, and
 * the way to the box outside it. Inline (it reads a texture).
 */
export function cnRockDist(u, q) {
    const local = q.sub(vec3(BOX_MID[0], BOX_MID[1], BOX_MID[2]));
    const half = vec3(BOX_SIZE[0] * 0.5, BOX_SIZE[1] * 0.5, BOX_SIZE[2] * 0.5);
    const outside = length(max(abs(local).sub(half), 0.0));
    const at = clamp(local.div(vec3(BOX_SIZE[0], BOX_SIZE[1], BOX_SIZE[2])).add(0.5), 0.004, 0.996);
    return u.rock(at).mul(ROCK_RELAX).add(outside);
}

/** Stepped plinth. Kept in the field so the rock and the wash can mask it. */
export const cnTowerField = /* @__PURE__ */ Fn(([q]) => {
    const rho = length(q.xz).toVar();
    const { y } = q;
    const course1 = max(rho.sub(PLINTH.radius), abs(y.sub(Y_FOOT - 0.05)).sub(PLINTH.height * 0.5));
    const course2 = max(
        rho.sub(PLINTH.radius - 0.16),
        abs(y.sub(Y_FOOT + PLINTH.height * 0.5 + 0.05)).sub(PLINTH.height * 0.3),
    );
    return min(course1, course2);
}).setLayout({
    name: 'cn_towerField',
    type: 'float',
    inputs: [{ name: 'q', type: 'vec3' }],
});

/**
 * Walk the view ray to the skerry and the station's stone foot. Call inside a Fn.
 * @returns {{ t: object, cover: object, light: object }}  vars: the distance to it (−1: none), how
 *   much of the pixel it covers, and its light
 */
export function cnLighthouse(u, o, ray, { steps = 64, detail = true } = {}) {
    const hitT = float(-1.0).toVar();
    const cover = float(0.0).toVar();
    const light = float(0.0).toVar();

    const rel = o.sub(u.pulsar).toVar();
    const B = TOWER_BOUNDS;
    const body = cnUpright(rel, ray, float(B.radius), float(B.y0), float(B.y1)).toVar();
    const lump = cnBall(rel.sub(vec3(B.rock[0], B.rock[1], B.rock[2])), ray, float(B.rockRadius)).toVar();
    const tFrom = min(
        body.z.greaterThan(0.5).select(body.x, 1e6),
        lump.z.greaterThan(0.5).select(lump.x, 1e6),
    ).toVar();
    const tTo = max(
        body.z.greaterThan(0.5).select(body.y, -1.0),
        lump.z.greaterThan(0.5).select(lump.y, -1.0),
    ).toVar();

    If(tTo.greaterThan(max(tFrom, 0.0)), () => {
        const t = max(tFrom, 0.0).toVar();
        const found = float(0.0).toVar();
        // The nearest the ray came, in pixels, and where: the soft edge of a miss.
        const nearest = float(1e3).toVar();
        const tNearest = t.toVar();
        Loop(steps, () => {
            const at = rel.add(ray.mul(t)).toVar();
            const f = min(cnTowerField(at), cnRockDist(u, at)).toVar();
            const px = f.div(t.mul(u.pixelAngle));
            If(px.lessThan(nearest), () => {
                nearest.assign(px);
                tNearest.assign(t);
            });
            If(f.lessThan(t.mul(u.pixelAngle).mul(0.5)), () => {
                found.assign(1.0);
                Break();
            });
            t.addAssign(f.mul(0.94));
            If(t.greaterThan(tTo), () => {
                Break();
            });
        });
        const tAt = found.greaterThan(0.5).select(t, tNearest).toVar();
        cover.assign(found.greaterThan(0.5).select(1.0, clamp(float(1.3).sub(nearest), 0.0, 1.0)));

        If(cover.greaterThan(0.02), () => {
            hitT.assign(tAt);
            const q = rel.add(ray.mul(tAt)).toVar();
            const isRock = cnRockDist(u, q).lessThan(cnTowerField(q)).toVar();
            // The normal, from four reads round the point: of the rock's volume (no finer than
            // its cells: a mirror shows a volume's every cell) or of the tower's field.
            const k1 = vec3(1.0, -1.0, -1.0);
            const k2 = vec3(-1.0, -1.0, 1.0);
            const k3 = vec3(-1.0, 1.0, -1.0);
            const k4 = vec3(1.0, 1.0, 1.0);
            const n = vec3(0.0, 1.0, 0.0).toVar();
            const rho = length(q.xz).toVar();
            const bearing = atan(q.z, q.x).toVar();
            const grain = vec4(0.5, 0.5, 0.5, 0.5).toVar();
            If(isRock, () => {
                const eps = max(tAt.mul(u.pixelAngle).mul(0.75), ROCK_SOFT).toVar();
                n.assign(normalize(
                    k1.mul(cnRockDist(u, q.add(k1.mul(eps))))
                        .add(k2.mul(cnRockDist(u, q.add(k2.mul(eps)))))
                        .add(k3.mul(cnRockDist(u, q.add(k3.mul(eps)))))
                        .add(k4.mul(cnRockDist(u, q.add(k4.mul(eps)))))
                        .add(vec3(1e-6, 2e-6, 0.0)),
                ));
                if (detail) {
                    // Its grain, read in the stone's own space, and the roughness finer than a cell.
                    grain.assign(u.smoke(q.mul(vec3(0.21, 0.42, 0.21))));
                    const fine = u.smoke(q.mul(0.83).add(vec3(0.37, 0.11, 0.59)));
                    const bump = vec3(grain.g.sub(fine.r), fine.g.sub(0.25).mul(0.5), fine.b.sub(grain.r));
                    n.assign(normalize(n.add(bump.mul(ROCK_BUMP))));
                // The wet ledges catch a broken rim against the wash.
                }
            }).Else(() => {
                const eps = max(tAt.mul(u.pixelAngle).mul(0.75), 0.0025).toVar();
                n.assign(normalize(
                    k1.mul(cnTowerField(q.add(k1.mul(eps))))
                        .add(k2.mul(cnTowerField(q.add(k2.mul(eps)))))
                        .add(k3.mul(cnTowerField(q.add(k3.mul(eps)))))
                        .add(k4.mul(cnTowerField(q.add(k4.mul(eps)))))
                        .add(vec3(1e-6, 2e-6, 0.0)),
                ));
                if (detail) grain.assign(u.smoke(vec3(bearing.mul(0.9), q.y.mul(0.11), rho.mul(0.3))));
            });

            // ── What it is made of ──
            const tone = float(0.07).toVar(); // iron, in shadow most of its life
            // How wet it is: the rock is washed as high as the last wave ran up it.
            const washed = float(1.0).sub(smoothstep(0.3, u.seaRoll.w.mul(2.4).add(1.5), q.y.sub(Y_SEA))).toVar();
            const gloss = float(0.12).toVar();
            If(isRock, () => {
                // Bedded stone, each bed its own grey, streaked; dark where it is wet.
                const bed = q.y.add(q.x.mul(ROCK_BEDS.dip[0])).add(q.z.mul(ROCK_BEDS.dip[1]))
                    .add(grain.r.sub(0.5).mul(0.5)).div(ROCK_BEDS.thick);
                const bedTone = sin(bed.mul(3.7)).mul(sin(bed.mul(1.3).add(1.0))).mul(0.22).add(0.9);
                tone.assign(float(0.21).mul(grain.r.mul(0.6).add(grain.g.mul(0.5)).add(0.4)).mul(bedTone)
                    .mul(mix(1.0, 0.5, washed)));
                gloss.assign(mix(0.18, 0.7, washed));
            }).Else(() => {
                const joint = fract(bearing.mul(3.82).add(step(Y_FOOT + 0.2, q.y).mul(0.5)));
                tone.assign(grain.r.mul(0.17).add(0.21).mul(smoothstep(0.0, 0.08, joint).mul(0.62).add(0.38)));
                gloss.assign(0.3);
            });

            // ── The lamp's light on it ──
            const r = max(length(q), 0.05).toVar();
            const d = q.div(r).toVar(); // from the lamp to here
            const l = d.negate();
            // Inside the lantern nothing stands between the lamp and a face; outside, the slats,
            // the roof and the gallery do.
            const outside = smoothstep(CAGE.radius - 0.03, CAGE.radius + 0.08, rho)
                .add(smoothstep(CAGE.halfHeight - 0.02, CAGE.halfHeight + 0.1, abs(q.y)));
            const gate = mix(1.0, cnCage(d, u.spin, u.spinE1, u.spinE2, u.cageTurn, u.cageFill, float(0.05)), clamp(outside, 0.0, 1.0));
            const lamp = u.coreGain.add(cnBeam(d, u.beam).mul(u.beamGain).mul(0.5))
                .mul(gate).div(r.mul(r).add(0.3)).mul(1.15);
            const facing = dot(n, l);
            const direct = lamp.mul(clamp(facing.mul(0.85).add(0.15), 0.0, 1.0));

            // ── An echo catches the wet rock as it passes ──
            const flash = float(0.0).toVar();
            Loop({
                start: int(0), end: u.echoCount, type: 'int', condition: '<', name: 'e',
            }, ({ e }) => {
                const a = u.echoes.element(e);
                const x = r.sub(a.x).div(a.y.mul(2.6));
                flash.addAssign(a.z.mul(exp(x.mul(x).negate())));
            });
            const flashed = flash.mul(clamp(facing.mul(0.6).add(0.4), 0.0, 1.0)).mul(0.6);

            // ── The galaxy rims it, the sky and the lit smoke below fill it faintly ──
            const lg = u.galaxyDir;
            const toG = dot(n, lg);
            const edgeOn = float(1.0).sub(clamp(dot(n, ray.negate()), 0.0, 1.0));
            const rim = u.galaxy.mul(clamp(toG.mul(0.8).add(0.2), 0.0, 1.0).mul(GALAXY_KEY)
                .add(pow(edgeOn, 3.0).mul(clamp(toG.add(0.4), 0.0, 1.0)).mul(GALAXY_KEY * 0.5)));
            // What the gallery's grating lets fall lights the head of the shaft; the lit smoke below
            // lifts what looks down at it.
            const spill = u.coreGain.mul(0.05).mul(exp(max(float(Y_FLOOR).sub(q.y), 0.0).mul(-0.55)))
                .mul(float(1.0).sub(smoothstep(Y_FLOOR - 0.3, Y_FLOOR + 0.2, q.y)));
            const fill = u.ambient.mul(n.y.mul(0.35).add(0.65))
                .add(spill)
                .add(u.coreGain.mul(0.004).mul(clamp(float(0.55).sub(n.y.mul(0.45)), 0.0, 1.0)));
            // What the lantern and the gallery let fall lies on whatever looks up at them: the
            // rock's ledges, the plinth's top.
            const below = float(1.0).sub(smoothstep(Y_FLOOR - 1.6, Y_FLOOR - 0.2, q.y));
            const fallen = u.coreGain.mul(FALL_LIGHT).div(r.mul(r).mul(0.035).add(1.0))
                .mul(clamp(facing.mul(0.75).add(0.25), 0.0, 1.0)).mul(below);
            // Wet stone and paint mirror: the lamp as a glint, the sky along every edge.
            const back = reflect(ray, n);
            const shine = pow(clamp(dot(back, l), 0.0, 1.0), 14.0).mul(u.coreGain.mul(FALL_LIGHT * 3.0))
                .div(r.mul(r).mul(0.035).add(1.0)).mul(below)
                .add(pow(edgeOn, 4.0).mul(u.skyGlow).mul(1.6))
                .add(pow(clamp(dot(back, lg), 0.0, 1.0), 9.0).mul(u.galaxy).mul(0.1))
                .mul(gloss);

            const shade = direct.add(flashed).add(rim).add(fill).add(fallen)
                .mul(tone)
                .add(shine)
                .toVar();

            // ── White water on the rock: what the last wave left, running off it ──
            If(isRock, () => {
                const lift = q.y.sub(Y_SEA).add(grain.g.sub(0.5).mul(1.26));
                const ran = u.seaRoll.w.mul(0.82).add(0.48).toVar();
                const band = float(1.0).sub(smoothstep(ran.mul(0.25), ran, lift));
                // (It drains in threads, drawn out down the stone.)
                const runs = detail
                    ? smoothstep(0.4, 0.74, u.smoke(vec3(
                        q.x.mul(0.9),
                        q.y.mul(0.24).add(u.seaDrift.x.mul(4.0)),
                        q.z.mul(0.9),
                    )).g.add(grain.b.mul(0.3)))
                    : float(0.55);
                const white = band.mul(mix(runs, float(1.0), min(u.seaRoll.w.mul(0.28), 0.51)))
                    .mul(n.y.mul(0.3).add(0.7));
                const foam = direct.add(flashed).add(rim).add(fill).add(fallen)
                    .add(u.skyGlow.mul(0.5))
                    .mul(ROCK_FOAM);
                shade.assign(mix(shade, foam, clamp(white, 0.0, 1.0).mul(0.72)));
            });

            light.assign(shade.mul(u.breath));
        });
    });
    return { t: hitT, cover, light };
}
