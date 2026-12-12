/**
 * Weather lights over the water. Two quads share the same angular radiance
 * function. The low one rides the water and reflects the sky with short
 * wind strokes. Islands, trees, the lookout and even hulls occlude both.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, atan, dot, exp, float, length, max, mix, positionGeometry,
    positionWorld, sin, smoothstep, texture, vec2, vec3, vec4,
} from 'three/tsl';

const bell = (v) => exp(v.mul(v).negate());

// Broaden the red outside edge. In the secondary bow the order reverses.
function spectrum(distance) {
    const delta = distance.sub(vec3(0.012, 0, -0.013)).mul(vec3(82, 86, 72));
    return bell(delta).mul(vec3(1.08, 0.9, 1.28));
}

export function createHalo(u, t) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -45000, 0, -24000, 45000, 0, -24000, 45000, 18000, -24000, -45000, 18000, -24000,
        -17500, -1, -11500, 17500, -1, -11500, 17500, -1, -145, -17500, -1, -145,
    ], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    material.name = 'HighCoastHalo';
    material.premultipliedAlpha = true;
    const power = u.lights;
    // Keep this in the warm-up draw. Zero raster area while the coast is quiet.
    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const y = p.y.lessThan(0).select(u.sea.add(0.16), p.y);
        return dot(power, power).greaterThan(0.00001).select(vec3(p.x, y, p.z), vec3(0, 0, -1));
    })();
    material.colorNode = vec4(0, 0, 0, 1);
    material.outputNode = Fn(() => {
        const ray = positionWorld.sub(u.eye);
        const q = ray.xy.div(max(ray.z.negate(), 1)).toVar();
        const water = positionGeometry.y.lessThan(0);
        const breakUp = float(1).toVar();
        If(water, () => {
            const tile = positionWorld.xz.mul(vec2(0.002, 0.009)).add(u.wind.mul(0.0015));
            const chop = texture(t.noise, tile).toVar();
            const rough = u.calm.mul(-0.67).add(1);
            q.addAssign(chop.rg.sub(0.5).mul(vec2(0.036, 0.075)).mul(rough));
            breakUp.assign(smoothstep(0.22, 0.75, chop.b).mul(0.62).add(0.1));
        });
        const aspect = u.aspect.mul(0.78).clamp(0.56, 1);
        const x = q.x.sub(u.camFwd.x.mul(aspect.oneMinus()).mul(2.25)).div(aspect).toVar();
        const y = q.y.abs().toVar();
        const clock = u.time.mul(u.motion);
        const light = vec3(0).toVar();
        const shade = float(0).toVar();
        If(power.x.greaterThan(0.002), () => {
            // Rays diverge through the gaps between cloud towers.
            const a = atan(x, y.add(0.145)).add(sin(clock.mul(0.64)).mul(0.065));
            const shafts = texture(t.noise, vec2(a.mul(0.67), 0.37)).toVar();
            const gaps = smoothstep(0.28, 0.86, shafts.r.mul(0.65).add(shafts.b.mul(0.52)));
            const fan = bell(a.mul(0.76)).mul(gaps.mul(gaps)).mul(exp(y.mul(-3.5)));
            light.addAssign(vec3(3.2, 1.72, 0.61).mul(fan).mul(power.x));
        });
        If(power.y.greaterThan(0.002), () => {
            const radius = length(vec2(x, y.add(0.57))).sub(aspect.mul(0.071).add(0.664)).toVar();
            const second = spectrum(float(0.053).sub(radius));
            const veil = bell(radius.mul(15));
            const bow = spectrum(radius).add(second.mul(0.34)).add(veil.mul(0.095));
            shade.addAssign(veil.mul(power.y).mul(0.49));
            light.addAssign(bow.mul(power.y).mul(0.84));
        });
        If(power.z.greaterThan(0.002), () => {
            // A pillar of ice crystals and its two flanking parhelia.
            const centre = u.sunDir.x.div(max(0.65, u.sunDir.z.negate())).clamp(-0.52, 0.52);
            const dx = x.sub(centre).abs();
            const pillar = bell(dx.mul(80)).add(bell(dx.mul(21)).mul(0.32)).mul(exp(y.mul(-9)));
            const dy = y.sub(u.sunDir.y.div(max(0.65, u.sunDir.z.negate())).clamp(0.026, 0.14));
            const dogs = spectrum(dx.sub(0.28)).mul(bell(dy.mul(24)));
            const stripe = bell(dy.mul(240)).mul(bell(dx.mul(2))).mul(0.29);
            light.addAssign(vec3(1.75, 0.96, 0.46).mul(pillar.add(stripe)).add(dogs.mul(1.3)).mul(power.z));
        });
        If(power.w.greaterThan(0.002), () => {
            // The bottom of a curtain is sharp and green. It trails off to violet above.
            const phase = x.mul(10).add(clock.mul(0.59));
            const fold = sin(phase).mul(0.034).add(sin(phase.mul(2.35)).mul(0.013));
            const base = y.sub(fold).sub(0.073).toVar();
            const curtain = smoothstep(-0.018, 0.005, base).mul(exp(base.max(0).mul(-14)));
            const folds = texture(t.noise, vec2(x.add(y.mul(0.24)).mul(1.86), clock.mul(0.019))).toVar();
            shade.addAssign(curtain.mul(power.w).mul(0.54));
            const colour = mix(vec3(0.09, 1.22, 0.99), vec3(0.76, 0.25, 1.63), smoothstep(0.003, 0.088, base));
            light.addAssign(colour.mul(curtain).mul(folds.r.mul(folds.b).mul(2.61)).mul(power.w));
        });
        const scale = breakUp.mul(u.day.mul(0.79).add(0.21));
        return vec4(light.mul(scale), shade.mul(breakUp));
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    return mesh;
}
