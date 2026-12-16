/**
 * Vesper Chrysalis — Tetromino Visual Configuration
 *
 * The falling pieces read as shards of the relic: icy-cyan and violet crystal
 * with molten-amber accents, softly glowing to sit inside the twilight scene.
 * The shards are dealt to the pieces in the relic's own order: no piece wears the
 * colour its shape usually has (the palette gate reads 0/7, with its bands widened too).
 */

export const VESPER_CHRYSALIS_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffda68', // gold
        O: '#ff649c', // magenta
        T: '#50e1bf', // lagoon
        S: '#aa84ff', // violet
        Z: '#fff4dd', // pearl
        J: '#ff772d', // molten amber
        L: '#63cbff', // icy cyan
        GARBAGE: '#2a2140',
        CLEAN_GARBAGE: '#5a4a7a',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 8,
        glowIntensity: 0.46,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.7,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.03,
        pulseAmplitude: 0.035,

        shimmer: true,
        shimmerSpeed: 0.05,
        shimmerIntensity: 0.085,

        trails: true,
        trailLength: 0.18,
        trailOpacity: 0.17,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.51,
            outlineWidth: 1.4,
        },
        phaser: {
            glowRadius: 7,
            glowIntensity: 0.47,
            outlineWidth: 1.9,
        },
    },
};
