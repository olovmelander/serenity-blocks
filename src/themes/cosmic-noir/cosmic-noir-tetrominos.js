/**
 * Cosmic Noir Theme - Tetromino Visual Configuration
 *
 * Seven silver densities. Even the darkest piece keeps a bright rim against
 * the black well. Keep the queue and the moving piece at the same value.
 */

export const COSMIC_NOIR_TETROMINOS = {
    version: 2,

    colors: {
        I: '#fafafa',
        O: '#e2e2e2',
        T: '#cdcdcd',
        S: '#b5b5b5',
        Z: '#a0a0a0',
        J: '#8a8a8a',
        L: '#777777',
        GARBAGE: '#414141',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 9,
        glowIntensity: 0.6,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.8,
        outlineColor: 'lighten',

        pulse: false,
        pulseSpeed: 0.035,
        pulseAmplitude: 0.2,

        shimmer: true,
        shimmerSpeed: 0.05,
        shimmerIntensity: 0.06,

        trails: true,
        trailLength: 0.15,
        trailOpacity: 0.2,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 7,
            glowIntensity: 0.55,
            outlineWidth: 1.6,
        },
        phaser: {
            glowRadius: 7,
            glowIntensity: 0.44,
            outlineWidth: 2,
        },
    },
};
