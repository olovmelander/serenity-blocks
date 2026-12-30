/**
 * The menu, collection and Records only need orb identity. Use the same authored
 * chapter order and names as the campaign without constructing the playable board
 * configurations and presentation layout at boot. odyssey-catalog.test.js compares
 * every field we use with the assembled LevelRegistry, including the rival slots.
 */
import { CHAPTER_CONFIGS } from './data/chapters.js';
import { getOdysseyOrbCopy } from './data/orb-copy.js';

function chapterOrbs(chapter) {
    return chapter.themes.primary.map((primary, index) => {
        const theme = Object.freeze({ primary });
        return Object.freeze({
            id: chapter.levelRange[0] + index,
            chapter: chapter.id,
            name: getOdysseyOrbCopy({ theme })?.name ?? primary,
            theme,
        });
    });
}

const levels = Object.freeze(CHAPTER_CONFIGS.flatMap(chapterOrbs));
const chapters = Object.freeze(CHAPTER_CONFIGS.map(({ id, name }) => Object.freeze({
    id,
    name,
    levels: Object.freeze(levels.filter((level) => level.chapter === id).map((level) => level.id)),
})));

/** Read-only subset of the registry used by getOdysseyCampaignSummary. */
export const odysseyCatalog = {
    getAllLevels: () => levels,
    getAllChapters: () => chapters,
};
