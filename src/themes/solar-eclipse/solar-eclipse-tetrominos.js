/**
 * Solar Eclipse Theme - Tetromino Visual Configuration
 *
 * High-contrast palette representing the corona glow against the shadowed moon.
 */

export const SOLAR_ECLIPSE_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffda68', // Corona gold
        O: '#ff874a', // Amber flare
        T: '#ff598b', // Chromosphere
        S: '#61e6d5', // Turquoise twilight
        Z: '#609aff', // Cobalt sky
        J: '#c496ff', // Violet belt
        L: '#fff0db', // Warm eclipse white
        GARBAGE: '#837f9f', // Shadowed salt
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 10,
        glowIntensity: 0.58,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 1.7,
        outlineColor: 'darken',

        pulse: true,
        pulseSpeed: 0.04,
        pulseAmplitude: 0.12,

        shimmer: true,
        shimmerSpeed: 0.06,
        shimmerIntensity: 0.09,

        trails: true,
        trailLength: 0.18,
        trailOpacity: 0.22,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.55,
            outlineWidth: 1.5,
        },
        phaser: {
            glowRadius: 12,
            glowIntensity: 0.62,
            outlineWidth: 1.9,
        },
    },
};
