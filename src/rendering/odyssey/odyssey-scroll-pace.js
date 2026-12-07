// @ts-check
/**
 * THE SCROLL'S PACE THROUGH THE CLIMB INTO SPACE (2026-10-25).
 *
 * Olov: "when scrolling with the mouse pad it gets a rapid speed when it goes up the mountainside,
 * pass the clouds out in space!!"
 *
 * The wheel moves the journey's progress at one rate everywhere, and progress is distance along
 * the rail (~25 u per 0.01 everywhere). But from late chapter 5 the picture changes far faster per
 * unit of progress than anywhere else: the climb above the clouds multiplies the eye's apparent
 * height by up to ~1.7x per 0.01 (world/odyssey-world-act-gate.js `worldClimbScale`), and the view
 * leans 26 deg down over the Earth and back (composition/odyssey-orbit-earth.js). A touchpad swipe,
 * which reaches the scroll's speed cap easily, crossed the whole climb, the Earth's arrival and its
 * sunset in about a second.
 *
 * So the wheel slows where the picture changes fastest, by the same schedules that change it: the
 * rate of the climb (in the logarithm of the height), the rate of the lean, and the sunset sweeping
 * the Earth below (the sun's elevation while the Earth is there and the sun near its horizon).
 * Elsewhere it is 1. Pure: the camera controller reads it for each wheel step and for its speed cap.
 *
 * TUNED ON THE LIVE JOURNEY (2026-10-25): the mean change of the frame per 0.002 of progress (luma,
 * 0-255, a repeated frame's noise taken off) is 2-4 through chapter 5's sky and was 9-15 through the
 * climb and the Earth's arrival at the old flat pace (to 0.6-6.5 with the first, climb-and-lean-only
 * pace). With these rates the climb runs at 1-4 (one breath of ~7 as the nearest cumulus passes),
 * a little under the sky's own pace: it is the journey's climax, taken slowly. The passage from the
 * clouds to the rail's return (p 0.66-0.80) takes ~2.8x the wheel of a stretch of sky.
 *
 * THE HOLE LOOMS AT THE WHEEL'S PACE TOO (2026-12-07). Olov: "now when we scroll full speed in space
 * we get sucked in the black hole so quickly, or atleast everything feels very abrupt if we scroll
 * full speed with the track pad." From orb 48's park the hole grows from 8.4 deg to swallowing the
 * frame (72 deg, CH7_APPROACH) within 0.019 of progress, and nothing slowed the wheel there but the
 * plunge's bell, centred past it: a touchpad at the speed cap crossed the whole swallow in 0.57 s.
 * The wheel now weighs the hole's growth on screen as it weighs the climb's: |d ln radius| per 0.01
 * at `holeRate` (the climb's own rate) halves it, so the swallow takes ~1.4 s at the cap. The growth
 * starts at once at orb 48's park and stops at once at the horizon, so it is read through a smooth
 * window `holeWindow` either side: the wheel eases in from just past orb 47, never lurches.
 */
import { worldClimbScale } from './world/odyssey-world-act-gate.js';
import { orbitEarthAt } from './composition/odyssey-orbit-earth.js';
import { railStretchRate } from './transitions/odyssey-rail-stretch.js';
import { CH7_APPROACH, CH7_FALL, resolveBlackHoleApproachAlpha } from './transitions/odyssey-black-hole-fall.js';

export const ODYSSEY_SCROLL_PACE = Object.freeze({
    /** The climb's rate (|d ln scale| per 0.01 of progress) at which the wheel runs at half speed. */
    climbRate: 0.33,
    /** The lean's rate (deg per 0.01 of progress) at which the wheel runs at half speed. */
    leanRate: 8,
    /** The sunset's rate over the Earth (deg of the sun's elevation per 0.01) at half speed... */
    sunsetRate: 2.6,
    /** ...counted while the sun is near this elevation (deg; a Gaussian this wide). */
    sunsetAt: 3,
    sunsetWidth: 10,
    /** Compact C1-smooth drag bells for the Act I black-hole plunge & Act III Chapter 8 reveal. */
    plungeDrag: 2.2,
    plungeLocalAt: 0.115,
    plungeHalfWidth: 0.0155,
    exitDrag: 1.65,
    exitOffset: -0.0055,
    exitHalfWidth: 0.014,
    /** The hole's growth on screen on the way in (|d ln angular radius| per 0.01 of progress) at
     * which the wheel runs at half speed: the climb's rate, so an e-fold of the hole weighs as one
     * of the climb (see the header). */
    holeRate: 0.33,
    /** ...read through a Hann window this wide (progress) either side, sampled this many times. */
    holeWindow: 0.008,
    holeSamples: 24,
    /** Never slower than this share of the wheel's speed. */
    floor: 0.15,
    /** The progress step the rates are measured over (either side). */
    step: 0.002,
});

const ln = (x) => Math.log(Math.max(x, 1e-6));
const DEG = 180 / Math.PI;

/**
 * The hole's growth on screen at `progress` on the way in, |d ln angular radius| per 0.01 of
 * progress, read through a Hann window `holeWindow` either side: ln radius integrated against the
 * window's slope (the window is 0 at its ends, so that is its derivative's average), `holeSamples`
 * times. 0 away from the approach (CH7_APPROACH: orb 48's park to the horizon).
 * @param {number} progress
 * @param {number} ch7Start
 * @param {number} ch8Start
 * @returns {number}
 */
function holeGrowth(progress, ch7Start, ch8Start) {
    const P = ODYSSEY_SCROLL_PACE;
    const W = P.holeWindow;
    const from = ch7Start - CH7_APPROACH.runIn;
    const to = ch7Start + ((ch8Start - ch7Start) * CH7_FALL.horizon);
    if (progress <= from - W || progress >= to + W) return 0;
    const ds = (2 * W) / P.holeSamples;
    let sum = 0;
    for (let i = 0; i < P.holeSamples; i += 1) {
        const s = -W + ((i + 0.5) * ds);
        sum += ln(resolveBlackHoleApproachAlpha(progress + s, ch7Start, ch8Start)) * Math.sin((Math.PI * s) / W);
    }
    return Math.max(0, sum * ((Math.PI * ds) / (2 * W * W))) * 0.01;
}

/**
 * The wheel's pace at journey progress `progress`: 1 elsewhere, down to `floor` where the climb
 * into space changes the picture fastest.
 * @param {number} progress global journey progress
 * @param {number[] | null | undefined} chapterPositions the live chapter boundaries
 * @returns {number} 0 < pace <= 1 (below the floor only on the fold's and the city's longer rails)
 */
export function odysseyScrollPace(progress, chapterPositions) {
    const P = ODYSSEY_SCROLL_PACE;
    const skyStart = chapterPositions?.[4];
    const actEnd = chapterPositions?.[5];
    if (!Number.isFinite(progress) || !Number.isFinite(skyStart) || !Number.isFinite(actEnd)) return 1;
    const h = P.step;
    const per = 0.01 / (2 * h);
    const climb = Math.abs(ln(worldClimbScale(progress + h, skyStart, actEnd))
        - ln(worldClimbScale(progress - h, skyStart, actEnd))) * per;
    const ahead = orbitEarthAt(progress + h, chapterPositions);
    const behind = orbitEarthAt(progress - h, chapterPositions);
    const here = orbitEarthAt(progress, chapterPositions);
    const lean = Math.abs(ahead.lookDownDeg - behind.lookDownDeg) * per;
    const sunDeg = here.sunElevation * DEG;
    const sunset = Math.abs(ahead.sunElevation - behind.sunElevation) * DEG * per * here.presence
        * Math.exp(-(((sunDeg - P.sunsetAt) / P.sunsetWidth) ** 2));
    const ch7Start = chapterPositions?.[6];
    const ch8Start = chapterPositions?.[7];
    let plungeTerm = 0;
    let exitTerm = 0;
    let hole = 0;
    if (Number.isFinite(ch7Start) && Number.isFinite(ch8Start) && ch8Start > ch7Start) {
        hole = holeGrowth(progress, ch7Start, ch8Start);
        const plungeAt = ch7Start + ((ch8Start - ch7Start) * P.plungeLocalAt);
        const dp = (progress - plungeAt) / P.plungeHalfWidth;
        if (Math.abs(dp) < 1) {
            const k = 1 - (dp * dp);
            plungeTerm = P.plungeDrag * k * k;
        }
        const exitAt = ch8Start + P.exitOffset;
        const de = (progress - exitAt) / P.exitHalfWidth;
        if (Math.abs(de) < 1) {
            const k = 1 - (de * de);
            exitTerm = P.exitDrag * k * k;
        }
    }
    const pace = 1 / (1 + (climb / P.climbRate) + (lean / P.leanRate) + (sunset / P.sunsetRate)
        + (hole / P.holeRate) + plungeTerm + exitTerm);
    // Inside the black hole and through the city the rail is longer in the world than its share of
    // progress (odyssey-rail-stretch.js): the wheel moves the eye as far in the world as anywhere.
    return Math.max(P.floor, Math.min(1, pace)) / railStretchRate(progress, chapterPositions);
}
