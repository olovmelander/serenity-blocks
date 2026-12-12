/**
 * The shoal follows a moving curve through the water. Sample a few cross sections here, once
 * per frame, independent of fish count. Each fish keeps its own coordinates inside the volume
 * and interpolates its neighbours' frames on the GPU. The heading follows the path actually
 * swum, including during a change of formation, rather than the tangent of the destination.
 */
import {
    SCHOOL_SPAN, TAU, approach, clamp01, lerp, mulberry32, schoolLoop, smooth,
} from './ocean-core.js';

export const SECTIONS = 72;
export const STRIDE = 4;
export const OBSTACLES = 3;

export function newSchoolCourse(seed, time) {
    return {
        random: mulberry32(seed ^ 0x57cc7),
        ready: false,
        cue: 'roam',
        start: -100,
        end: -100,
        side: 1,
        depth: 0,
        pitch: 0,
        offset: 0,
        twist: 1,
        diveAt: -100,
        scatterAt: -100,
        scatterEnd: -100,
        splitAt: -100,
        riseAt: -100,
        rush: 0,
        beat: time * 10,
        loop: [0, 0, 0],
    };
}

/** A second call extends a move in progress. Never reverse a vortex mid-turn. */
export function sendSchool(sc, cue, at, seconds) {
    const c = sc.course;
    if (cue === 'scatter') {
        if (at >= c.scatterEnd) c.scatterAt = at;
        c.scatterEnd = at + 0.65;
        return;
    }
    if (cue === 'part') {
        c.splitAt = at;
        return;
    }
    if (cue === 'rise') {
        c.riseAt = at;
        return;
    }
    if (cue === c.cue && at < c.end) {
        // A passing column has a fixed speed. Extending its duration would make it
        // swim backwards every time another clear arrives.
        if (cue !== 'run' && cue !== 'fork') c.end = Math.max(c.end, at + seconds);
        return;
    }
    if (sc.vortex > 0.3 && cue !== 'whirl') return;
    c.start = at;
    c.end = at + seconds;
    c.cue = cue;
    c.side = c.random() < 0.5 ? -1 : 1;
    c.depth = c.random();
    c.pitch = c.random() * 2 - 1;
    c.offset = c.random() * TAU;
    if (sc.vortex < 0.1) c.twist = c.random() < 0.5 ? -1 : 1;
}

const pulse = (age, rise, fall, end) => smooth(0, rise, age) * (1 - smooth(fall, end, age));

/** Four vec4s per section: centre + bank, forward + silver wave, two radii + fork and scatter. */
export function swimSchool(rows, sc, {
    time, drift, squeeze, fever, prism, reducedMotion, u,
}, dt) {
    const c = sc.course;
    const age = time - c.start;
    const span = c.end - c.start;
    const progress = clamp01(age / Math.max(0.01, span));
    const on = pulse(age, 1.05, span - 0.5, span + 1.5);
    const ball = c.cue === 'ball' ? on : 0;
    const run = c.cue === 'run' || c.cue === 'fork' ? on : 0;
    const fork = Math.max(c.cue === 'fork' ? on : 0, pulse(time - c.splitAt, 0.55, 1.35, 3.45));
    const scatter = smooth(0, 0.38, time - c.scatterAt) * (1 - smooth(0, 2.15, time - c.scatterEnd));
    const dive = pulse(time - c.diveAt, 1, 3.5, 5.2);
    const rise = pulse(time - c.riseAt, 1.25, 2.25, 4.3);
    const whirl = smooth(0.04, 0.96, sc.vortex);
    const energy = sc.excite;
    const motion = reducedMotion ? 0.25 : 1;
    const track = c.ready ? approach(reducedMotion ? 2.6 : 6.8, dt) : 1;
    const aim = c.ready ? approach(9, dt) : 1;
    const sweep = drift * 0.68;
    const yaw = sc.spin * c.twist;
    const {
        side, depth, pitch, offset, loop,
    } = c;
    const narrow = Math.max(0.4, squeeze);
    const breadth = 1 + 0.23 * Math.sin(sweep) + 0.14 * Math.sin(sweep * 0.45);
    const arc = SCHOOL_SPAN * (1.22 + 0.25 * Math.sin(sweep * 0.67));
    // Cross the path of a visiting whale, then follow its wake out. The vertex
    // shader diverts each lane around the actual capsules of both mother and calf.
    const body = u.counts2.value.z > 0 && u.obstacleRows[1].w > 3 ? u.obstacleRows[0] : null;
    const crossing = body ? (1 - smooth(3, 16, Math.abs(body.x) / squeeze))
        * smooth(-17, -8, body.z) * (1 - Math.max(run, ball, whirl)) : 0;
    c.rush = Math.max(run, ball, whirl, fork, scatter, rise, crossing);
    c.beat += dt * motion * (10 + 7 * energy + 5 * c.rush);

    for (let i = 0; i <= SECTIONS; i++) {
        const j = STRIDE * i;
        const p = rows[j];
        const f = rows[j + 1];
        const a = rows[j + 2];
        const b = rows[j + 3];
        const k = i / SECTIONS;
        const s = 2 * k - 1;
        const bulk = Math.sqrt(Math.max(0, 1 - s * s));
        const wave = 7.5 * s - 2.35 * sweep;
        const fold = Math.sin(wave * 0.54 + 1.3);
        const ph = sc.phase + s * arc * 0.5;
        schoolLoop(ph, sc.shape, 1, loop);
        // Long, asynchronous dives and banks. A shoal can be swimming diagonally away from
        // us even when its projected centre seems almost stationary.
        let x = loop[0] * (0.82 + 0.08 * Math.cos(drift * 0.17));
        let y = loop[1] + 1.05 * fold + 0.6 * Math.sin(ph * 3.6 - sweep * 0.22);
        let z = loop[2] + 1.35 * Math.sin(wave * 0.46) + 1.7 * Math.sin(sweep * 0.26);
        let radius = (0.41 + 2.15 * bulk) * breadth * (1 + 0.14 * Math.sin(wave));
        let bearing = ph + 0.4 * fold;
        let lateral = Math.sin(bearing);
        let deep = Math.cos(bearing);
        if (crossing > 0) {
            const heading = u.obstacleRows[1].x < 0 ? 1 : -1;
            const bow = (heading * body.x) / squeeze;
            x = lerp(x, heading * (s * 9.5 - bow * 0.52), crossing);
            y = lerp(y, body.y - 0.75 + fold * 1.3, crossing);
            z = lerp(z, body.z - 1.35 + 2.65 * s + 0.64 * Math.cos(wave), crossing);
            lateral = lerp(lateral, -0.3 * heading, crossing);
            deep = lerp(deep, 1, crossing);
        }
        if (run > 0) {
            // The head arrives first. Some runs dive straight past the lens, others surge out
            // of deep water and split into two streams in the bow wave of the dolphins.
            const across = s * 10.4 + (progress - 0.48) * 23;
            const near = Math.exp(-0.013 * across * across);
            const zy = Math.sin(s * 2.3 + progress * 4.6 + offset);
            x = lerp(x, side * across, run);
            // The nearest pass dives to eye level. Deeper runs crest higher
            // under the surface, and the fork leaves room for the pod.
            const diveBy = (1 - fork) * near * (1 - 0.78 * depth);
            const lane = 4.7 + 1.15 * zy + across * pitch * 0.16 + 2.8 * (1 - near)
                + Math.min(1.8, sc.ribbon.high * 0.18) + fork * 0.9;
            y = lerp(y, lerp(lane, 3.64 + zy * 0.42, diveBy), run);
            z = lerp(z, -10.5 + (16.15 - 6.3 * depth) * near + 1.05 * zy - 4.6 * fork, run);
            radius = lerp(radius, (0.36 + 1.82 * bulk) * (1 + 0.16 * zy), run);
            bearing = side * across * 0.06;
            lateral = lerp(lateral, Math.sin(bearing), run);
            deep = lerp(deep, Math.cos(bearing), run);
        }
        // A ball spins around its off-centre axis. The leading edge tucks under, the back
        // rolls over the top. Different latitudes have different angular velocities.
        const wheel = ball + (1 - ball) * whirl;
        if (wheel > 0) {
            const w = whirl / (whirl + ball * (1 - whirl) + 1e-6);
            const theta = yaw + offset + k * TAU * (2.65 - w * 0.46)
                + 0.45 * Math.sin(wave * 0.6) + s * Math.sin(sweep * 0.55) * 0.46;
            const sn = Math.sin(theta);
            const cs = Math.cos(theta);
            const waist = 2.45 + 2.85 * k * k + 0.72 * bulk + 0.48 * fold
                + (prism + 0.52 * fever) * Math.sin(k * 8 + sweep) * 0.65;
            const rad = lerp(2.12 * bulk, waist, w);
            const axis = lerp(side * (4.8 + 1.3 * depth), 1.15 * Math.sin(drift * 0.55) + s * 1.6 * pitch, w);
            const coil = 5.85 + (4.36 * s + 0.54 * sn) * (1 - dive * 0.54) - dive * 1.45;
            const height = lerp(5.65 + s * 2.45 + pitch * 1.25, coil, w);
            x = lerp(x, axis + sn * rad, wheel);
            y = lerp(y, height + 0.36 * cs + fold * 0.24, wheel);
            z = lerp(z, lerp(0.6 - 4.2 * depth, -1.6 - 1.9 * s, w) + cs * rad, wheel);
            radius = lerp(radius, (0.48 + bulk * 0.83 + 0.42 * w * k) * (1 + 0.22 * fold), wheel);
            // The volume rotates with the turn, so the outside lane travels faster too.
            lateral = lerp(lateral, sn, wheel);
            deep = lerp(deep, cs, wheel);
        }
        const swell = 0.6 * Math.sin(sweep * 0.67 + s * 3.3) + 0.32 * Math.sin(wave);
        const pred = Math.sin(s * 3.7 - drift * 1.25);
        const scatterWave = scatter * (0.7 + 0.3 * pred);
        radius *= 1 + 0.92 * scatterWave;
        const part = fork * (1 - 0.59 * whirl) * (0.65 + 1.85 * bulk) + crossing * (0.48 + 1.15 * bulk);
        const climb = rise * (1 - whirl);
        y += climb * (2.9 + s) + scatterWave * pred;
        z -= climb * (2.5 - s);
        // Preserve a channel above the coral on the shoulders. Keep the low coil over sand.
        const clearance = 3.35 + smooth(3.2, 11, Math.abs(x)) * 3.3;
        y = Math.max(lerp(clearance, 1.75, whirl), Math.min(12.1, y));
        z = Math.min(5.65, z);
        x *= squeeze;
        const dx = x - p.x;
        const dy = y - p.y;
        const dz = z - p.z;
        if (!c.ready || dt > 0) {
            // During a turn a little inertia keeps the fish facing the way they swim.
            const len = Math.hypot(dx, dy, dz);
            if (c.ready && len > 0.002) {
                f.x = lerp(f.x, dx / len, aim);
                f.y = lerp(f.y, dy / len, aim);
                f.z = lerp(f.z, dz / len, aim);
            } else if (!c.ready) {
                f.set(Math.cos(ph), 0, Math.cos(2 * ph + 0.6), 0);
            }
            p.x += dx * track;
            p.y += dy * track;
            p.z += dz * track;
            const roll = Math.sin(wave - 1.15 * sweep + 0.7 * Math.sin(s * 3.2 + sweep));
            p.w = (0.48 + 0.27 * energy) * roll + 0.18 * fold;
            f.w = smooth(0.5, 0.98, Math.abs(roll)) * (0.45 + 0.55 * motion);
            lateral *= radius;
            deep *= radius;
            const twist = 0.42 * swell;
            // The whole cross section has inertia, including when a second event
            // interrupts the first turn and changes the orientation of its axes.
            a.set(
                lerp(a.x, lateral * narrow, track),
                lerp(a.y, radius * twist, track),
                lerp(a.z, deep * 1.22, track),
                lerp(a.w, part, track),
            );
            b.set(
                lerp(b.x, deep * 0.55 * narrow, track),
                lerp(b.y, radius * (0.84 + 0.12 * pred), track),
                lerp(b.z, -lateral * 0.64, track),
                lerp(b.w, scatterWave, track),
            );
        }
    }
    c.ready = true;
}
