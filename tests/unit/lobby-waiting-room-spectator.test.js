/**
 * The waiting room for someone who came to watch: no Ready to press (a spectator is not in
 * the roster, so the button did nothing), and a line that says what happens next.
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { LobbyWaitingRoom } from '../../src/ui/lobby-waiting-room.js';

function makeRoom(gameState) {
    const nodes = {};
    const el = () => ({
        hidden: false,
        textContent: '',
        innerHTML: '',
        className: '',
        classList: { toggle() {} },
        getAttribute() { return null; },
        setAttribute() {},
    });
    const room = Object.assign(Object.create(LobbyWaitingRoom.prototype), {
        gameState,
        container: {
            classList: { add: vi.fn(), remove: vi.fn() },
            querySelector: (selector) => {
                nodes[selector] = nodes[selector] || el();
                return nodes[selector];
            },
        },
    });
    return { room, node: (id) => nodes[`#${id}`] };
}

const roster = () => new Map([
    ['H', { steamId: 'H', name: 'Host', isReady: true }],
    ['P', { steamId: 'P', name: 'Peer', isReady: false }],
]);

describe('waiting room: watching', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('replaces Ready with Start before showing the returning room to a new host', () => {
        vi.useFakeTimers();
        const game = {
            isHost: false,
            localPlayerId: 'P',
            players: roster(),
            matchConfig: { maxPlayers: 8, endCondition: 'frags', endConditionValue: 20 },
            network: { hostSteamId: 'H' },
            getLocalPlayer: () => game.players.get('P'),
        };
        const { room, node } = makeRoom(game);
        room.updatePlayerList = vi.fn();
        try {
            room.show();
            expect(node('ready-btn')?.hidden).toBe(false);
            expect(node('start-match-btn')?.hidden).toBe(true);
            room.hide();
            game.isHost = true;
            game.network.hostSteamId = 'P';
            game.players.delete('H');
            room.show();
            expect(node('host-name-value').textContent).toBe('Peer');
            expect(node('ready-btn').hidden).toBe(true);
            expect(node('start-match-btn').hidden).toBe(false);
            expect(node('start-match-btn').disabled).toBe(true);
            expect(node('ready-progress-label').textContent).toBe('1 of 1 ready');
        } finally {
            room.hide();
        }
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores late actions after closing, including a second Start as countdown begins', () => {
        const game = {
            isHost: true,
            players: roster(),
            network: { hostSteamId: 'H' },
            getLocalPlayer: () => game.players.get('H'),
            setReady: vi.fn(),
            startMatch: vi.fn(),
        };
        const { room } = makeRoom(game);
        room.isVisible = true;
        room.addChatMessage = vi.fn();
        room.updateUI = vi.fn();
        room._logRosterChanges = vi.fn();
        room.toggleReady();
        room.startMatch();
        room.startMatch();
        game.isHost = false;
        room.toggleReady();
        expect(game.startMatch).toHaveBeenCalledOnce();
        expect(game.setReady).not.toHaveBeenCalled();
    });

    it('offers a spectator nothing to ready, and says the host starts the match', () => {
        const { room, node } = makeRoom({
            isHost: false,
            isSpectator: true,
            players: roster(),
            network: { hostSteamId: 'H' },
            getLocalPlayer: () => null,
            getSpectatorCount: () => 1,
        });
        room.updateControls();
        expect(node('ready-btn').hidden).toBe(true);
        expect(node('start-match-btn').hidden).toBe(true);
        expect(node('waiting-text').textContent).toBe('You are watching. The match starts when the host is ready.');
        expect(node('ready-progress-label').textContent).toBe('1 of 2 ready · 1 watching');
    });

    it('still gives a player their Ready', () => {
        const { room, node } = makeRoom({
            isHost: false,
            isSpectator: false,
            players: roster(),
            network: { hostSteamId: 'H' },
            getLocalPlayer: () => ({ steamId: 'P', isReady: false }),
        });
        room.updateControls();
        expect(node('ready-btn').hidden).toBe(false);
        expect(node('ready-btn').textContent).toBe('Ready');
        expect(node('waiting-text').textContent).toBe('Press Ready when you are set.');
    });
});
