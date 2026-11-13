/**
 * Abyme piece palette.
 *
 * The stone is black at every scale; what colour the world has is the pieces' own, burning in
 * the seams between the monoliths they became. So the palette is the seams' palette
 * (abyme-world.js DEFAULT_GLOW, the same hues as light): ember amber, kiln red, verdigris,
 * violet, rose, cobalt and lichen. It is dealt so that most pieces do not wear the colour a
 * falling-block player expects of their shape (palette gate 2/7), and close hues are parted
 * by value so the set holds under protanopia, deuteranopia and tritanopia simulation (worst
 * pair ΔE 15.5, deuteranopia I/L and T/Z). The cells read as polished stone tiles
 * lit from within: a soft highlight, a thin darker rim of the same hue and no glow, pulse,
 * shimmer or trails, so active, ghost, hold, next and multiplayer previews stay crisp.
 * Garbage is the stone itself.
 */

export const ABYME_TETROMINOS = {
    version: 2,

    colors: {
        I: '#E39F33', // Ember Amber
        O: '#E2583E', // Kiln Red
        T: '#3ACBA9', // Verdigris
        S: '#A592F4', // Seam Violet
        Z: '#CF5A96', // Rose Vein
        J: '#3B6CD2', // Cobalt Seam
        L: '#C2DB66', // Lichen
        GARBAGE: '#56524E', // Basalt
        CLEAN_GARBAGE: '#C9C3BA', // Polished Ash
    },

    renderMode: 'solid',

    effects: {
        premium: true,
        phaser: {
            gradient: true,
            highlight: 0.18,
            shadow: 0.22,
            rim: true,
            rimAlpha: 0.42,
            rimWidthFactor: 0.05,
            gloss: true,
            glossAlpha: 0.12,
        },
    },

    rendererOverrides: {},
};
