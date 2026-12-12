// Run from the repository root before wolf.py. The Blender action previews the game's own IK.
import { mkdirSync, writeFileSync } from 'node:fs';
import {
    REPERTOIRES, POUNCE, actionFor, behaviourAt,
} from '../../../src/themes/wolfhour/wolfhour-wolf-behaviour.js';
import { poseWolf } from '../../../src/themes/wolfhour/wolfhour-wolf-rig.js';
import { WOLF_BIND, WOLF_BONES, boneFrames } from '../../../src/themes/wolfhour/wolfhour-bones.js';

const frames = [];
const ease = (t) => Math.max(0, Math.min(1, t));
const ramp = (t) => ease(t) ** 2 * (3 - 2 * ease(t));
const hold = (t, a, b) => ramp((t - a) * 2) * ramp((b - t) * 2);
const slotFor = (action) => Array.from({ length: 200 }, (_, i) => i + 1)
    .find((i) => actionFor('young', i) === action && actionFor('young', i - 1) !== 'scratch')
    * REPERTOIRES.young.slot;
const playStart = slotFor('play');
const huntStart = slotFor('pounce') + POUNCE.stalk;
const fps = 24;
const markers = {
    Trot: 0, Lope: 3, Howl: 6, Sit: 8, Rest: 10, Scent: 15, Look: 17, Play: 20, Pounce: 24.25,
};
for (let frame = 0; frame <= fps * 28.5; frame++) {
    const t = frame / fps;
    const call = hold(t, 6, 9.5);
    const gaitKind = t < 3 ? 'trot' : 'lope';
    const pose = {
        gaitKind,
        gait: t * 1.8,
        stride: 22 * hold(t, 0, 3) + 35 * hold(t, 3, 5.5),
        head: 65 * call - 34 * hold(t, 15, 17),
        jaw: call * 17,
        ears: 15 * call,
        sit: hold(t, 8, 14),
        down: hold(t, 10, 13),
        turn: hold(t, 17, 19),
        tail: Math.sin(t * 3) * 10,
        breath: Math.sin(t * 2),
    };
    // The Blender action is in place. The game places the root along each
    // individual itinerary and solves the legs against the local snow.
    if (t >= markers.Play) {
        const clock = t < markers.Pounce ? playStart + t - markers.Play : huntStart + t - markers.Pounce;
        const act = behaviourAt('young', clock);
        Object.assign(pose, act, {
            yaw: 0,
            tail: act.tail + Math.sin(t * 11) * 22 * act.wag,
        });
    }
    frames.push(boneFrames(poseWolf(pose)).map((mat, i) => mat.multiply(WOLF_BIND[i].clone().invert()).toArray()));
}
mkdirSync('artifacts/wolfhour', { recursive: true });
writeFileSync('artifacts/wolfhour/bones.json', JSON.stringify({
    fps, markers, names: WOLF_BONES, rest: WOLF_BIND.map((m) => m.toArray()), frames,
}));
