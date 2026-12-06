import { THEME_REGISTRY, resolveThemeId } from '../../themes/theme-registry.js';

/**
 * Forest and its soundtrack are the starting collection, including offline fallback. The key
 * keeps the song's first title, Echoes of the Soul: every save and cloud copy holds it, and
 * players never see a key. The song itself is titled Forest since 2026-12-06.
 */
export const DEFAULT_MUSIC_TRACK = 'EchoesOfTheSoul';

// These recordings already belong to a theme. Every file is named after its theme
// (public/assets/music/<theme-id>.mp3), and every song is titled with its theme's name as the
// game shows it (owner, 2026-12-06); a retitle retires the old key below. A take that is replaced
// keeps its title, so its key holds; the old file moves to old-songs/<date>/ (old-songs/README.md).
const AUTHORED_SONGS = Object.freeze({
    forest: ['Forest', 'forest.mp3'],
    'himalayan-peak': ['Himalayan Peak', 'himalayan-peak.mp3'],
    'ice-temple': ['Ice Temple', 'ice-temple.mp3'],
    spring: ['Spring', 'spring.mp3'],
    wolfhour: ['Wolfhour', 'wolfhour.mp3'],
    ocean: ['Ocean', 'ocean.mp3'],
    aurora: ['Aurora', 'aurora.mp3'],
    galaxy: ['Galaxy', 'galaxy.mp3'],
    'aether-tides': ['Aether Tides', 'aether-tides.mp3'],
    sunbraid: ['Sunbraid', 'sunbraid.mp3'],
    rainbark: ['Rainbark', 'rainbark.mp3'],
    starlight: ['Starlight', 'starlight.mp3'],
    geode: ['Geode', 'geode.mp3'],
    bioluminescence: ['Bioluminescence', 'bioluminescence.mp3'],
    'shifting-sands': ['Shifting Sands', 'shifting-sands.mp3'],
    grainfields: ['Grainfields', 'grainfields.mp3'],
    waves: ['Waves', 'waves.mp3'],
    'fluid-dreams': ['Fluid Dreams', 'fluid-dreams.mp3'],
    'crystal-cave': ['Crystal Cave', 'crystal-cave.mp3'],
    'moonlit-greenhouse': ['Moonlit Greenhouse', 'moonlit-greenhouse.mp3'],
    murmuration: ['Murmuration', 'murmuration.mp3'],
    lunara: ['Lunara', 'lunara.mp3'],
    'black-hole': ['Black Hole', 'black-hole.mp3'],
    'cosmic-noir': ['Cosmic Noir', 'cosmic-noir.mp3'],
    'cinder-drift': ['Cinder Drift', 'cinder-drift.mp3'],
    'neon-dusk': ['Neon Dusk', 'neon-dusk.mp3'],
    'neon-district': ['Neon Quarter', 'neon-district.mp3'],
    stillwater: ['Stillwater', 'stillwater.mp3'],
    'blood-moon': ['Blood Moon', 'blood-moon.mp3'],
    'stellar-drift': ['Stellar Drift', 'stellar-drift.mp3'],
    parhelion: ['Parhelion', 'parhelion.mp3'],
    // Recorded for themes that had played the placeholder, titled as the placeholder was, so
    // every saved track key still holds (2026-10-24; prompts in
    // docs/SUNO_PLACEHOLDER_PROMPTS_2026-10.md).
    'halcyon-apex': ['Halcyon Apex', 'halcyon-apex.mp3'],
    sunset: ['Sunset', 'sunset.mp3'],
    'high-coast': ['High Coast', 'high-coast.mp3'],
    fall: ['Fall', 'fall.mp3'],
    summer: ['Summer', 'summer.mp3'],
    'sakura-twilight': ['Sakura Twilight', 'sakura-twilight.mp3'],
    'koi-pond': ['Koi Pond', 'koi-pond.mp3'],
    'serenity-warp': ['Serenity Warp', 'serenity-warp.mp3'],
    kaleidosonic: ['Kaleidosonic', 'kaleidosonic.mp3'],
    'golden-forest': ['Golden Forest', 'golden-forest.mp3'],
    'luminous-tides': ['Luminous Tides', 'luminous-tides.mp3'],
    'nebula-flow': ['Star Cradle', 'nebula-flow.mp3'],
    'solar-eclipse': ['Solar Eclipse', 'solar-eclipse.mp3'],
    sunfall: ['Sunfall', 'sunfall.mp3'],
    supernova: ['Supernova', 'supernova.mp3'],
    'chiral-gold': ['Chiral Gold', 'chiral-gold.mp3'],
    'nimbus-veil': ['Nimbus Veil', 'nimbus-veil.mp3'],
    'rainbow-terraces': ['Rainbow Terraces', 'rainbow-terraces.mp3'],
    pyrestorm: ['Pyrestorm', 'pyrestorm.mp3'],
    'synthwave-sunset': ['Synthwave Sunset', 'synthwave-sunset.mp3'],
    'chromadelic-highway': ['Chromadelic Highway', 'chromadelic-highway.mp3'],
    'astral-weave': ['Astral Weave', 'astral-weave.mp3'],
    'stellar-velocity': ['Stellar Velocity', 'stellar-velocity.mp3'],
    'painted-ages': ['Painted Ages', 'painted-ages.mp3'],
    'thermal-bloom': ['Thermal Bloom', 'thermal-bloom.mp3'],
    // Recorded 2026-11-04, the same way.
    winter: ['Winter', 'winter.mp3'],
    'verdant-hills': ['Verdant Hills', 'verdant-hills.mp3'],
    'vesper-chrysalis': ['Vesper Chrysalis', 'vesper-chrysalis.mp3'],
    'chromatic-impasto': ['Chromatic Impasto', 'chromatic-impasto.mp3'],
    // Recorded 2026-12-06 (docs/SUNO_HYPNOTIC_PROMPTS_2026-12.md), titled as their placeholders
    // were: the last three themes that played Blood Moon's recording.
    tornado: ['Tornado', 'tornado.mp3'],
    'voltage-storm': ['Voltage Storm', 'voltage-storm.mp3'],
    'void-ember': ['Void Ember', 'void-ember.mp3'],
});

/** What a theme without a recording of its own plays (none since 2026-12-06; a new theme would). */
const PLACEHOLDER_SOURCE = 'blood-moon.mp3';

/** One stable selection key and one URL for each collectible theme. */
export const THEME_MUSIC_CATALOG = Object.freeze(THEME_REGISTRY.map((theme) => {
    const authored = AUTHORED_SONGS[theme.id];
    const name = authored?.[0] || theme.displayName;
    const file = authored?.[1] || PLACEHOLDER_SOURCE;
    return Object.freeze({
        themeId: theme.id,
        trackKey: theme.id === 'forest' ? DEFAULT_MUSIC_TRACK : name.replace(/\s+/g, ''),
        name,
        file,
        // A placeholder plays the one Blood Moon file under a URL of its own: the player tells
        // tracks apart by URL (SoundManager.resolveTrackKeyFromUrl), and the query is ignored by
        // file://, app.asar and static servers. Thirty-two byte-identical 8 MB copies of it
        // shipped before (2026-10-22). A theme's own recording goes in AUTHORED_SONGS.
        path: authored ? `./assets/music/${file}` : `./assets/music/${file}?song=${theme.id}`,
        placeholder: !authored,
        ...(!authored ? { placeholderSource: PLACEHOLDER_SOURCE } : {}),
        ...(theme.id === 'murmuration' ? {
            bpm: 92, // the 2026-12-06 take; nothing reads this today
            phraseBeats: 16,
            energyCurve: Object.freeze([0.24, 0.58, 0.92]),
        } : {}),
    });
}));

const songsByTheme = new Map(THEME_MUSIC_CATALOG.map((song) => [song.themeId, song]));
const themesByTrack = new Map(THEME_MUSIC_CATALOG.map((song) => [song.trackKey, song.themeId]));

/**
 * Track keys a saved selection may still hold. A key comes from its song's title, so a
 * retitled song gets a new one: "Electric Dreams" became "Murmuration" with its theme
 * (2026-10-08), and "Cosmic Chimes" became "Rainbark" when Rainbark took its orb
 * (2026-10-11). A placeholder song is titled after its theme, so "Mountain" became
 * "High Coast" when High Coast took its orb (2026-10-13), "Singing Bowl" became
 * "Kaleidosonic" when Kaleidosonic took its orb (2026-10-13), and "Sky Children" became
 * "Rainbow Terraces" with its theme (2026-10-18). An authored recording retitled for the theme
 * that took its orb changes key too: "Misty Lake" became "Grainfields" and "Moonlit Forest"
 * became "Spring" (both 2026-10-18), "Rainy Window" became "Sunbraid" (2026-10-20), and
 * "Moonrise Summit" became "Sunfall" (2026-10-20). A recording retitled with its theme's
 * name changes key the same way: "Midsommar" became "Summer" (2026-10-25), "Neon District"
 * became "Neon Quarter" and "Nebula Flow" became "Star Cradle" (2026-10-26). On 2026-12-06 every
 * song took its theme's name: "Ocean Deep" became "Ocean", "Geode Crystalline" became "Geode" and
 * "Ethereal Echoes" became "Parhelion". Forest's song became "Forest" with its key unchanged
 * (DEFAULT_MUSIC_TRACK).
 */
const RETIRED_TRACK_KEYS = new Map([
    ['ElectricDreams', 'Murmuration'],
    ['CosmicChimes', 'Rainbark'],
    ['Mountain', 'HighCoast'],
    ['SingingBowl', 'Kaleidosonic'],
    ['SkyChildren', 'RainbowTerraces'],
    ['MistyLake', 'Grainfields'],
    ['MoonlitForest', 'Spring'],
    ['RainyWindow', 'Sunbraid'],
    ['MoonriseSummit', 'Sunfall'],
    ['Midsommar', 'Summer'],
    ['NeonDistrict', 'NeonQuarter'],
    ['NebulaFlow', 'StarCradle'],
    ['OceanDeep', 'Ocean'],
    ['GeodeCrystalline', 'Geode'],
    ['EtherealEchoes', 'Parhelion'],
]);

/**
 * Map a possibly-retired track key onto the key the catalog publishes today.
 * Unknown keys pass through unchanged so callers keep their own guards.
 * @param {string} trackKey
 * @returns {string}
 */
export function resolveMusicTrackKey(trackKey) {
    if (themesByTrack.has(trackKey)) return trackKey;
    return RETIRED_TRACK_KEYS.get(trackKey) ?? trackKey;
}

export function getThemeMusic(themeId) {
    return songsByTheme.get(resolveThemeId(themeId)) || null;
}

export function getThemeForMusic(trackKey) {
    return themesByTrack.get(resolveMusicTrackKey(trackKey)) || null;
}
