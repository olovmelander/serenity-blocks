// @ts-check
import { HIDDEN_ROWS, ROWS } from '../constants.js';

// Optional v2 recording extension. The variable clock can advance gravity before
// or after an input in the same 60 Hz bin. Store actual transitions, never an
// entry per display frame. Older players can still read the frame commands.
const recordings = new WeakMap();

export function beginMotionTrack(state, demo) {
    demo.sim.motion = { version: 1, gravity: [], spawns: [state.pieceSpawnTime] };
    recordings.set(state, demo);
    return () => {
        if (recordings.get(state) === demo) recordings.delete(state);
    };
}

// During a clear only buffered moves and rotations can be accepted. A
// paused deal drains them without applying them. Stopping before the deal
// cancels them too. No fall or stable checkpoint can intervene in a clear.
export function discardPendingCommands(state) {
    const { inputQueue } = state;
    const demo = recordings.get(state);
    if (!inputQueue || !demo) return;
    const queue = Array.isArray(inputQueue) ? inputQueue : [inputQueue];
    for (let i = queue.length - 1; i >= 0; i--) {
        const last = demo.inputs.at(-1);
        if (!last?.q || last.a !== queue[i].type || last.d !== queue[i].dir) break;
        demo.inputs.pop();
    }
}

export function recordSpawnTime(state) {
    const demo = recordings.get(state);
    if (!demo) return;
    if (state.isPaused) discardPendingCommands(state);
    demo.sim.motion.spawns.push(state.pieceSpawnTime);
}

// The first field counts accepted commands *before* the event. Zero rows is
// an automatic lock. A delayed frame may advance more than one row at once.
export function recordGravity(state, rows) {
    const demo = recordings.get(state);
    if (!demo) return;
    const time = state.simTimeMs;
    // Most falls are one row before any input at this timestamp. For those
    // the command index is implicit, saving one array allocation per row.
    const simple = rows === 1 && demo.inputs.at(-1)?.t !== time;
    demo.sim.motion.gravity.push(simple ? time : [demo.inputs.length, time, rows]);
}

function orderedTimes(times) {
    return Array.isArray(times) && times.every((t, index) => (
        Number.isFinite(t) && t >= 0 && (index === 0 || t >= times[index - 1])
    ));
}

export function readMotionTrack(motion, inputs, tickMs) {
    if (motion?.version !== 1 || !Array.isArray(motion.gravity)
        || !orderedTimes(motion.spawns) || motion.spawns[0] !== 0) return null;
    if (!orderedTimes(inputs.map((input) => input.t))
        || !inputs.every((input) => input.f === Math.round(input.t / tickMs))) return null;
    let previousTime = 0;
    let previousIndex = 0;
    // The first deal is free. At most one new piece can follow each drop
    // command or automatic lock, even when several share a timestamp.
    let maxDeals = 1;
    for (const input of inputs) {
        if (input.a === 'hardDrop' || input.a === 'softDrop') maxDeals++;
    }
    const gravity = [];
    for (const event of motion.gravity) {
        if (Number.isFinite(event)) {
            if (event < previousTime || inputs[previousIndex - 1]?.t === event) return null;
            while (previousIndex < inputs.length && inputs[previousIndex].t < event) previousIndex++;
            gravity.push([previousIndex, event, 1]);
            previousTime = event;
            continue;
        }
        if (!Array.isArray(event) || event.length !== 3) return null;
        const [index, time, rows] = event;
        if (!Number.isInteger(index) || index < previousIndex || index > inputs.length
            || !Number.isFinite(time) || time < previousTime
            || time < (inputs[index - 1]?.t ?? 0) || time > (inputs[index]?.t ?? Infinity)
            || !Number.isInteger(rows) || rows < 0 || rows > ROWS + HIDDEN_ROWS) return null;
        if (rows === 0) maxDeals++;
        gravity.push(event);
        previousTime = time;
        previousIndex = index;
    }
    return motion.spawns.length <= maxDeals ? { ...motion, gravity } : null;
}

// A saved cursor must split both ordered streams at the checkpoint time.
// Either stream may have another event at exactly the same instant.
export function validMotionCursor(checkpoint, motion, inputs) {
    const { inputIndex, gravityIndex } = checkpoint;
    const time = checkpoint.state?.simTimeMs;
    if (!Number.isFinite(time) || time < 0
        || !Number.isInteger(inputIndex) || inputIndex < 0 || inputIndex > inputs.length
        || !Number.isInteger(gravityIndex) || gravityIndex < 0 || gravityIndex > motion.gravity.length) {
        return false;
    }
    const previous = motion.gravity[gravityIndex - 1];
    const next = motion.gravity[gravityIndex];
    return (!previous || (previous[0] <= inputIndex && previous[1] <= time))
        && (!next || (next[0] >= inputIndex && next[1] >= time))
        && time >= (inputs[inputIndex - 1]?.t ?? 0)
        && time <= (inputs[inputIndex]?.t ?? Infinity);
}
