/**
 * Murmuration Theme - Tetromino Visual Configuration
 *
 * The swarm's own colours (composition/swarm-palette.js: violet, electric blue, cyan, mint,
 * magenta, rose) and the gold of its fire, lifted to glow over the night nebula. No piece wears
 * its familiar hue (0/7 on scripts/palette-guideline-check.mjs).
 */

export const MURMURATION_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ac82ff', // Swarm violet
        O: '#54ddff', // Swarm cyan
        T: '#5cffc6', // Swarm mint
        S: '#ff7085', // Swarm rose
        Z: '#ffb347', // Fire gold
        J: '#ff5bd6', // Swarm magenta
        L: '#6997ff', // Electric blue
        GARBAGE: '#66658e', // Twilight slate, distinct from both the well and the coloured pieces
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 9,
        glowIntensity: 0.53,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.4,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.018,
        pulseAmplitude: 0.085,

        shimmer: true,
        shimmerSpeed: 0.026,
        shimmerIntensity: 0.09,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 7,
            glowIntensity: 0.5,
            outlineWidth: 1.3,
        },
        phaser: {
            glowRadius: 9,
            glowIntensity: 0.56,
            outlineWidth: 1.7,
        },
    },
};
