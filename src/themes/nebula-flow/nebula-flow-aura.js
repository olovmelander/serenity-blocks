/**
 * Star Cradle (Nebula Flow) — the aura: the shapes the big moments throw round a star.
 *
 * A clear's answer is a front of light (a ring from the cluster) and blades out of the card; the
 * bigger moments each get a SHAPE of their own here, so no two read as "another ring":
 *
 *   lobes     four lines: the great star blows an hourglass of glowing gas along its axis, two
 *             limb-bright lobes pinched at the star with a thin skirt across the waist, torn into
 *             filaments, opening over a couple of seconds and thinning out
 *   pinwheel  a T-spin: a pinwheel of hot dust unwinds from the star its piece kindled, one arm
 *             (two when the twist clears lines) wound as an Archimedean spiral, beaded with knots
 *             of dust, turning as it grows
 *   shells    back-to-back: nested shells of dust round the star of the moment, rounded squares,
 *             one more for every back-to-back in a row, the newest innermost, creeping outward
 *   nova      the nursery's own: a far star in the cavity swells to a blaze with long spikes and
 *             fades over most of a minute
 *   corona    a perfect clear lights a second star surrounded by a shell of expanding petals
 *
 * One instanced quad per slot, sized by its kind and age and zero-sized while dead, so the sheet
 * costs nothing at rest. Every slot is closed-form state against the clock (rows written once, at
 * the event), so a seek redraws any moment.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    atan,
    attribute,
    clamp,
    cos,
    exp,
    float,
    fract,
    int,
    length,
    max,
    mix,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    texture,
    uniformArray,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

import { TAU } from './nebula-flow-core.js';
import {
    nfClip, nfGauss, nfLightMaterial, nfPart, nfQuadGeometry,
} from './nebula-flow-tsl.js';
import { spikes } from './nebula-flow-stars.js';

export const AURA_SLOTS = 6;
/** vec4 rows per slot: (x, y, born, kind) + (r, g, b, power) + (size, angle, a, b). */
export const AURA_ROWS = 3;

export const AURA_LOBES = 1;
export const AURA_PINWHEEL = 2;
export const AURA_SHELLS = 3;
export const AURA_NOVA = 4;
export const AURA_CORONA = 5;

/** Seconds each kind lives (index = kind). */
export const AURA_LIFE = Object.freeze([0, 13, 8, 11, 48, 10]);

/** The most nested shells a back-to-back streak shows. */
export const SHELLS_MAX = 5;

/** A kind's life (twin of the shader's select chain). */
export const auraLife = (kind) => AURA_LIFE[Math.max(0, Math.min(AURA_LIFE.length - 1, Math.round(kind)))] || 0;

const easeOut = (k) => float(1).sub(pow(float(1).sub(clamp(k, 0, 1)), 3.0));

/**
 * @param {object} u the world's uniforms
 * @param {THREE.Texture} noiseTex the nursery's baked noise (tatters and beads)
 */
export function createAura(u, noiseTex) {
    const table = Array.from({ length: AURA_SLOTS * AURA_ROWS }, () => new THREE.Vector4(0, -10, -1e5, 0));
    const rows = uniformArray(table, 'vec4');
    const slot = new Float32Array(AURA_SLOTS);
    for (let i = 0; i < AURA_SLOTS; i += 1) slot[i] = i;
    const geometry = nfQuadGeometry(AURA_SLOTS, { aSlot: { array: slot, size: 1 } });
    const material = nfLightMaterial();
    const base = int(attribute('aSlot', 'float').add(0.5)).mul(AURA_ROWS);

    /** The slot's numbers, pinned at the root of whichever stage reads them. */
    const read = () => {
        const A = rows.element(base);
        const C = rows.element(base.add(1));
        const E = rows.element(base.add(2));
        const kind = A.w.toVar();
        const age = u.time.sub(A.z).toVar();
        const is = (k) => kind.greaterThan(k - 0.5).and(kind.lessThan(k + 0.5));
        const corona = is(AURA_CORONA).select(AURA_LIFE[AURA_CORONA], 0);
        const nova = is(AURA_NOVA).select(AURA_LIFE[AURA_NOVA], corona);
        const shells = is(AURA_SHELLS).select(AURA_LIFE[AURA_SHELLS], nova);
        const wheel = is(AURA_PINWHEEL).select(AURA_LIFE[AURA_PINWHEEL], shells);
        const life = is(AURA_LOBES).select(AURA_LIFE[AURA_LOBES], wheel);
        const live = age.greaterThan(0).and(age.lessThan(life)).and(C.w.greaterThan(0.001)).select(1, 0)
            .toVar();
        return {
            A, C, E, kind, age, life, live, is,
        };
    };

    material.vertexNode = Fn(() => {
        const {
            A, E, live, is,
        } = read();
        // a far star stands at the far stars' parallax; the rest at the dust's (the nursery pass
        // shows the dust at its place − cam)
        const depth = is(AURA_NOVA).select(0.35, 1.0);
        const centre = A.xy.sub(u.cam.mul(depth));
        return nfClip(u, centre.add(positionGeometry.xy.mul(E.x.mul(live))));
    })();
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = Fn(() => {
        const {
            C, E, age, life, live, is,
        } = read();
        const q = positionGeometry.xy.toVar();
        const angle = E.y.toVar();
        const power = C.w.mul(live).toVar();
        const tint = C.rgb.toVar();
        const seed = E.w.toVar();
        const rgb = vec3(0).toVar();
        // the quad's own edge: everything is windowed to nothing before it
        const r = length(q).toVar();
        const edge = float(1).sub(smoothstep(0.86, 1.0, r)).toVar();
        const fadeOut = float(1).sub(smoothstep(life.mul(0.45), life, age)).toVar();
        const ca = cos(angle);
        const sa = sin(angle);
        // the slot's own frame: along its axis and across it
        const along = q.x.mul(ca).add(q.y.mul(sa)).toVar();
        const across = q.y.mul(ca).sub(q.x.mul(sa)).toVar();

        If(is(AURA_LOBES), () => {
            // The jet sweeps out two fans of gas. Read turbulence along each
            // ray and through the shell so the hot filaments billow outwards.
            const grow = easeOut(age.div(2.18)).mul(0.85).add(0.08);
            const axial = abs(along).div(grow).toVar();
            const theta = atan(across, abs(along).add(1e-4));
            const skinUV = vec2(theta.mul(1.05).add(seed), axial.sub(age.mul(0.083)));
            const tear = texture(noiseTex, skinUV).level(1).toVar();
            const plume = texture(noiseTex, vec2(theta.mul(2.4), axial.mul(0.72))
                .add(tear.rb.mul(0.39)).sub(vec2(0, age.mul(0.047)))).level(0).toVar();
            const width = axial.mul(0.68).add(0.014).mul(smoothstep(1.14, 0.62, axial).mul(0.78).add(0.22));
            const hollow = abs(across).div(width.mul(grow)).add(tear.b.sub(0.5).mul(0.55)).toVar();
            const beyond = smoothstep(1.04, 0.68, axial.add(tear.r.sub(0.5).mul(0.35)));
            const rim = nfGauss(hollow.sub(0.84).div(0.16)).mul(plume.a.mul(1.32).add(0.07));
            const fill = smoothstep(1.22, 0.28, hollow).mul(tear.r.mul(tear.r).mul(1.6).add(0.13));
            const threads = plume.a.mul(plume.a).mul(plume.a).mul(1.66).add(0.36);
            const stream = rim.add(fill).mul(threads).mul(beyond).mul(smoothstep(0.01, 0.26, axial));
            const tip = nfGauss(axial.sub(0.79).add(tear.r.sub(0.5).mul(0.41)).div(0.061))
                .mul(smoothstep(0.94, 0.39, hollow)).mul(plume.a);
            const hot = mix(vec3(1, 0.058, 0.125), tint, smoothstep(0.26, 0.75, plume.b));
            const skirt = nfGauss(along.div(0.014)).mul(nfGauss(across.div(grow.mul(0.42))));
            rgb.assign(hot.mul(stream).add(vec3(1, 0.68, 0.24).mul(tip))
                .add(vec3(0.42, 0.85, 1).mul(skirt)).mul(fadeOut)
                .mul(smoothstep(0, 0.36, age)));
        });

        If(is(AURA_CORONA), () => {
            const grow = easeOut(age.div(3.1)).mul(0.88).add(0.08);
            const radius = r.div(grow).toVar();
            const theta = atan(q.y, q.x).add(angle).sub(age.mul(0.18).mul(u.motion));
            const uv = vec2(theta.mul(4 / TAU), radius.mul(0.96).sub(age.mul(0.052)));
            const billow = texture(noiseTex, uv.add(seed)).level(1).toVar();
            const threads = texture(noiseTex, uv.mul(vec2(3, 1.2)).add(billow.rb.mul(0.28))).level(0).a;
            const petals = cos(theta.mul(6).add(radius.mul(3.4))).mul(0.5).add(0.5);
            const outline = radius.sub(petals.mul(0.34)).add(billow.r.sub(0.5).mul(0.21));
            const arc = nfGauss(outline.sub(0.54).div(0.062)).mul(0.86);
            const fog = smoothstep(0.67, 0.21, outline).mul(threads.mul(threads).mul(1.5).add(0.08));
            const folds = arc.add(fog).mul(billow.a.mul(1.43).add(0.12));
            const colour = mix(vec3(1, 0.08, 0.39), mix(tint, vec3(0.04, 0.65, 1), 0.76), petals);
            const { core, halo, rays } = spikes(q.mul(1.35), float(630.0));
            const beacon = core.mul(7).add(rays.mul(2.3)).add(halo.mul(4));
            rgb.assign(colour.mul(folds).add(vec3(1, 0.86, 0.68).mul(beacon))
                .mul(fadeOut).mul(smoothstep(0, 0.38, age)));
        });

        If(is(AURA_PINWHEEL), () => {
            // An Archimedean spiral of dust: one arm (two for a twist that clears lines), its turns
            // a pitch apart, measured as a line of one width round the nearest turn; it turns as it
            // grows, unwinds out to where its dust has reached, and is beaded with knots.
            const arms = E.z.max(1);
            const pitch = float(0.3);
            const spin = age.mul(1.65).mul(u.motion).add(seed.mul(TAU));
            const phi = atan(q.y, q.x);
            const wind = r.div(pitch).sub(phi.add(spin).div(TAU).mul(arms)).toVar();
            const off = fract(wind.add(0.5)).sub(0.5).mul(pitch);
            const reach = easeOut(age.div(3.2)).mul(0.88).add(0.05);
            const line = nfGauss(off.div(r.mul(0.06).add(0.012)));
            // dust in clumps along the arm, and a faint haze of it either side
            const bead = texture(noiseTex, vec2(r.mul(1.7).add(seed), phi.div(TAU).mul(6.0))).level(0).g;
            const haze = nfGauss(off.div(r.mul(0.16).add(0.03))).mul(0.12);
            const dust = line.mul(bead.mul(bead).mul(2.2).add(0.12)).add(haze)
                .mul(smoothstep(reach, reach.mul(0.7), r)).mul(smoothstep(0.02, 0.09, r))
                .mul(float(1).sub(r.mul(0.6)));
            const hub = nfGauss(r.div(0.045)).mul(1.4);
            const hot = mix(tint, vec3(1.0, 0.37, 0.1), 0.28);
            const edgeLight = nfGauss(off.sub(0.061).div(0.013)).mul(smoothstep(reach, 0, r))
                .mul(smoothstep(0.03, 0.2, r)).mul(bead.mul(1.53));
            rgb.assign(hot.mul(dust).add(vec3(0.38, 0.68, 1).mul(edgeLight))
                .add(mix(tint, vec3(1), 0.6).mul(hub)).mul(fadeOut)
                .mul(smoothstep(0.0, 0.2, age)));
        });
        If(is(AURA_SHELLS), () => {
            // Nested shells of dust round the star: rounded squares (|x|³ + |y|³ = R³) turned with
            // the slot, the newest innermost, each creeping outward; brighter where the axis runs
            // through them, torn by the noise.
            const ax = abs(along);
            const ay = abs(across);
            const rho = pow(ax.mul(ax).mul(ax).add(ay.mul(ay).mul(ay)), 1.0 / 3.0).toVar();
            const count = clamp(E.z, 1, 5);
            const tear = texture(noiseTex, vec2(atan(across, along).div(TAU).mul(4.0), rho.mul(1.6)).add(seed.mul(5.3)))
                .level(1).r;
            const lit = ax.div(max(rho, 1e-3)).mul(0.55).add(0.45);
            const shells = float(0).toVar();
            for (let i = 0; i < 5; i += 1) {
                const R = float(0.13 + i * 0.13).add(age.mul(0.04)).add(easeOut(age.div(1.2)).mul(0.04));
                const w = 0.018 + i * 0.006;
                const ring = nfGauss(rho.add(tear.sub(0.5).mul(0.048)).sub(R).div(w))
                    .mul(1 - i * 0.11).mul(smoothstep(i * 0.12, i * 0.12 + 0.16, age));
                shells.addAssign(ring.mul(count.greaterThan(i + 0.5).select(1, 0)));
            }
            const dust = shells.mul(tear.mul(1.5).add(0.15)).mul(lit).mul(edge);
            const hub = nfGauss(r.div(0.04)).mul(1.1);
            // the shells are cooler dust than the star's own light: deep red-brown
            const warm = mix(mix(tint, vec3(1.0, 0.3, 0.13), 0.65), vec3(1, 0.82, 0.24), tear);
            rgb.assign(warm.mul(dust).add(mix(tint, vec3(1), 0.6).mul(hub))
                .mul(fadeOut).mul(smoothstep(0.0, 0.35, age)));
        });
        If(is(AURA_NOVA), () => {
            // A far star swells over a couple of seconds to a blaze with the telescope's spikes,
            // then fades over most of a minute (its spikes shorten as it fades).
            const swell = smoothstep(0.0, 2.2, age).mul(exp(age.sub(2.2).max(0).div(11.0).negate()));
            const reachK = swell.mul(0.7).add(0.3);
            const { core, halo, rays } = spikes(q.div(reachK), float(320.0));
            const white = core.mul(1.8).add(halo.mul(1.2)).add(rays.mul(1.3));
            // An uneven blue shock runs ahead of the hot ejecta. The remnant
            // disperses long before the star drops back into the field.
            const shellR = easeOut(age.div(8.4)).mul(0.89).add(0.04);
            const dust = texture(noiseTex, q.mul(0.85).add(seed).sub(age.mul(0.012))).level(1).toVar();
            const offset = r.add(dust.b.sub(0.5).mul(0.17)).sub(shellR);
            const arc = nfGauss(offset.div(0.031)).mul(dust.a.mul(dust.a).mul(1.55));
            const ash = nfGauss(offset.add(0.112).div(0.084)).mul(dust.r.mul(0.47));
            const remnant = vec3(0.13, 0.62, 1).mul(arc).add(vec3(1, 0.21, 0.14).mul(ash));
            rgb.assign(mix(tint, vec3(1), core.mul(0.6)).mul(white).mul(3.0)
                .add(remnant.mul(smoothstep(9.2, 2.0, age)))
                .mul(swell));
        });
        return vec4(rgb.mul(power).mul(edge).mul(u.iris).mul(float(1).sub(u.hush.mul(0.6))), 0);
    })();

    const part = nfPart('aura', geometry, material, 13);

    /**
     * Light a slot: a dead one, else the one with least life left. `size` is the quad's half-side
     * (nursery units), `angle` its axis, `a` and `b` the kind's own numbers.
     */
    part.fire = (time, kind, {
        x, y, rgb = [1, 1, 1], power = 1, size = 0.4, angle = 0, a = 1, b = 0,
    }) => {
        let best = 0;
        let least = Infinity;
        for (let k = 0; k < AURA_SLOTS; k += 1) {
            const A = table[k * AURA_ROWS];
            const left = A.z + auraLife(A.w) - time;
            const score = !(table[k * AURA_ROWS + 1].w > 0) || left <= 0 ? -Infinity : left;
            if (score < least) {
                least = score;
                best = k;
            }
        }
        table[best * AURA_ROWS].set(x, y, time, kind);
        table[best * AURA_ROWS + 1].set(rgb[0], rgb[1], rgb[2], power);
        table[best * AURA_ROWS + 2].set(size, angle, a, b);
        return best;
    };
    /** The slots alive at `time` (diagnostics and tests): [{ kind, born, x, y, a }]. */
    part.live = (time) => {
        const out = [];
        for (let k = 0; k < AURA_SLOTS; k += 1) {
            const A = table[k * AURA_ROWS];
            const age = time - A.z;
            if (table[k * AURA_ROWS + 1].w > 0 && age >= 0 && age < auraLife(A.w)) {
                out.push({
                    kind: A.w, born: A.z, x: A.x, y: A.y, a: table[k * AURA_ROWS + 2].z,
                });
            }
        }
        return out;
    };
    part.reset = () => {
        for (let k = 0; k < AURA_SLOTS; k += 1) {
            table[k * AURA_ROWS].set(0, -10, -1e5, 0);
            table[k * AURA_ROWS + 1].set(0, 0, 0, 0);
            table[k * AURA_ROWS + 2].set(0, 0, 0, 0);
        }
    };
    part.table = table;
    return part;
}
