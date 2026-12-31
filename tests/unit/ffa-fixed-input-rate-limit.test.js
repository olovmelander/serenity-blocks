import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { FFAGameStateP2P } from '../../src/core/multiplayer/ffa-p2p-game-state.js';
import { InputValidator } from '../../src/core/validation/input-validator.js';

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('FFA fixed-tick input rate policy', () => {
    it('retains the legacy browser-event ceiling outside fixed tick', () => {
        vi.useFakeTimers();
        vi.setSystemTime(100_000);
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const validator = new InputValidator();

        for (let index = 0; index < validator.MAX_INPUTS_PER_SECOND; index += 1) {
            const result = validator.validateInput('PEER', 'drop', { type: 'soft' }, Date.now());
            expect(result.valid).toBe(true);
        }
        const rejected = validator.validateInput('PEER', 'drop', { type: 'soft' }, Date.now());
        expect(rejected.valid).toBe(false);
    });

    it('does not wall-rate valid commands after the group progression brand', () => {
        vi.useFakeTimers();
        vi.setSystemTime(100_000);
        const validator = new InputValidator();

        for (let index = 0; index < 3000; index += 1) {
            expect(validator.validateInput(
                'PEER',
                'drop',
                { type: 'soft' },
                Date.now(),
                { exempt: true },
            ).valid).toBe(true);
        }
        expect(validator.inputCounts.has('PEER')).toBe(false);
    });

    it('opts remote traffic in only after canonical group validation', () => {
        const validateInput = vi.fn(() => ({ valid: false, reason: 'stop' }));
        const state = Object.assign(Object.create(FFAGameStateP2P.prototype), {
            isHost: true,
            _fixedTickEnabled: true,
            players: new Map([['PEER', { name: 'Peer', isAlive: true }]]),
            inputValidator: { validateInput },
            _recordNetEvent: vi.fn(),
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        state.processPlayerInput('PEER', 'move', { direction: -1 }, 1234);

        expect(validateInput).toHaveBeenCalledWith(
            'PEER',
            'move',
            { direction: -1 },
            1234,
            { exempt: false },
        );

        state.processPlayerInput(
            'PEER',
            'move',
            { direction: -1 },
            1234,
            { fixedTickCanonical: true },
        );
        expect(validateInput).toHaveBeenLastCalledWith(
            'PEER',
            'move',
            { direction: -1 },
            1234,
            { exempt: true },
        );
    });

    it('never rate-limits the host\'s own input, with or without fixed tick', () => {
        const validateInput = vi.fn(() => ({ valid: false, reason: 'stop' }));
        const state = Object.assign(Object.create(FFAGameStateP2P.prototype), {
            isHost: true,
            localPlayerId: 'HOST',
            _fixedTickEnabled: false,
            players: new Map([['HOST', { name: 'Host', isAlive: true }]]),
            inputValidator: { validateInput },
            _recordNetEvent: vi.fn(),
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        state.processPlayerInput('HOST', 'move', { direction: 1 }, 1234);
        expect(validateInput).toHaveBeenLastCalledWith('HOST', 'move', { direction: 1 }, 1234, { exempt: true });
    });

    it('accepts a peer whose clock is far off: the sequence fences stop replays', () => {
        vi.useFakeTimers();
        vi.setSystemTime(100_000);
        const validator = new InputValidator();
        expect(validator.validateInput('PEER', 'move', { direction: 1 }, Date.now() + 6000).valid).toBe(true);
        expect(validator.validateInput('PEER', 'move', { direction: -1 }, Date.now() - 60_000).valid).toBe(true);
    });
});

describe('host arrival window', () => {
    function setup() {
        vi.useFakeTimers();
        vi.setSystemTime(100_000);
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const validator = new InputValidator();
        const move = (id = 'P1') => validator.validateInput(id, 'move', { direction: 1 }, Date.now());
        for (let i = 0; i < 300; i++) expect(move().valid).toBe(true);
        return { validator, move };
    }

    it('restores input after one elapsed second across a backward host clock step', () => {
        const { validator, move } = setup();
        vi.setSystemTime(Date.now() - 60_000);
        vi.advanceTimersByTime(999);
        expect(move().valid).toBe(false);
        vi.advanceTimersByTime(1);
        expect(move().valid).toBe(true);
        expect(validator.getPlayerStats('P1').recentInputs).toBe(2);
    });

    it('keeps the full rate limit across a forward host clock step', () => {
        const { validator, move } = setup();
        vi.setSystemTime(Date.now() + 60_000);
        expect(move()).toEqual({ valid: false, reason: 'Too many inputs (301 in 1s)' });
        expect(move('P2').valid).toBe(true);
        validator.resetPlayer('P1');
        expect(move().valid).toBe(true);
        expect(validator.getPlayerStats('P2').recentInputs).toBe(1);
        validator.reset();
        expect(validator.inputCounts.size).toBe(0);
    });

    it('counts denied inputs until their own expiry and expires idle statistics', () => {
        const { validator, move } = setup();
        vi.advanceTimersByTime(500);
        for (let i = 0; i < 300; i++) expect(move().valid).toBe(false);
        vi.advanceTimersByTime(500);
        expect(move()).toEqual({ valid: false, reason: 'Too many inputs (301 in 1s)' });
        vi.advanceTimersByTime(500);
        expect(move().valid).toBe(true);
        vi.advanceTimersByTime(1000);
        expect(validator.getPlayerStats('P1')).toMatchObject({ recentInputs: 0, avgInputRate: 0 });
    });

    it('matches the rolling arrival count across dense bursts, wraparound and idle gaps', () => {
        const { validator, move } = setup();
        let recent = Array(300).fill(0);
        let clock = 0;
        for (let i = 1; i <= 4096; i++) {
            const step = i % 1341 === 0 ? 1500 : Number(i % 7 !== 0);
            vi.advanceTimersByTime(step);
            clock += step;
            const cutoff = clock - 1000;
            recent = recent.filter((at) => at > cutoff);
            recent.push(clock);
            const { valid, reason } = move();
            expect(valid).toBe(recent.length <= 300);
            if (!valid) expect(reason).toBe(`Too many inputs (${recent.length} in 1s)`);
            expect(validator.getPlayerStats('P1').recentInputs).toBe(recent.length);
        }
    });
});
