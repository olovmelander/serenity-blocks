/**
 * The light outside the stone, drawn into the same HDR target as the temple.
 * The march leaves the core's visibility in destination alpha. This draw uses
 * it once and restores opaque alpha. Both draws keep the same depth mask on
 * split frames, so an old field never picks up a second dose of light.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, abs, atan, clamp, cos, dot, exp, float, int, length, max, min, mix,
    normalize, positionGeometry, select, sin, smoothstep, varying, vec3, vec4,
} from 'three/tsl';
import {
    CHIME, HARMONIC_ROWS, ksLensFold, ksMax3, moodColour,
} from './kaleidosonic-tsl.js';

const sq = (x) => x.mul(x);
const silk = (distance, width) => exp(abs(distance).div(width).negate());

/** One radius is the uncut core radius. The bright cuts end at 2.25.
 * Keep shape independent of pitch (pitch climbs on consecutive clears). */
function chord(u, r, angle, pixel, glass) {
    const ink = vec3(0).toVar();
    Loop({
        start: int(0), end: int(u.counts.y), type: 'int', condition: '<', name: 'ha',
    }, ({ ha }) => {
        const h = u.harmonics.element(ha.mul(HARMONIC_ROWS)).toVar();
        const dye = u.harmonics.element(ha.mul(HARMONIC_ROWS).add(1)).toVar();
        const age = h.y;
        const id = dye.w;
        const open = float(1).sub(exp(age.mul(-1.9))).toVar();
        const phase = angle.add(age.mul(0.35).mul(u.drift.z)).toVar();
        const span = open.mul(8.7).add(2.4).toVar();
        const w = pixel.mul(0.89).add(0.035).toVar();
        const stroke = float(0).toVar();
        const sparks = float(0).toVar();
        const tint = dye.xyz.toVar();

        If(id.equal(1), () => {
            // A struck bell, with a second, much finer inner lip.
            const d = r.sub(span).toVar();
            stroke.assign(silk(d, w).add(silk(d.add(0.57), w).mul(0.34)));
            sparks.assign(silk(d, w.mul(2)).mul(smoothstep(0.86, 1, cos(phase.mul(9)))));
        }).ElseIf(id.equal(2), () => {
            // Two almond-shaped orbits passing through one another.
            const axes = cos(phase.mul(2)).mul(span.mul(0.37)).toVar();
            const d = abs(r.sub(span.mul(0.92))).sub(abs(axes));
            stroke.assign(silk(d, w.mul(1.25)));
            sparks.assign(silk(d, 0.4).mul(smoothstep(0.82, 1.0, cos(phase.mul(8)))));
        }).ElseIf(id.equal(3), () => {
            // A trefoil with a folded inner edge.
            const leaf = cos(phase.mul(3)).toVar();
            const d = r.sub(span.mul(leaf.mul(0.46).add(0.94))).toVar();
            stroke.assign(silk(d, w.mul(1.8)).add(silk(d.add(1.2), w).mul(0.6)));
            sparks.assign(silk(d, 0.46).mul(smoothstep(0.77, 1, leaf)));
        }).ElseIf(id.equal(4), () => {
            // Successive square gates rush past on a dive.
            const axis = max(abs(cos(phase)), abs(sin(phase))).toVar();
            const d = r.mul(axis).sub(span.mul(1.28)).toVar();
            const arch = min(abs(d), abs(d.add(2.2))).toVar();
            stroke.assign(silk(arch, w).add(silk(arch, 0.58).mul(0.31)));
            sparks.assign(silk(arch, 0.4).mul(float(1).sub(smoothstep(0.705, 0.82, axis))).mul(2));
        })
            .ElseIf(id.equal(CHIME.cascade), () => {
                // A succession of scalloped fronts, flowing over one another.
                const d = r.sub(span).sub(cos(phase.mul(5)).mul(1.55)).toVar();
                const ripples = cos(d.mul(3.35).add(age.mul(-3.2))).toVar();
                stroke.assign(silk(d, 2.9).mul(smoothstep(0.72, 1, ripples)).mul(1.45));
                sparks.assign(silk(d, w).mul(0.8));
            })
            .ElseIf(id.equal(CHIME.level), () => {
                // Seven long flutes of the incoming colour.
                const reed = cos(phase.mul(7)).toVar();
                const d = r.sub(span.mul(0.58)).sub(reed.mul(1.5)).toVar();
                stroke.assign(silk(d, w.mul(1.7)));
                sparks.assign(smoothstep(0.86, 1, reed).mul(silk(d.sub(open.mul(4)), 2.8)).mul(1.65));
            })
            .ElseIf(id.equal(CHIME.perfect).or(id.equal(CHIME.crown)), () => {
                // A cut sun for the full clear. A delayed crown settles onto the
                // existing clear with tall golden points and a smaller circlet.
                const late = id.equal(CHIME.crown);
                const teeth = cos(phase.mul(id)).mul(0.5).add(0.5).toVar();
                const rise = select(late, sq(teeth).mul(0.57).add(0.75), teeth.mul(0.73).add(0.69));
                const d = r.sub(span.mul(rise)).toVar();
                const inner = r.sub(span.mul(0.72)).add(teeth.mul(1.75));
                stroke.assign(silk(d, w.mul(2.8)).add(silk(inner, w.mul(1.5))).add(silk(d, 1.1).mul(0.32)));
                sparks.assign(smoothstep(0.95, 1, teeth).mul(silk(d, 0.82)).mul(1.42));
                tint.assign(mix(dye.xyz, vec3(1.5, 0.8, 0.21), select(late, 0.93, 0.58)));
            })
            .ElseIf(id.equal(CHIME.answer), () => {
                // Back-to-back answers from outside the four-sided gate.
                const d = abs(r.sub(float(15).sub(open.mul(7)))).sub(0.55);
                stroke.assign(silk(d, w.mul(1.25)).mul(smoothstep(-0.25, 0.0, sin(phase.mul(4)))));
                sparks.assign(silk(d, 0.37).mul(smoothstep(0.82, 1, sin(phase.mul(4)))));
            })
            .Else(() => {
                // A spin winds one tight scroll, a clearing twist opens three.
                // A broken chain runs back down six curving paths into the stone.
                const release = id.equal(CHIME.release);
                const spin = id.equal(CHIME.spin);
                const arms = select(spin, span.mul(0.71), span.mul(1.22));
                const reach = select(release, float(16).sub(open.mul(13.5)), arms).toVar();
                const swirl = angle.mul(abs(id)).add(r.mul(select(spin, 1.65, 0.9)))
                    .sub(age.mul(4.2).mul(u.drift.z)).toVar();
                const trail = silk(r.sub(reach), select(release, 2.1, 3.9)).toVar();
                stroke.assign(smoothstep(0.78, 1.0, cos(swirl)).mul(trail).mul(1.75));
                sparks.assign(smoothstep(0.62, 1.0, cos(swirl)).mul(silk(r.sub(reach), 0.55)).mul(1.75));
            });
        ink.addAssign(tint.mul(stroke).add(mix(glass, vec3(1.35, 1.1, 0.73), 0.6).mul(sparks)).mul(h.w));
    });
    return ink.div(ksMax3(ink).mul(0.65).add(0.71));
}

export function createCorona(geometry, u) {
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: false,
        fog: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstAlphaFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.ZeroFactor,
    });
    const ndc = varying(positionGeometry.xy);
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    material.fragmentNode = Fn(() => {
        const view = normalize(u.projInv.mul(vec4(ndc, 1, 1)).xyz).toVar();
        const ray = vec4(view, 0).toVar();
        If(u.lensS.x.greaterThan(0), () => {
            ray.assign(ksLensFold(view, u.lens, u.lensS));
        });
        const ro = u.camWorld.mul(vec4(0, 0, 0, 1)).xyz;
        const rd = u.camWorld.mul(vec4(ray.xyz, 0)).xyz.toVar();
        const toHeart = u.heart.xyz.sub(ro).toVar();
        const depth = dot(rd, toHeart).toVar();
        const off = rd.mul(depth).sub(toHeart).toVar();
        const sink = u.heartState.z;
        const radius = u.heart.w.mul(float(1).sub(sink.mul(0.46))).toVar();
        const r = length(off).div(radius).toVar();
        const light = vec3(0).toVar();
        If(r.lessThan(22).and(depth.greaterThan(0)), () => {
            const x = dot(off, u.camWorld[0].xyz);
            const y = dot(off, u.camWorld[1].xyz);
            const angle = atan(y, x.add(1e-7)).toVar();
            const pixel = clamp(u.pixelAngle.mul(depth).div(radius), 0.017, 0.52).toVar();
            const glass = moodColour(u, 'neonC', u.moodMix).toVar();
            const heart = moodColour(u, 'heart', u.moodMix);
            const gold = moodColour(u, 'neonA', u.moodMix);
            const dye = mix(heart, gold.mul(1.45), ray.w.mul(0.85)).toVar();
            const flame = mix(dye, vec3(1.65, 1.3, 1.14), 0.42).toVar();
            const clock = u.breath.mul(0.25).toVar();
            const phase = angle.mul(6).add(clock).toVar();
            const blade = cos(phase).mul(0.5).add(0.5).toVar();
            const flare = u.heartState.w;
            const crown = u.drift.y;
            // Each petal has a soft body, a fine illuminated rim and a
            // diffraction needle. Long and short petals take turns opening.
            const reach = u.air.y.mul(1.45).add(2.85).add(crown.mul(1.6)).toVar();
            const petal = sq(cos(phase)).mul(blade.mul(reach).add(1.45)).add(2.85).toVar();
            const d = r.sub(petal).toVar();
            const veil = exp(sq(r.div(petal)).mul(-1.78)).mul(0.4);
            const lip = silk(d, pixel.add(0.05)).mul(0.27);
            const beam = abs(sin(phase)).mul(r).toVar();
            const needle = silk(beam, pixel.mul(2.3).add(0.15)).mul(exp(r.mul(-0.21)))
                .mul(blade.mul(1.65).add(0.46));
            const setting = silk(r.sub(2.13), pixel.add(0.23)).mul(0.86);
            const breath = cos(r.mul(1.55).sub(u.pulse.mul(1.25))).mul(0.5).add(0.5).toVar();
            const waves = sq(breath).mul(exp(r.mul(-0.39))).mul(0.25);
            light.assign(dye.mul(veil.add(lip).add(waves)).add(flame.mul(needle.add(setting)))
                .mul(0.92).mul(u.heartState.x.add(flare.mul(0.32))));
            const drone = u.heartState.y;
            If(drone.greaterThan(0.015), () => {
                const gap = cos(angle.mul(3).add(clock)).toVar();
                const gap2 = cos(angle.mul(3).sub(clock)).toVar();
                const a = silk(r.sub(7.7), pixel.add(0.06)).mul(smoothstep(-0.5, -0.3, gap));
                const b = silk(r.sub(8.5), pixel.add(0.05)).mul(smoothstep(-0.25, 0.0, gap2));
                light.addAssign(glass.mul(a).add(flame.mul(b)).mul(drone));
            });
            If(crown.greaterThan(0.01), () => {
                const star = cos(angle.mul(12).sub(clock)).toVar();
                const rim = r.sub(10.3).sub(star.mul(1.9));
                const pearls = smoothstep(0.9, 1, star).mul(silk(r.sub(12.2), 0.37));
                light.addAssign(flame.mul(silk(rim, pixel.add(0.15)).mul(0.54).add(pearls.mul(1.7))).mul(crown));
            });
            If(u.counts.y.greaterThan(0), () => {
                light.addAssign(chord(u, r, angle, pixel, glass));
            });
            light.mulAssign(float(1).sub(smoothstep(17, 22, r)).mul(float(1).sub(sink.mul(0.82))));
        });
        return vec4(light.mul(u.exposure), 1);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'KaleidosonicCorona';
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    return mesh;
}
