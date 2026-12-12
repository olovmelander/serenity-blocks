/**
 * The hatching is a performance on the simulation clock. Only play can ripen a
 * chrysalis. Keep feeding the next one through the entire performance, including
 * during the flight. A second perfect clear reserves a hatch, never interrupts.
 */
import {
    clamp01, smooth, approach, mulberry32,
} from './vesper-chrysalis-core.js';

export const HATCH = Object.freeze({
    split: 1.1, escape: 2.8, open: 4.65, lift: 7.3, star: 16.4, empty: 19.7, spun: 26.2,
});

// Scene-linear pigments. Indigo costa and ivory lunules stay common to all broods.
const BROODS = [
    [[0.08, 1.14, 1.28], [0.26, 0.08, 0.93], [1.65, 0.46, 0.085]],
    [[1.63, 0.42, 0.05], [0.81, 0.024, 0.21], [0.06, 1.05, 0.94]],
    [[0.3, 1.27, 0.42], [0.018, 0.26, 0.45], [1.5, 0.88, 0.18]],
    [[1.38, 0.24, 0.67], [0.31, 0.035, 0.73], [0.12, 1.04, 1.54]],
    [[0.61, 0.4, 1.77], [0.09, 0.09, 0.65], [1.92, 0.76, 0.17]],
    [[1.66, 0.89, 0.19], [0.41, 0.042, 0.115], [1.37, 0.17, 0.58]],
];

export function brood(index) {
    const rand = mulberry32(8921 + index * 713);
    const dyes = BROODS[index % BROODS.length];
    const stain = (color) => color.map((n) => n * (0.82 + rand() * 0.37));
    return {
        index,
        silk: stain(dyes[0]),
        velvet: stain(dyes[1]),
        eye: stain(dyes[2]),
        // Number of cells, position of the ocellus, band curvature, ornament family.
        pattern: [8 + Math.floor(rand() * 5), 0.44 + rand() * 0.19, rand() * 0.13, index % 3],
    };
}

export class ChrysalisCycle {
    constructor() {
        this.reset();
    }

    preview(index, ripe) {
        this.animal = brood(Math.max(0, Math.floor(index)));
        this.progress = clamp01(ripe);
        this.food = this.progress;
    }

    /** A tier change can replace the graphics world and move its clock. */
    resume(previous, shift) {
        Object.assign(this, previous);
        if (this.born !== null) this.born += shift;
        this.press += shift;
    }

    reset() {
        this.animal = brood(0);
        this.born = null;
        this.age = -1;
        this.pending = false;
        this.food = 0;
        this.progress = 0;
        this.press = -100;
        this.force = 0;
        this.stir = 0;
        this.ripe = 0;
        this.split = 0;
        this.shell = 1;
        this.growth = 1;
        this.spinning = 0;
        this.depart = 0;
        this.cue = 0;
    }

    feed(t, food, force, crown = false, great = false) {
        this.food = clamp01(this.food + food);
        if (t - this.press > 0.72 || force >= this.force) {
            this.force = force;
            this.press = t;
        }
        const ready = crown || (great && this.food >= 0.56) || (food >= 0.035 && this.food >= 1);
        if (!ready) return;
        if (this.born !== null) {
            // Same-beat crown reports belong to this opening, including
            // the separate notification after a clear's last cascade.
            if (t - this.born > 0.45) this.pending = true;
            return;
        }
        this.born = t;
        this.age = 0;
        this.food = 0;
        this.cue = 0;
    }

    update(t, dt) {
        const h = HATCH;
        while (this.born !== null && t - this.born >= h.spun) {
            // A suspended tab can skip the entire spinning interval.
            if (this.cue < 5) this.animal = brood(this.animal.index + 1);
            this.born = this.pending ? this.born + h.spun : null;
            this.pending = false;
            if (this.born !== null) this.food = 0;
            this.cue = 0;
        }
        const age = this.born === null ? -1 : t - this.born;
        this.age = age;
        const pressure = t - this.press;
        this.stir = this.force * smooth(0, 0.25, pressure) * (1 - smooth(0.25, 1.25, pressure));
        const active = age >= 0;
        const spinning = age >= h.empty;
        if (spinning && this.cue < 5) {
            this.animal = brood(this.animal.index + 1);
            this.progress = 0;
            this.cue = 5;
        }
        const goal = active && !spinning ? 1 : this.food;
        this.progress += (goal - this.progress) * approach(active && !spinning ? 4 : 1.65, dt);
        this.ripe = this.progress;
        this.split = spinning ? 0 : smooth(h.split, h.escape + 0.44, age);
        this.shell = spinning ? smooth(h.empty, h.empty + 1.25, age)
            : 1 - smooth(h.star + 0.32, h.empty, age);
        this.depart = smooth(h.split, h.open, age) * (1 - smooth(h.empty, h.spun, age));
        this.spinning = smooth(h.empty, h.empty + 0.9, age) * (1 - smooth(h.spun - 1.1, h.spun, age));
        // A seed grows down the thread. The final third takes player input.
        const fed = smooth(0, 0.4, this.progress);
        const size = this.animal.index === 0 ? 1 : 0.66 + 0.34 * fed;
        this.growth = size * (spinning ? smooth(h.empty, h.spun - 0.3, age) : 1);
    }
}
