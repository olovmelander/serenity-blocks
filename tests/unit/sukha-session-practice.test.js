import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    BreathworkSessionManager, HOLD_REMINDER_SECONDS, MAX_OPEN_HOLD_SECONDS,
} from '../../src/ui/effects/breathwork-session-manager.js';
import { worldCuePairs } from '../../src/ui/effects/breathing/breath-catalogue.js';
import { createCueDraw } from '../../src/ui/effects/breathing/cue-variety.js';

let manager;
let indicator;
let hidden;
let docListeners;

const RETENTION = 2;
const RECOVERY = 3;
/** A repeatable stand-in for Math.random. */
const seeded = (seed = 7) => {
    let state = seed;
    return () => {
        state = (state * 16807) % 2147483647;
        return (state - 1) / 2147483646;
    };
};
/** One breath phase begins: the cue the voice speaks on it. */
const cueOn = (part) => {
    manager._onBreathPhaseChange(part);
    return manager.audioManager.playCue.mock.lastCall[0];
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    hidden = false;
    docListeners = new Map();
    vi.stubGlobal('document', {
        get hidden() { return hidden; },
        addEventListener: (type, handler) => docListeners.set(type, handler),
        removeEventListener: (type) => docListeners.delete(type),
    });
    vi.stubGlobal('Audio', class {
        constructor() {
            this.pause = vi.fn();
            this.play = vi.fn().mockResolvedValue();
            this.load = vi.fn();
            this.removeAttribute = vi.fn();
        }
    });
    indicator = Object.fromEntries([
        'setExternalControl', 'setSessionTheme', 'setSessionPhase', 'setPrompt', 'setTechnique',
        'overridePattern', 'start', 'stop', 'pause', 'resume', 'showProgress', 'updateProgress',
        'setJourney', 'setGuidance', 'setIntention', 'showChapter', 'announce', 'setCueWords',
    ].map((name) => [name, vi.fn()]));
    indicator.pattern = [4, 0, 4, 0];
    manager = new BreathworkSessionManager(indicator);
    // The first take of every cue, unless a test asks for variety; every line recorded, and of
    // unknown length (so it fits any breath), unless a test says otherwise.
    manager.cueDraw = createCueDraw(() => 0);
    manager.audioManager.resolveClip = (id) => `voices/${id}.mp3`;
    manager.audioManager.clipSeconds = () => null;
    manager.audioManager.preloadSession = vi.fn().mockResolvedValue();
    manager.audioManager.playVoiceWithCallback = vi.fn();
    manager.audioManager.playVoice = vi.fn();
    manager.audioManager.playCue = vi.fn();
});

afterEach(() => {
    manager.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

/** Start a session and jump to one of its stages. */
function at(sessionId, index, options) {
    manager.startSession(sessionId, vi.fn(), vi.fn(), options);
    manager.currentPhaseIndex = index;
    manager._runPhase();
}

describe('open holds', () => {
    it('lets you end a Base hold when you breathe in, and measures it', async () => {
        at('BASE', RETENTION);
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'open-hold' });
        expect(indicator.announce)
            .toHaveBeenLastCalledWith('Hold on empty lungs. Breathe in whenever you want to: press Space or tap.');
        // A tap meant for the stage before cannot end the hold in its first moment.
        expect(manager.breathe()).toBe(false);
        await vi.advanceTimersByTimeAsync(60000);
        expect(manager.holdState.ready).toBe(true);
        expect(indicator.announce).toHaveBeenLastCalledWith('Breathe in whenever you are ready.');
        expect(manager.currentPhaseIndex).toBe(RETENTION);
        await vi.advanceTimersByTimeAsync(12000);
        indicator.onControl('breathe');
        expect(manager.currentPhaseIndex).toBe(RECOVERY);
        expect(manager.measure.holds).toEqual([{
            round: 1, seconds: 72, suggested: 60, mode: 'open', endedBy: 'you',
        }]);
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'paced' });
    });

    it('says to breathe in now at the limit, the same in every round, and moves to the recovery breath', async () => {
        expect(MAX_OPEN_HOLD_SECONDS).toBe(90);
        at('ELIXIR', RETENTION + 3);
        await vi.advanceTimersByTimeAsync(89000);
        expect(manager.currentPhaseIndex).toBe(RETENTION + 3);
        expect(indicator.showChapter).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Breathe in now' }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(manager.currentPhaseIndex).toBe(RECOVERY + 3);
        expect(manager.measure.holds[0]).toMatchObject({ seconds: 90, endedBy: 'limit' });
        // A distinct cue on screen and for a screen reader, beside the recovery breath's own.
        expect(indicator.showChapter).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Breathe in now' }));
        expect(indicator.announce).toHaveBeenLastCalledWith('Breathe in now. One full breath in.');
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'paced' });
    });

    it('gives every hold the same reminder, never a longer one to reach round by round', () => {
        expect(HOLD_REMINDER_SECONDS).toBe(60);
        Object.entries(manager.SESSIONS).forEach(([id, session]) => {
            session.phases.filter((phase) => phase.type === 'retention').forEach((phase) => {
                expect(phase.duration, `${id} round ${phase.round}`).toBe(HOLD_REMINDER_SECONDS);
            });
        });
        expect(HOLD_REMINDER_SECONDS).toBeLessThan(MAX_OPEN_HOLD_SECONDS);
    });

    it('does not show a card at the limit when you breathed in yourself', async () => {
        at('BASE', RETENTION);
        await vi.advanceTimersByTimeAsync(20000);
        manager.breathe();
        expect(manager.currentPhaseIndex).toBe(RECOVERY);
        expect(indicator.showChapter).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Breathe in now' }));
    });

    it('keeps the hold paused when you pause, then measures only the time you held', async () => {
        at('BASE', RETENTION);
        await vi.advanceTimersByTimeAsync(30000);
        manager.pauseSession();
        expect(manager.breathe()).toBe(false);
        await vi.advanceTimersByTimeAsync(600000);
        manager.resumeSession();
        await vi.advanceTimersByTimeAsync(10000);
        manager.breathe();
        expect(manager.measure.holds[0].seconds).toBe(40);
    });

    it('has no timed holds: an old choice of them is ignored, and the hold ends when you breathe in', async () => {
        at('BASE', RETENTION, { openHolds: false });
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'open-hold' });
        await vi.advanceTimersByTimeAsync(5000);
        expect(manager.breathe()).toBe(true);
        expect(manager.currentPhaseIndex).toBe(RECOVERY);
        expect(manager.measure.holds[0]).toMatchObject({ seconds: 5, mode: 'open', endedBy: 'you' });
    });

    it('reports no clock for a hold: only whether its reminder has sounded', async () => {
        const progress = vi.fn();
        manager.startSession('BASE', progress, vi.fn());
        manager.currentPhaseIndex = RETENTION;
        manager._runPhase();
        await vi.advanceTimersByTimeAsync(30000);
        const report = progress.mock.lastCall[0];
        expect(report).toMatchObject({ phase: 'retention', holdReady: false, phaseProgress: 1 });
        expect(report).not.toHaveProperty('holdElapsed');
        expect(report).not.toHaveProperty('holdSuggested');
        const shown = indicator.updateProgress.mock.lastCall[0];
        expect(shown).not.toHaveProperty('holdElapsed');
        expect(shown).not.toHaveProperty('holdSuggested');
        await vi.advanceTimersByTimeAsync(31000);
        expect(progress.mock.lastCall[0].holdReady).toBe(true);
    });
});

describe('what each stage says', () => {
    it('teaches Rest\'s four-seven-eight step by step, with a drift between rounds and its holds named', () => {
        expect(manager.SESSIONS.REST.phases.map((phase) => phase.pattern?.join('-') || phase.type)).toEqual([
            'grounding', '4-0-8-0', '4-0-8-0', '4-4-8-0', '4-4-8-0', '4-7-8-0', 'integration',
        ]);
        at('REST', 3);
        indicator.pattern = [4, 4, 8, 0];
        manager.audioManager.isVoicePending = false;
        manager.forcedGuidanceRemaining = 3;
        manager._onBreathPhaseChange('inhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('cues_rest/in');
        manager._onBreathPhaseChange('hold1');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('cues_rest/hold');
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('cues_rest/out');
        at('REST', 4);
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'carry', seconds: 32, hint: 'On your own now: in, hold, out' });
    });

    it('speaks a world\'s own cue words once the plain words have taught the rhythm', () => {
        at('FIRST', 1);
        indicator.pattern = [5, 0, 5, 0];
        manager.audioManager.isVoicePending = false;
        manager.cycleIsTeaching = false;
        manager.currentCycleIsGuidance = true;
        manager.forcedGuidanceRemaining = 0;
        manager.breathCycleCount = 4;
        manager._onBreathPhaseChange('inhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('worlds/coherence_in');
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('worlds/coherence_out');
        manager.forcedGuidanceRemaining = 3;
        manager._onBreathPhaseChange('inhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('cues_first/in');
    });

    it('opens a guided run with the plain words, then varies them, never the same take twice running', () => {
        at('FIRST', 1);
        manager.cueDraw = createCueDraw(seeded());
        indicator.pattern = [5, 0, 5, 0];
        manager.audioManager.isVoicePending = false;
        const spoken = { inhale: [], exhale: [] };
        const RUNS = 10;
        for (let run = 0; run < RUNS; run += 1) {
            manager.forcedGuidanceRemaining = 3;
            for (let breath = 0; breath < 3; breath += 1) {
                spoken.inhale.push(cueOn('inhale'));
                spoken.exhale.push(cueOn('exhale'));
            }
        }
        for (let run = 0; run < RUNS; run += 1) {
            expect(['cues_first/in', 'cues_first/in_2']).toContain(spoken.inhale[run * 3]);
            expect(['cues_first/out', 'cues_first/out_2']).toContain(spoken.exhale[run * 3]);
        }
        Object.values(spoken).forEach((list) => {
            list.forEach((id, index) => { if (index) expect(id, `breath ${index}`).not.toBe(list[index - 1]); });
            // All six of First Breath's takes, and no other session's.
            expect(new Set(list).size).toBe(6);
            list.forEach((id) => expect(id).toMatch(/^cues_first\//));
        });
    });

    it('keeps a world\'s couplet together, shows the guide the words spoken, and moves on to another', () => {
        at('FIRST', 1);
        manager.cueDraw = createCueDraw(seeded());
        indicator.pattern = [5, 0, 5, 0];
        manager.audioManager.isVoicePending = false;
        manager.forcedGuidanceRemaining = 0;
        const couplets = new Map(worldCuePairs('coherence').map((pair) => [pair.in, pair]));
        const heard = [];
        for (let breath = 0; breath < 6; breath += 1) {
            manager.breathCycleCount = 4 + breath * 5; // the next breath is a fifth one
            const couplet = couplets.get(cueOn('inhale'));
            expect(couplet).toBeTruthy();
            expect(indicator.setCueWords).toHaveBeenLastCalledWith({ in: couplet.words[0] });
            expect(cueOn('exhale')).toBe(couplet.out);
            expect(indicator.setCueWords).toHaveBeenLastCalledWith({ out: couplet.words[1] });
            heard.push(couplet.in);
        }
        heard.forEach((id, index) => { if (index) expect(id).not.toBe(heard[index - 1]); });
        expect(new Set(heard).size).toBe(couplets.size);
    });

    it('says "out" on the fire breath\'s two-second out-breath, and leaves a quicker one to its light and tone', () => {
        at('ELIXIR', 1);
        indicator.pattern = [3, 0, 2, 0];
        manager.audioManager.isVoicePending = false;
        manager.forcedGuidanceRemaining = 3;
        manager._onBreathPhaseChange('inhale');
        expect(manager.audioManager.playCue).toHaveBeenCalledExactlyOnceWith('cues_elixir/round_in');
        // A guided run opens on the plain words: "Fully in", then "Let it go".
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).toHaveBeenLastCalledWith('cues_elixir/round_out');
        expect(manager.audioManager.playCue).toHaveBeenCalledTimes(2);
        // One second out has no room for words.
        indicator.pattern = [3, 0, 1, 0];
        manager._onBreathPhaseChange('inhale');
        manager.audioManager.playCue.mockClear();
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).not.toHaveBeenCalled();
    });

    it('names the hold and the rest in the session\'s own words, then in the world\'s, and shows them', () => {
        at('FLOW', 1); // The Square, in Sacred Geometry
        indicator.pattern = [4, 4, 4, 4];
        manager.audioManager.isVoicePending = false;
        manager.forcedGuidanceRemaining = 3;
        expect(cueOn('inhale')).toBe('cues_flow/in');
        // A plain opener can still tell you how to breathe.
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ in: 'Breathe in, evenly' });
        expect(cueOn('hold1')).toBe('cues_flow/hold');
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ hold: 'Hold' });
        expect(cueOn('exhale')).toBe('cues_flow/out');
        expect(cueOn('hold2')).toBe('cues_flow/rest');
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ rest: 'Rest' });
        // A fifth breath, once the rhythm is learned: the world's words for all four parts.
        manager.forcedGuidanceRemaining = 0;
        manager.breathCycleCount = 4;
        expect(cueOn('inhale')).toBe('worlds/box-breathing_in');
        expect(cueOn('hold1')).toBe('worlds/box-breathing_hold');
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ hold: 'Across the top' });
        expect(cueOn('exhale')).toBe('worlds/box-breathing_out');
        expect(cueOn('hold2')).toBe('worlds/box-breathing_rest');
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ rest: 'Along the base' });
    });

    it('says only a take the breath has room for, and the tone carries a breath with none', () => {
        at('FIRST', 1);
        indicator.pattern = [5, 0, 5, 0];
        manager.audioManager.isVoicePending = false;
        // One of First Breath's in-takes is short enough for this breath; no out-take is.
        manager.audioManager.clipSeconds = (id) => (id === 'cues_first/in_4' ? 2 : 9);
        manager.forcedGuidanceRemaining = 3;
        expect(cueOn('inhale')).toBe('cues_first/in_4');
        expect(indicator.setCueWords).toHaveBeenLastCalledWith({ in: 'Let the breath arrive' });
        manager.audioManager.playCue.mockClear();
        manager.chimes.tone = vi.fn();
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).not.toHaveBeenCalled();
        expect(manager.chimes.tone).toHaveBeenCalledWith('out', 5);
    });

    it('plays the breath tone on every breath in and out it leads, beside the voice, whatever Bells says', () => {
        const tones = () => manager.chimes.tone.mock.calls.map((call) => call.join(' '));
        const breathe = () => ['inhale', 'hold1', 'exhale', 'hold2']
            .forEach((part) => manager._onBreathPhaseChange(part));
        at('ELIXIR', 1, { sounds: false });
        manager.chimes.tone = vi.fn();
        indicator.pattern = [3, 0, 2, 0];
        manager.audioManager.isVoicePending = false;
        manager.forcedGuidanceRemaining = 3;
        breathe();
        // "Fully in" and "Let it go", with the tone rising and falling under them.
        expect(manager.audioManager.playCue.mock.calls).toEqual([['cues_elixir/round_in'], ['cues_elixir/round_out']]);
        expect(tones()).toEqual(['in 3', 'out 2']);
        // A recovery breath has its tones, and its release.
        at('ELIXIR', 3);
        manager.chimes.tone = vi.fn();
        indicator.pattern = [2, 11, 2, 0];
        breathe();
        expect(tones()).toEqual(['in 2', 'out 2']);
        // So does a carry's rhythm, kept on your own.
        at('TIDE', 2);
        manager.chimes.tone = vi.fn();
        indicator.pattern = [4, 0, 4, 0];
        breathe();
        expect(tones()).toEqual(['in 4', 'out 4']);
        // A hold, an arrival at your own pace and the closing rest lead no breath, so no tone.
        [['ELIXIR', 2], ['FIRST', 0], ['ELIXIR', 10]].forEach(([sessionId, index]) => {
            at(sessionId, index);
            manager.chimes.tone = vi.fn();
            breathe();
            expect(manager.chimes.tone, `${sessionId} ${index}`).not.toHaveBeenCalled();
        });
    });

    it('keeps one session\'s words out of another', () => {
        const heard = (sessionId, index, pattern) => {
            at(sessionId, index);
            indicator.pattern = pattern;
            manager.audioManager.isVoicePending = false;
            manager.forcedGuidanceRemaining = 3;
            const said = [cueOn('inhale'), cueOn('exhale')];
            manager.stopSession();
            return said;
        };
        expect(heard('TIDE', 1, [4, 0, 4, 0])).toEqual(['cues_tide/in', 'cues_tide/out']);
        expect(heard('ROOTS', 1, [4, 1, 6, 0])).toEqual(['cues_roots/in', 'cues_roots/out']);
        expect(heard('BASE', 0, [5, 2, 5, 2])).toEqual(['cues_base/settle_in', 'cues_base/settle_out']);
        expect(heard('BASE', 1, [4, 0, 4, 0])).toEqual(['cues_base/round_in', 'cues_base/round_out']);
    });

    it('lets a recovery breath go with its "release" on the out-breath', () => {
        at('BASE', RECOVERY);
        manager._onBreathPhaseChange('inhale');
        expect(manager.audioManager.playCue).not.toHaveBeenCalled();
        manager._onBreathPhaseChange('exhale');
        expect(manager.audioManager.playCue).toHaveBeenCalledExactlyOnceWith('cues_base/release_out');
    });

    it('speaks the intention you chose once the arrival\'s words are done, and none when you chose none', async () => {
        manager.audioManager.playVoiceWithCallback.mockImplementation((id, done) => done());
        const intention = { id: 'calm', label: 'Find calm', clip: 'intentions/base_calm' };
        at('BASE', 0, { intention });
        expect(indicator.setIntention).toHaveBeenCalledWith('Find calm');
        await vi.advanceTimersByTimeAsync(7000);
        expect(manager.audioManager.playVoice).toHaveBeenCalledExactlyOnceWith('intentions/base_calm');

        manager.audioManager.playVoice.mockClear();
        at('BASE', 0);
        await vi.advanceTimersByTimeAsync(20000);
        expect(manager.audioManager.playVoice).not.toHaveBeenCalled();
    });

    it('protects the chosen intention and never cuts a breath cue short for encouragement', async () => {
        const audio = manager.audioManager;
        audio.playVoiceWithCallback.mockImplementation((id, done) => done());
        at('BASE', 0, { intention: { clip: 'intentions/base_calm' } });
        await vi.advanceTimersByTimeAsync(3900);
        manager._onBreathPhaseChange('inhale');
        expect(audio.playCue).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(3100);
        expect(audio.playVoice).toHaveBeenCalledExactlyOnceWith('intentions/base_calm');
        manager._onBreathPhaseChange('exhale');
        expect(audio.playCue).not.toHaveBeenCalled();
        manager._onBreathPhaseChange('inhale');
        expect(audio.playCue).toHaveBeenCalledOnce();
        audio.cuePlaying = true;
        manager._sayIfQuiet('encouragement/doing_well');
        expect(audio.playVoice).toHaveBeenCalledOnce();
    });

    it('lets the breath cues speak once a stage\'s words are done, even when none are recorded', () => {
        manager.audioManager.playVoiceWithCallback.mockImplementation((id, done) => done());
        at('FIRST', 1);
        expect(manager.audioManager.isVoicePending).toBe(false);
    });

    it('turns the last moments of the rest into coming back, with the spoken lines kept clear of it', async () => {
        manager.audioManager.playVoiceWithCallback.mockImplementation((id, done) => done());
        at('BASE', 10);
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'natural', seconds: 300 });
        expect(indicator.overridePattern).toHaveBeenLastCalledWith([4, 1, 6, 1]);
        await vi.advanceTimersByTimeAsync(285999);
        expect(manager.audioManager.playVoice).toHaveBeenCalledTimes(6);
        expect(manager.audioManager.playVoice).toHaveBeenLastCalledWith('encouragement/proud');
        await vi.advanceTimersByTimeAsync(1);
        expect(manager.audioManager.playVoice).toHaveBeenLastCalledWith('closings/wake');
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({
            mode: 'closing', phase: 'Come back gently', hint: 'Open your eyes when you are ready',
        });
        expect(indicator.setPrompt).toHaveBeenLastCalledWith('Coming Back', expect.stringContaining('open your eyes'));
    });

    it('ends the evening sessions into sleep, with no bell to wake you', async () => {
        const ring = vi.spyOn(manager.chimes, 'bell');
        at('REST', 6);
        manager._closing();
        expect(indicator.setPrompt).toHaveBeenLastCalledWith('Drifting Off', expect.stringContaining('Let sleep come'));
        expect(indicator.setGuidance).toHaveBeenLastCalledWith({ mode: 'closing', phase: 'Let sleep come', hint: 'Stay as long as you like' });
        ring.mockClear();
        manager._completeSession();
        expect(ring).not.toHaveBeenCalledWith('end');
        at('BASE', 10);
        ring.mockClear();
        manager._completeSession();
        expect(ring).toHaveBeenCalledWith('end');
    });

    it('shows each round\'s card as it begins', () => {
        at('ELIXIR', 4);
        expect(indicator.showChapter).toHaveBeenLastCalledWith({ eyebrow: 'Round 2 of 3', title: 'Stoke the Fire', note: '30 breaths' });
        expect(indicator.announce).toHaveBeenLastCalledWith('Round 2 of 3. Stoke the Fire. 30 breaths.');
    });
});

describe('what you practised', () => {
    it('reports breaths, rounds and holds as they happened', async () => {
        manager.SESSIONS.TEST = {
            name: 'Test',
            totalRounds: 1,
            phases: [
                {
                    type: 'active', breaths: 5, pattern: [1, 0, 1, 0], round: 1,
                },
                {
                    type: 'retention', duration: 10, round: 1,
                },
                { type: 'recovery', duration: 4, round: 1 },
            ],
        };
        const done = vi.fn();
        manager.startSession('TEST', vi.fn(), done);
        await vi.advanceTimersByTimeAsync(10000 + 14000);
        manager.breathe();
        await vi.advanceTimersByTimeAsync(4000);
        expect(done).toHaveBeenCalledOnce();
        expect(done.mock.calls[0][0]).toMatchObject({
            sessionId: 'TEST',
            completed: true,
            rounds: 1,
            breaths: 5,
            totalDuration: 28,
            holds: [{
                round: 1, seconds: 14, suggested: 10, mode: 'open', endedBy: 'you',
            }],
        });
    });

    it('can tell an ended session what it held so far', async () => {
        at('BASE', 1);
        await vi.advanceTimersByTimeAsync(81000);
        const snapshot = manager.snapshot();
        expect(snapshot).toMatchObject({ sessionId: 'BASE', completed: false, breaths: 10 });
        manager.stopSession();
        expect(manager.snapshot()).toBeNull();
    });
});

describe('a session waits for you', () => {
    it('holds while the Hub or an end question is over it, and goes on when they leave', () => {
        at('BASE', 1);
        manager.suspend('hub');
        expect(manager.isPaused).toBe(true);
        manager.suspend('confirm');
        manager.unsuspend('hub');
        expect(manager.isPaused).toBe(true);
        manager.unsuspend('confirm');
        expect(manager.isPaused).toBe(false);
        // A pause you chose is yours: the Hub closing does not undo it.
        indicator.onControl('pause');
        manager.suspend('hub');
        manager.unsuspend('hub');
        expect(manager.isPaused).toBe(true);
    });

    it('pauses when the page is hidden and waits for you to resume', () => {
        at('BASE', 1);
        hidden = true;
        docListeners.get('visibilitychange')();
        expect(manager.isPaused).toBe(true);
        hidden = false;
        docListeners.get('visibilitychange')();
        expect(manager.isPaused).toBe(true);
        manager.unsuspend('hub');
        expect(manager.isPaused).toBe(true);
        indicator.onControl('resume');
        expect(manager.isPaused).toBe(false);
        manager.stopSession();
        expect(docListeners.has('visibilitychange')).toBe(false);
    });

    it('keeps the screen awake while a session runs, and lets it sleep when paused or done', async () => {
        const release = vi.fn().mockResolvedValue();
        const request = vi.fn().mockResolvedValue({ release });
        vi.stubGlobal('navigator', { wakeLock: { request } });
        at('BASE', 1);
        await Promise.resolve();
        await Promise.resolve();
        expect(request).toHaveBeenCalledWith('screen');
        manager.pauseSession();
        expect(release).toHaveBeenCalledOnce();
        manager.resumeSession();
        await Promise.resolve();
        await Promise.resolve();
        expect(request).toHaveBeenCalledTimes(2);
        manager.stopSession();
        expect(release).toHaveBeenCalledTimes(2);
    });
});

describe('getting a session ready', () => {
    it('prepares the world its first stage is set in, before the session starts', () => {
        indicator.prepare = vi.fn();
        manager.prepareSession('BASE');
        // Base arrives in the forest (SESSION_WORLDS.BASE.grounding).
        expect(indicator.prepare).toHaveBeenCalledWith('forest-breath');
        manager.prepareSession('FIRST');
        expect(indicator.prepare).toHaveBeenLastCalledWith('zen-garden');
    });

    it('prepares nothing for an unknown session or while one runs', () => {
        indicator.prepare = vi.fn();
        manager.prepareSession('NOPE');
        expect(indicator.prepare).not.toHaveBeenCalled();
        at('BASE', 1);
        manager.prepareSession('TIDE');
        expect(indicator.prepare).not.toHaveBeenCalled();
    });
});

describe('the next stage\'s world', () => {
    it('is built ahead while each stage breathes, and nothing after the last', () => {
        indicator.prepareNext = vi.fn();
        const { phases } = manager.SESSIONS.BASE;
        manager.startSession('BASE', vi.fn(), vi.fn());
        // The forest arrival: next comes the first round, in the storm.
        expect(indicator.setTechnique).toHaveBeenLastCalledWith('forest-breath', false);
        expect(indicator.prepareNext).toHaveBeenLastCalledWith(manager._worldFor(phases[1], 'BASE'));
        expect(indicator.prepareNext).toHaveBeenLastCalledWith('electric-storm');
        phases.forEach((phase, index) => {
            manager.currentPhaseIndex = index;
            manager._runPhase();
            const next = phases[index + 1];
            expect(indicator.prepareNext).toHaveBeenLastCalledWith(next ? manager._worldFor(next, 'BASE') : null);
        });
    });
});
