/** Swallowtails feed on the ledge between clears. Their flights stay on either
 * side of the well. Only a new flight or a reset writes instance attributes. */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, clamp, cos, float, fract, length, max, mix,
    positionGeometry, select, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { mulberry32 } from './sunfall-core.js';
import { gardenGeometry } from './sunfall-garden.js';
import { flatVarying } from '../shared/flat-varying.js';

const FEEDERS = 4;
const TAU = Math.PI * 2;

function wingMaterial(u, basis, frame) {
    // A flight starts in a clump of flowers. The outer wing bends at its
    // hinge, with a little lag at the tail. Banking turns the whole animal.
    const A = attribute('aFlight', 'vec4'); // birth, side, height, lifespan
    const B = attribute('aWing', 'vec4'); // seed, species, size, phase in the group
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    mat.positionNode = Fn(() => {
        const feed = A.z.lessThan(0.0);
        const t = u.time.sub(A.x);
        const seed = B.x;
        const age = select(feed, fract(t.div(A.w)), clamp(t.div(A.w), 0.0, 1.0)).toVar();
        const rise = smoothstep(0.0, 0.95, age);
        const motion = u.blossomWave.w;
        const live = smoothstep(0.0, 0.09, age).mul(float(1.0).sub(smoothstep(0.74, 1.0, age)))
            .mul(float(1.0).sub(u.overCloudClose));
        const theta = age.mul(8.7).add(B.w);
        // In portrait the card leaves about a tenth of the screen free on each side.
        const lane = mix(0.93, 0.52, frame.z);
        const lateral = sin(theta).mul(0.13).add(sin(theta.mul(1.86)).mul(0.046))
            .mul(motion)
            .add(seed.sub(0.5).mul(0.18))
            .mul(frame.z);
        const x = lane.add(lateral).mul(A.y).add(max(A.y, 0.0).mul(frame.z).mul(0.14));
        const feeding = sin(age.mul(Math.PI)).mul(0.48).sub(0.92);
        const climbing = rise.mul(A.z).sub(0.71).add(sin(theta.mul(0.55)).mul(0.21));
        const y = select(feed, feeding, climbing).add(sin(theta.mul(3.2)).mul(0.064).mul(motion));
        const depth = seed.mul(15.0).add(25.0).add(cos(theta).mul(2.4));
        const centre = vec3(x.mul(frame.x), y.mul(frame.y), -1.0).mul(depth);
        const p = positionGeometry;
        const flap = u.windClock.mul(seed.mul(6.7).add(16.0)).add(seed.mul(92.0)).add(p.y.mul(0.74));
        const hinge = sin(flap).mul(0.91).add(0.51).mul(motion);
        const across = p.x.mul(cos(hinge));
        const back = p.z.add(abs(p.x).mul(sin(hinge)));
        const forward = p.y.mul(0.81).sub(back.mul(0.49));
        const roll = cos(theta).mul(A.y).mul(0.86).add(seed.sub(0.5));
        const span = mix(0.046, 0.098, frame.z);
        const size = live.mul(select(feed, step(0.5, motion), 1.0)).mul(B.z).mul(frame.y).mul(span)
            .mul(depth);
        const body = vec3(
            across.mul(cos(roll)).sub(forward.mul(sin(roll))),
            forward.mul(cos(roll)).add(across.mul(sin(roll))),
            back.add(p.y.mul(0.46)),
        );
        return basis.mul(vec4(centre.add(body.mul(size)), 1.0)).xyz;
    })();
    const species = flatVarying(B.y, 'sfWingColour');
    mat.colorNode = Fn(() => {
        const st = clamp(uv(), vec2(0), vec2(1.0, 4.0));
        const r = st.x;
        const arm = st.y.sub(step(1.5, st.y).mul(2.0));
        const fore = step(st.y, 1.1);
        const stripes = arm.mul(7.0).add(r.mul(0.32));
        const vein = smoothstep(0.045, 0.13, abs(fract(stripes).sub(0.5)));
        const edge = smoothstep(0.68, 0.79, r).add(smoothstep(0.38, 0.5, abs(arm.sub(0.5))));
        const eye = length(vec2(r.sub(0.86), fract(stripes).sub(0.5).mul(0.16)));
        const pearls = float(1.0).sub(smoothstep(0.035, 0.06, eye));
        const ink = vec3(0.019, 0.015, 0.034);
        const jade = mix(vec3(0.008, 0.11, 0.27), vec3(0.12, 0.83, 0.89), r);
        const amber = mix(vec3(0.43, 0.065, 0.014), vec3(1.53, 0.89, 0.09), r);
        const silk = mix(amber, jade, step(0.57, species));
        const ivory = mix(silk, vec3(1.54, 1.37, 0.87), step(0.82, species));
        const lustre = u.beamCore.mul(u.sunGain).add(u.mistTint.mul(0.53)).add(u.zenithPulse.mul(0.36));
        const panel = smoothstep(0.02, 0.46, r).mul(vein.mul(0.65).add(0.35)).mul(float(1.0).sub(edge.min(1.0)));
        const sheen = sin(u.windClock.mul(2.4).add(species.mul(49.0)).add(arm.mul(2.5))).mul(0.27).add(0.9);
        const wing = mix(ink, ivory.mul(lustre).mul(fore.mul(0.38).add(0.75)).mul(sheen), panel);
        return select(st.y.greaterThan(3.5), ink, wing.add(vec3(0.86, 0.69, 0.36).mul(pearls)));
    })();
    return mat;
}

export function buildFlight(world) {
    const { u, preset } = world;
    const slots = Math.round(preset.crownShare * 64);
    const geometry = world._track(gardenGeometry('swallowtail'));
    const a = new THREE.InstancedBufferAttribute(new Float32Array(slots * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const b = new THREE.InstancedBufferAttribute(new Float32Array(slots * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aFlight', a);
    geometry.setAttribute('aWing', b);
    const basis = uniform(new THREE.Matrix4());
    const frame = uniform(new THREE.Vector3());
    const material = world._track(wingMaterial(u, basis, frame));
    const mesh = world._track(new THREE.InstancedMesh(geometry, material, slots));
    mesh.name = 'sunfall-swallowtails';
    mesh.frustumCulled = false;
    world.partGroups.get('birds').add(mesh);
    const reframe = () => {
        const { rig, aspect } = world;
        const rad = Math.PI / 180;
        basis.value.makeRotationFromEuler(new THREE.Euler(rig.pitch * rad, rig.yaw * rad, 0, 'YXZ'));
        const h = Math.tan(rig.fov * rad * 0.5);
        frame.value.set(h * aspect, h, Math.min(1, Math.max(0, (aspect - 0.4) * 1.35)));
    };
    reframe();
    let rng;
    let session = -1;
    let cursor;
    let lastClear;
    let lastBeat;
    const update = (snap) => {
        // The narrow margins cannot absorb the lens drift and the approach
        // during a clear. Follow the moving camera there, leaving the wing
        // motion and the flight path free to play on either side of the card.
        if (world.rig.name === 'portrait' && !world.customCameraOverride) {
            basis.value.copy(world.camera.matrixWorld);
        }
        let changed = false;
        if (snap.sessionSerial !== session) {
            session = snap.sessionSerial;
            cursor = FEEDERS;
            lastClear = 0;
            lastBeat = 0;
            rng = mulberry32(world.seed ^ 0x7f21);
            for (let i = 0; i < slots; i += 1) {
                const feeder = i < FEEDERS;
                a.setXYZW(i, rng() * 18, i % 2 ? 1 : -1, feeder ? -1 : 0, 9 + rng() * 15);
                b.setXYZW(i, rng(), rng(), feeder ? 0.54 + rng() * 0.39 : 0, rng() * TAU);
            }
            changed = true;
        }
        const lift = (time, count, rise, colour) => {
            const n = Math.round(count * (snap.reducedMotion ? 0.23 : 0.47 + preset.crownShare * 0.53));
            const offset = rng() * TAU;
            for (let i = 0; i < n; i += 1) {
                const k = i / n;
                const span = rise * (snap.reducedMotion ? 0.33 : 1);
                a.setXYZW(cursor, time + k * 1.14, i % 2 ? 1 : -1, span, 2.7 + rng() * 2.38);
                b.setXYZW(cursor, rng(), colour ?? rng(), 0.41 + rng() ** 1.7 * 0.89, offset + k * 3.8 + rng() * 0.65);
                cursor = cursor + 1 === slots ? FEEDERS : cursor + 1;
            }
            changed = true;
        };
        for (const ev of snap.clearEvents || []) {
            if (ev.serial <= lastClear) continue;
            lastClear = ev.serial;
            if (ev.cascade > 1) lift(ev.time, Math.min(16, 3 * ev.cascade), 1.4, 0.93);
            else if (ev.lines === 2) lift(ev.time, 4, 0.93, 0.66);
            else if (ev.lines === 3) lift(ev.time, 13, 1.61, 0.32);
        }
        for (const beat of snap.beats || []) {
            if (beat.serial <= lastBeat) continue;
            lastBeat = beat.serial;
            if (beat.kind === 'perfect') lift(beat.time, slots * 0.8, 1.96);
        }
        if (changed) {
            a.needsUpdate = true;
            b.needsUpdate = true;
        }
    };
    return { mesh, update, reframe };
}
