/**
 * Sunset Theme - Tetromino Visual Configuration
 *
 * Inspired by the warm, radiant colors of golden hour: blazing sun, fiery horizons,
 * soft dawn pinks, deep twilight purples, and the golden amber light of magic hour.
 */

export const SUNSET_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffda66', // Sunlight
        O: '#ff953c', // Tangerine
        T: '#ff70b6', // Lotus
        S: '#73adff', // Moonlight
        Z: '#fa4b50', // Vermilion
        J: '#60e1be', // Shallows
        L: '#bc91ff', // Evening violet
        GARBAGE: '#514363',
    },

    renderMode: 'glow',

    effects: {
        glowRadius: 9,
        glowIntensity: 0.54,
        glowColor: 'auto',

        outline: true,
        outlineWidth: 2.0,
        outlineColor: 'rgba(255, 236, 201, 0.28)', // Golden sun outline

        // Pulse like the flickering sun and atmospheric shimmer
        pulse: true,
        pulseSpeed: 0.038, // Gentle, warm pulsing
        pulseAmplitude: 0.06, // Quiet radiance

        // Shimmer like heat haze and atmospheric distortion
        shimmer: true,
        shimmerSpeed: 0.055,
        shimmerIntensity: 0.09,

        // Trails like sun rays and lens flares
        trails: true,
        trailLength: 0.16,
        trailOpacity: 0.32,
    },

    rendererOverrides: {
        canvas: {
            glowRadius: 8,
            glowIntensity: 0.5,
            outlineWidth: 1.8,
        },
        phaser: {
            glowRadius: 10,
            glowIntensity: 0.56,
            outlineWidth: 1.6,
        },
    },
};
