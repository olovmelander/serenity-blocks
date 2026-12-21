/**
 * Stellar streams. One strip per orbit, tessellated along the flight, with a bright
 * head and a wake that breaks into points of light. All paths are in the rotating
 * galaxy's frame except the tidal bridge, whose endpoints are the two galaxies.
 * Only a launch writes instance data. A seek or a new game empties the draw.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos,
    exp, float, length, max, mix, positionGeometry, sin, smoothstep, uniform, varyingProperty,
    vec2, vec3, vec4,
} from 'three/tsl';
import {
    gxBell, gxFxMaterial, gxPart, TAU,
} from './galaxy-tsl.js';
import { flashScale } from '../../utils/photosensitivity.js';

const GOLD = [1, 0.52, 0.12];
const ICE = [0.12, 0.68, 1];
const ROSE = [1, 0.11, 0.45];
const PEARL = [1, 0.84, 0.57];

function strip(segments, count) {
    const geometry = new THREE.InstancedBufferGeometry();
    const vertices = [];
    const indices = [];
    for (let i = 0; i <= segments; i++) {
        const k = 2 * i;
        vertices.push(i / segments, -1, 0, i / segments, 1, 0);
        if (i) indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    for (const key of ['aOrbit', 'aLift', 'aFlight', 'aTint']) {
        const data = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        geometry.setAttribute(key, data.setUsage(THREE.DynamicDrawUsage));
    }
    geometry.instanceCount = 0;
    return geometry;
}

function streamMaterial(u, gain) {
    const material = gxFxMaterial('GalaxyStreams');
    const orbit = attribute('aOrbit', 'vec4'); // starting and ending radii, longitude, sweep
    const lift = attribute('aLift', 'vec4'); // height, half turns, bridge, width
    const flight = attribute('aFlight', 'vec4'); // launch, duration, tail, seed
    const tint = attribute('aTint', 'vec4');
    const vTrail = varyingProperty('vec4', 'gxTrail');
    const vTone = varyingProperty('vec4', 'gxTrailTone');
    material.vertexNode = Fn(() => {
        const t = positionGeometry.x;
        const edge = positionGeometry.y;
        const age = u.time.sub(flight.x).div(max(flight.y, 0.01));
        const delay = age.sub(t).toVar();
        const size = u.viewport.mul(0.5);
        const project = (s) => {
            const r = mix(orbit.x, orbit.y, s);
            const a = orbit.z.add(orbit.w.mul(s));
            const height = sin(s.mul(Math.PI).mul(lift.y)).mul(lift.x);
            const path = u.frame.mul(vec4(r.mul(cos(a)), height, r.mul(sin(a)), 1.0)).xyz;
            const far = cameraPosition.add(u.companionDir.mul(length(u.centre.sub(cameraPosition))));
            const link = mix(far, u.centre, s).add(vec3(0, height, 0));
            const world = mix(path, link, lift.z);
            const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1.0)).toVar();
            return clip.xy.div(max(clip.w, 1.0)).mul(size);
        };
        const at = project(t).toVar();
        const tangent = project(t.add(0.001)).sub(at).toVar();
        const normal = vec2(tangent.y.negate(), tangent.x).div(max(length(tangent), 0.001));
        const width = max(lift.w.mul(u.viewport.y).div(900.0), 3.2);
        vTrail.assign(vec4(t, edge, delay.div(max(flight.z, 0.01)), flight.w));
        vTone.assign(tint);
        // An expired orbit can sit between live ones. Collapse it before rasterisation.
        const active = age.greaterThanEqual(0).and(age.lessThan(flight.z.add(1)));
        const clip = at.add(normal.mul(edge).mul(width)).div(size);
        return vec4(active.select(clip, vec2(0)), 0.0, 1.0);
    })();

    material.colorNode = Fn(() => {
        const t = vTrail.x;
        const { y } = vTrail;
        const lag = vTrail.z;
        const seed = vTrail.w;
        const wake = float(1).sub(smoothstep(0, 1, lag));
        const ends = smoothstep(0, 0.07, t).mul(float(1).sub(smoothstep(0.87, 1, t)));
        const fire = gxBell(lag.sub(0.034).div(0.058));
        const beat = sin(t.mul(seed.mul(120).add(165)).add(seed.mul(68))).mul(0.5).add(0.5);
        const sparks = smoothstep(0.86, 1, beat).mul(smoothstep(0.03, 0.48, lag));
        const hot = exp(y.mul(y).mul(-95)).mul(wake.mul(0.86).add(sparks.mul(1.7)));
        const halo = exp(abs(y).mul(-4.2)).mul(0.32).add(exp(y.mul(y).mul(-8)).mul(fire.mul(1.85)));
        const edge = float(1).sub(smoothstep(0.7, 1, abs(y)));
        const on = smoothstep(-0.02, 0.035, lag).mul(wake).mul(ends).mul(edge);
        const color = mix(vTone.rgb, vec3(1), clamp(hot.mul(0.38).add(fire.mul(0.45)), 0, 0.82));
        return vec4(color.mul(hot.add(halo)).mul(on).mul(vTone.w).mul(gain)
            .mul(u.breath), 0);
    })();
    return material;
}

export function createStreams(u, tier) {
    const lean = tier.march === 1;
    const capacity = lean ? 24 : 48;
    const geometry = strip(lean ? 48 : 96, capacity);
    const gain = uniform(1);
    const part = gxPart('GalaxyStreams', geometry, streamMaterial(u, gain), 24);
    const {
        aOrbit, aLift, aFlight, aTint,
    } = geometry.attributes;
    const ends = new Float64Array(capacity);
    const priorities = new Float32Array(capacity);
    let serial = 0;
    let dirty = false;
    part.reset = () => {
        ends.fill(-Infinity);
        geometry.instanceCount = 0;
        serial = 0;
    };
    part.reset();
    part.update = (time, reduced) => {
        gain.value = flashScale() * (reduced ? 0.42 : 1);
        // Only trim the suffix. A spent slot inside the prefix has zero light.
        while (geometry.instanceCount && ends[geometry.instanceCount - 1] <= time) geometry.instanceCount--;
        if (dirty) {
            for (const attr of Object.values(geometry.attributes)) {
                if (attr.isInstancedBufferAttribute) attr.needsUpdate = true;
            }
            dirty = false;
        }
    };
    part.fire = (kind, time, { step: rank = 1, reduced = false, hue = ICE } = {}) => {
        const phase = ((serial++ * 0.618034) % 1) * TAU;
        const density = reduced ? 0.4 : Math.min(1, capacity / 36);
        // The major events get first choice. A quiet ambient streak can never
        // displace a perfect clear, even under a burst of simultaneous events.
        const priority = {
            crown: 4, bridge: 3, quad: 2, tide: 0.1,
        }[kind] ?? 1;
        const arc = ({
            path, lift, duration, tail, tint, width, power, delay = 0,
        }) => {
            let slot = -1;
            let least = Infinity;
            for (let i = 0; i < capacity; i++) {
                if (ends[i] <= time) { slot = i; break; }
                if (priorities[i] > priority) continue;
                const left = (ends[i] - time) * priorities[i];
                if (left < least) { slot = i; least = left; }
            }
            if (slot < 0) return;
            const span = duration * (reduced ? 1.45 : 1);
            const seed = ((slot + 1) * 0.371 + phase) % 1;
            aOrbit.setXYZW(slot, ...path);
            aLift.setXYZW(slot, ...lift, kind === 'bridge' ? 1 : 0, width);
            aFlight.setXYZW(slot, time + delay, span, tail, seed);
            aTint.setXYZW(slot, ...tint, power);
            priorities[slot] = priority;
            ends[slot] = time + delay + span * (1 + tail);
            geometry.instanceCount = Math.max(geometry.instanceCount, slot + 1);
            dirty = true;
        };
        if (kind === 'single') {
            arc({
                path: [16, 62, phase, 4.7],
                lift: [4, 1],
                duration: 1.06,
                tail: 0.56,
                tint: ICE,
                width: 8,
                power: 2.4,
            });
        } else if (kind === 'double') {
            for (const side of [-1, 1]) {
                arc({
                    path: [12, 61, phase + side * 1.57, 5],
                    lift: [side * 14, 2],
                    duration: 1.12,
                    tail: 0.66,
                    tint: side > 0 ? ROSE : ICE,
                    width: 9,
                    power: 2.8,
                });
            }
        } else if (kind === 'triple') {
            for (let i = 0; i < 3; i++) {
                arc({
                    path: [6, 63, phase + (i * TAU) / 3, 3.2],
                    lift: [29, 2],
                    duration: 1.14,
                    tail: 0.74,
                    tint: [ROSE, ICE, PEARL][i],
                    width: 11,
                    power: 3,
                    delay: i * 0.045,
                });
            }
        } else if (kind === 'spin' || kind === 'twist') {
            const clearing = kind === 'twist';
            const n = clearing ? 3 : 1;
            for (let i = 0; i < n; i++) {
                arc({
                    path: [clearing ? 55 : 38, 2, phase + (i * TAU) / n, -7.8],
                    lift: [i * 5, 2],
                    duration: 0.93,
                    tail: 0.68,
                    tint: i === 1 ? PEARL : ROSE,
                    width: 10,
                    power: clearing ? 3 : 1.8,
                });
            }
        } else if (kind === 'quad' || kind === 'crown') {
            const royal = kind === 'crown';
            const n = Math.round((royal ? 22 : 12) * density);
            for (let i = 0; i < n; i++) {
                const a = phase + (i * TAU) / n;
                const k = (i * 0.618034) % 1;
                if (royal) {
                    // A gold fountain opens above and below the plane, then rains
                    // back through the turning disc in two successive waves.
                    arc({
                        path: [3, 48 + 28 * k, a, 1.54],
                        lift: [(i % 2 ? -1 : 1) * (31 + k * 23), 1],
                        duration: 1.52 + k * 0.46,
                        tail: 0.7,
                        tint: i % 4 ? GOLD : PEARL,
                        width: 7 + k * 6,
                        power: 3.3,
                        delay: 0.06 + k * 0.24,
                    });
                } else {
                    arc({
                        path: [7, 75 + k * 19, a, 0.93],
                        lift: [8 * Math.cos(a * 3), 1],
                        duration: 1.05 + k * 0.38,
                        tail: 0.58,
                        tint: i % 3 ? ICE : PEARL,
                        width: 8 + k * 5,
                        power: 2.7,
                        delay: k * 0.12,
                    });
                }
            }
        } else if (kind === 'bridge') {
            for (const side of [-1, 1]) {
                arc({
                    path: [0, 0, 0, 0],
                    lift: [side * 12, 2],
                    duration: 1.05,
                    tail: 0.69,
                    tint: side < 0 ? ICE : GOLD,
                    width: 13,
                    power: 3,
                    delay: side < 0 ? 0.12 : 0,
                });
            }
        } else if (kind === 'cascade') {
            const n = Math.min(rank + 1, 6);
            for (let i = 0; i < n; i++) {
                arc({
                    path: [58, 18, phase + i * 0.17, 1.45],
                    lift: [28 - 3 * i, 1],
                    duration: 0.92,
                    tail: 0.5,
                    tint: i % 2 ? PEARL : hue,
                    width: 7,
                    power: 2.7,
                    delay: i * 0.09,
                });
            }
        } else if (kind === 'level') {
            for (let i = 0; i < 5; i++) {
                arc({
                    path: [8, 89, phase + i * 0.14, TAU],
                    lift: [4 * (i - 2), 1],
                    duration: 2.05,
                    tail: 0.54,
                    tint: [GOLD, ROSE, hue, ICE, PEARL][i],
                    width: 8,
                    power: 2.4,
                    delay: i * 0.092,
                });
            }
        } else if (kind === 'dusk' || kind === 'dawn') {
            const rise = kind === 'dawn';
            for (let i = 0; i < 4; i++) {
                arc({
                    path: [rise ? 2 : 72, rise ? 78 : 1, phase + i * 1.57, rise ? 3 : -4],
                    lift: [0, 1],
                    duration: rise ? 1.45 : 2.3,
                    tail: 0.6,
                    tint: rise ? GOLD : ICE,
                    width: 9,
                    power: rise ? 2.5 : 1.1,
                });
            }
        } else if (kind === 'tide') {
            arc({
                path: [93, 38, phase, -3.2],
                lift: [16, 1],
                duration: 6.7,
                tail: 0.26,
                tint: hue,
                width: 5,
                power: 1.2,
            });
        }
    };
    return part;
}
