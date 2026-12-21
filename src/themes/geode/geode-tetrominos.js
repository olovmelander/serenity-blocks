/**
 * Geode Theme - Tetromino Visual Configuration
 *
 * Seven cut stones: citrine, amethyst, emerald, fire opal, rose tourmaline, topaz and
 * aquamarine. The theme reads these colours too: a locking piece sends a ring and a spark of its
 * own colour into the geode, so they are kept saturated and well apart in hue.
 */

export const GEODE_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffe173', // Citrine
        O: '#ab90ff', // Amethyst
        T: '#55f1ad', // Emerald
        S: '#ff6357', // Fire Opal
        Z: '#ff77c7', // Rose Tourmaline
        J: '#ff9c45', // Topaz
        L: '#59dfff', // Aquamarine
        GARBAGE: '#716783', // Matrix
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 12,
        glowIntensity: 0.76,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2,
        outlineColor: '#080406',

        pulse: true,
        pulseSpeed: 0.06,
        pulseAmplitude: 0.15,

        shimmer: true,
        shimmerSpeed: 0.1,
        shimmerIntensity: 0.32,

        trails: true,
        trailLength: 0.3,
        trailOpacity: 0.45,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 11,
            glowIntensity: 0.7,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 13,
            glowIntensity: 0.78,
            outlineWidth: 2.2,
        },
    },
};
