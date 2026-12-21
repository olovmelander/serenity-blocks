/** Metal and enamel. Separate the seven silhouettes by value as well as hue. */
export const CHIRAL_GOLD_TETROMINOS = {
    version: 1,

    colors: {
        I: '#FFF2C9', // ivory
        O: '#FFCF44', // yellow gold
        T: '#F88F9A', // rose
        S: '#98D6E1', // pale blue enamel
        Z: '#E66C38', // copper
        J: '#BF99E9', // amethyst
        L: '#FDA331', // amber
        GARBAGE: '#544139',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 15,
        glowIntensity: 0.94,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2.2,
        outlineColor: 'lighten',

        pulse: true,
        pulseSpeed: 0.046,
        pulseAmplitude: 0.12,

        shimmer: true,
        shimmerSpeed: 0.068,
        shimmerIntensity: 0.18,

        trails: true,
        trailLength: 0.38,
        trailOpacity: 0.29,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 12,
            glowIntensity: 0.95,
            outlineWidth: 1.8,
        },
        phaser: {
            highlight: 0.27,
            shadow: 0.24,
            rimAlpha: 0.61,
            rimWidthFactor: 0.055,
            glossAlpha: 0.25,
            glowRadius: 16,
            glowIntensity: 1.0,
            outlineWidth: 2.4,
        },
    },
};
