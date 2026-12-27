// @ts-check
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

export function recordSpawnTime(state) {
    const demo = recordings.get(state);
    if (demo) demo.sim.motion.spawns.push(state.pieceSpawnTime);
}

// The first field counts accepted commands *before* the event. Zero rows is
// an automatic lock. A delayed frame may advance more than one row at once.
export function recordGravity(state, rows) {
    const demo = recordings.get(state);
    if (demo) demo.sim.motion.gravity.push([demo.inputs.length, state.simTimeMs, rows]);
}

function orderedTimes(times) {
    return Array.isArray(times) && times.every((t, index) => (
        Number.isFinite(t) && t >= 0 && (index === 0 || t >= times[index - 1])
    ));
}

export function validMotionTrack(motion, inputs, tickMs) {
    if (motion?.version !== 1 || !Array.isArray(motion.gravity)
        || !orderedTimes(motion.spawns) || motion.spawns[0] !== 0) return false;
    if (!orderedTimes(inputs.map((input) => input.t))
        || !inputs.every((input) => input.f === Math.round(input.t / tickMs))) return false;
    let previousTime = 0;
    let previousIndex = 0;
    for (const event of motion.gravity) {
        if (!Array.isArray(event) || event.length !== 3) return false;
        const [index, time, rows] = event;
        if (!Number.isInteger(index) || index < previousIndex || index > inputs.length
            || !Number.isFinite(time) || time < previousTime
            || time < (inputs[index - 1]?.t ?? 0) || time > (inputs[index]?.t ?? Infinity)
            || !Number.isInteger(rows) || rows < 0 || rows > 32) return false;
        previousTime = time;
        previousIndex = index;
    }
    return true;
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
