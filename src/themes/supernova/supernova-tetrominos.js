/**
 * Supernova Theme - Tetromino Visual Configuration
 *
 * The locking piece feeds its colour to the star. Keep the edges of a tall stack
 * crisp, with enough separation between the two warm pieces and the two blues.
 */

export const SUPERNOVA_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ff923e',
        O: '#73eaff',
        T: '#ff4565',
        S: '#528aff',
        Z: '#e267ff',
        J: '#39e9a1',
        L: '#ffe46b',
        GARBAGE: '#594667',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 9,
        glowIntensity: 0.65,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.045,
        pulseAmplitude: 0.12,

        shimmer: true,
        shimmerSpeed: 0.07,
        shimmerIntensity: 0.16,

        trails: true,
        trailLength: 0.2,
        trailOpacity: 0.24,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.6,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 10,
            glowIntensity: 0.68,
            outlineWidth: 2.2,
        },
    },
};
