/** Tempered metal pieces. The active board uses the Phaser bevel and the Canvas queue uses the same alloys. */
export const CINDER_DRIFT_TETROMINOS = {
    version: 2,
    colors: {
        I: '#ffedc9', // Incandescent ivory
        O: '#f15840', // Vermilion
        T: '#ef85b2', // Rose iron
        S: '#c1d872', // Olivine
        Z: '#f4c647', // Sulfur gold
        J: '#76bcf4', // Tempered steel under the skylight
        L: '#ff9648', // Copper orange
        GARBAGE: '#4f505a',
        CLEAN_GARBAGE: '#797783',
    },
    renderMode: 'solid',
    effects: {
        outline: false,
        phaser: {
            highlight: 0.27,
            shadow: 0.27,
            rimAlpha: 0.54,
            rimWidthFactor: 0.05,
            glossAlpha: 0.16,
        },
    },
};
