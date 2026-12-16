/** Mineral slabs: deliberately reassigned pigments, solid in every board and preview. */
export const PAINTED_AGES_TETROMINOS = {
    version: 2,
    colors: {
        I: '#EB5535',
        O: '#578AF5',
        T: '#20AEA6',
        S: '#F0C02D',
        Z: '#C2A4F5',
        J: '#E778A0',
        L: '#8ED477',
        GARBAGE: '#2A2630',
        CLEAN_GARBAGE: '#E6DCC8',
    },
    renderMode: 'solid',
    effects: {
        premium: true,
        phaser: {
            gradient: true,
            highlight: 0.22,
            shadow: 0.2,
            rim: true,
            rimAlpha: 0.5,
            rimWidthFactor: 0.05,
            gloss: true,
            glossAlpha: 0.1,
        },
    },
    rendererOverrides: {},
};
