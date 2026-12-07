/**
 * @fileoverview THE 7->8 CARRY — the black hole's light becomes the city's sun (seamless pass).
 *
 * One schedule, read by BOTH chapters so they can never disagree: chapter 7 glides the great hole
 * off its camera lock onto the Retrosun's direction while a copy of the Retrosun (the same
 * builder, the same uniforms, oriented on the city's up) sits at its heart; chapter 8 keeps its
 * own Retrosun dark until the hand-over and then takes over from the copy, pixel for pixel.
 *
 * THE FALL (2026-10-02): by this window the traveller is INSIDE the black hole (its shadow has
 * become the warp tunnel's window and fills the frame), so the carry is an EXIT, not an eclipse
 * ending: the tunnel's vanishing point glides onto the sun, and an opening grows from it (`open`,
 * the tunnel's mouth) with a blazing rim, the city and the Retrosun dead ahead through it, until
 * the mouth passes the frame's edges. The light at the end of the tunnel is the city's sun.
 *
 * Authored as fractions of the 7->8 seam window, [ch8Start - w, ch8Start + w] with w chapter
 * 7's seam half-width, so the carry tracks the crossfade through any re-layout.
 */

import * as THREE from 'three/webgpu';
import { getChapterTransitionForChapter } from './shared/chapter-profile.js';

/** Maximum angular radius (rad) of the 7->8 exit portal mouth (past 16:9 corners). */
export const CH7_EXIT_MOUTH_MAX = (80 * Math.PI) / 180;

export const CH7_SUN_CARRY = Object.freeze({
    // The great hole leaves its lock and settles on the sun's direction.
    glideStart: 0.08,
    glideEnd: 0.46,
    // The tunnel's mouth opens AFTER Orb 56's park (p = 0.9484, t ≈ 0.114) and after The Hall
    // takes its corridor breath (p ≈ 0.9505, t = 0.18), clearing the frame by t = 0.54.
    openStart: 0.18,
    openEnd: 0.54,
    // The sun copy (seen only through the mouth) ignites inside The Hall right as the mouth
    // opens, so parked at Orb 56 (The Paint) there is zero premature glow.
    fillStart: 0.14,
    fillEnd: 0.24,
    // The thin disk band, its lensed fold arcs and the infall embers collapse into the light.
    bandFadeEnd: 0.42,
    // Dust, shards and the far starfield are gone by the boundary: no chapter-7 motif lingers
    // over the city.
    motifExitEnd: 0.5,
    // The copy hands the sun to chapter 8 here (both drawn identically, so the swap is exact).
    handover: 0.57,
    // The glide target is held within this angle of the view axis (rad), so the hero never
    // leaves the frame even if the sun is still off-screen when the window opens.
    maxOffAxis: 0.42,
});

const _carryFwd = new THREE.Vector3();
const _carrySun = new THREE.Vector3();
const _carryAxis = new THREE.Vector3();

/**
 * Shared world-space unit direction of the 7->8 portal vanishing point (used identically by
 * Chapter 7's `poseGreatHole` and Chapter 8's portal-cone mask so the city reveals strictly
 * inside the circular aperture with zero drift or 1-frame lag).
 * @param {THREE.Camera} camera
 * @param {THREE.Vector3|null} sunWorld
 * @param {number} glide 0..1 carry glide weight
 * @param {THREE.Vector3} out
 * @returns {THREE.Vector3} `out`
 */
export function resolveSunCarryAxis(camera, sunWorld, glide, out) {
    camera.getWorldDirection(_carryFwd).normalize();
    out.copy(_carryFwd);
    if (!(glide > 0) || !sunWorld) return out;
    _carrySun.copy(sunWorld).sub(camera.position);
    if (_carrySun.lengthSq() < 1e-10) return out;
    _carrySun.normalize();
    if (_carryFwd.angleTo(_carrySun) > CH7_SUN_CARRY.maxOffAxis) {
        _carryAxis.crossVectors(_carryFwd, _carrySun);
        if (_carryAxis.lengthSq() > 1e-10) {
            _carrySun.copy(_carryFwd).applyAxisAngle(_carryAxis.normalize(), CH7_SUN_CARRY.maxOffAxis);
        }
    }
    return out.lerp(_carrySun, glide).normalize();
}

function smoothstep01(x) {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
}

/**
 * @param {number} progress global path progress
 * @param {number[]} chapterPositions the active layout's chapter starts
 * @returns {null|{glide:number, open:number, fill:number, band:number, motifs:number,
 *   handedOver:boolean, active:boolean}} null when progress/layout is unknown
 */
export function resolveSunCarry(progress, chapterPositions) {
    const ch8Start = chapterPositions?.[7];
    if (!Number.isFinite(progress) || !Number.isFinite(ch8Start)) return null;
    const w = getChapterTransitionForChapter(7)?.seamWidth ?? 0.0162;
    const start = ch8Start - w;
    const width = 2 * w;
    const C = CH7_SUN_CARRY;
    const ramp = (a, b) => smoothstep01((progress - (start + a * width)) / ((b - a) * width));
    return {
        glide: ramp(C.glideStart, C.glideEnd),
        open: ramp(C.openStart, C.openEnd),
        fill: ramp(C.fillStart, C.fillEnd),
        band: 1 - ramp(0, C.bandFadeEnd),
        motifs: 1 - ramp(0, C.motifExitEnd),
        handedOver: progress >= start + C.handover * width,
        active: progress > start,
    };
}
