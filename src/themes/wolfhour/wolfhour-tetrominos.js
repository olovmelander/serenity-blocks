/**
 * Wolfhour — the pieces wear the valley's own colours, one each: the moon's silver, the northern
 * lights' green, the ember of the hut's fire, the violet of dusk, the blue of ice, the rose of the
 * alpenglow and the blue-grey of granite in shade. None sits in the hue a falling-block game
 * usually gives its shape, and every pair stays apart (CIELAB ΔE > 16) to full, protan, deutan and
 * tritan sight (tests/unit/wolfhour-night.test.js): the seven silvers they replace were within
 * ΔE 5 of one another.
 */

export const WOLFHOUR_TETROMINOS = {
    version: 1,

    colors: {
        I: '#F1F5FC', // moon silver
        O: '#2DA084', // northern lights
        T: '#DF8D38', // the hut's ember
        S: '#8A70EA', // dusk violet
        Z: '#84C8F9', // ice
        J: '#F3A9C1', // alpenglow
        L: '#46608F', // granite in shade
        GARBAGE: '#222a38', // rock under the snow
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 12,
        glowIntensity: 0.72,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2,
        outlineColor: '#e8f0f8', // Silver starlight outline

        // A slow shift in the ice edge keeps the solid faces legible.
        pulse: true,
        pulseSpeed: 0.021,
        pulseAmplitude: 0.11,

        shimmer: true,
        shimmerSpeed: 0.036,
        shimmerIntensity: 0.16,

        // Shooting star trails
        trails: true,
        trailLength: 0.21,
        trailOpacity: 0.28,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 10,
            glowIntensity: 0.69,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 13,
            glowIntensity: 0.74,
            outlineWidth: 2.2,
        },
    },
};
