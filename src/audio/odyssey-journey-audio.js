// @ts-check

/**
 * ODYSSEY'S JOURNEY SOUND (2026-12-08): what plays under the chapter music while the player travels
 * the map. Olov asked for sounds "in each chapter or when we warp into the black hole", then for
 * everything recommended:
 *
 *   - a bed under each chapter's music: recorded where it should sound real (ElevenLabs takes,
 *     chosen and shaped by numbers: public/assets/audio/odyssey/), synthesised for Space, the fold
 *     and the city's hum. Round two (the owner, the same day: the first chapter "barely" heard, the
 *     waves and the last chapter to be better, the sounds hard to hear with the music at full) made
 *     them some 11 dB louder, with new takes for Earth Core, the surf and the city;
 *   - the music muffled under the sea (darker deeper) and opening the moment the eye breaks the
 *     surface;
 *   - the black hole's tone, growing as the hole fills the view, the music sinking under it, and
 *     both opening again inside the fold;
 *   - a slow swell at a chapter seam, and a soft bloom on setting off into an orb, on roots the
 *     chapters' songs share (odyssey-sounds.js), in place of the old synth stingers and the
 *     game's piece sounds.
 *
 * What plays where is one pure function of the eye (odyssey-sound-mix.js); this class only plays it.
 * Everything runs on the sound manager's effects bus, so it follows the effects volume and mute, as
 * Infinity's ascent does (ascent-audio.js). Nothing here can stop the map: a file that has not
 * loaded, a sound not yet rendered, a closed context are all simply silence.
 */
import {
    ODYSSEY_SOUND_RATE, odysseyJourneySoundName, odysseySeamSoundName, renderOdysseySound,
} from './odyssey-sounds.js';

const dbToGain = (db) => 10 ** (db / 20);
const clamp01 = (x) => (x > 0 ? Math.min(1, x) : 0); // NaN reads as 0

/**
 * Each chapter's bed: layers of a recorded loop (`file`, in public/assets/audio/odyssey/, levelled to
 * about -22.5 LUFS, peaks under -7.5 dBFS) or a rendered one (`sound`, odyssey-sounds.js), each at
 * `db`. The effects bus's limiter adds ~4.4 dB to everything under its threshold, so a layer reads
 * (its loudness + db + 4.4). Set against each chapter's song as measured (-11.8 to -16.3 LUFS), with
 * music and effects at full: every bed 10-11 dB under its song, and at least 5 dB under it through a
 * laptop's speakers (nothing under ~200 Hz), where a bass-heavy song loses far more than a bed does
 * (Earth Core's: 14 dB under on headphones, 5 on a laptop). Space's near-silence sits 17 under once
 * the hole has woken (23 before), the fold's hum 12, the city's electric hum 20 under its song.
 * (Rendered loudness, 2026-12-08: space -14.2, fold -12.5, city-hum -10.0 LUFS.)
 */
export const ODYSSEY_BEDS = Object.freeze({
    1: Object.freeze([{ file: 'earth-core.mp3', db: -11 }, { file: 'earth-core-rumble.mp3', db: -12 }]),
    2: Object.freeze([{ file: 'deep-ocean.mp3', db: -5 }]),
    3: Object.freeze([{ file: 'surface-world.mp3', db: -8 }]),
    4: Object.freeze([{ file: 'mountains.mp3', db: -6 }]),
    5: Object.freeze([{ file: 'sky-drift.mp3', db: -9 }]),
    6: Object.freeze([{ sound: 'loop:space', db: -19 }]),
    7: Object.freeze([{ sound: 'loop:fold', db: -17 }]),
    8: Object.freeze([{ file: 'urban-encore.mp3', db: -8 }, { sound: 'loop:city-hum', db: -28 }]),
});

/**
 * The black hole's tone at full (the hole at the horizon): its body ~-18 LUFS and its upper tones
 * ~-20.5, together about 2 dB under the Black Hole song, which is muffled by then, and about as far
 * under it on a laptop, where the upper tones carry it (rendered -13.4 and -10.9 LUFS).
 */
export const ODYSSEY_HOLE_TONE = Object.freeze({
    body: Object.freeze({ sound: 'loop:hole-body', db: -9 }),
    upper: Object.freeze({ sound: 'loop:hole-upper', db: -14 }),
    /** Its filter, closed .. open (Hz, on a log scale with the fill). */
    filter: Object.freeze([220, 1100]),
});

/**
 * One-shots' levels: a seam's swell (-19 to -22 LUFS over its 5.5 s, 4-10 dB under the song it leads
 * into; rendered -12.1 to -15.1) and the bloom on setting off into an orb (-18 to -22, 4-10 dB under
 * its chapter's song; rendered -13.7 to -17.5). Both carry a presence an octave or two up, so a
 * laptop plays them too (odyssey-sounds.js).
 */
export const ODYSSEY_ONE_SHOT_DB = Object.freeze({ seam: -11, journey: -9 });

/** How fast things follow the eye (AudioParam time constants, s). */
const FOLLOW = Object.freeze({
    bed: 0.45, hole: 0.12, filter: 0.15, master: 0.25,
});
/** A bed silent this long stops its source; a chapter out of reach this long lets its sound go. */
const STOP_AFTER_S = 4;
const DROP_AFTER_S = 20;
/** The tail of a recorded bed crossfaded into its head, so it loops without the MP3's padding (s). */
const LOOP_OVERLAP_S = 2;
/** Recorded beds are decoded at this rate: it keeps them to 12 kHz (the surf's fizz and the city's rain
 * reach ~10 kHz) and halves their memory. */
const BED_DECODE_RATE = 24000;

/**
 * A loop from one bed's samples: its head is crossfaded (equal power) into its tail, so its last
 * sample runs on into its first and whatever the codec padded either end with sinks into the fade.
 * @param {Float32Array[]} channels
 * @param {number} overlap frames
 * @returns {Float32Array[]}
 */
export function seamlessLoop(channels, overlap) {
    const { length } = channels[0];
    const fade = Math.max(0, Math.min(Math.floor(overlap), Math.floor(length / 3)));
    return channels.map((samples) => {
        const loop = samples.slice(fade);
        const start = loop.length - fade;
        for (let i = 0; i < fade; i++) {
            const t = ((i + 0.5) / fade) * (Math.PI / 2);
            loop[start + i] = (loop[start + i] * Math.cos(t)) + (samples[i] * Math.sin(t));
        }
        return loop;
    });
}

/** @param {string} url @returns {Promise<ArrayBuffer>} */
function fetchBytes(url) {
    // XHR, not fetch: the packaged app loads from file:// (as SoundManager.loadOneShotBuffer does).
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
            if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) resolve(xhr.response);
            else reject(new Error(`HTTP ${xhr.status} for ${url}`));
        };
        xhr.onerror = () => reject(new Error(`network error for ${url}`));
        xhr.send();
    });
}

/**
 * @param {Float32Array[]} channels @param {number} sampleRate
 * @returns {AudioBuffer|null}
 */
function toBuffer(channels, sampleRate) {
    if (typeof AudioBuffer === 'undefined' || !channels?.length) return null;
    const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate });
    channels.forEach((data, c) => buffer.getChannelData(c).set(data));
    return buffer;
}

/**
 * The default file loader: fetched, decoded at BED_DECODE_RATE (an offline context resamples as it
 * decodes), and made seamless.
 * @param {string} url @param {AudioContext|null} live
 * @returns {Promise<AudioBuffer|null>}
 */
async function loadBed(url, live) {
    const bytes = await fetchBytes(url);
    const Offline = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;
    const decoder = Offline ? new Offline(2, 1, BED_DECODE_RATE) : live;
    if (!decoder) return null;
    const decoded = await decoder.decodeAudioData(bytes);
    const channels = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) channels.push(decoded.getChannelData(c));
    return toBuffer(seamlessLoop(channels, LOOP_OVERLAP_S * decoded.sampleRate), decoded.sampleRate);
}

/** The default renderer: odyssey-sounds.js in a Worker, one sound at a time; on this thread without one. */
function createRenderer() {
    /** @type {Worker|null} */
    let worker = null;
    /** @type {Map<string, (rendered: any) => void>} */
    const waiting = new Map();
    const render = (name) => new Promise((resolve) => {
        if (typeof Worker === 'undefined') {
            setTimeout(() => {
                try { resolve(renderOdysseySound(name, ODYSSEY_SOUND_RATE)); } catch { resolve(null); }
            }, 0);
            return;
        }
        if (!worker) {
            try {
                worker = new Worker(new URL('./odyssey-sounds.worker.js', import.meta.url), { type: 'module' });
                worker.onmessage = (event) => {
                    const { name: done, rendered } = event?.data || {};
                    waiting.get(done)?.(rendered || null);
                    waiting.delete(done);
                };
                worker.onerror = () => {
                    waiting.forEach((settle) => settle(null));
                    waiting.clear();
                };
            } catch {
                resolve(null);
                return;
            }
        }
        waiting.set(name, resolve);
        worker.postMessage({ name, sampleRate: ODYSSEY_SOUND_RATE });
    });
    render.dispose = () => {
        worker?.terminate();
        worker = null;
        waiting.forEach((settle) => settle(null));
        waiting.clear();
    };
    return render;
}

/**
 * @typedef {{ file?: string, sound?: string, db: number }} LayerSpec
 * @typedef {{ key: string, spec: LayerSpec, chapter: number, gain: GainNode|null,
 *   source: AudioBufferSourceNode|null, sent: number, silentSince: number }} Layer
 * @typedef {{ buffer: AudioBuffer|null, pending: boolean, wantedAt: number, failed: boolean }} Held
 */

export class OdysseyJourneyAudio {
    /**
     * @param {any} soundManager the app's SoundManager (audioContext, getToneDestination,
     *   getSfxVolume, canPlaySoundEffect, setMusicMuffle)
     * @param {{ baseUrl?: string,
     *   load?: (url: string, context: AudioContext|null) => Promise<AudioBuffer|null>,
     *   render?: ((name: string) => Promise<any>) & { dispose?: () => void } }} [options]
     */
    constructor(soundManager, options = {}) {
        this.sm = soundManager || null;
        const base = options.baseUrl ?? import.meta.env.BASE_URL;
        this.baseUrl = `${base}assets/audio/odyssey/`;
        this.load = options.load || loadBed;
        this.render = options.render || createRenderer();
        /** Decoded or rendered sounds, by file or sound name. @type {Map<string, Held>} */
        this.held = new Map();
        /** @type {Layer[]} */
        this.layers = [];
        Object.entries(ODYSSEY_BEDS).forEach(([chapter, specs]) => specs.forEach((spec, i) => {
            this.layers.push(this._layer(`bed:${chapter}:${i}`, spec, Number(chapter)));
        }));
        this.holeBody = this._layer('hole:body', ODYSSEY_HOLE_TONE.body, 0);
        this.holeUpper = this._layer('hole:upper', ODYSSEY_HOLE_TONE.upper, 0);
        /** @type {null|{ ctx: AudioContext, master: GainNode, hole: GainNode, filter: BiquadFilterNode }} */
        this.graph = null;
        this.paused = false;
        this.disposed = false;
        this.masterSent = -1;
        this.filterSent = -1;
        this.muffleSent = 0;
        /** When a muffle the music could not take (not yet routed through Web Audio) is tried again. */
        this.muffleRetryAt = 0;
        this.clock = 0;
    }

    /** @returns {AudioContext|null} */
    get ctx() {
        const ctx = this.sm?.audioContext || null;
        return ctx && ctx.state !== 'closed' ? ctx : null;
    }

    /**
     * Every frame the map updates.
     * @param {ReturnType<import('../rendering/odyssey/composition/odyssey-sound-mix.js').odysseySoundMix>} mix
     * @param {{ silent?: boolean, dt?: number, chapter?: number }} [options] `silent`: the board's
     *   warm-up scrub or opening sweep (nothing plays, nothing loads); `chapter` the chapter the eye
     *   is in, to load what lies near it
     */
    update(mix, { silent = false, dt = 1 / 60, chapter = 1 } = {}) {
        if (this.disposed) return;
        this.clock += Math.max(0, Math.min(dt, 0.25));
        // The muffle is the music's own: it follows the eye with the effects muted too.
        const away = silent || this.paused;
        this._muffle(away ? 0 : mix.muffle, away ? 0.5 : 0.8);
        const graph = this._ensureGraph();
        if (!graph) return;
        // Quiet while the eye teleports (the scrub) or flies past (the sweep), while the map is put
        // away, and with the effects muted: nothing loads, and what plays fades and stops.
        const quiet = away || this.sm?.canPlaySoundEffect?.() === false;
        if (!quiet) this._wantNear(chapter);
        const now = graph.ctx.currentTime;
        const master = quiet ? 0 : this._sfxVolume();
        if (Math.abs(master - this.masterSent) > 1e-3) {
            graph.master.gain.setTargetAtTime(master, now, FOLLOW.master);
            this.masterSent = master;
        }
        for (const layer of this.layers) {
            this._drive(layer, quiet ? 0 : clamp01(mix.beds[layer.chapter]), graph, FOLLOW.bed, graph.master);
        }
        const fill = clamp01(mix.hole.open);
        this._drive(this.holeBody, quiet ? 0 : clamp01(mix.hole.body), graph, FOLLOW.hole, graph.filter);
        this._drive(this.holeUpper, quiet ? 0 : clamp01(mix.hole.upper), graph, FOLLOW.hole, graph.filter);
        const [lo, hi] = ODYSSEY_HOLE_TONE.filter;
        const cutoff = lo * ((hi / lo) ** fill);
        if (Math.abs(cutoff - this.filterSent) > 2) {
            graph.filter.frequency.setTargetAtTime(cutoff, now, FOLLOW.filter);
            this.filterSent = cutoff;
        }
        this._letGo();
    }

    /** Crossing a chapter seam ('1-2' ..): its swell, if the seam has one and it is ready. */
    playSeam(boundaryId, intensity = 1) {
        const name = odysseySeamSoundName(boundaryId);
        if (name) this._oneShot(name, ODYSSEY_ONE_SHOT_DB.seam, clamp01(intensity));
    }

    /** Setting off from chapter `chapterId`'s map into an orb. */
    playJourneyTone(chapterId) {
        const name = odysseyJourneySoundName(chapterId);
        if (name) this._oneShot(name, ODYSSEY_ONE_SHOT_DB.journey, 1);
    }

    /** The map is put away (a level plays): the beds and the hole's tone fade, the music opens. */
    pause() {
        if (this.disposed || this.paused) return;
        this.paused = true;
        this._muffle(0, 0.5);
        const { graph } = this;
        if (!graph) return;
        const now = graph.ctx.currentTime;
        graph.master.gain.setTargetAtTime(0, now, FOLLOW.master);
        this.masterSent = 0;
        // Their sources stop once faded; the next frame after resume() starts them again.
        [...this.layers, this.holeBody, this.holeUpper].forEach((layer) => this._stop(layer, now + 1.6));
    }

    /** The map is back. */
    resume() {
        this.paused = false;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this._muffle(0, 0.3);
        const { graph } = this;
        this.graph = null;
        if (graph) {
            const now = graph.ctx.currentTime;
            try {
                graph.master.gain.cancelScheduledValues(now);
                graph.master.gain.setTargetAtTime(0, now, 0.05);
            } catch { /* the context is closing */ }
            [...this.layers, this.holeBody, this.holeUpper].forEach((layer) => this._stop(layer, now + 0.3));
            setTimeout(() => {
                try {
                    graph.master.disconnect();
                    graph.filter.disconnect();
                    graph.hole.disconnect();
                } catch { /* already gone */ }
            }, 400);
        }
        this.render.dispose?.();
        this.held.clear();
    }

    // ─── Inside ──────────────────────────────────────────────────────────────

    /** @param {string} key @param {LayerSpec} spec @param {number} chapter @returns {Layer} */
    _layer(key, spec, chapter) {
        return {
            key, spec, chapter, gain: null, source: null, sent: -1, silentSince: 0,
        };
    }

    _sfxVolume() {
        const volume = Number(this.sm?.getSfxVolume?.());
        return Number.isFinite(volume) ? clamp01(volume) : 1;
    }

    /** The graph on the current context: built on first use and again if the context was replaced. */
    _ensureGraph() {
        const { ctx } = this;
        if (!ctx) return null;
        if (this.graph?.ctx === ctx) return this.graph;
        try {
            const out = this.sm.getToneDestination?.(false) || ctx.destination;
            const master = ctx.createGain();
            master.gain.value = 0;
            master.connect(out);
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = ODYSSEY_HOLE_TONE.filter[0];
            filter.Q.value = 0.6;
            const hole = ctx.createGain();
            filter.connect(hole);
            hole.connect(master);
            // A layer's gain and source belonged to the old context.
            [...this.layers, this.holeBody, this.holeUpper].forEach((layer) => {
                layer.gain = null;
                layer.source = null;
                layer.sent = -1;
            });
            this.graph = {
                ctx, master, hole, filter,
            };
            this.masterSent = -1;
            this.filterSent = -1;
        } catch (error) {
            console.warn('[OdysseyJourneyAudio] graph failed:', error);
            this.graph = null;
        }
        return this.graph;
    }

    /**
     * A layer toward `level` (0..1, before its own `db`): started when it is wanted and its sound is
     * ready, stopped once silent for a while.
     * @param {Layer} layer @param {number} level
     * @param {NonNullable<OdysseyJourneyAudio['graph']>} graph @param {number} follow
     * @param {AudioNode} into
     */
    _drive(layer, level, graph, follow, into) {
        const target = level > 1e-4 ? level * dbToGain(layer.spec.db) : 0;
        const id = layer.spec.file || layer.spec.sound || '';
        if (target > 0) {
            layer.silentSince = this.clock;
            this._want(id);
            if (!layer.source) this._start(layer, graph, into);
        } else if (layer.source && this.clock - layer.silentSince > STOP_AFTER_S) {
            this._stop(layer, graph.ctx.currentTime);
            return;
        }
        if (!layer.gain) return;
        if (Math.abs(target - layer.sent) > Math.max(2e-4, layer.sent * 0.01) || (target === 0 && layer.sent !== 0)) {
            layer.gain.gain.setTargetAtTime(target, graph.ctx.currentTime, follow);
            layer.sent = target;
        }
    }

    /** @param {Layer} layer @param {NonNullable<OdysseyJourneyAudio['graph']>} graph @param {AudioNode} into */
    _start(layer, graph, into) {
        const held = this.held.get(layer.spec.file || layer.spec.sound || '');
        if (!held?.buffer) return;
        const { ctx } = graph;
        try {
            if (!layer.gain) {
                layer.gain = ctx.createGain();
                layer.gain.gain.value = 0;
                layer.gain.connect(into);
                layer.sent = 0;
            }
            const source = ctx.createBufferSource();
            source.buffer = held.buffer;
            source.loop = true;
            source.connect(layer.gain);
            // Anywhere in the loop: a bed never starts the same way twice.
            source.start(ctx.currentTime, Math.random() * held.buffer.duration);
            layer.source = source;
        } catch (error) {
            console.warn('[OdysseyJourneyAudio] could not start', layer.key, error);
            layer.source = null;
        }
    }

    /**
     * Fade a layer's source out and stop it at `at`. The source keeps its own gain as it fades: a
     * start before it ends gets a fresh one, so two copies of a loop never share one gain (and
     * the fade scheduled here never swallows the next start's).
     * @param {Layer} layer @param {number} at
     */
    _stop(layer, at) {
        const { source, gain } = layer;
        if (!source) return;
        layer.source = null;
        layer.gain = null;
        layer.sent = -1;
        try {
            const now = source.context.currentTime;
            const end = Math.max(at, now + 0.06);
            if (gain) {
                gain.gain.cancelScheduledValues(now);
                gain.gain.setValueAtTime(gain.gain.value, now);
                gain.gain.linearRampToValueAtTime(0, Math.max(now + 0.05, end - 0.05));
            }
            source.onended = () => {
                source.disconnect();
                gain?.disconnect();
            };
            source.stop(end);
        } catch { /* already stopped */ }
    }

    /**
     * What lies near the eye's chapter: its beds, the hole's tone from Space to the fold, the seams on
     * either side and its own setting-off bloom. Asked for now, so they are ready when needed.
     * @param {number} chapter
     */
    _wantNear(chapter) {
        const c = Math.round(Number(chapter)) || 1;
        for (let near = c - 1; near <= c + 1; near++) {
            (ODYSSEY_BEDS[near] || []).forEach((spec) => this._want(spec.file || spec.sound || ''));
        }
        if (c >= 6 && c <= 7) {
            this._want(ODYSSEY_HOLE_TONE.body.sound);
            this._want(ODYSSEY_HOLE_TONE.upper.sound);
        }
        const seamsNear = [odysseySeamSoundName(`${c - 1}-${c}`), odysseySeamSoundName(`${c}-${c + 1}`)];
        seamsNear.forEach((name) => name && this._want(name));
        const journey = odysseyJourneySoundName(c);
        if (journey) this._want(journey);
    }

    /** Hold a file or a rendered sound: ask for it once, and keep it while it is wanted. @param {string} id */
    _want(id) {
        if (!id) return;
        const held = this.held.get(id);
        if (held) {
            held.wantedAt = this.clock;
            return;
        }
        /** @type {Held} */
        const entry = {
            buffer: null, pending: true, wantedAt: this.clock, failed: false,
        };
        this.held.set(id, entry);
        const done = (buffer) => {
            entry.pending = false;
            if (this.disposed || this.held.get(id) !== entry) return;
            entry.buffer = buffer || null;
            entry.failed = !buffer;
        };
        const fail = (error) => {
            entry.pending = false;
            entry.failed = true;
            console.warn('[OdysseyJourneyAudio] could not prepare', id, error?.message || error);
        };
        if (id.endsWith('.mp3')) {
            Promise.resolve()
                .then(() => this.load(`${this.baseUrl}${id}`, this.ctx))
                .then(done, fail);
        } else {
            Promise.resolve()
                .then(() => this.render(id))
                .then((rendered) => done(rendered?.channels
                    ? toBuffer(rendered.channels, rendered.sampleRate) : null), fail);
        }
    }

    /** Let go of what has not been wanted for a while (its source, if any, is already stopped). */
    _letGo() {
        const playing = new Set();
        [...this.layers, this.holeBody, this.holeUpper].forEach((layer) => {
            if (layer.source) playing.add(layer.spec.file || layer.spec.sound);
        });
        this.held.forEach((held, id) => {
            if (held.pending || playing.has(id)) return;
            if (this.clock - held.wantedAt > (held.failed ? 2 * DROP_AFTER_S : DROP_AFTER_S)) this.held.delete(id);
        });
    }

    /** @param {string} name @param {number} db @param {number} scale */
    _oneShot(name, db, scale) {
        const { ctx } = this;
        if (!ctx || this.disposed || this.sm?.canPlaySoundEffect?.() === false) return;
        const held = this.held.get(name);
        if (!held?.buffer) {
            // Not ready (a first visit that came too fast): ask for it for next time.
            this._want(name);
            return;
        }
        held.wantedAt = this.clock;
        const level = dbToGain(db) * scale * this._sfxVolume();
        if (!(level > 0)) return;
        try {
            // Straight to the effects bus, not through the beds' master: putting the map away (a
            // launch into an orb) must not cut the bloom that sets it off.
            const source = ctx.createBufferSource();
            source.buffer = held.buffer;
            const gain = ctx.createGain();
            gain.gain.value = level;
            source.connect(gain);
            gain.connect(this.sm.getToneDestination?.(false) || ctx.destination);
            source.onended = () => {
                source.disconnect();
                gain.disconnect();
            };
            source.start();
        } catch (error) {
            console.warn('[OdysseyJourneyAudio] one-shot failed:', name, error);
        }
    }

    /** @param {number} amount @param {number} seconds */
    _muffle(amount, seconds) {
        const target = clamp01(amount);
        if (Math.abs(target - this.muffleSent) < 0.015 && !(target === 0 && this.muffleSent > 0)) return;
        if (target > 0 && this.clock < this.muffleRetryAt) return;
        try {
            const filtered = this.sm?.setMusicMuffle?.(target, seconds) === true;
            if (filtered || target === 0) {
                this.muffleSent = target;
                this.muffleRetryAt = 0;
            } else {
                this.muffleRetryAt = this.clock + 1;
            }
        } catch (error) {
            this.muffleRetryAt = this.clock + 5;
            console.warn('[OdysseyJourneyAudio] music muffle failed:', error);
        }
    }
}
