/**
 * Odyssey's journey sounds (src/audio/odyssey-sounds.js): swells and loops on the launch sounds'
 * engine, voiced in the chapter songs' keys. Measured on the rendered sound itself: smooth (no
 * strike), dark, mono-safe, seamless where it loops, and in key.
 */
import { describe, expect, it } from 'vitest';
import {
    ODYSSEY_CHAPTER_ROOTS, ODYSSEY_CHAPTER_SCALES, ODYSSEY_LOOP_SECONDS, ODYSSEY_SOUND_NAMES, ODYSSEY_SOUND_RATE,
    odysseyJourneySoundName, odysseySeamSoundName, renderOdysseySound,
} from '../../src/audio/odyssey-sounds.js';

const RATE = ODYSSEY_SOUND_RATE;
const rendered = new Map();
const render = (name) => {
    if (!rendered.has(name)) rendered.set(name, renderOdysseySound(name, RATE));
    return rendered.get(name);
};
const kindOf = (name) => name.split(':')[0];

/** RMS of each `seconds` window of a channel. */
function envelope(channel, seconds = 0.05) {
    const win = Math.round(seconds * RATE);
    const out = [];
    for (let start = 0; start + win <= channel.length; start += win) {
        let sum = 0;
        for (let i = start; i < start + win; i++) sum += channel[i] * channel[i];
        out.push(Math.sqrt(sum / win));
    }
    return out;
}

/** Share of a channel's energy left after two one-pole high-passes at `cutoff` Hz (launch-sounds.test.js). */
function highShare(channel, cutoff) {
    const k = Math.exp((-2 * Math.PI * cutoff) / RATE);
    let low1 = 0;
    let low2 = 0;
    let high = 0;
    let all = 0;
    for (const sample of channel) {
        low1 = k * low1 + (1 - k) * sample;
        const once = sample - low1;
        low2 = k * low2 + (1 - k) * once;
        high += (once - low2) ** 2;
        all += sample * sample;
    }
    return high / all;
}

/** Power per bin of a channel (radix-2 FFT, zero-padded), with the bin spacing in Hz. */
function spectrum(channel) {
    let n = 1;
    while (n < channel.length) n <<= 1;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    re.set(channel);
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) [re[i], re[j]] = [re[j], re[i]];
    }
    for (let len = 2; len <= n; len <<= 1) {
        const half = len / 2;
        const step = (-2 * Math.PI) / len;
        for (let i = 0; i < n; i += len) {
            for (let k = 0; k < half; k++) {
                const cos = Math.cos(step * k);
                const sin = Math.sin(step * k);
                const a = i + k;
                const b = a + half;
                const tr = (re[b] * cos) - (im[b] * sin);
                const ti = (re[b] * sin) + (im[b] * cos);
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
            }
        }
    }
    const power = new Float64Array(n / 2);
    for (let k = 0; k < n / 2; k++) power[k] = (re[k] * re[k]) + (im[k] * im[k]);
    return { power, binHz: RATE / n };
}

/** Each pitch class's share (C = 0) of the energy between 55 Hz and 1.1 kHz. */
function chroma(channel) {
    const { power, binHz } = spectrum(channel);
    const shares = new Array(12).fill(0);
    for (let k = 1; k < power.length; k++) {
        const hz = k * binHz;
        if (hz < 55 || hz > 1100) continue;
        shares[((Math.round(12 * Math.log2(hz / 261.6256)) % 12) + 12) % 12] += power[k];
    }
    const total = shares.reduce((sum, share) => sum + share, 0);
    return shares.map((share) => share / total);
}

/** The chapters whose songs a sound plays over (both chapters of a seam). */
const LOOP_CHAPTERS = {
    'loop:hole-body': [7], 'loop:hole-upper': [7], 'loop:space': [6], 'loop:fold': [7], 'loop:city-hum': [8],
};
function chaptersOf(name) {
    const [kind, id] = name.split(':');
    if (kind === 'seam') return id.split('-').map(Number);
    if (kind === 'journey') return [Number(id)];
    return LOOP_CHAPTERS[name];
}

function correlation(a, b) {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < a.length; i++) {
        ab += a[i] * b[i];
        aa += a[i] * a[i];
        bb += b[i] * b[i];
    }
    return ab / Math.sqrt(aa * bb);
}

describe('Odyssey journey sounds (src/audio/odyssey-sounds.js)', () => {
    it('names a swell for five seams, a bloom for every chapter and five loops', () => {
        expect(ODYSSEY_SOUND_NAMES.filter((name) => kindOf(name) === 'seam'))
            .toEqual(['seam:1-2', 'seam:3-4', 'seam:4-5', 'seam:5-6', 'seam:7-8']);
        expect(ODYSSEY_SOUND_NAMES.filter((name) => kindOf(name) === 'journey')).toHaveLength(8);
        expect(ODYSSEY_SOUND_NAMES.filter((name) => kindOf(name) === 'loop'))
            .toEqual(['loop:hole-body', 'loop:hole-upper', 'loop:space', 'loop:fold', 'loop:city-hum']);
        // The breach and the plunge have none: the music opening at the surface and the hole's tone
        // are those seams' sound.
        expect(odysseySeamSoundName('2-3')).toBeNull();
        expect(odysseySeamSoundName('6-7')).toBeNull();
        expect(odysseySeamSoundName('4-5')).toBe('seam:4-5');
        expect(odysseyJourneySoundName(3)).toBe('journey:3');
        expect(odysseyJourneySoundName(9)).toBeNull();
        expect(odysseyJourneySoundName(null)).toBeNull();
    });

    it('renders every sound in stereo, the same every time, under full scale and finite', () => {
        for (const name of ODYSSEY_SOUND_NAMES) {
            const { channels, sampleRate, loop } = render(name);
            expect(sampleRate, name).toBe(RATE);
            expect(loop, name).toBe(kindOf(name) === 'loop');
            expect(channels, name).toHaveLength(2);
            if (loop) expect(channels[0].length, name).toBe(ODYSSEY_LOOP_SECONDS * RATE);
            for (const data of channels) {
                expect(data.every((sample) => Number.isFinite(sample)), name).toBe(true);
                const peak = data.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
                expect(peak, name).toBeGreaterThan(0.3);
                expect(peak, name).toBeLessThan(0.8);
            }
        }
        expect(renderOdysseySound('seam:3-4', RATE).channels[1]).toEqual(render('seam:3-4').channels[1]);
        expect(renderOdysseySound('loop:fold', RATE).channels[0]).toEqual(render('loop:fold').channels[0]);
    });

    it('swells: from silence, with no strike, cresting late at a seam and soon on setting off, into silence', () => {
        for (const name of ODYSSEY_SOUND_NAMES.filter((n) => kindOf(n) !== 'loop')) {
            const env = envelope(render(name).channels[0]);
            const crest = Math.max(...env);
            const dB = (value) => 20 * Math.log10(value / crest);
            expect(dB(env[0]), name).toBeLessThan(-25);
            expect(dB(env[env.length - 1]), name).toBeLessThan(-45);
            // No window jumps by half the crest over the one before (a strike or a thump would).
            env.forEach((value, i) => expect(value - (env[i - 1] ?? 0), name).toBeLessThan(0.5 * crest));
            const crestAt = env.indexOf(crest) * 0.05;
            if (kindOf(name) === 'seam') {
                expect(crestAt, name).toBeGreaterThan(1);
                expect(crestAt, name).toBeLessThan(3);
            } else {
                expect(crestAt, name).toBeLessThan(0.8);
            }
        }
    });

    it('loops: seamless at the join and steady through the loop', () => {
        for (const name of ODYSSEY_SOUND_NAMES.filter((n) => kindOf(n) === 'loop')) {
            for (const data of render(name).channels) {
                // The step from the last sample to the first is an ordinary step inside the loop.
                const steps = [];
                for (let i = 1; i < data.length; i++) steps.push(Math.abs(data[i] - data[i - 1]));
                steps.sort((a, b) => a - b);
                const p99 = steps[Math.floor(steps.length * 0.99)];
                expect(Math.abs(data[0] - data[data.length - 1]) / p99, name).toBeLessThan(1);
                // No swell or gap: every 4 s holds within 4.5 dB of the loop's level (its breath).
                const env = envelope(data, 4);
                const level = Math.sqrt(env.reduce((sum, value) => sum + (value * value), 0) / env.length);
                env.forEach((value) => expect(Math.abs(20 * Math.log10(value / level)), name).toBeLessThan(4.5));
            }
        }
    });

    it('stays deep: nothing bright', () => {
        for (const name of ODYSSEY_SOUND_NAMES) {
            for (const channel of render(name).channels) {
                expect(highShare(channel, 2000), name).toBeLessThan(0.002);
            }
        }
    });

    it('keeps its two sides together: nothing hollow, nothing lost on one speaker', () => {
        // The room's sides come out opposed at some pitches (renderLoop): the fold's tones fell
        // there (-0.65, 7 dB lost in mono) until its right side read the room inverted.
        for (const name of ODYSSEY_SOUND_NAMES) {
            const [left, right] = render(name).channels;
            expect(correlation(left, right), name).toBeGreaterThan(0.5);
        }
    });

    it('sounds only in the keys of the songs it plays over', () => {
        for (const name of ODYSSEY_SOUND_NAMES) {
            const shares = chroma(render(name).channels[0]);
            const scales = chaptersOf(name).map((chapter) => ODYSSEY_CHAPTER_SCALES[chapter]);
            const outside = shares.reduce((sum, share, pitch) => (
                scales.every((scale) => scale.includes(pitch)) ? sum : sum + share), 0);
            expect(outside, name).toBeLessThan(0.02);
        }
        // And each chapter's root is in its own song's key.
        Object.entries(ODYSSEY_CHAPTER_ROOTS).forEach(([chapter, hz]) => {
            const pitch = ((Math.round(12 * Math.log2(hz / 261.6256)) % 12) + 12) % 12;
            expect(ODYSSEY_CHAPTER_SCALES[chapter], `chapter ${chapter}`).toContain(pitch);
        });
    });

    it('knows only its own sounds', () => {
        expect(renderOdysseySound('nope', RATE)).toBeNull();
        expect(renderOdysseySound('seam:2-3', RATE)).toBeNull();
        expect(renderOdysseySound('journey:9', RATE)).toBeNull();
        expect(renderOdysseySound('loop:sea', RATE)).toBeNull();
        expect(renderOdysseySound('seam:1-2', 0)).toBeNull();
        expect(renderOdysseySound(null, RATE)).toBeNull();
    });
});
