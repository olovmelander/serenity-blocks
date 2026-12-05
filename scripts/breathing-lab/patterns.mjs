// Each breathing world's own rhythm [in, hold full, out, rest empty] and the breath it gives at a moment.
export const PATTERNS = {
    'deep-relaxation': [5, 2, 7, 2], 'box-breathing': [4, 4, 4, 4], 'calm-sleep': [4, 7, 8, 0],
    energizing: [3, 1, 3, 1], coherence: [5, 0, 5, 0], triangle: [4, 0, 4, 4], 'volcanic-fire': [3, 0, 2, 0],
    'ocean-breath': [4, 0, 4, 0], 'zen-garden': [6, 3, 6, 3], 'cosmic-breath': [5, 3, 5, 3],
    'forest-breath': [4, 2, 6, 2], 'electric-storm': [3, 2, 4, 1],
};
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
export function resolve(pattern, elapsed) {
    const cycle = pattern.reduce((a, b) => a + b, 0);
    let t = ((elapsed % cycle) + cycle) % cycle;
    for (let phase = 0; phase < 4; phase++) {
        const d = pattern[phase];
        if (d > 0) {
            if (t < d) {
                const progress = t / d;
                const breath = phase === 0 ? ease(progress) : phase === 1 ? 1 : phase === 2 ? 1 - ease(progress) : 0;
                return { phase, progress, breath };
            }
            t -= d;
        }
    }
    return { phase: 0, progress: 0, breath: 0 };
}

