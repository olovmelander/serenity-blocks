import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { odysseyCatalog } from '../../src/core/odyssey/odyssey-catalog.js';
import { getOdysseyCampaignSummary } from '../../src/core/odyssey/odyssey-campaign-summary.js';
import { migrateOdysseyProgressData as migrateFromManager } from '../../src/core/odyssey/OdysseyStateManager.js';
import { migrateOdysseyProgressData, ODYSSEY_SAVE_VERSION } from '../../src/core/odyssey/odyssey-progress-schema.js';
import { ODYSSEY_PROGRESS_STORAGE_KEY } from '../../src/core/progression/theme-collection-model.js';
import { loadOdysseyRecords } from '../../src/ui/records/records-data.js';

afterEach(() => vi.unstubAllGlobals());

describe('Odyssey metadata before the first playable board', () => {
    const registry = getLevelRegistry();

    it('uses the same public ids, reward themes and labels as every assembled orb', () => {
        expect(odysseyCatalog.getAllLevels()).toEqual(registry.getAllLevels().map((level) => ({
            id: level.id,
            name: level.name,
            chapter: level.chapter,
            theme: { primary: level.theme.primary },
        })));
    });

    it('keeps menu chapters in campaign order including the rival at each end', () => {
        expect(odysseyCatalog.getAllChapters()).toEqual(registry.getAllChapters().map((chapter) => ({
            id: chapter.id,
            name: chapter.name,
            levels: registry.getLevelsInChapter(chapter.id).map((level) => level.id),
        })));
    });

    it('shares the exact migration with gameplay', () => {
        expect(migrateOdysseyProgressData).toBe(migrateFromManager);
    });

    it('counts Records with the same exclusions, mastery order and stars as the registry', async () => {
        const finished = registry.getAllLevels().filter(({ id }) => id <= 11 || id % 2 === 0);
        const stars = new Map(finished.map(({ id }) => [id, id % 4]));
        const completedLevels = Object.fromEntries([...stars].map(([id, value]) => [id, { stars: value }]));
        completedLevels[999] = { stars: 3 };
        const raw = JSON.stringify({ version: ODYSSEY_SAVE_VERSION, completedLevels, currentLevel: 13 });
        vi.stubGlobal('localStorage', { getItem: (key) => (key === ODYSSEY_PROGRESS_STORAGE_KEY ? raw : null) });

        const result = await loadOdysseyRecords();
        expect(result.summary).toEqual(getOdysseyCampaignSummary(registry, {
            isLevelCompleted: (id) => stars.has(id),
            getLevelStars: (id) => stars.get(id),
        }));
        expect(result.starsById).toEqual(stars);
        expect(result.next).toBe(13);
        expect(result.chapters.flatMap((chapter) => chapter.levels)).toEqual(registry.getAllLevels().map((l) => l.id));
    });
});
