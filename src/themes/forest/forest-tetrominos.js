/**
 * Forest Theme - Tetromino Visual Configuration
 *
 * A night palette for a deep blue, moonlit wood: the fireflies' own amber, moss,
 * foxfire, wild rose, the indigo of the sky, the moon and the bark of the birches. Every
 * piece is a light colour, so all seven read against the dark card and the dark forest.
 */

export const FOREST_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffc462', // Firefly amber
        O: '#91d86c', // Moss green
        T: '#47e3c4', // Foxfire teal
        S: '#ff8baf', // Wild rose
        Z: '#ae96ff', // Twilight violet
        J: '#fff2ce', // Moon ivory
        L: '#74bbff', // Blue birch
        GARBAGE: '#1a2433', // Night slate
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 10,
        glowIntensity: 0.7,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.7,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.04,
        pulseAmplitude: 0.09,

        shimmer: true,
        shimmerSpeed: 0.06,
        shimmerIntensity: 0.1,

        trails: true,
        trailLength: 0.16,
        trailOpacity: 0.3,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.65,
            outlineWidth: 1.5,
        },
        phaser: {
            glowRadius: 9,
            glowIntensity: 0.6,
            outlineWidth: 1.9,
        },
    },
};
