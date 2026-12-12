/**
 * @fileoverview Sakura Twilight Tetromino Configuration
 * Mystical twilight palette: soft sakura pinks, deep purples,
 * cool moonlight blues, and warm lantern amber accents
 */

export const SAKURA_TWILIGHT_TETROMINOS = {
    version: 1,
    colors: {
        I: '#FFCF8B', // Lantern amber - warm floating light
        O: '#91CCFF', // Moonlight
        T: '#F078A4', // Dark rose
        S: '#86DEBD', // Jade pond
        Z: '#AA90EA', // Wisteria
        J: '#728DE6', // Blue hour
        L: '#FFB7C5', // Yoshino cherry
        GARBAGE: '#4A3B5C', // Muted twilight - dark purple-gray
    },
    renderMode: 'glow',
    effects: {
        glowRadius: 11,
        glowIntensity: 0.62,
        glowColor: 'auto',
        outline: true,
        outlineWidth: 1.5,
        outlineColor: '#FFF0F5', // Lavender blush - soft highlight
        pulse: false,
        pulseSpeed: 0.03,
        pulseAmplitude: 0.25,
        shimmer: true,
        shimmerSpeed: 0.05,
        shimmerIntensity: 0.09,
        trails: true,
        trailLength: 0.23,
        trailOpacity: 0.18,
    },
    rendererOverrides: {
        canvas: {
            glowRadius: 10,
            glowIntensity: 0.58,
        },
        phaser: {
            glowRadius: 12,
            glowIntensity: 0.64,
            shimmerIntensity: 0.1,
        },
    },
};
