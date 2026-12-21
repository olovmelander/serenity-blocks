/** Salt, copper and garnet in eclipse light. The queue and the board share a cut edge. */
export const BLOOD_MOON_TETROMINOS = {
    version: 2,
    colors: {
        I: '#ff5874', // Garnet
        O: '#e1eff8', // Moonlit salt
        T: '#63d4c2', // Ozone fringe
        S: '#fc9053', // Copper
        Z: '#cc96eb', // Plum in the umbra
        J: '#f6d577', // Golden limb
        L: '#78a9f6', // Twilight blue
        GARBAGE: '#66606d', // Ash
        CLEAN_GARBAGE: '#928694',
    },
    renderMode: 'solid',
    effects: {
        outline: false,
        phaser: {
            highlight: 0.26,
            shadow: 0.24,
            rimAlpha: 0.51,
            rimWidthFactor: 0.05,
            glossAlpha: 0.19,
        },
    },
};
