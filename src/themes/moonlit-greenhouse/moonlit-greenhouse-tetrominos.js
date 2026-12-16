/**
 * Moonlit Greenhouse Theme - Tetromino Visual Configuration
 *
 * Verdant palette inspired by moonlit leaves, dewdrops, and moth wings.
 */

export const MOONLIT_GREENHOUSE_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffe09b', // Lantern glow
        O: '#d4a3ff', // Lavender bloom
        T: '#8ee997', // New fern leaf
        S: '#ff86af', // Orchid lip
        Z: '#859eff', // Moonlit indigo
        J: '#ff955f', // Copper lantern
        L: '#56e1df', // Canal glass
        GARBAGE: '#486066', // Greenhouse silhouette
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 7,
        glowIntensity: 0.46,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.7,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.035,
        pulseAmplitude: 0.043,

        shimmer: true,
        shimmerSpeed: 0.05,
        shimmerIntensity: 0.06,

        trails: true,
        trailLength: 0.14,
        trailOpacity: 0.28,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 6,
            glowIntensity: 0.48,
            outlineWidth: 1.5,
        },
        phaser: {
            glowRadius: 8,
            glowIntensity: 0.48,
            outlineWidth: 1.6,
        },
    },
};
