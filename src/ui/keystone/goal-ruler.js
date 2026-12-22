/** The score stays numeric. Give small, discrete goals one place per point.
 * Larger targets keep a continuous fill so divisions never collapse. */
export function goalIntervals(target) {
    return Number.isInteger(target) && target > 1 && target <= 20 ? target : 1;
}

export function matchTarget(condition, amount) {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return null;
    if (condition === 'lines' || condition === 'frags') return value;
    if (condition === 'points') return value * 1000;
    return null;
}
