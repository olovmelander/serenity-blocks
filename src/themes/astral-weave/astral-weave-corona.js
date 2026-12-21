/**
 * On the biggest beats the loom throws loops of silk past the dial. One strip
 * pipeline, dormant at rest. The two sides of each loop fold over each other in
 * depth, lighting in sequence from the base. The dial remains visible between them.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cos, exp, float, floor, mix, positionGeometry,
    sin, smoothstep, uniform, uv, vec2, vec3, vec4, vertexStage,
} from 'three/tsl';
import {
    awFxMaterial, awRibbonClip, awThreadGeometry, TAU,
} from './astral-weave-tsl.js';

const LOOKS = {
    level: {
        rays: 8, curl: 0.61, span: 0.51, seconds: 2.45, tint: [0.19, 0.94, 1.0], rank: 1,
    },
    goal: {
        rays: 10, curl: 0.07, span: 0.64, seconds: 2.8, tint: [1, 0.12, 0.46], rank: 2,
    },
    quad: {
        rays: 8, curl: -0.31, span: 0.66, seconds: 3.1, tint: [1, 0.30, 0.075], rank: 3,
    },
    victory: {
        rays: 20, curl: 0.43, span: 0.85, seconds: 3.55, tint: [0.97, 0.29, 0.93], rank: 4,
    },
    perfect: {
        rays: 16, curl: 0.03, span: 0.84, seconds: 4.2, tint: [0.14, 0.85, 1], rank: 5,
    },
};
const MAX_RAYS = 20;
const { PI } = Math;

export function createCorona(shared, segments) {
    const plies = segments >= 20 ? 7 : 3;
    const capacity = MAX_RAYS * plies;
    const geometry = awThreadGeometry(capacity, Math.max(20, segments * 2), 8571);
    const material = awFxMaterial('astral-weave-corona');
    material.premultipliedAlpha = true;
    const form = uniform(new THREE.Vector4(8, 0, 0, 0)); // ray count, curl, reach, phase
    const dye = uniform(new THREE.Vector3());
    const gain = uniform(0);
    const {
        uViewport, uPxScale, uFade, uMotion,
    } = shared;
    const slot = floor(attribute('aThread', 'vec4').x.mul(capacity).add(0.5));
    const ray = floor(slot.div(plies));
    const ply = slot.sub(ray.mul(plies)).div(plies - 1);
    const progress = form.w;
    const turn = ray.mul(TAU).div(form.x).add(progress.mul(form.y).mul(0.61));
    const flute = cos(ray.mul(PI));
    const height = form.z.mul(flute.mul(0.16).add(0.84)).mul(ply.mul(0.25).add(0.75));
    const width = float(TAU * 0.42).div(form.x).mul(ply.mul(0.74).add(0.26));
    const curve = (t) => {
        const rise = sin(t.mul(PI));
        const fold = sin(t.mul(TAU));
        const a = turn.add(rise.mul(form.y)).add(fold.mul(width).mul(rise));
        const r = rise.mul(height).add(0.61);
        return vec3(vec2(cos(a), sin(a)).mul(r), fold.mul(0.098));
    };
    const t = positionGeometry.x;
    material.vertexNode = awRibbonClip(
        curve(t),
        curve(t.add(0.002)),
        positionGeometry.y,
        uPxScale.mul(ply.mul(2.4).add(1.9)),
        uViewport,
    );
    material.outputNode = Fn(() => {
        const st = uv().clamp(0, 1);
        const strand = vertexStage(ply);
        const across = st.y.mul(2).sub(1);
        const rib = exp(across.pow2().mul(-16)).add(exp(across.pow2().mul(-4)).mul(0.13));
        const d = abs(st.x.sub(0.5)).mul(2);
        const sweep = progress.mul(3.1).add(d).sub(strand.mul(0.28)).sub(1);
        const show = mix(float(1), smoothstep(-0.15, 0.04, sweep), uMotion);
        const glint = exp(sweep.pow2().mul(-123)).mul(uMotion);
        const tip = exp(d.pow2().mul(-102));
        const weight = strand.pow2().mul(0.72).add(0.17);
        const light = rib.mul(show).mul(weight).mul(glint.mul(2.4).add(tip.mul(1.7)).add(0.73))
            .mul(float(1).sub(smoothstep(0.43, 1, d)))
            .mul(gain)
            .mul(uFade);
        const hue = mix(dye, vec3(1, 0.68, 0.23), vertexStage(flute).mul(0.44).add(0.5));
        return vec4(mix(hue, vec3(1, 0.93, 0.8), tip.mul(0.48)).mul(light), 0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 22;
    geometry.instanceCount = 0;
    let look = null;
    let start = 0;
    function reset() {
        look = null;
        gain.value = 0;
        geometry.instanceCount = 0;
    }
    return {
        mesh,
        reset,
        launch(kind, time) {
            const next = LOOKS[kind];
            if (look && next.rank < look.rank && time < start + look.seconds * 0.82) return;
            look = next;
            start = time;
            dye.value.fromArray(look.tint);
            geometry.instanceCount = look.rays * plies;
        },
        update(time, flashGain) {
            if (!look) return;
            const elapsed = Math.max(0, (time - start) / look.seconds);
            if (elapsed >= 1) { reset(); return; }
            const phase = uMotion.value ? elapsed : 0.5;
            const open = THREE.MathUtils.smoothstep(phase, 0, 0.56);
            form.value.set(look.rays, look.curl, look.span * (0.25 + 0.75 * open), phase);
            gain.value = THREE.MathUtils.smoothstep(elapsed, 0, 0.21)
                * (1 - THREE.MathUtils.smoothstep(elapsed, 0.52, 1)) * (0.33 + 0.67 * flashGain);
        },
        dispose() { geometry.dispose(); material.dispose(); },
    };
}
