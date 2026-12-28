// Worlds that need additional shader preparation in both directions.
const HEAVY_THEMES = new Set([
    'crystal-cave', 'black-hole', 'murmuration', 'stellar-velocity', 'kaleidosonic', 'voltage-storm', 'grainfields',
]);

/** The gate paces its own animation. This is the limit on the fully covered interval. */
export function odysseyTransitionBudget(level, direction) {
    const entering = direction === 'entry';
    const board = level?.mechanics?.board;
    const rows = board?.rows || 20;
    const transition = level?.theme?.transitionIn || 'warp';
    let hold = entering ? 6800 : 7200;

    if (entering) {
        const mode = level?.mechanics?.baseMode;
        if (mode === 'infinity') hold += 700;
        else if (mode === 'hybrid') hold += 450;
        if (board?.startingRows >= 8) hold += 350;
    }

    if (rows >= 24) hold += 500;
    if (rows >= 30) hold += 400;
    if (transition === 'warp') hold += entering ? 350 : 250;
    if (HEAVY_THEMES.has(level?.theme?.primary)) hold += entering ? 900 : 800;
    return { maxBlackoutHoldMs: Math.min(9800, hold) };
}
