/**
 * Golden Forest Theme - Tetromino Visual Configuration
 *
 * Boreal palette inspired by moonlit pines, firefly amber, and nordic skies. Seven hues that
 * stay apart on the board: J is the green of this year's spruce shoots (it used to be a pale
 * gold a few degrees from I's amber, and the two read as one piece in the stack).
 */

export const GOLDEN_FOREST_TETROMINOS = {
    version: 1,

    colors: {
        I: '#ffca62', // Lantern amber
        O: '#d7adff', // Twilight lavender
        T: '#62f1b3', // Mossy mint
        S: '#ff8daa', // Aurora rose
        Z: '#748afa', // Pine indigo
        J: '#b6e865', // Spruce-shoot green
        L: '#7bdfff', // Misty cyan
        GARBAGE: '#121b27', // Forest shadow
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
        pulseAmplitude: 0.14,

        shimmer: true,
        shimmerSpeed: 0.06,
        shimmerIntensity: 0.12,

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
            glowRadius: 10,
            glowIntensity: 0.65,
            outlineWidth: 1.9,
        },
    },
};
