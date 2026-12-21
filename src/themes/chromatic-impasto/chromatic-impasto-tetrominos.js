/** Tube pigments on the solo well's dark ground. */

export const CHROMATIC_IMPASTO_TETROMINOS = {
    version: 2,

    colors: {
        I: '#FECE24', // Cadmium yellow
        J: '#F98433', // Cadmium orange
        L: '#54C478', // Viridian with a little white
        O: '#2CE0D3', // Turquoise
        S: '#748DFF', // Ultramarine raised with white
        T: '#F14B58', // Vermilion
        Z: '#FFF1C3', // Naples yellow light
        GARBAGE: '#514747', // Burnt umber and charcoal
    },

    renderMode: 'solid',
    effects: {
        outline: false,
        phaser: {
            highlight: 0.27,
            shadow: 0.26,
            rimAlpha: 0.43,
            rimWidthFactor: 0.045,
            glossAlpha: 0.32,
        },
    },
};
