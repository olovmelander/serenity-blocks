/**
 * Void Ember Theme - Tetromino Visual Configuration
 *
 * Every piece is an element thrown on the ember, and it burns in its flame-test colour:
 * - Magnesium white, the hottest flame there is
 * - Calcium vermilion and sodium amber, the ember's own fire
 * - Strontium crimson
 * - Potassium violet
 * - Copper teal
 * - The blue of something hotter than white
 * Garbage is what is left when a flame goes out: cold ash.
 */

export const VOID_EMBER_TETROMINOS = {
    version: 1,

    colors: {
        I: '#fff0c2', // Magnesium white - the hottest flame
        O: '#ff5a2e', // Calcium vermilion
        T: '#ffb23a', // Sodium amber
        S: '#ff397c', // Strontium crimson
        Z: '#9a70ff', // Potassium violet
        J: '#36e2cf', // Copper teal
        L: '#5dafff', // Blue-hot
        GARBAGE: '#70667b', // Cold ash
    },

    renderMode: 'glow',

    effects: {
        // The warm halo of something burning
        glowRadius: 13,
        glowIntensity: 0.78,
        glowColor: '#ffb070',

        // A dark, warm edge for definition against the void
        outline: true,
        outlineWidth: 2.2,
        outlineColor: '#0a0403',

        // A slow pulse, like a coal breathing
        pulse: true,
        pulseSpeed: 0.035,
        pulseAmplitude: 0.14,

        // The flicker of a flame
        shimmer: true,
        shimmerSpeed: 0.08,
        shimmerIntensity: 0.13,

        // Light trails for movement
        trails: true,
        trailLength: 0.32,
        trailOpacity: 0.26,

        // Inner glow for depth
        innerGlow: true,
        innerGlowRadius: 4,
        innerGlowIntensity: 0.6,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 11,
            glowIntensity: 0.73,
            outlineWidth: 1.9,
            pulseAmplitude: 0.12,
        },
        phaser: {
            glowRadius: 14,
            glowIntensity: 0.82,
            outlineWidth: 2.5,
            pulseAmplitude: 0.15,
        },
    },
};
