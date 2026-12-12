/**
 * The great stones wear tilted rings like the planet above the temple. Each
 * ribbon really passes behind the gem and through the lagoon's mirror. Only
 * the stroke thickness is in screen space. Four bands per stone is the limit
 * even if two players hit the same beats on top of a ten-wave cascade.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, float, fract, max, mix,
    normalize, positionGeometry, smoothstep, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
    SITE, TAU, haBell, haFxMaterial, haPart, smooth,
} from './halcyon-apex-tsl.js';

const STEPS = 112;
const BANDS = 4;
const TRACKS = BANDS * 2;
const colours = [
    [0.09, 1.35, 1.55], [1.75, 0.41, 0.74], [0.68, 0.46, 1.9], [1.8, 1.08, 0.26],
];

export function createOrbits(u) {
    const geometry = new THREE.InstancedBufferGeometry();
    const pairs = [];
    const indices = [];
    for (let i = 0; i <= STEPS; i++) {
        const j = i * 2;
        const t = i / STEPS;
        pairs.push(t, -1, 0, t, 1, 0);
        if (i < STEPS) indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pairs, 3));
    geometry.setIndex(indices);
    const track = (name) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(TRACKS * 4), 4);
        geometry.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
        return a;
    };
    const centres = track('aOrbitCentre');
    const major = track('aOrbitMajor');
    const minor = track('aOrbitMinor');
    const light = track('aOrbitLight');
    const material = haFxMaterial('HalcyonApexOrbits');
    const centre = attribute('aOrbitCentre', 'vec4');
    const axisA = attribute('aOrbitMajor', 'vec4');
    const axisB = attribute('aOrbitMinor', 'vec4');
    const tint = attribute('aOrbitLight', 'vec4');
    const path = positionGeometry.x;
    const theta = path.mul(TAU);
    const point = centre.xyz.add(axisA.xyz.mul(theta.cos())).add(axisB.xyz.mul(theta.sin()));
    const tangent = axisB.xyz.mul(theta.cos()).sub(axisA.xyz.mul(theta.sin()));
    const vp = cameraProjectionMatrix.mul(cameraViewMatrix);
    const clip = vp.mul(vec4(point, 1));
    const delta = vp.mul(vec4(tangent, 0));
    const direction = normalize(delta.xy.mul(clip.w).sub(clip.xy.mul(delta.w)).mul(u.viewport).add(vec2(0.0001, 0)));
    const normal = vec2(direction.y.negate(), direction.x);
    const width = max(float(4.5), u.viewport.y.mul(0.0065));
    const offset = normal.mul(positionGeometry.y).mul(width.mul(2)).div(u.viewport);
    material.vertexNode = vec4(clip.xy.add(offset.mul(clip.w)), clip.zw);
    const along = varying(vec4(path.sub(centre.w), positionGeometry.y, axisA.w, axisB.w), 'haOrbitUV');
    const ink = varying(tint, 'haOrbitTint');
    material.colorNode = Fn(() => {
        // An interrupted arc with a pointed shuttle and a necklace of small
        // enamel marks. The head, gap and marks move together around the rim.
        const s = fract(along.x.mul(along.z));
        const y = abs(along.y);
        const pointDist = abs(s.sub(0.17));
        const head = float(1).sub(smoothstep(0.6, 1.0, pointDist.mul(43).add(y)));
        const line = haBell(y.mul(2.55)).mul(smoothstep(0.02, 0.18, s)).mul(float(1).sub(smoothstep(0.42, 0.99, s)));
        const beads = haBell(fract(s.mul(9)).sub(0.5).mul(8)).mul(haBell(y.mul(3))).mul(along.w);
        const gleam = head.add(line.mul(0.88)).add(beads.mul(0.66));
        const alpha = clamp(gleam.mul(ink.w), 0, 0.78);
        return vec4(mix(ink.rgb, vec3(2.8, 2.4, 1.65), head).mul(gleam.mul(ink.w)), alpha.mul(0.72));
    })();
    const part = haPart('HalcyonApexOrbits', geometry, material, 24);

    // Independent envelopes allow a late crown or a level change while a
    // cascade is still resolving. No event allocates new geometry or timers.
    const cues = ['single', 'double', 'triple', 'quad', 'back', 'twist', 'level', 'wave'];
    const times = {};
    const start = {};
    let depth = 0;
    part.reset = () => {
        for (const cue of cues) {
            times[cue] = -100;
            start[cue] = -100;
        }
        geometry.instanceCount = 0;
        depth = 0;
    };
    part.reset();
    part.play = (cue, at, size = 1) => {
        // Close hits sustain the stroke. Starting the attack from zero on every
        // wave would turn fast play into a visible strobe.
        if (at - times[cue] > 0.55) start[cue] = at;
        times[cue] = at;
        if (cue === 'wave') depth = size;
    };
    const envelope = (age, duration, attack = age) => (
        smooth(0, 0.18, attack) * (1 - smooth(duration * 0.38, duration, age))
    );
    part.update = (time, power, fever, reduced) => {
        const cue = (name, duration) => envelope(time - times[name], duration, time - start[name]);
        const single = cue('single', 1.25);
        const double = cue('double', 1.6);
        const triple = cue('triple', 1.95);
        const quad = cue('quad', 3.2);
        const back = cue('back', 3.5);
        const crown = envelope(time - u.iris.value.x, 4.2) * u.iris.value.y;
        const twist = envelope(time - times.twist, 1.9);
        const level = envelope(time - times.level, 3.3);
        const wave = cue('wave', 2.1);
        const fire = Math.max(quad, back, crown);
        const dance = Math.max(0.68 * power, wave, triple, twist, fire, level, fever);
        const clock = u.spin.value;
        const motion = reduced ? 0 : 1;
        const lift = motion * (twist * ((time - times.twist) * 1.3 - 1) + level * ((time - times.level) * 0.77 - 1));
        let count = 0;
        for (let line = 0; line < 2; line++) {
            const focus = line ? u.halcyonPos.value : u.apexPos.value;
            const size = line ? SITE.halcyon.half : SITE.apex.half;
            const sense = line ? 1 : -1;
            const azimuth = Math.atan2(focus.x, -focus.z);
            const ac = Math.cos(azimuth);
            const as = Math.sin(azimuth);
            for (let i = 0; i < BANDS; i++) {
                const clear = i === 0 ? single : 0;
                const pair = i < 2 ? Math.max(double, twist) : 0;
                const fan = i < 3 ? Math.max(triple, quad, level) : 0;
                const cascade = depth >= i * 3 ? wave : 0;
                const chain = smooth(i * 0.23, i * 0.23 + 0.3, power);
                const live = Math.max(0.7 * clear, pair, fan, cascade, back, crown, chain, fever);
                const intensity = Math.max(i === 0 && line ? 0.49 : 0, live * (reduced ? 0.56 : 1));
                if (intensity < 0.003) continue;
                const odd = i % 2;
                const sign = odd ? -sense : sense;
                const radius = size * (0.85 + i * 0.16 + dance * 0.28 + fire * 0.16);
                const roll = sense * (0.21 + 0.11 * Math.sin(clock * 0.31))
                    + (i - 0.5) * (0.1 + (0.45 + 0.19 * triple) * dance + 0.4 * back)
                    + motion * sign * (0.49 * dance + 0.29 * fire) * Math.sin(clock * 0.56 + i * 1.62);
                const tilt = 0.09 + i * 0.09 + 0.21 * fire + 0.21 * crown;
                const cr = Math.cos(roll);
                const sr = Math.sin(roll);
                const ct = Math.cos(tilt);
                const st = Math.sin(tilt);
                const y = size * (lift + (i - 0.5) * (0.18 * double + 0.28 * twist)
                    + (i - 1) * (level * 0.3 + power * 0.35));
                const tintIndex = (i + line * 2) % 4;
                const rgb = colours[tintIndex];
                const gold = Math.max(0.88 * quad, back, level * 0.76, 1 - live) * (1 - crown) * (1 - odd * back);
                centres.setXYZW(count, focus.x, focus.y + y, focus.z, (sign * clock * 0.092 + i * 0.245) % 1);
                major.setXYZW(count, radius * ac * cr, radius * sr, radius * as * cr, i + 2);
                const dx = radius * (-ac * sr * st - as * ct);
                const dz = radius * (-as * sr * st + ac * ct);
                minor.setXYZW(count, dx, radius * cr * st, dz, Math.max(dance, cascade));
                const red = rgb[0] + (2.1 - rgb[0]) * gold;
                const green = rgb[1] + (1.3 - rgb[1]) * gold;
                const blue = rgb[2] + (0.42 - rgb[2]) * gold;
                light.setXYZW(count, red, green, blue, intensity * (1 + 0.42 * fire));
                count++;
            }
        }
        geometry.instanceCount = count;
        centres.needsUpdate = true;
        major.needsUpdate = true;
        minor.needsUpdate = true;
        light.needsUpdate = true;
    };
    return part;
}
