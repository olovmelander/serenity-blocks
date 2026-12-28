import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { observePeerRecovery } from '../../scripts/mp-soak-recovery.mjs';

function runReport(results, logs = [], options = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), 'mp-soak-'));
    try {
        writeFileSync(path.join(dir, 'raw.json'), JSON.stringify({
            players: 2, seconds: 5, startupMs: 2000, results, logs, ...options,
        }));
        return spawnSync(process.execPath, ['scripts/mp-soak.mjs', `--report=${dir}`], {
            encoding: 'utf8',
        });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

describe('multiplayer soak reports', () => {
    const host = {
        tag: 'host', local: 'H', phase: 'playing', frames: 30, own: [[1, '0:0']],
    };
    const peer = { ...host, tag: 'p1', local: 'P1' };

    it('can still read a complete older recording without a browser', () => {
        const run = runReport([host, peer]);
        expect(run.status).toBe(0);
        expect(run.stdout).toContain('host -> p1');
    });

    it('separates loading, online menu entry, lobby setup and the countdown', () => {
        const run = runReport([host, peer], [], {
            menu: true,
            lobbyMs: 200,
            entries: [
                { tag: 'host', loadMs: 630, menuMs: 12000 },
                { tag: 'p1', loadMs: 414, menuMs: 17000 },
            ],
        });
        expect(run.status).toBe(0);
        expect(run.stdout).toContain('host load=630ms menu=12000ms');
        expect(run.stdout).toContain('p1 load=414ms menu=17000ms');
        expect(run.stdout).toContain('lobby=200ms');
        expect(run.stdout).toContain('startup=2000ms');
    });

    it('does not count the same page twice in a menu entry run', () => {
        const entry = { tag: 'host', loadMs: 530, menuMs: 3600 };
        const run = runReport([host, peer], [], { menu: true, lobbyMs: 200, entries: [entry, entry] });
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('missing menu entry');
    });

    it('fails a recording that lost a packet during decoding', () => {
        const run = runReport([host, { ...peer, packetStats: { decodeFailures: 1 } }]);
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('p1 had a packet decode failure');
    });

    it('checks the requested seed even when it is zero', () => {
        const run = runReport([host, peer], [], { seed: 0, ids: [{ seed: 0 }, { seed: 1 }] });
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('initial seed mismatch');
    });

    it('requires an observed completion when the run requests live resync', () => {
        const run = runReport([host, peer], [], { probeResync: true });
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('p1 did not complete a live resync');
    });

    it('counts completed long freezes separately from an interrupted transfer', () => {
        const recovery = {
            completed: [{ ms: 1000, wait: 12 }, { ms: 999, wait: 15 }],
            cancelled: [{ ms: 2000 }],
            partial: 1,
            pendingMs: 3600,
        };
        const run = runReport([host, { ...peer, recovery }], [], {
            seed: 0, ids: [{ seed: 0 }, { seed: 0 }], suspendTheme: true, probeResync: true,
        });
        expect(run.status).toBe(0);
        expect(run.stdout).toContain('Theme suspended');
        expect(run.stdout).toContain('max=1000 >=1s=1 cancelled=1 partial=1 pendingMs=3600');
        expect(run.stdout).toContain('before READY n=2');
    });

    it('accepts a complete roster in either order and ignores unrelated timeout messages', () => {
        const run = runReport([
            { ...host, connected: ['H', 'P1'] },
            { ...peer, connected: ['P1', 'H'] },
        ], [{ tag: 'host', kind: 'console', text: 'Music timeout' }]);
        expect(run.status).toBe(0);
    });

    it.each([
        '⚠️ Host gone (timeout): electing a successor',
        '⚠️ Guest departed mid-round (timeout): knocked out, seat held',
    ])('flags a timeout even when both clients reported a winner (%s)', (text) => {
        const run = runReport([
            { ...host, phase: 'finished' },
            { ...peer, phase: 'finished' },
        ], [{ tag: 'p1', kind: 'console', text }]);
        expect(run.stdout).toContain(text);
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('player timeout');
    });

    it.each([
        ['missing page', [host]],
        ['disconnected seat', [host, { ...peer, connected: ['P1'] }]],
        ['replaced seat', [{ ...host, connected: ['H', 'P2'] }, peer]],
        ['failed join', [host, { tag: 'p1', joinFailed: true }]],
        ['still in lobby', [host, { ...peer, phase: 'lobby' }]],
        ['duplicate identity', [host, { ...peer, local: 'H' }]],
        ['empty board trace', [host, { ...peer, own: [] }]],
        ['no frames', [host, { ...peer, frames: 0 }]],
        ['page exception', [host, peer], [{ tag: 'p1', kind: 'pageerror', text: 'lost connection' }]],
    ])('fails an incomplete run with %s and retains the diagnostics', (_, results, logs) => {
        const run = runReport(results, logs);
        expect(run.stdout).toContain('players=2');
        expect(run.status).toBe(1);
        expect(run.stderr).toContain('Invalid multiplayer soak');
    });
});

describe('resync input timing', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('uses the first READY, matches the request and separates incomplete observations', () => {
        let now = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        const record = vi.fn(function recordEvent() { return this; });
        const game = { _recordNetEvent: record, peerResyncInputBarrier: { requestId: 'old' } };
        const probe = {};
        vi.stubGlobal('window', { __getFfa: () => game, __mpSoak: probe });
        observePeerRecovery();
        const emit = (t, type, requestId, role = 'peer') => {
            now = t;
            const event = `resync_input_${type}`;
            const data = { requestId, role };
            expect(game._recordNetEvent(event, data)).toBe(game);
            expect(record).toHaveBeenLastCalledWith(event, data);
        };
        emit(0, 'completed', 'old');
        emit(0, 'frozen', 'first');
        emit(20, 'ready', 'first');
        emit(200, 'completed', 'unrelated');
        emit(510, 'ready', 'first');
        emit(1000, 'completed', 'first');
        emit(2000, 'frozen', 'second');
        emit(2200, 'barrier_cancelled', 'second', 'host');
        emit(2400, 'barrier_cancelled', 'second');
        emit(3000, 'frozen', 'last');
        now = 3050;
        const recovery = probe.recovery();
        expect(recovery.completed).toEqual([{ ms: 1000, wait: 20 }]);
        expect(recovery.cancelled).toMatchObject([{ ms: 400 }]);
        expect(recovery.partial).toBe(1);
        expect(recovery.pendingMs).toBe(50);
        expect(record).toHaveBeenCalledTimes(10);
    });
});
