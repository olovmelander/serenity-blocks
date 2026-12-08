/**
 * Odyssey's journey sounds, synthesised by the game with the launch sounds' swell engine
 * (launch-sounds.js), each voiced on its chapter's own root. Like the launch sounds there is no
 * noise, no strike and no glide here: slow swells of open fifths in a dark room (the owner's taste,
 * 2026-11-07). Each swell carries a presence, the same swell an octave or two up, and Space's loop
 * a faint upper C and G, because small speakers play nothing under ~200 Hz and the deep tones alone
 * were hard to hear over the music (owner, 2026-12-08).
 *
 *   seam:<a>-<b>  crossing a chapter seam: one slow swell on a root both chapters' songs share. Two
 *                 seams have none: at 2-3 the music opens as the eye breaks the surface, and at 6-7
 *                 the black hole's own tone carries the crossing (odyssey-journey-audio.js).
 *   journey:<n>   setting off from chapter n's map into an orb: a short bloom on the chapter's root.
 *   loop:<name>   seamless loops the journey's live sound shapes every frame (odyssey-journey-audio.js):
 *                 hole-body and hole-upper (the black hole's tone, and the upper tones that open as
 *                 it fills the view), space (Space's near-silence), fold (the Black Hole chapter's
 *                 glassy hum), city-hum (Urban Encore's electric hum).
 *
 * The roots are the chapter songs' bass roots, measured from the recordings (2026-12-08: a chroma
 * of each mp3 and of its 30-140 Hz band): Earth Core F, Deep Ocean C, Surface World C, Mountains
 * F, Sky & Drift B-flat, Space C, Black Hole C-sharp, Urban Encore G-sharp. A tone sounds only the
 * root, its fifth and their octaves, and `ODYSSEY_CHAPTER_SCALES` (the songs' measured keys) holds
 * every one of them: a test checks the voicings against it.
 *
 * Pure functions of the sample rate, rendered off the page's thread (odyssey-sounds.worker.js).
 */
import {
    createOsc, createRoom, decayAfter, finish, mulberry32, renderSwell, smoothstep,
} from './launch-sounds.js';

/** The rate the sounds are rendered at: nothing here reaches far above 1.5 kHz. */
export const ODYSSEY_SOUND_RATE = 16000;

const NOTE = Object.freeze({
    A1s: 58.27,
    C2: 65.406,
    C2s: 69.296,
    F2: 87.307,
    G2s: 103.826,
    C1: 32.703,
    C1s: 34.648,
    C3s: 138.591,
});

/** Each chapter's root (its song's bass root, an octave near D2 like the launch sounds'). */
export const ODYSSEY_CHAPTER_ROOTS = Object.freeze({
    1: NOTE.F2,
    2: NOTE.C2,
    3: NOTE.C2,
    4: NOTE.F2,
    5: NOTE.A1s,
    6: NOTE.C2,
    7: NOTE.C2s,
    8: NOTE.G2s,
});

/**
 * The chapter songs' keys as pitch classes (C = 0), measured 2026-12-08 (Krumhansl profiles on each
 * song's chroma, its bass root first): what a chapter's tones must stay inside. Space's song reads
 * as B-flat major and C minor almost equally, so it holds only the notes both share.
 */
export const ODYSSEY_CHAPTER_SCALES = Object.freeze({
    1: Object.freeze([0, 2, 4, 5, 7, 9, 11]), // Cinder Drift: C major over an F bass
    2: Object.freeze([0, 2, 4, 5, 7, 9, 11]), // Ocean: C major over a C bass
    3: Object.freeze([10, 0, 2, 3, 5, 7, 9]), // Spring: B-flat major over a C bass
    4: Object.freeze([10, 0, 2, 3, 5, 7, 9]), // Himalayan Peak: B-flat major over an F bass
    5: Object.freeze([10, 0, 1, 3, 5, 6, 8]), // Starlight: B-flat minor
    6: Object.freeze([0, 2, 3, 5, 7, 10]), // Galaxy: B-flat major / C minor over a C bass
    7: Object.freeze([1, 3, 4, 6, 8, 9, 11]), // Black Hole: C-sharp minor
    8: Object.freeze([8, 10, 11, 1, 3, 4, 6]), // Neon Quarter: G-sharp minor
});

/** A seam's swell: its root (shared by both songs, with its fifth) and its seed. */
const SEAMS = Object.freeze({
    '1-2': Object.freeze({ root: NOTE.C2, seed: 0x0d12 }),
    '3-4': Object.freeze({ root: NOTE.F2, seed: 0x0d34 }),
    '4-5': Object.freeze({ root: NOTE.A1s, seed: 0x0d45 }),
    '5-6': Object.freeze({ root: NOTE.F2, seed: 0x0d56 }),
    '7-8': Object.freeze({ root: NOTE.G2s, seed: 0x0d78 }),
});

const SEAM_SECONDS = 5.5;
const JOURNEY_SECONDS = 3.4;
/** The loops' length: every tone and every breath in them turns a whole number of times in it. */
export const ODYSSEY_LOOP_SECONDS = 16;
/** Rendered before a loop's first sample and thrown away, so its room is already full (and steady). */
const LOOP_PRE_ROLL = 10;
/** Every sound leaves here at this peak; the journey sets each one's level when it plays it. */
const PEAK = 0.5;

/**
 * A loop's tones, [multiple of its root, level, cents, breath (Hz)]: each tone is two voices `cents`
 * apart (the second softer), so it beats slowly and never cancels, and breathes at its own slow
 * rate. Every frequency is rounded to a whole number of turns per loop, so the loop is seamless.
 */
const LOOPS = Object.freeze({
    // The black hole's tone on C-sharp (the Black Hole song's bass, which plays by the time it
    // is loud): a felt C#1 with its octaves and the G-sharp between them.
    'hole-body': Object.freeze({
        root: NOTE.C1s,
        seed: 0x40b0,
        tones: [[1, 0.8, 2, 0.0625], [2, 1, 3, 0.125], [3, 0.45, 4, 0.0625], [4, 0.3, 5, 0.1875]],
        room: Object.freeze({ seconds: 5, darkHz: 900, preDelay: 0.04 }),
        wet: 0.55,
    }),
    // ...and what opens as the hole fills the view: the tones a laptop's speakers can play.
    'hole-upper': Object.freeze({
        root: NOTE.C1s,
        seed: 0x40b1,
        tones: [[6, 0.6, 5, 0.125], [8, 0.4, 6, 0.0625], [12, 0.16, 7, 0.1875]],
        room: Object.freeze({ seconds: 5, darkHz: 1400, preDelay: 0.04 }),
        wet: 0.7,
    }),
    // Space: near-silence, a C held so low it is mostly felt (the Galaxy song's bass), and a faint
    // C and G three octaves up, which is all of it a laptop's speakers can play.
    space: Object.freeze({
        root: NOTE.C1,
        seed: 0x5ace,
        tones: [
            [1, 0.8, 2, 0.0625], [2, 1, 3, 0.0625], [3, 0.28, 4, 0.125], [4, 0.22, 5, 0.0625],
            [8, 0.3, 6, 0.0625], [12, 0.18, 7, 0.125], [16, 0.09, 8, 0.0625],
        ],
        room: Object.freeze({ seconds: 5.5, darkHz: 800, preDelay: 0.05 }),
        wet: 0.6,
    }),
    // The fold: a glassy hum on C-sharp, its voices further apart so they shimmer as they beat.
    // Its tones fall where the room's two sides come out opposed (see renderLoop), so its right
    // side reads the room inverted: together, they come out together.
    fold: Object.freeze({
        root: NOTE.C3s,
        seed: 0xf01d,
        tones: [[1, 0.6, 6, 0.0625], [2, 1, 8, 0.125], [3, 0.5, 9, 0.1875], [4, 0.36, 10, 0.125], [6, 0.12, 12, 0.25]],
        room: Object.freeze({ seconds: 4.5, darkHz: 2200, preDelay: 0.03 }),
        wet: 0.75,
        invertRightRoom: true,
    }),
    // Urban Encore: the city's electric hum on G-sharp, steady, its voices barely apart.
    'city-hum': Object.freeze({
        root: NOTE.G2s,
        seed: 0xc17e,
        tones: [[1, 1, 1, 0.0625], [2, 0.55, 1.5, 0.0625], [3, 0.3, 2, 0.125], [4, 0.18, 2, 0.0625]],
        room: Object.freeze({ seconds: 2.5, darkHz: 1600, preDelay: 0.02 }),
        wet: 0.3,
    }),
});

/** The sound for crossing a seam ('1-2' ..), or null where the seam has none. */
export function odysseySeamSoundName(boundaryId) {
    return Object.hasOwn(SEAMS, boundaryId) ? `seam:${boundaryId}` : null;
}

/** The sound for setting off from a chapter's map into an orb, or null without a chapter. */
export function odysseyJourneySoundName(chapterId) {
    return Object.hasOwn(ODYSSEY_CHAPTER_ROOTS, chapterId) ? `journey:${chapterId}` : null;
}

/** Every sound name this module renders. */
export const ODYSSEY_SOUND_NAMES = Object.freeze([
    ...Object.keys(SEAMS).map((id) => `seam:${id}`),
    ...Object.keys(ODYSSEY_CHAPTER_ROOTS).map((id) => `journey:${id}`),
    ...Object.keys(LOOPS).map((name) => `loop:${name}`),
]);

/**
 * A swell's presence: the same swell again at the first octave of its root that a laptop's speakers
 * play, mixed in under it. The deep swell alone is felt on headphones and good speakers, but small
 * speakers start around 200 Hz and gave almost nothing of it (owner, 2026-12-08: the sound effects
 * were hard to hear with the music at full). Only the root's octaves and fifths, so it stays in key.
 */
const PRESENCE_FROM_HZ = 200;
/** The presence's level against the deep swell (amplitude). */
const PRESENCE_GAIN = 0.7;
const PRESENCE_SEED = 0x9e5;

/** The first octave of `root` at or above PRESENCE_FROM_HZ. */
function presenceRoot(root) {
    let hz = root;
    while (hz < PRESENCE_FROM_HZ) hz *= 2;
    return hz;
}

/**
 * A swell on `root` with its presence (the same swell on presenceRoot(root)) mixed in under it,
 * centred: small speakers are near mono anyway, and at some pitches the room sets a tone's two
 * sides against each other (renderLoop), which a centred presence cannot hollow out.
 */
function swellWithPresence(sampleRate, seconds, { root, seed, ...shape }) {
    const deep = renderSwell(sampleRate, seconds, { ...shape, root, seed });
    const [upperL, upperR] = renderSwell(sampleRate, seconds, {
        ...shape, root: presenceRoot(root), seed: seed ^ PRESENCE_SEED,
    });
    const half = 0.5 * PRESENCE_GAIN;
    return deep.map((side) => side.map((v, i) => v + (half * (upperL[i] + upperR[i]))));
}

/** A seam: blooms over 1.5 s as the music crosses, crests, and passes slowly into the room. */
function renderSeam(sampleRate, { root, seed }) {
    return finish(swellWithPresence(sampleRate, SEAM_SECONDS, {
        seed,
        root,
        room: { seconds: 4.5, darkHz: 1400, preDelay: 0.035 },
        envelope: (t, shape) => {
            shape.level = smoothstep(0, 1.5, t) * (1 - smoothstep(2, 5, t));
            shape.open = smoothstep(0.1, 1.7, t) * (1 - (0.6 * smoothstep(2, 5, t)));
        },
    }), PEAK);
}

/** Setting off: the launch sounds' gentle bloom (`begin`), a little slower, on the chapter's root. */
function renderJourney(sampleRate, root, seed) {
    return finish(swellWithPresence(sampleRate, JOURNEY_SECONDS, {
        seed,
        root,
        room: { seconds: 3.5, darkHz: 1500, preDelay: 0.03 },
        envelope: (t, shape) => {
            shape.level = smoothstep(0, 0.35, t) * decayAfter(0.35, 0.95, t);
            shape.open = smoothstep(0, 0.7, t);
        },
    }), PEAK);
}

/** `hz` rounded to a whole number of turns in `seconds` (at least one). */
function turnsIn(hz, seconds) {
    return Math.max(1, Math.round(hz * seconds)) / seconds;
}

// Tones below this sound the same on both sides (a low tone that differs left to right cancels on
// mono speakers); above it each side is detuned its own way (launch-sounds.js WIDE_FROM_HZ).
const WIDE_FROM_HZ = 150;

/**
 * A seamless loop: its tones (each frequency and breath a whole number of turns in the loop) in its
 * room, rendered after a pre-roll that fills the room, so the last sample runs on into the first.
 *
 * The room's sides read its lines with different signs (its width). For a few steady tones, whether
 * a tone's two sides come out together or opposed is fixed by its pitch; opposed sounds hollow, sits
 * inside the head and cancels on one speaker. A loop whose tones fall there reads its right side
 * inverted (its `invertRightRoom`); a test keeps every loop's sides together.
 */
function renderLoop(sampleRate, spec) {
    const L = ODYSSEY_LOOP_SECONDS;
    const length = Math.round(L * sampleRate);
    const preRoll = Math.round(LOOP_PRE_ROLL * sampleRate);
    const rand = mulberry32(spec.seed);
    const voice = (hz, cents) => {
        const spread = 2 ** (cents / 2400);
        return {
            a: createOsc(rand()), b: createOsc(rand()), hzA: turnsIn(hz * spread, L), hzB: turnsIn(hz / spread, L),
        };
    };
    const tones = spec.tones.map(([ratio, level, cents, breath]) => {
        const hz = spec.root * ratio;
        return {
            level,
            wide: hz >= WIDE_FROM_HZ,
            left: voice(hz, cents),
            right: voice(hz, cents * 1.4),
            lfo: createOsc(rand()),
            breath: turnsIn(breath, L),
        };
    });
    const sound = (v) => v.a(v.hzA, sampleRate) + (0.55 * v.b(v.hzB, sampleRate));
    const room = createRoom(sampleRate, spec.room);
    const channels = [new Float32Array(length), new Float32Array(length)];
    const [left, right] = channels;
    const dry = 1 - (0.5 * spec.wet);
    const wetRight = spec.invertRightRoom ? -spec.wet : spec.wet;
    for (let i = -preRoll; i < length; i++) {
        let l = 0;
        let r = 0;
        for (const tone of tones) {
            const gain = tone.level * (0.8 + (0.2 * tone.lfo(tone.breath, sampleRate)));
            const sideL = sound(tone.left) * gain;
            l += sideL;
            r += tone.wide ? sound(tone.right) * gain : sideL;
        }
        const wet = room(0.5 * (l + r));
        if (i >= 0) {
            left[i] = (dry * l) + (spec.wet * wet[0]);
            right[i] = (dry * r) + (wetRight * wet[1]);
        }
    }
    return finish(channels, PEAK);
}

/**
 * Render one of the sounds.
 * @param {string} name  'seam:1-2' | 'journey:3' | 'loop:hole-body' | ...
 * @param {number} sampleRate
 * @returns {{ sampleRate: number, channels: Float32Array[], loop: boolean } | null}
 */
export function renderOdysseySound(name, sampleRate) {
    if (typeof name !== 'string' || !(sampleRate > 0)) return null;
    const [kind, id] = name.split(':');
    if (kind === 'seam' && Object.hasOwn(SEAMS, id)) {
        return { sampleRate, channels: renderSeam(sampleRate, SEAMS[id]), loop: false };
    }
    if (kind === 'journey' && Object.hasOwn(ODYSSEY_CHAPTER_ROOTS, id)) {
        const channels = renderJourney(sampleRate, ODYSSEY_CHAPTER_ROOTS[id], 0x0a00 + Number(id));
        return { sampleRate, channels, loop: false };
    }
    if (kind === 'loop' && Object.hasOwn(LOOPS, id)) {
        return { sampleRate, channels: renderLoop(sampleRate, LOOPS[id]), loop: true };
    }
    return null;
}
