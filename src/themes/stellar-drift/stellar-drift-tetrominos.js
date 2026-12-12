/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ✧ STELLAR DRIFT ✧ - Tetromino Configuration
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Deep space color palette for tetrominoes
 */

export const STELLAR_DRIFT_TETROMINOS = {
    version: 2,
    colors: {
        I: '#ffd662', // Solar gold
        O: '#5ee7df', // Aurora teal
        T: '#ff6b4a', // Supernova orange
        S: '#f472b6', // Cosmic pink
        Z: '#418df8', // Blue star
        J: '#ac78fa', // Nebula violet
        L: '#e1f3ff', // Ice
        GARBAGE: '#606684',
        CLEAN_GARBAGE: '#b2bfd2',
    },
    renderMode: 'solid',
    effects: {
        premium: true,
        phaser: {
            gradient: true,
            highlight: 0.22,
            shadow: 0.25,
            rim: true,
            rimAlpha: 0.46,
            rimWidthFactor: 0.05,
            gloss: true,
            glossAlpha: 0.1,
        },
    },
    rendererOverrides: {},
};
