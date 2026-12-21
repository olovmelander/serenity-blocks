/**
 * Fall Theme - Tetromino Visual Configuration
 *
 * Warm autumn palette of glowing embers, falling leaves, and golden harvest tones.
 * Each piece glows like a gentle ember floating through the autumn twilight.
 */

export const FALL_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffe680', // Sunlit birch gold
        O: '#fa9b36', // Harvest amber
        T: '#79d1a6', // Woodland sage
        S: '#ca87cc', // Plum twilight
        Z: '#80b9ea', // Blue mist between the trees
        J: '#ffbba7', // Peach light through the canopy
        L: '#e9654a', // Copper maple
        GARBAGE: '#3e2723', // Dark walnut bark - forest floor shadow
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 14,
        glowIntensity: 0.62,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2,
        outlineColor: 'lighten', // Lighter edges like ember edges

        // Gentle pulsing like fireflies and embers
        pulse: true,
        pulseSpeed: 0.028, // Slow, organic breathing
        pulseAmplitude: 0.12, // Gentle variation

        // Subtle shimmer like heat haze from embers
        shimmer: true,
        shimmerSpeed: 0.045,
        shimmerIntensity: 0.11,

        // Soft trails for falling motion
        trails: false, // Keep it clean, falling leaves don't trail
        trailLength: 0,
        trailOpacity: 0,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 11,
            glowIntensity: 0.68,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 16,
            glowIntensity: 0.82,
            outlineWidth: 2.2,
        },
    },
};
