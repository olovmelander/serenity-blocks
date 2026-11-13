import { ThemeCollectionService } from '../core/progression/theme-collection-service.js';
import { getLevelRegistry } from '../core/odyssey/LevelRegistry.js';
import { migrateOdysseyProgressData } from '../core/odyssey/OdysseyStateManager.js';
import { THEME_REGISTRY, resolveThemeId } from './theme-registry.js';
import { packagedReleaseLocked } from '../ui/developer-surfaces.js';

// Forest is the starter; the 60 orb worlds retain their own rewards. Three themes have no orb:
// they are chapter rewards, leaving every authored orb and save identity intact — Thermal Bloom
// for completing every orb of chapter 1, Painted Ages for chapter 4, Abyme for chapter 7.
export const ODYSSEY_COLLECTION_REWARDS = Object.freeze([
    Object.freeze({
        type: 'chapter',
        chapterId: 1,
        themeIds: Object.freeze(['thermal-bloom']),
        label: 'Complete every orb in Odyssey Chapter 1 · Earth Core & Subterranean Origins.',
    }),
    Object.freeze({
        type: 'chapter',
        chapterId: 4,
        themeIds: Object.freeze(['painted-ages']),
        label: 'Complete every orb in Odyssey Chapter 4 · Mountains & Thin-Air Ascension.',
    }),
    Object.freeze({
        type: 'chapter',
        chapterId: 7,
        themeIds: Object.freeze(['abyme']),
        label: 'Complete every orb in Odyssey Chapter 7 · Black Hole & Abstract Transcendence.',
    }),
]);

let collection;

/** URL-only preview access; never read or persist a localStorage override. Not in a shipped build. */
export function isDevelopmentCollectionUnlocked(search = globalThis.location?.search || '') {
    if (packagedReleaseLocked()) return false;
    return new URLSearchParams(search).get('unlockAll') === '1';
}

export function getThemeCollection() {
    let storage = null;
    try { storage = globalThis.localStorage; } catch { /* Private storage remains Forest-only. */ }
    if (!collection) {
        collection = new ThemeCollectionService({
            catalog: THEME_REGISTRY,
            levels: getLevelRegistry().getAllLevels(),
            rules: ODYSSEY_COLLECTION_REWARDS,
            resolveThemeId,
            migrateProgress: migrateOdysseyProgressData,
            storage,
            now: () => Date.now(),
            developmentUnlockAll: isDevelopmentCollectionUnlocked(),
        });
    }
    return collection;
}
