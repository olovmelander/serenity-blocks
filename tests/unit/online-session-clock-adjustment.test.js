import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { HostMigration, SUCCESSOR_ECHO_MS } from '../../src/core/network/host-migration.js';
import {
    DEPARTED_SEAT_HOLD_MS, holdDepartedSeat, resumeHeldSeat,
} from '../../src/core/multiplayer/ffa/presence.js';
import { checkRoundReceipt } from '../../src/core/multiplayer/ffa/round-delivery.js';

const start = Date.UTC(2030, 0, 1);
const hour = 3600000;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
});

afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
});

describe.each([-hour, hour])('wall clock correction of %i ms during a session', (change) => {
    it('waits exactly for the disputed result window after promotion', () => {
        const game = {
            isHost: true, gamePhase: 'playing', roundGeneration: 4, network: {},
        };
        const migration = new HostMigration(game);
        migration._rememberTimeout('H0', 'ticket');
        vi.advanceTimersByTime(2000);
        vi.setSystemTime(Date.now() + change);
        const announce = vi.fn();
        expect(migration.deferResult(announce)).toBe(true);
        vi.advanceTimersByTime(SUCCESSOR_ECHO_MS - 2000);
        expect(announce).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(announce).toHaveBeenCalledOnce();
        expect(migration.pendingResult).toBeNull();
    });

    it('inherits the remaining hold on a disconnected player', () => {
        const player = { steamId: 'P2' };
        const game = {
            isHost: false, players: new Map([['P2', player]]), _finalizeRemovePlayer: vi.fn(),
        };
        holdDepartedSeat(game, player, 'left');
        vi.advanceTimersByTime(3000);
        vi.setSystemTime(Date.now() + change);
        game.isHost = true;
        resumeHeldSeat(game, player);
        vi.advanceTimersByTime(DEPARTED_SEAT_HOLD_MS - 3001);
        expect(game._finalizeRemovePlayer).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(game._finalizeRemovePlayer).toHaveBeenCalledWith('P2');
    });

    it('keeps the retry cadence on a lost result', () => {
        const send = vi.fn();
        const game = {
            isHost: true,
            gamePhase: 'finished',
            roundGeneration: 4,
            lastMatchResults: { roundGeneration: 4, isGameOver: true },
            players: new Map([['P2', {}]]),
            network: { sendP2PMessage: send },
        };
        const ping = () => checkRoundReceipt(game, 'P2', { roundGeneration: 4, resultStage: 0 });
        ping();
        vi.advanceTimersByTime(1000);
        vi.setSystemTime(Date.now() + change);
        ping();
        expect(send).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(1000);
        ping();
        expect(send).toHaveBeenCalledTimes(2);
    });
});
