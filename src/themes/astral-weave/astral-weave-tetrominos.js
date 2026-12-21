/**
 * Astral Weave Theme - Tetromino Visual Configuration
 *
 * Pearl-and-jewel glow pieces. The loom behind the board is thin light on a dark field and the
 * post stack soft-clips what shows through the card, so the pieces keep their own colour.
 */

export const ASTRAL_WEAVE_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffda72',
        O: '#cd99ff',
        T: '#5aebb0',
        S: '#ff71ae',
        Z: '#859aff',
        J: '#ff965e',
        L: '#63e8ff',
        GARBAGE: '#3f3f72',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 10,
        glowIntensity: 0.82,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2,
        outlineColor: '#f4fbff',

        pulse: true,
        pulseSpeed: 0.034,
        pulseAmplitude: 0.05,

        shimmer: true,
        shimmerSpeed: 0.055,
        shimmerIntensity: 0.10,

        trails: true,
        trailLength: 0.24,
        trailOpacity: 0.17,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.90,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 11,
            glowIntensity: 0.84,
            outlineWidth: 1.6,
        },
    },
};
