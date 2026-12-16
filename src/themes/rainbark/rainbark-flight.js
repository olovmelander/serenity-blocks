/**
 * The small company in Rainbark. All paths are functions of time, including the
 * folds and the hop. The one memory a visitor needs is which branch it chose:
 * the camera can climb a storey while its toes are still wrapped around it.
 */
import * as THREE from 'three/webgpu';
import {
    CLIMB_BASE, STOREY, TAU, clamp01, lerp, restLens, smooth,
} from './rainbark-core.js';
import aviary from './rainbark-aviary.json';

const CLIPS = Object.fromEntries(Object.entries(aviary.poses)
    .map(([key, bones]) => [key, bones.map((q) => new THREE.Quaternion(...q).normalize())]));
const CYCLE = [CLIPS.lift, CLIPS.drive, CLIPS.down, CLIPS.recover, CLIPS.lift];
const PIVOTS = aviary.bones.map(([, , p]) => new THREE.Vector3(...p));
export const JOINTS = PIVOTS.length;
const RATE = [4.65, 3.28, 5.85];
const SCALE = [1.32, 1.53, 1.11];
const LAND = 3.25;
const LAUNCH = 2.85;
const VISIT = 21;
const PASS = 11;
const RISE = 3.15;
const STAGGER = 0.26;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

function sample(i, k) {
    let n = Math.imul(i ^ (k * 13579), 0x45d9f3b);
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function pulse(t, at, length) {
    return smooth(0, 0.32, (t - at) / length) * smooth(1, 0.62, (t - at) / length);
}

export function flightState() {
    return {
        species: -1,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        bank: 0,
        size: 1,
        beat: 0,
        glide: 0,
        brake: 0,
        tuck: 0,
        look: 0,
        preen: 0,
        spring: 0,
        turn: 0,
    };
}

// A rest turn of the head and a tail wag ride over the keys, independently of the wings.
function beatAt(b, age, seed) {
    const phase = sample(seed, 9);
    const rate = RATE[b.species] * (0.93 + 0.15 * phase);
    b.beat = age * rate + phase + 0.095 * Math.sin(age * 5 + phase * TAU);
    b.glide = smooth(-0.2, 0.52, Math.sin(age * 3.7 + phase * TAU));
    b.size = SCALE[b.species] * (0.94 + sample(seed, 8) * 0.12);
}

/** A level length on the branch runs from x = -0.31 to +0.32 in branch space. */
export function branchAt(storey, lens, out) {
    const side = storey % 3 === 1 ? -1 : 1;
    const depth = lerp(3.35, 5.45 + 0.42 * Math.sin(storey * 2.1), smooth(0.57, 1.09, lens.aspect));
    const width = lens.tanH * depth;
    // On a phone the card fills both side lanes. Perch above its top edge instead.
    const phone = 1 - smooth(0.57, 1.09, lens.aspect);
    out.x = -side * width * lerp(side > 0 ? 0.58 : 0.75, 0.36, phone);
    out.y = CLIMB_BASE + STOREY * storey
        + lerp((side > 0 ? -0.91 : -0.56) + 0.32 * Math.sin(storey * 1.5), 0.693 * depth, phone);
    out.z = -depth;
    out.yaw = side === 1 ? 0 : Math.PI;
    out.size = Math.max(0.4, width * 0.26);
    return out;
}

export function visitAt(b, age, stay, seed, branch, lens) {
    const rest = age - LAND;
    const leave = rest - stay;
    if (age < 0 || leave > LAUNCH) return false;
    const side = branch.x < 0 ? 1 : -1;
    const coming = rest < 0;
    const shortDive = sample(seed, 10) > 0.56;
    const watchful = sample(seed, 11) < 0.35;
    const approach = clamp01(-rest / LAND);
    const away = clamp01(leave / LAUNCH);
    const flight = approach + away;
    // Brake to a standstill and spring from rest. The last dip lifts the feet onto the wood.
    const d = flight * flight * (1.72 - 0.72 * flight);
    const hopAt = stay * (0.23 + 0.09 * sample(seed, 5));
    const turn = smooth(hopAt, hopAt + 0.46, rest);
    const hop = Math.sin(Math.PI * clamp01((rest - hopAt) / 0.46));
    const second = smooth(stay - 1.9, stay - 1.57, rest);
    const step = Math.sin(Math.PI * clamp01((rest - stay + 1.9) / 0.33));
    const ahead = -0.18 + 0.105 * sample(seed, 13) + 0.15 * turn + 0.14 * second;
    // Entering on the same side as the bough, stay this side of the
    // main trunk. Fly a higher, steeper approach in the shorter space.
    const short = shortDive && coming;
    const far = short ? -branch.z + 0.4 : -branch.z + 3.3 + sample(seed, 1) * 4.8;
    const edge = far * lens.tanH + 2.6;
    beatAt(b, age, seed);
    b.size *= Math.min(1, 0.21 + 0.95 * lens.tanH);
    b.brake = smooth(-0.73, -0.15, rest) * smooth(0.49, 0.32, rest);
    b.tuck = smooth(-0.07, 0.49, rest) * smooth(0.22, -0.18, leave);
    b.spring = pulse(leave, -0.12, 0.58);
    b.look = Math.max(pulse(rest, 0.52, 1.04), pulse(leave, -1.32, 1.05));
    if (watchful) b.look = Math.max(b.look, pulse(rest, hopAt + 0.79, 1.15));
    b.preen = watchful ? 0 : pulse(rest, hopAt + 0.59, 1.66 + sample(seed, 7) * 0.93);
    b.turn = 0.15 * Math.sin(rest * 2.7) + 0.09 * Math.sin(rest * 5.1);
    b.x = lerp(branch.x + side * ahead * branch.size, side * (short ? -edge : edge), d);
    b.y = branch.y + (0.134 + 0.033 * b.brake * (1 - b.tuck)) * b.size + 0.15 * hop + 0.1 * step
        + d * (coming ? 1.25 + 2 * sample(seed, 2) : 2.85 + 2.6 * sample(seed, 3))
        + Math.sin(flight * Math.PI) * (coming ? -0.67 * smooth(0.06, 0.4, flight) : 0.81)
        + 0.08 * Math.sin(age * 4.6) * d + 0.004 * Math.sin(age * 5.9) * b.tuck;
    if (short) b.y += 1.66 * d;
    b.z = lerp(branch.z, -far, d);
    // Face the viewer during the short turning hop. The last few degrees
    // counter the angle of the sight line so the bill reads in profile.
    b.yaw = -Math.PI / 2 + side * (turn - 0.5) * Math.PI
        + side * (0.32 + d * 0.21) + 0.08 * Math.sin(flight * TAU);
    if (shortDive) b.yaw = (side === 1 ? 0 : Math.PI) + side * (0.32 + (short ? -0.77 : 0.21) * d);
    b.pitch = coming ? -0.21 * smooth(0.07, 0.49, approach) : 0.38 * pulse(leave, 0, 2.6);
    b.bank = side * Math.sin(flight * Math.PI * 1.6) * (coming ? 0.49 : -0.54);
    b.glide *= smooth(-0.85, -1.2, rest) + smooth(0.66, 1.15, leave);
    return true;
}

/** Endpoints clear the frustum by the whole wingspan plus camera travel.
 * A deep pass goes behind the Elder, a close one clears its forward face. */
export function passAt(b, f, age, seed, i, lens, eye, rising) {
    if (f < 0 || f > 1) return false;
    beatAt(b, age, seed + 71 * i);
    const dir = sample(seed, 1) > 0.5 ? 1 : -1;
    const side = i % 2 ? -dir : dir;
    const arc = f * Math.PI;
    const phase = sample(seed, 3) * TAU + 0.45 * i;
    const sway = Math.sin(2 * arc + phase);
    const deep = sample(seed, 4) < 0.55;
    const near = deep ? 14.8 + sample(seed, 2) * 2 : 4.5 + sample(seed, 2) * 0.4;
    const depth = rising ? 9 + 4 * f + i * 0.57 : near + (deep ? 4.6 : 1.8) * (1 - Math.sin(arc)) + i * 0.36;
    const width = lens.tanH * depth;
    const dx = (width + 2.6) * (2 * f - 1);
    const above = 0.66 - sample(seed, 6) * 1.03 + (i - 1) * 0.126;
    const passSize = deep ? 1.59 : 0.99;
    b.size *= rising ? 1.36 : passSize;
    b.x = rising ? side * width * (0.59 + 0.23 * sway) : dir * dx;
    b.y = eye + (rising ? depth * lerp(-1.21, 1.42, f)
        : depth * lens.tanV * (above + 0.29 * sway + 0.32 * Math.sin(arc))) + 0.16 * Math.sin(age * 2.5 + phase);
    b.z = -depth;
    b.yaw = rising ? Math.atan2(4, side * width * 1.45 * Math.cos(2 * arc + phase))
        : Math.atan2(-(deep ? 4.6 : 1.8) * Math.PI * Math.cos(arc), 2 * dir * (width + 2.6));
    b.pitch = rising ? 0.69 : 0.19 * Math.cos(2 * arc + phase) + 0.12 * Math.cos(arc);
    b.bank = (rising ? side : dir) * (0.42 * sway + 0.23 * Math.sin(arc));
    if (rising) b.glide *= 0.36;
    return true;
}

/** Pose the ten joints once per active bird. Vertices stay resident on the GPU. */
export function createPoseWriter(matrices) {
    const root = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const extra = new THREE.Quaternion();
    const pivot = new THREE.Vector3();
    return (b, base) => {
        const phase = b.beat - Math.floor(b.beat);
        const key = Math.floor(phase * 4);
        const blend = smooth(0, 1, phase * 4 - key);
        const ride = (1 - b.tuck) * (1 - b.brake) * (1 - b.glide);
        rotation.setFromAxisAngle(Y, b.yaw)
            .multiply(extra.setFromAxisAngle(Z, b.pitch))
            .multiply(extra.setFromAxisAngle(X, b.bank));
        root.makeRotationFromQuaternion(rotation);
        root.scale(pivot.setScalar(b.size));
        root.setPosition(b.x, b.y - Math.cos(phase * TAU) * 0.018 * ride * b.size, b.z);
        for (let j = 0; j < JOINTS; j++) {
            rotation.slerpQuaternions(CYCLE[key][j], CYCLE[key + 1][j], blend);
            if (b.glide) rotation.slerp(CLIPS.glide[j], b.glide);
            if (b.brake) rotation.slerp(CLIPS.brake[j], b.brake);
            if (b.tuck) rotation.slerp(CLIPS.sit[j], b.tuck);
            if (b.look) rotation.slerp(CLIPS.look[j], b.look);
            if (b.preen) rotation.slerp(CLIPS.preen[j], b.preen);
            if (b.spring) rotation.slerp(CLIPS.spring[j], b.spring);
            if (j === 1) rotation.multiply(extra.setFromAxisAngle(Y, b.turn * b.tuck));
            if (j === 2) rotation.multiply(extra.setFromAxisAngle(Z, 0.045 * Math.sin(b.beat * 1.7) * b.tuck));
            local.makeRotationFromQuaternion(rotation);
            const origin = PIVOTS[j];
            local.setPosition(pivot.copy(origin).applyQuaternion(rotation).negate().add(origin));
            const parent = aviary.bones[j][1];
            matrices[base + j].multiplyMatrices(parent < 0 ? root : matrices[base + parent], local);
        }
        // Unused homogeneous component holds Blender's corrective wing shape.
        // Set it after composing the chain so it cannot affect a child's origin.
        for (let j = 0; j < JOINTS; j++) matrices[base + j].elements[3] = b.tuck;
    };
}

export function flightPlan(count, seed) {
    const lens = {};
    const branch = flightState();
    const landing = flightState();
    const slots = Array.from({ length: count }, flightState);
    const rises = Math.max(1, Math.floor((count - 1) / 2));
    const passes = count - 1 - rises;
    let riseAt = -Infinity;
    let riseSeed = 0;
    let nextRise = Infinity;
    let nextReduced = false;
    let lastVisit = -1;
    let home = 0;
    let lastEye;
    let party = 0;
    let lastPass = -1;
    let climbers = 0;
    return {
        slots,
        branch,
        reset() {
            riseAt = -Infinity;
            nextRise = Infinity;
            lastVisit = -1;
            lastEye = undefined;
            lastPass = -1;
        },
        rise(start, reduced) {
            // Reserve flight lanes. A second level can arrive before the first
            // party clears the top edge; let its last wingtip leave first.
            nextRise = Math.max(start, riseAt + RISE + STAGGER * (rises - 1));
            nextReduced = reduced;
        },
        update(time, eye, aspect, reduced) {
            if (time >= nextRise) {
                riseAt = nextRise;
                riseSeed = seed + Math.floor(riseAt * 51);
                climbers = nextReduced ? 1 : rises;
                nextRise = Infinity;
            }
            restLens(aspect, lens);
            const round = Math.floor(time / VISIT);
            const key = seed + round * 193;
            const age = time - round * VISIT - (round === 0 ? 0.1 : 3.8 * sample(key, 1));
            // Swap wood only while BOTH branches are beyond the lens.
            const swap = lerp(7.7, 4.2, smooth(0.57, 1.09, aspect));
            const storey = Math.floor((eye - CLIMB_BASE - swap) / STOREY) + 1;
            // Reduced motion and a level wrap move the entire grove in one
            // step. Carry the visitor with the camera on such a cut.
            if (round !== lastVisit || age < 0 || Math.abs(eye - lastEye) >= STOREY / 2) {
                lastVisit = round;
                home = storey;
            }
            lastEye = eye;
            branchAt(storey, lens, branch);
            const guest = slots[0];
            guest.species = (round + Math.floor(sample(key, 4) * 3)) % 3;
            const target = home === storey ? branch : branchAt(home, lens, landing);
            if (!visitAt(guest, age, 6.7 + 3.6 * sample(key, 6), key, target, lens)) {
                guest.species = -1;
            }
            const group = Math.floor(time / PASS);
            const flock = seed + 1753 * group;
            if (group !== lastPass) {
                lastPass = group;
                party = reduced ? 0 : 1 + Math.floor(sample(flock, 5) * passes);
            }
            for (let i = 0; i < passes; i++) {
                const b = slots[1 + i];
                const at = time - group * PASS - 2.8 * sample(flock, 7) - i * 0.41;
                const f = at / (4.4 + 1.95 * sample(flock, 8) + i * 0.12);
                b.species = Math.floor(sample(flock + i, 9) * 3);
                if (i >= party || !passAt(b, f, at, flock, i, lens, eye, false)) b.species = -1;
            }
            for (let i = 0; i < rises; i++) {
                const b = slots[1 + passes + i];
                const at = time - riseAt - i * STAGGER;
                b.species = (i + riseSeed) % 3;
                if (i >= climbers || !passAt(b, at / RISE, at, riseSeed, i, lens, eye, true)) b.species = -1;
            }
        },
    };
}
