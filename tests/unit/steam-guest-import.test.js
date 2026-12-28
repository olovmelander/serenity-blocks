import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { showHighScoresModal } from '../../src/ui/modals.js';
import { SteamLeaderboardPanel } from '../../src/ui/components/steam-leaderboard-panel.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { ODYSSEY_SAVE_VERSION } from '../../src/core/odyssey/odyssey-progress-schema.js';

vi.mock('../../src/core/steam/steam-service.js', () => ({
    default: { capabilities: { leaderboards: true }, on: vi.fn() },
}));

const key = 'serenityBlocks_odysseyProgress';
const account = {
    version: ODYSSEY_SAVE_VERSION,
    completedLevels: { 1: { stars: 3 }, 2: { stars: 3 } },
    unlockedLevels: [1, 2, 3],
};
const guest = {
    version: ODYSSEY_SAVE_VERSION,
    journeyStartedAt: '2026-11-01T00:00:00.000Z',
    completedLevels: { 1: { stars: 1 }, 3: { stars: 2 } },
    unlockedLevels: [1, 2, 3, 4],
};

async function clickImport(local, imported, fault) {
    const disk = new Map([[key, JSON.stringify(local)]]);
    vi.stubGlobal('localStorage', {
        getItem: (name) => disk.get(name) ?? null,
        setItem(name, value) {
            if (fault === 'quota' && name === key) throw new Error('full');
            disk.set(name, value);
        },
    });
    const sync = new SteamCloudSyncManager();
    const uploads = vi.spyOn(sync, 'queueUpload').mockResolvedValue();
    const invoke = vi.fn(async () => ({ odyssey: JSON.stringify(imported) }));
    vi.stubGlobal('window', {
        cloudSyncManager: fault === 'startup' ? null : sync,
        electronAPI: { isPackaged: true, invoke },
    });
    let button;
    let click;
    const element = () => ({
        classList: { toggle() {}, contains: () => false },
        setAttribute() {},
        appendChild() {},
        contains: () => false,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener(type, fn) {
            if (type === 'click' && this.className?.includes('hs-import')) {
                button = this;
                click = fn;
            }
        },
    });
    const elements = { 'high-scores-list': element(), 'statistics-section': element() };
    vi.stubGlobal('document', { getElementById: (id) => elements[id] || null, createElement: element });
    vi.spyOn(SteamLeaderboardPanel.prototype, 'mount').mockImplementation(() => {});
    vi.spyOn(SteamLeaderboardPanel.prototype, 'destroy').mockImplementation(() => {});
    await showHighScoresModal({ show() {} }, {
        getTopScores: async () => [],
        getStatistics: async () => ({ totalGames: 0 }),
        importHighScores: vi.fn(),
    }, null, { mode: 'single' });
    const target = button;
    await click();
    expect(invoke).toHaveBeenCalledWith('desktop:import-local-records');
    return { target, uploads, saved: JSON.parse(disk.get(key)) };
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Records guest progress import', () => {
    it.each([null, '2026-10-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'])(
        'adds clears and keeps account stars and journey %s',
        async (journeyStartedAt) => {
            const { saved, uploads } = await clickImport({ ...account, journeyStartedAt }, guest);
            expect(saved.journeyStartedAt).toBe(journeyStartedAt);
            expect(saved.completedLevels).toMatchObject({ 1: { stars: 3 }, 2: { stars: 3 }, 3: { stars: 2 } });
            expect(saved.statistics.totalStars).toBe(8);
            expect(uploads).toHaveBeenCalledWith('odyssey.json');
        },
    );

    it.each(['startup', 'quota', 'future', 'invalid'])('offers a retry on %s without uploading', async (fault) => {
        const incoming = { ...guest };
        if (fault === 'future') incoming.version++;
        if (fault === 'invalid') incoming.journeyStartedAt = 'invalid';
        const { target, saved, uploads } = await clickImport(account, incoming, fault);
        expect(saved).toEqual(account);
        expect(target.disabled).toBe(false);
        expect(target.textContent).toBe('Retry local import');
        expect(uploads).not.toHaveBeenCalled();
    });
});
