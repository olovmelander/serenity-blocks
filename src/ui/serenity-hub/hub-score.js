// Three strands of the same tide. The analyser belongs to SoundManager, as in the worlds.
// Use its envelopes, never a new audio graph or a second animation loop.
const bands = ['bassEnergy', 'midEnergy', 'trebleEnergy'];

export function soundTide() {
    const layers = bands.map((band, index) => {
        const paths = Array.from({ length: 10 }, (_, n) => {
            const h = (n + 4) * 3;
            const d = [
                `M0 60C110 60 124 ${60 - h} 199 60S350 ${60 + h} 413 60S520 60 600 60`,
                `M0 60C110 60 175 ${60 + h} 270 60S364 ${60 - 1.8 * h} 445 60S520 60 600 60`,
                `M0 60C95 60 177 ${60 - 1.5 * h} 258 60S388 ${60 + h} 464 60S542 60 600 60`,
            ][index];
            return `<path opacity="${(0.25 + 0.045 * n).toFixed(2)}" d="${d}"/>`;
        });
        return `<g data-band="${band}" stroke="${['#87edda', '#95d8ff', '#ffd391'][index]}">${paths.join('')}</g>`;
    });
    return `<svg class="sound-tide" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke-width="1.15">
        ${layers.join('')}<path fill="#fff3cd" d="M600 60q-6 0-7 9-1-9-7-9 6 0 7-9 1 9 7 9"/>
    </svg>`;
}

export function paintTide(groups, sound) {
    if (!groups?.length || document.hidden || sound.isMuted || !sound.musicVolume
        || document.documentElement.matches('.sb-reduce-motion, .sb-reduce-flashing')
        || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const analysis = sound.getAudioAnalysis?.();
    if (!analysis) return;
    groups.forEach((g) => {
        const value = Math.min(1, Math.max(0, analysis[g.dataset.band] || 0));
        g.style.transform = `scaleY(${(0.55 + 1.12 * value).toFixed(2)})`;
    });
}

// One cycle in real time. In, full, out, empty. A skipped phase gets no time.
// A static diagram is used for strong practices, locks and reduced motion.
export function breathBloom(pattern) {
    const duration = pattern.reduce((sum, n) => sum + n, 0);
    const [rise, hold, fall] = pattern;
    const stop = (n) => `${(100 * n) / duration}%`;
    const petals = Array.from({ length: 12 }, (_, i) => `
        <path transform="rotate(${i * 30})" d="M0 0Q-27-19 0-56Q27-19 0 0Z"/>`).join('');
    return `<svg class="breath-bloom" aria-hidden="true" viewBox="-70 -70 140 140"
        style="--cycle:${duration}s;--in:${stop(rise)};--full:${stop(rise + hold)};--out:${stop(rise + hold + fall)}">
        <circle r="61" fill="none" stroke="currentColor" opacity=".65" stroke-dasharray="1 3"/>
        <g fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-width="1.1">${petals}</g>
        <circle r="4" fill="currentColor"/>
    </svg>`;
}

// Width is the duration of a stage, the crests represent the rounds, then a quiet shore.
export function journeyLine(stages) {
    const sum = stages.reduce((s, part) => s + part.seconds, 0);
    if (!sum) return '';
    let x = 0;
    const paths = stages.map(({ type, seconds }) => {
        const left = x;
        x += (512 * seconds) / sum;
        const h = ({ active: 42, retention: 25 })[type] || 8;
        const mid = (left + x) / 2;
        return Array.from({ length: 6 }, (_, i) => `<path opacity="${1 - i * 0.13}"
            d="M${left} 42 C${mid} 42 ${(left + mid) / 2} ${42 - h + (i * h) / 7} ${mid} ${42 - h + (i * h) / 7}
            S${mid} 42 ${x} 42"/>`).join('');
    });
    return `<svg class="sukha-path" viewBox="0 0 512 48" aria-hidden="true" stroke="currentColor" fill="none">
        ${paths.join('')}</svg>`;
}
