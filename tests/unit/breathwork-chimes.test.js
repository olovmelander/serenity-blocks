import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { BreathworkChimes, PULSES, TONE_LEVEL } from '../../src/ui/effects/breathwork-chimes.js';

function fakeContext() {
    const param = () => ({
        value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(),
    });
    const node = (extra = {}) => ({
        connect: vi.fn(), disconnect: vi.fn(), ...extra,
    });
    const ctx = {
        currentTime: 10,
        state: 'running',
        destination: node(),
        oscillators: [],
        createGain: () => node({ gain: param() }),
        createBiquadFilter: () => node({ frequency: param(), Q: param(), type: '' }),
        createOscillator() {
            const osc = node({
                frequency: param(), type: '', start: vi.fn(), stop: vi.fn(), onended: null,
            });
            ctx.oscillators.push(osc);
            return osc;
        },
    };
    return ctx;
}

const soundManager = (overrides = {}) => {
    const bus = { connect: vi.fn() };
    return {
        audioContext: fakeContext(),
        isMuted: false,
        getSfxVolume: () => 0.8,
        getToneDestination: () => bus,
        resumeAudioContext: vi.fn(),
        bus,
        ...overrides,
    };
};

afterEach(() => vi.restoreAllMocks());

describe('Sukha session bells', () => {
    it.each(['bell', 'tone'])('releases only the failed %s on a partial device failure', (kind) => {
        const unsubscribe = vi.fn();
        const sound = soundManager({ onVolumeChange: () => unsubscribe });
        const ctx = sound.audioContext;
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.tone('in', 2)).toBe(true);
        const [ringing] = chimes.voices;
        const gains = vi.spyOn(ctx, 'createGain');
        const filters = vi.spyOn(ctx, 'createBiquadFilter');
        const create = ctx.createOscillator.bind(ctx);
        const sources = vi.spyOn(ctx, 'createOscillator')
            .mockImplementationOnce(create)
            .mockImplementationOnce(() => {
                const source = create();
                source.start.mockImplementation(() => { throw new Error('device lost'); });
                return source;
            });
        expect(kind === 'bell' ? chimes.bell() : chimes.tone('out', 2)).toBe(false);
        expect([...chimes.voices]).toEqual([ringing]);
        expect(unsubscribe).toHaveBeenCalledOnce();
        for (const { value } of [...gains.mock.results, ...filters.mock.results, ...sources.mock.results]) {
            expect(value.disconnect).toHaveBeenCalledOnce();
        }
        expect(sources.mock.results[0].value.stop).toHaveBeenCalledTimes(2);
        expect(sources.mock.results[1].value.onended).toBeNull();
        expect(chimes.tone('in', 2)).toBe(true);
        chimes.silence();
        expect(unsubscribe).toHaveBeenCalledTimes(3);
    });

    it('releases a master gain when the next audio node cannot be allocated', () => {
        const sound = soundManager();
        const gains = vi.spyOn(sound.audioContext, 'createGain');
        sound.audioContext.createBiquadFilter = () => { throw new Error('context lost'); };
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.bell()).toBe(false);
        expect(gains.mock.results[0].value.disconnect).toHaveBeenCalledOnce();
        expect(chimes.voices.size).toBe(0);
    });

    it('allocates no voices on a closed context and accepts the replacement', () => {
        const sound = soundManager();
        sound.audioContext.state = 'closed';
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.bell()).toBe(false);
        expect(chimes.tone('in', 2)).toBe(false);
        expect(sound.audioContext.oscillators).toHaveLength(0);
        sound.audioContext = fakeContext();
        expect(chimes.bell()).toBe(true);
        chimes.silence();
    });

    it('keeps the session running if the effects bus becomes unavailable', () => {
        const sound = soundManager({ getToneDestination: () => { throw new Error('bus unavailable'); } });
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.bell()).toBe(false);
        expect(chimes.tone('out', 2)).toBe(false);
        expect(chimes.voices.size).toBe(0);
    });

    it('strikes a singing bowl on the game\'s effects bus, and lets every partial go when it ends', () => {
        const sound = soundManager();
        const chimes = new BreathworkChimes({ getSound: () => sound, getNavigator: () => null });
        expect(chimes.bell('start')).toBe(true);
        const { oscillators } = sound.audioContext;
        // Four partials, each a slowly beating pair.
        expect(oscillators).toHaveLength(8);
        expect(oscillators.every((osc) => osc.start.mock.calls.length === 1)).toBe(true);
        expect(chimes.voices.size).toBe(1);
        oscillators.forEach((osc) => osc.onended());
        for (const osc of oscillators) {
            expect(osc.disconnect).toHaveBeenCalledOnce();
            expect(osc.onended).toBeNull();
        }
        expect(chimes.voices.size).toBe(0);
    });

    it('follows changes while a bell and a breath tone ring, then lets go of the controls', () => {
        const listeners = new Set();
        const sound = soundManager({
            onVolumeChange: (listener) => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            },
        });
        const chimes = new BreathworkChimes({ getSound: () => sound });
        chimes.bell('round');
        chimes.tone('in', 4);
        expect(listeners.size).toBe(2);
        sound.isMuted = true;
        listeners.forEach((listener) => listener('mute'));
        const masters = [...chimes.voices].map((voice) => voice.nodes[0].gain);
        masters.forEach((gain) => expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 10, 0.005));
        sound.isMuted = false;
        sound.getSfxVolume = () => 0.5;
        listeners.forEach((listener) => listener('sfx'));
        expect(masters[1].setTargetAtTime).toHaveBeenLastCalledWith(TONE_LEVEL * 0.5, 10, 0.005);
        chimes.silence();
        expect(listeners.size).toBe(0);
    });

    it('stays silent when the game is muted, its effects volume is down, or the bells are off', () => {
        expect(new BreathworkChimes({ getSound: () => null }).bell()).toBe(false);
        expect(new BreathworkChimes({ getSound: () => soundManager({ isMuted: true }) }).bell()).toBe(false);
        expect(new BreathworkChimes({ getSound: () => soundManager({ getSfxVolume: () => 0 }) }).bell()).toBe(false);
        const quiet = (overrides) => new BreathworkChimes({ getSound: () => soundManager(overrides) });
        expect(quiet({ isMuted: true }).tone('in', 4)).toBe(false);
        expect(quiet({ getSfxVolume: () => 0 }).tone('in', 4)).toBe(false);
        const chimes = new BreathworkChimes({ getSound: () => soundManager() });
        chimes.setEnabled(false);
        expect(chimes.bell('end')).toBe(false);
        // The breath tone is on all the time: the Bells switch leaves it alone.
        expect(chimes.tone('in', 4)).toBe(true);
    });

    it('plays a breath tone on every breath in and out, however quick, and none on a part with no length', () => {
        const sound = soundManager();
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.tone('out', undefined)).toBe(false);
        expect(chimes.tone('in', 0)).toBe(false);
        expect(chimes.tone('in', 1)).toBe(true);
        expect(chimes.tone('out', 2)).toBe(true);
        expect(sound.audioContext.oscillators).toHaveLength(4);
    });

    it('makes a quick breath\'s tone shorter and quieter', () => {
        const sound = soundManager();
        const gains = [];
        const { createGain } = sound.audioContext;
        sound.audioContext.createGain = () => {
            const node = createGain();
            gains.push(node);
            return node;
        };
        const chimes = new BreathworkChimes({ getSound: () => sound });
        expect(chimes.tone('out', 1)).toBe(true);
        const quick = gains[0].gain.value;
        const [{ stop }] = sound.audioContext.oscillators;
        // Seven tenths of the breath, and done before the next one begins.
        expect(stop.mock.calls[0][0]).toBeCloseTo(10.02 + 0.7 + 0.05);
        gains.length = 0;
        expect(chimes.tone('in', 4)).toBe(true);
        expect(quick).toBeCloseTo(gains[0].gain.value * 0.4);
        // A full breath's tone at its level of the effects volume (0.8 here), loud enough under the voice.
        expect(TONE_LEVEL).toBe(0.24);
        expect(gains[0].gain.value).toBeCloseTo(0.8 * TONE_LEVEL);
    });

    it('stops every strike at once when the session ends', () => {
        const sound = soundManager();
        const vibrate = vi.fn(() => true);
        const chimes = new BreathworkChimes({ getSound: () => sound, getNavigator: () => ({ vibrate }) });
        chimes.bell('round');
        chimes.silence();
        expect(sound.audioContext.oscillators.every((osc) => osc.stop.mock.calls.length > 1)).toBe(true);
        expect(chimes.voices.size).toBe(0);
        expect(vibrate).toHaveBeenLastCalledWith(0);
    });

    it('pulses where a device can vibrate, and only if you allow it', () => {
        const vibrate = vi.fn(() => true);
        const chimes = new BreathworkChimes({ getSound: () => null, getNavigator: () => ({ vibrate }) });
        expect(chimes.canVibrate).toBe(true);
        expect(chimes.pulse('hold')).toBe(true);
        expect(vibrate).toHaveBeenLastCalledWith(PULSES.hold);
        chimes.setVibration(false);
        expect(chimes.pulse('end')).toBe(false);
        expect(new BreathworkChimes({ getNavigator: () => ({}) }).pulse('hold')).toBe(false);
    });

    it('wakes the game\'s audio from the click that begins a session', () => {
        const sound = soundManager();
        new BreathworkChimes({ getSound: () => sound }).prime();
        expect(sound.resumeAudioContext).toHaveBeenCalledOnce();
    });
});
