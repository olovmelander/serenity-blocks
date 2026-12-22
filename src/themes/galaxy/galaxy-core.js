/**
 * Galaxy — constants and CPU maths shared by the plan, the choreography and the shaders.
 * Three-free: the plan, the director and their tests import only this.
 *
 * The galaxy has its own frame (light-units): the disc lies in the local XZ plane, the axis the
 * jets run along is local Y, and the frame turns with the spiral pattern, so an arm, a star
 * nursery or a ripple keeps its coordinates while the stars of the old disc stream through.
 */

import {
    MOOD_HOLD, MOOD_SECONDS, meltPalettes, moodDrift,
} from '../shared/mood-clock.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/** The galaxy's own geometry. */
export const GALAXY = Object.freeze({
    /** Where the arms end. */
    radius: 100,
    /** Half-width and half-height of the slab the gas is marched through. */
    bound: 114,
    halfHeight: 9,
    /** The exponential disc's scale length. */
    scaleLength: 27,
    /** The bulge: core radius and how flat it is along the axis. */
    bulge: 6.2,
    bulgeFlat: 0.74,
    /** Arms, and how tightly they wind: an arm's angle grows by `winding` per e-fold of radius. */
    arms: 2,
    winding: 2.4,
    /** The radius the arms leave the bar at. */
    armStart: 8.5,
});

/**
 * Gameplay pulse slots evaluated by the materials. A new ring or wave takes the slot with the
 * least light left in it (never one still running out through the disc while a fainter one is
 * there): a hard-drop flurry rings the gas three times a drop, and a cascade or a quick chain
 * keeps five or six clear waves running out one behind another. A clear-wave slot past its life
 * costs the shaders nothing (each slot is skipped once it is spent).
 */
export const LOCK_SLOTS = 8;
export const CLEAR_SLOTS = 6;
/** Seconds a clear wave stays in the disc (its afterglow is all but gone by then). */
export const WAVE_LIVE = 7;
/** Seeds in flight at once (a lock throws one, a hard drop three; a rush keeps ~10 in the air). */
export const SEED_SLOTS = 12;
/** Motes in one seed's tail. */
export const SEED_TAIL = 32;
/** Seconds a seed takes from the board to its nursery (scaled by the distance). */
export const SEED_FLIGHT = 0.44;

/** Lock ripple in the disc: radius R·(1 − e^(−age/τ)), fading at RIPPLE_FADE /s. */
export const RIPPLE_REACH = 30;
export const RIPPLE_TAU = 0.55;
export const RIPPLE_FADE = 1.3;

/**
 * Clear wave: leaves the nucleus and runs out through the disc, slowing a little as it goes:
 * radius = WAVE_REACH · (age / WAVE_TRAVEL)^WAVE_SHAPE. One front per cleared line.
 */
export const WAVE_REACH = 122;
export const WAVE_TRAVEL = 1.75;
export const WAVE_SHAPE = 0.86;
export const WAVE_FRONT_GAP = 0.14;
export const WAVE_FRONT_WIDTH = 0.06;
export const WAVE_AFTERGLOW = 1.25;

/** Seconds the light a lock leaves in a nursery takes to fall to 1/e. */
export const STORE_HOLD = 30;
/** The most light one nursery holds (in lock units). */
export const STORE_MAX = 2.6;
/** A nursery's ignition flash falls to 1/e in this many seconds; a nova's shell lives NOVA_LIFE. */
export const PULSE_FADE = 0.5;
export const NOVA_LIFE = 1.5;

/**
 * Arm pulses: light that runs along a spiral arm like a fuse (out from the bar on a clear, in to
 * the nucleus on a twist, slowly and faintly when a ripple of star formation passes by itself).
 * A pulse takes the slot with the least light left, as the rings and the waves do.
 */
export const PULSE_SLOTS = 4;
/** Seconds a pulse's wake outlives its run down the arm. */
export const PULSE_TAIL = 1.3;
/** Supernovae that can stand in the arms at once, and how long one is worth drawing (seconds). */
export const NOVA_SLOTS = 3;
export const NOVA_SPAN = 9;
/** A new level's colours sweep out through the disc at this many light-units a second. */
export const WIPE_SPEED = 46;

/** How far down its arm a radius is: 0 where the arms leave the bar, 1 at the rim. */
export function armReach(radius) {
    return Math.log(Math.max(radius, GALAXY.armStart) / GALAXY.armStart) / Math.log(GALAXY.radius / GALAXY.armStart);
}

/** Seconds a four-line clear holds the galaxy's breath before the nucleus erupts. */
export const HUSH_HOLD = 0.22;
/**
 * How much of its light a nursery keeps when a wave passes it in the middle of a chain (it flares
 * and burns on, brighter: KEEP_GAIN × what it held + KEEP_ADD, up to KEEP_MAX), so a long
 * chain strings the arms with the run's colours; the chain's end, a four-line clear or a perfect clear lets it all go.
 */
export const KEEP_GAIN = 1.12;
export const KEEP_ADD = 0.06;
/** The most a kept nursery burns with (under STORE_MAX: it keeps its colour, not white-hot). */
export const KEEP_MAX = 1.7;
/** Burst heads the jets can carry at once (an eruption, a triple, the knots of a chain). */
export const JET_BURSTS = 3;
/** The longest the jets reach (light-units along the axis). */
export const JET_REACH = 150;
/** The most combo rings the nucleus wears. */
export const MAX_RINGS = 6;

/** mulberry32: a tiny seeded [0, 1) generator. */
export function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function next() {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Frame-rate independent exponential approach: fraction of the gap closed in `dt`. */
export const approach = (rate, dt) => 1 - Math.exp(-rate * dt);

export const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const lerp = (a, b, t) => a + (b - a) * t;

/** Hermite step between two edges. */
export function smooth(lo, hi, v) {
    const t = clamp01((v - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}

// ── The spiral ──────────────────────────────────────────────────────────────────

/** The angle an arm's ridge stands at for a radius (the frame turns with the pattern). */
export function armAngle(radius, winding = GALAXY.winding) {
    return winding * Math.log(Math.max(radius, GALAXY.armStart * 0.5) / GALAXY.armStart);
}

/**
 * How deep in an arm a point of the disc is: 1 on a ridge, 0 between arms.
 * `sharp` narrows the ridge. CPU twin of gxArm in galaxy-tsl.js.
 */
export function armStrength(radius, angle, sharp = 3, winding = GALAXY.winding) {
    const phase = GALAXY.arms * (angle - armAngle(radius, winding));
    return (0.5 + 0.5 * Math.cos(phase)) ** sharp;
}

/** The disc's radial light: an exponential with a soft hole at the bar and a soft rim. */
export function discProfile(radius) {
    return Math.exp(-radius / GALAXY.scaleLength) * (1 - smooth(GALAXY.radius * 0.82, GALAXY.radius * 1.06, radius));
}

/** Radius of a lock ripple `age` seconds after it starts. */
export function rippleRadius(age) {
    return age <= 0 ? 0 : RIPPLE_REACH * (1 - Math.exp(-age / RIPPLE_TAU));
}

/** How far a clear wave's first front has run `age` seconds after the clear. */
export function waveRadius(age) {
    return age <= 0 ? 0 : WAVE_REACH * Math.min(1, age / WAVE_TRAVEL) ** WAVE_SHAPE;
}

/** Seconds after the clear at which its first front passes a radius. */
export function wavePassTime(radius) {
    return WAVE_TRAVEL * clamp01(radius / WAVE_REACH) ** (1 / WAVE_SHAPE);
}

/** The nucleus's charge for a combo of n (0 at rest, → 1). */
export function powerForCombo(combo) {
    return combo > 0 ? 1 - Math.exp(-combo / 3.2) : 0;
}

/**
 * The light a nursery holds is carried as ONE number, the moment it would have been lit at full
 * strength: held(t) = e^(−(t − epoch)/STORE_HOLD). No per-frame decay to write, no overflow.
 */
export function heldAt(epoch, time) {
    return Math.min(STORE_MAX, Math.exp(-(time - epoch) / STORE_HOLD));
}

/** The epoch that holds `amount` at `time`. */
export function epochFor(amount, time) {
    return amount > 1e-4 ? time + STORE_HOLD * Math.log(Math.min(STORE_MAX, amount)) : -1e5;
}

// ── Colour ──────────────────────────────────────────────────────────────────────

const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** An sRGB hex as scene-linear [r, g, b]. */
export function linRGB(hex) {
    return [
        srgbToLinear(((hex >> 16) & 255) / 255),
        srgbToLinear(((hex >> 8) & 255) / 255),
        srgbToLinear((hex & 255) / 255),
    ];
}

/** A piece colour (CSS hex string or number) as a scene-linear, peak-normalised [r, g, b]. */
export function pieceColor(value, fallback = 0xd050ff) {
    let hex = fallback;
    if (typeof value === 'number' && Number.isFinite(value)) hex = value;
    else if (typeof value === 'string') {
        const m = /^#?([0-9a-f]{6})$/i.exec(value.trim());
        if (m) hex = Number.parseInt(m[1], 16);
    }
    const rgb = linRGB(hex);
    const peak = Math.max(rgb[0], rgb[1], rgb[2], 1e-4);
    // Pale piece colours wash out as light: push them toward their own hue, and keep a floor in
    // every channel so a pure primary still reaches all three of the bloom's channels.
    const lo = Math.min(rgb[0], rgb[1], rgb[2]) / peak;
    return rgb.map((c) => {
        const n = c / peak;
        const pushed = (n - lo * 0.7) / (1 - lo * 0.7);
        return pushed * 0.95 + 0.05;
    });
}

/**
 * Galaxy palettes, the galaxies it wears in turn (the clock turns them, a level is a step on
 * top; see galaxyDrift), all scene-linear:
 *   core              the bulge's old light; `nucleus` is the point at its heart
 *   armInner / armOuter  the young light of the arms, near the bar and at the rim
 *   nursery           the star-forming knots along the arms (their own glow, at rest)
 *   dust              what the dust lanes leave of the light behind them (a tint, not a light)
 *   jet               the beams a charged nucleus fires
 *   nebulaA / nebulaB the lit clouds of the deep sky
 *   void              the sky's own colour
 */
export const GALAXY_PALETTES = Object.freeze([
    {
        name: 'andromeda',
        core: [1.0, 0.49, 0.135],
        nucleus: [1.0, 0.84, 0.52],
        armInner: [0.48, 0.105, 1.0],
        armOuter: [0.048, 0.36, 1.0],
        nursery: [1.0, 0.078, 0.39],
        dust: [0.5, 0.2, 0.16],
        jet: [0.42, 0.72, 1.0],
        nebulaA: [0.53, 0.062, 0.86],
        nebulaB: [0.056, 0.19, 0.86],
        void: [0.0013, 0.0011, 0.0065],
    },
    {
        name: 'whirlpool',
        core: [1.0, 0.86, 0.6],
        nucleus: [1.0, 0.95, 0.85],
        armInner: [0.3, 0.72, 1.0],
        armOuter: [0.1, 0.9, 0.86],
        nursery: [1.0, 0.3, 0.5],
        dust: [0.46, 0.22, 0.12],
        jet: [0.5, 1.0, 0.9],
        nebulaA: [0.1, 0.5, 0.9],
        nebulaB: [0.6, 0.16, 0.6],
        void: [0.0014, 0.0028, 0.008],
    },
    {
        name: 'sombrero',
        core: [1.0, 0.72, 0.4],
        nucleus: [1.0, 0.9, 0.7],
        armInner: [1.0, 0.5, 0.2],
        armOuter: [0.95, 0.2, 0.36],
        nursery: [1.0, 0.7, 0.26],
        dust: [0.42, 0.14, 0.08],
        jet: [1.0, 0.75, 0.4],
        nebulaA: [0.9, 0.24, 0.16],
        nebulaB: [0.55, 0.16, 0.7],
        void: [0.0048, 0.0018, 0.005],
    },
    {
        name: 'emerald',
        core: [0.92, 0.95, 0.7],
        nucleus: [0.9, 1.0, 0.92],
        armInner: [0.16, 0.95, 0.6],
        armOuter: [0.14, 0.5, 1.0],
        nursery: [0.5, 1.0, 0.4],
        dust: [0.3, 0.26, 0.1],
        jet: [0.6, 1.0, 0.7],
        nebulaA: [0.08, 0.62, 0.5],
        nebulaB: [0.16, 0.24, 0.9],
        void: [0.0012, 0.0034, 0.0062],
    },
    {
        name: 'ultraviolet',
        core: [0.84, 0.8, 1.0],
        nucleus: [0.9, 0.9, 1.0],
        armInner: [0.56, 0.26, 1.0],
        armOuter: [0.16, 0.24, 1.0],
        nursery: [0.2, 0.9, 1.0],
        dust: [0.36, 0.16, 0.4],
        jet: [0.75, 0.5, 1.0],
        nebulaA: [0.36, 0.12, 0.95],
        nebulaB: [0.06, 0.5, 0.9],
        void: [0.0022, 0.0012, 0.011],
    },
]);

export const PALETTE_KEYS = Object.freeze([
    'core', 'nucleus', 'armInner', 'armOuter', 'nursery', 'dust', 'jet', 'nebulaA', 'nebulaB', 'void',
]);

/**
 * Seconds the galaxy wears each palette when only the clock is turning it (a run with no
 * level-up, Infinity, a match, the menus), and the share of that it rests on the pure palette
 * before it melts into the next: the whole round takes a little over eight minutes. A level is a
 * step on top.
 */
export const GALAXY_SECONDS = MOOD_SECONDS;
export const GALAXY_HOLD = MOOD_HOLD;

/**
 * How far the clock alone has turned the galaxy through its palettes by `time`: the whole part
 * counts the palettes passed, the fraction is the melt into the next (0 through the rest).
 */
export const galaxyDrift = (time) => moodDrift(time, GALAXY_SECONDS, GALAXY_HOLD);

/**
 * The palette at `phase` round the wheel, written into `out`: on a whole phase it is that palette
 * exactly; between two, every colour melts the short way round the colour wheel (a straight mix
 * of andromeda's violet arms and sombrero's amber ones is a grey).
 */
export const paletteAt = (phase, out = {}) => meltPalettes(GALAXY_PALETTES, PALETTE_KEYS, phase, out);

/** The palette a phase round the wheel stands nearest. */
export const paletteNear = (phase) => {
    const count = GALAXY_PALETTES.length;
    return GALAXY_PALETTES[((Math.round(phase) % count) + count) % count];
};

/** The colour a four-line clear fires in. */
export const STARFIRE = Object.freeze([1.0, 0.76, 0.42]);

/**
 * Where the galaxy sits on screen for an aspect ratio: its nucleus (fractions, y down), the
 * radius of its arms (in screen heights), how far it leans back and which way its long axis
 * runs. Landscape leaves the centre to the board: the nucleus burns left of the card and the arms
 * sweep behind it. Upright phones show sky above and below the card, so the galaxy climbs there.
 */
export function galaxyAnchors(aspect, layout = null) {
    const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
    const k = smooth(0.75, 1.4, a);
    const wide = smooth(1.5, 2.3, a);
    // On a phone the queue often begins only 64 CSS pixels down. Frame the
    // heart in the strip above the actual queue. The upper right holds controls.
    const solo = layout?.cardCount === 1 ? layout.cards[0] : null;
    if (solo && a < 0.88 && solo.y0 < 0.27) {
        const headroom = Math.max(0.055, solo.y0);
        return {
            x: 0.365,
            y: headroom * 0.55,
            radius: Math.min(0.29, headroom * 2.05),
            inclination: 66 * DEG,
            lean: 7 * DEG,
            companion: { x: 0.675, y: headroom * 0.44, radius: Math.min(0.036, headroom * 0.27) },
        };
    }
    // Tablets and square windows have room alongside the well.
    const left = solo && a < 1.4 && solo.x0 > 0.08 ? Math.min(solo.x0 * 0.59, 0.29) : null;
    return {
        x: left ?? lerp(0.5, lerp(0.29, 0.31, wide), k),
        y: left ? 0.44 : lerp(0.185, 0.48, k),
        radius: left ? Math.min(0.92, left * a * 2.8) : lerp(0.3, lerp(0.92, 1.0, wide), k),
        inclination: lerp(63, 57, k) * DEG,
        lean: lerp(9, 22, k) * DEG,
        /** The companion galaxy, far off on the other side. */
        companion: { x: lerp(0.8, 0.867, k), y: lerp(0.059, 0.183, k), radius: lerp(0.038, 0.1, k) },
    };
}
