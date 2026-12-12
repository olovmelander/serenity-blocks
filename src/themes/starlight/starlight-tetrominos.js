/**
 * Starlight Theme - Tetromino Visual Configuration
 *
 * Starfield palette with shimmering whites, blues, and soft auroras.
 */

export const STARLIGHT_TETROMINOS = {
    version: 1,

    colors: {
        I: '#fff08c', // Warm starlight
        O: '#c59bff', // Violet deep-field glint
        T: '#55f2cb', // OIII teal
        S: '#ff80af', // H-alpha rose
        Z: '#7d95ff', // Indigo parallax shell
        J: '#ffac60', // Golden dwarf
        L: '#78ddff', // Blue-white giant
        GARBAGE: '#515c78', // Deep cosmos
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 7,
        glowIntensity: 0.52,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.6,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.035,
        pulseAmplitude: 0.07,

        shimmer: true,
        shimmerSpeed: 0.05,
        shimmerIntensity: 0.1,

        trails: true,
        trailLength: 0.14,
        trailOpacity: 0.18,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 7,
            glowIntensity: 0.48,
            outlineWidth: 1.4,
        },
        phaser: {
            glowRadius: 8,
            glowIntensity: 0.55,
            outlineWidth: 1.8,
        },
    },
};
