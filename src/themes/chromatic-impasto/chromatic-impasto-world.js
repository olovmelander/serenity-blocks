/**
 * Chromatic Impasto — the world: one canvas, the lamp over it, and the painter the board drives.
 *
 * Owns the uniforms, the parts, the camera rig and the choreography. Shared with the playground
 * effect (src/playground/effects/chromatic-impasto.effect.js), so what is iterated there ships.
 *
 * The painting is a log of strokes (chromatic-impasto-strokes.js). This class decides WHAT is
 * painted and when: the underpainting when the theme starts, the painter's own unhurried strokes
 * while nothing happens, and what the board asks for (chromatic-impasto-gestures.js). Each frame
 * it hands the painter the clock, draws the pieces of stroke that are due into the paint
 * (chromatic-impasto-canvas.js), dries it a little, and winds the twist a chain of clears puts
 * on the canvas.
 *
 * The paint is never cleared: the picture IS the accumulated play. On top of it the studio builds
 * with the heat of play (src/themes/shared/gameplay-surge.js): at rest and under casual play it is
 * the studio as it always was; as the hands quicken the brush is loaded heavier and the paint
 * stays wet (warm); the lamp comes down and rakes the relief, the colours fill and the impasto
 * stands thicker (hot); and in a fever the lamp swings low across the canvas, every ridge throwing
 * its shadow and flashing the lamp's window as it passes, the wet skin glistening, the stirring
 * winding faster, the light warming toward gold. A perfect clear crowns it: the lamp climbs, the
 * raking light settles into a full golden light, and the studio breathes out. Every flash, kick
 * and four-line gold is an accumulating envelope (shared/swell.js): a hit adds to what is still
 * lit, never restarts it.
 *
 * The periods (nordic, the Fauves, a nocturne, earth and fire, spring) turn by the clock in
 * every mode: at each whole PERIOD_SECONDS the painter goes over the picture in the next period's
 * tubes, unhurried and without a word, and the lamp's colour melts with it. A level is one period
 * on top, painted over quickly, with the sheen and the swing it always had.
 */

import * as THREE from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';

import {
    CLOCK_OVERPAINT, DEG, GOLD, HUSH_HOLD, IMPASTO_PERIODS, INTRO_SPAN, LEVEL_OVERPAINT, PERIOD_SECONDS, RELIEF,
    SHEEN_SLOTS, SHEEN_TRAVEL, SWIRL_FROM, TAU, TWIST_BAKE_AT, VIEW, TWIST_CREEP, VIEW_DISTANCE, approach, clamp,
    clamp01, createField, lerp, mixRgb, mulberry32, notchForCombo, periodIndex, periodTurns, pigmentFromHex,
    powerForCombo, radicalInverse, smooth,
} from './chromatic-impasto-core.js';
import { tierFor } from './chromatic-impasto-quality.js';
import { createBlob } from './chromatic-impasto-strokes.js';
import { Painter } from './chromatic-impasto-painter.js';
import { PaintCanvas } from './chromatic-impasto-canvas.js';
import { createSurface } from './chromatic-impasto-surface.js';
import { createDroplets, createMotes } from './chromatic-impasto-fx.js';
import {
    ambientGesture, burstGesture, canvasExtent, cascadeGesture, composeUnderpainting, doubleCutGesture, haloGesture,
    lockGesture, marginLeaves, releaseGesture, rosetteGesture, scrapeGesture, signatureGesture, skimStroke,
    spiralGesture, splatGesture, stripRowY, sweepGesture, wingGesture,
} from './chromatic-impasto-gestures.js';
import {
    BOARD_GRID, boardFor, boardPoint, cardUnion, fallbackLayout,
} from './chromatic-impasto-composition.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import { flashScale } from '../../utils/photosensitivity.js';

/** The rest camera (the frame is always two canvas units tall, so the field of view is fixed). */
export const REST_RIG = Object.freeze({
    fov: VIEW.fov, distance: VIEW_DISTANCE, near: VIEW.near, far: VIEW.far,
});

export function fovForAspect() {
    return REST_RIG.fov;
}

/**
 * The lamp at rest: up and to the left, low over the cloth, `distance` canvas units from the
 * canvas's centre (the frame is two units tall). It is a lamp, not the sun: its light falls off
 * across the cloth (as 1 / distance^falloff, 1 at the centre), so the corner nearest it is lit
 * warm and full and the far corner sinks toward the room's cool fill, and its rays meet the cloth
 * lower the further they travel, so the relief rakes harder there.
 */
export const LAMP = Object.freeze({
    azimuth: 142 * DEG, elevation: 26 * DEG, distance: 4.4, falloff: 1.4,
});
/** Seconds between the painter's own strokes. */
export const AMBIENT_BEAT = 2.6;
/** Wetness is stepped at this interval, and falls to 1/e in DRY_TAU seconds. */
export const DRY_STEP = 0.25;
export const DRY_TAU = 13;
/** Seconds after the last stroke the drying pass keeps running. */
const DRY_SPAN = 70;
/** Quads a live frame lays at most: a long log laid again after a resize takes a few frames. */
const FRAME_BUDGET = 9000;
/**
 * Seconds the window must hold its size before the paint follows it: a window dragged across the
 * screen is one change, and until then the paint is shown as it is, at its place on the cloth.
 */
export const CANVAS_SETTLE = 0.35;
/** The paint keeps its texture while the frame asks for at most this much more resolution… */
const RES_SLACK = 1.06;
/** …and while its cloth is at most this much wider than the frame needs. */
const CLOTH_SLACK = 1.5;
/** Seconds the painter takes to block in cloth a wider frame has uncovered, when it does so live. */
const EXTEND_SPAN = 1.6;
/** The link of a chain from which its arcs are fluorescent, and from which they are gold. */
export const COMBO_GLOW = 5;
export const COMBO_GOLD = 8;
/** How far from the board the stirring reaches (canvas units), at rest and at a long chain. */
const TWIST_REACH = [1.05, 1.5];
/** Links of a chain past which its arcs stop growing (the whorl is then wound round the frame). */
const COMBO_WIDEST = 14;
/** How a four-line clear's hush deepens: fully from cold, barely in a fever (1 - this × level). */
const HUSH_EASE = 0.8;

const PARTS = ['canvas', 'droplets', 'shadows', 'motes'];

const dirFromAngles = (azimuth, elevation, out) => out.set(
    Math.cos(azimuth) * Math.cos(elevation),
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
);

export class ChromaticImpastoWorld {
    /**
     * @param {object} params
     * @param {THREE.Scene} params.scene
     * @param {string} [params.quality='High']
     * @param {THREE.WebGPURenderer} [params.renderer]  without one the painter still runs (tests)
     * @param {boolean} [params.capture=false]  deterministic captures: no wall-clock anywhere
     * @param {number} [params.seed=1]
     */
    constructor({
        scene, quality = 'High', renderer = null, capture = false, seed = 1,
    } = {}) {
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.renderer = renderer;
        this.capture = capture;
        this.seed = seed;
        this.root = new THREE.Group();
        this.root.name = 'Chromatic Impasto';
        this.parts = {};
        this.disposables = [];
        this.u = null;
        this.canvas = null;
        this.painter = new Painter();
        this.droplets = null;
        this.motes = null;
        this.disposed = false;
        this.reducedMotion = false;
        this.aspect = 16 / 9;
        this.buffer = { width: 1600, height: 900 };
        this.layout = fallbackLayout(1600, 900);
        this.layoutLive = false;
        this.card = {
            x0: -0.4, y0: -0.85, x1: 0.4, y1: 0.85,
        };
        this.heart = { x: 0, y: 0 };
        this.field = createField({ aspect: this.aspect, seed, heart: this.heart });
        this._camera = null;
        this._look = new THREE.Vector3();
        this._lamp = new THREE.Vector3();
        this._point = { x: 0.5, y: 0.5 };
        this._twist = {
            cx: 0, cy: 0, angle: 0, reach: TWIST_REACH[0],
        };
        this._post = {
            flash: 0,
            kick: 0,
            exposure: 1,
            bloomBoost: 0,
            thin: 0,
            hush: 0,
            heart: { x: 0.5, y: 0.5 },
            warmth: 0,
            saturation: 1.1,
            vignette: 0.5,
        };
        this.needsPaint = true;
        /** True once the passes a game meets late (bake, drying) have been drawn once. */
        this.warmed = false;
        /** Quads a live frame lays at most. */
        this.frameBudget = FRAME_BUDGET;
        /** When the underpainting begins (world seconds), and whether it is in the log yet. */
        this.introStart = 0;
        this.composed = false;
        /** How far from the centre line (canvas units) the underpainting reaches across the cloth. */
        this.paintedHalfX = 0;
        /** Seconds until the paint follows the window (< 0: nothing waiting). */
        this.settleIn = -1;
        /** A twist bake asked for while the painting was being laid again (done once it is shown). */
        this.bakeDeferred = false;
        this.resetState(0);
    }

    /** Everything the choreography remembers. */
    resetState(time) {
        this.time = time;
        this.combo = 0;
        this.power = 0;
        /**
         * The studio's flash and impact (the post's lift and fringe, the camera's step back), and a
         * four-line clear's gold in the lamp: accumulating envelopes, so a single after a quad adds
         * to its light instead of cutting it, and quads stack (a perfect clear crowns them).
         */
        this.flashSwell ??= new Swell({ release: 0.25, ceiling: 0.6, knee: 0.35 });
        this.kickSwell ??= new Swell({ release: 0.18, ceiling: 1.2, knee: 0.8 });
        this.glow ??= new Swell({
            attack: 0.06, release: 2.6, ceiling: 1.5, knee: 1,
        });
        /** A perfect clear's release: the lamp climbs and the raking light settles into gold. */
        this.glory ??= new Swell({
            attack: 0.35, release: 2.4, ceiling: 1, knee: 0.8,
        });
        /** How hot play runs: what the studio wears as the hands quicken. */
        this.play ??= new GameplaySurge();
        this.flashSwell.reset();
        this.kickSwell.reset();
        this.glow.reset();
        this.glory.reset();
        this.play.reset();
        /** The surge as of the last frame, and what the studio makes of it (see update()). */
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        this.drive = {
            warm: 0, hot: 0, fever: 0, energy: 0, glory: 0,
        };
        /** This frame's readings of the envelopes above. */
        this.surge = 0;
        this.flash = 0;
        this.kick = 0;
        this.swing = 0;
        this.swingPhase = 0;
        /** The lamp's slow pass across the canvas while play runs hot. */
        this.rakePhase = 0;
        this.breath = 1;
        this.level = 1;
        /** The period the clock has turned to by now (a level's step on top). */
        this.landPeriod(this.periodFor(time));
        this.hushUntil = -1;
        /** How deep the hush goes (set when it starts), and how deep it is now (eased). */
        this.hushDepth = 1;
        this.hushLevel = 0;
        this.twistAngle = 0;
        /** Where the twist is easing to: every link of a chain moves it on a notch. */
        this.twistTarget = 0;
        /** How far the stirring reaches: chosen while the canvas is untwisted, held until a bake. */
        this.twistReach = TWIST_REACH[0];
        this.dryClock = 0;
        this.session = 0;
        this.signed = false;
        this.ambientIndex = Math.max(0, Math.floor((time - INTRO_SPAN - 1) / AMBIENT_BEAT));
        this.recent = [];
        this.counts = {
            locks: 0, clears: 0, quads: 0, strokes: 0, bakes: 0,
        };
        this.droplets?.reset();
        if (this.u) {
            for (let i = 0; i < SHEEN_SLOTS; i++) this.u.sheenSlots[i].set(0, 0, -100, 0);
            this.u.twist.value.set(0, 0, 0, TWIST_REACH[0]);
        }
    }

    get period() {
        return IMPASTO_PERIODS[this.periodIndex];
    }

    /** The period the clock and the level ask for at `time` (an index into IMPASTO_PERIODS). */
    periodFor(time) {
        return periodIndex(this.level, time);
    }

    /** Simply in period `index`, the lamp in its colour (a seek, a silent level, a new game). */
    landPeriod(index) {
        this.periodIndex = index;
        this.keyFrom = [...this.period.key];
        this.keyAt = -100;
        this.keySpan = LEVEL_OVERPAINT;
    }

    /**
     * Turn to period `index`: the painter goes over the picture in its tubes from `at`, for
     * `span` seconds (strokes tagged `tag`, cut from `seed`), and the lamp's colour melts from
     * what it shows now to the period's over the same time.
     */
    turnPeriod(index, at, span, seed, tag) {
        this.keyFrom = this.keyNow(this.time);
        this.periodIndex = index;
        this.keyAt = at;
        this.keySpan = span;
        const strokes = composeUnderpainting({
            field: this.field,
            aspect: this.aspect,
            period: this.period,
            seed,
            t0: at + 0.1,
            span,
            density: this.tier.density * 0.42,
            card: this.card,
            layGround: false,
        });
        strokes.forEach((s) => {
            s.tag = tag;
        });
        this.painter.addAll(strokes);
    }

    /** The lamp's colour at `time`: melting from the last period's to this one's. */
    keyNow(time) {
        return mixRgb(this.keyFrom, this.period.key, smooth(0, this.keySpan, time - this.keyAt));
    }

    build() {
        const sheenSlots = Array.from({ length: SHEEN_SLOTS }, () => new THREE.Vector4(0, 0, -100, 0));
        const u = {
            time: uniform(0),
            thickness: uniform(RELIEF.thickness),
            reliefGain: uniform(1),
            /** Toward the lamp from the canvas's centre (drops' shadows, their glints). */
            lightDir: uniform(dirFromAngles(LAMP.azimuth, LAMP.elevation, new THREE.Vector3())),
            /** Where the lamp stands (canvas units; the cloth is the plane z = 0), and its falloff. */
            lampPos: uniform(
                dirFromAngles(LAMP.azimuth, LAMP.elevation, new THREE.Vector3()).multiplyScalar(LAMP.distance),
            ),
            lampFalloff: uniform(new THREE.Vector2(LAMP.distance, LAMP.falloff)),
            keyColor: uniform(new THREE.Vector3(2.5, 2.4, 2.2)),
            fillColor: uniform(new THREE.Vector3(0.3, 0.33, 0.4)),
            rimDir: uniform(dirFromAngles(-32 * DEG, 34 * DEG, new THREE.Vector3())),
            rimColor: uniform(new THREE.Vector3(0.5, 0.7, 1.05)),
            shadowDepth: uniform(0.82),
            windowGain: uniform(3.4),
            glowGain: uniform(0.8),
            wetLift: uniform(0),
            focusPaint: uniform(0),
            exposure: uniform(1),
            twist: uniform(new THREE.Vector4(0, 0, 0, TWIST_REACH[0])),
            sheen: uniformArray(sheenSlots, 'vec4'),
            sheenSlots,
            sheenReach: uniform(4.2),
        };
        this.u = u;

        this.canvas = new PaintCanvas({ renderer: this.renderer });
        const surface = createSurface(u, this.canvas, this.tier);
        this.addPart('canvas', surface);

        const drops = createDroplets(u, this.tier.droplets);
        this.droplets = drops;
        this.addPart('shadows', drops.shadows);
        this.addPart('droplets', drops);
        if (this.tier.motes > 0) {
            this.motes = createMotes(u, this.tier.motes);
            this.addPart('motes', this.motes);
        }

        this.sizeCanvas();
        this.scene.add(this.root);
        return this;
    }

    addPart(name, part) {
        this.parts[name] = part;
        this.root.add(part.mesh);
        this.disposables.push(part);
    }

    /** Draw only the named parts (captures, bisecting a look). */
    showOnlyParts(names) {
        const keep = new Set(names);
        Object.keys(this.parts).forEach((name) => {
            this.parts[name].mesh.visible = keep.has(name);
        });
    }

    // ── Size and layout ─────────────────────────────────────────────────────────

    /**
     * The surface covers the frame at once. The paint follows once the window has held its size
     * for CANVAS_SETTLE seconds (at once for a capture, or while nothing is painted yet): until
     * then its texture is shown as it is, at its place on the cloth (past its edge, the cloth's
     * mirror), so a window dragged across the screen does nothing to the painting.
     */
    sizeCanvas() {
        if (!this.canvas) return;
        const { halfX, halfY } = canvasExtent(this.aspect);
        const surface = this.parts.canvas?.mesh;
        if (surface) {
            surface.scale.set(halfX, halfY, 1);
            surface.updateMatrix();
            surface.updateMatrixWorld(true);
        }
        if (this.capture || (!this.canvas.painted && !this.canvas.relaying)) this.fitCanvas();
        else this.settleIn = CANVAS_SETTLE;
    }

    /**
     * Fit the paint to the frame: `canvasScale` texels per pixel over a cloth a little past it.
     *
     * The picture is never thrown away. A texture that covers the frame, at near the resolution it
     * asks for or finer, is kept as it is: a window made smaller shows the same paint, and one made
     * larger again finds it waiting. Otherwise, while the log still holds the whole painting it is
     * laid again at the new size out of sight and shown once laid (the old one stays on screen
     * till then); a long game's log has let go of its oldest strokes, and its paint is resampled
     * into the new size instead. Cloth a wider frame uncovers is blocked in (`extendCloth`).
     */
    fitCanvas() {
        const { canvas, painter, tier } = this;
        if (!canvas) return;
        this.settleIn = -1;
        if (canvas.relaying) {
            // The painting is still being laid for the last size: this one follows once it is shown.
            this.settleIn = CANVAS_SETTLE;
            return;
        }
        const need = canvasExtent(this.aspect);
        const wanted = clamp(Math.round(this.buffer.height * VIEW.overscan * tier.canvasScale), 384, tier.canvasMax);
        const fresh = !canvas.painted;
        const covers = !fresh && canvas.halfX >= need.halfX - 1e-4 && canvas.halfX <= need.halfX * CLOTH_SLACK
            && Math.abs(canvas.halfY - need.halfY) < 1e-4;
        const halfX = covers ? canvas.halfX : need.halfX;
        const height = fresh || wanted > canvas.height * RES_SLACK ? wanted : canvas.height;
        const width = Math.min(4096, Math.round(height * (halfX / need.halfY)));
        if (!fresh && covers && height === canvas.height) {
            this.extendCloth(false);
            return;
        }
        if (fresh) {
            if (canvas.setSize(width, height, halfX, need.halfY) === 'bare') this.needsPaint = true;
            this.extendCloth(false);
        } else if (painter.dropped === 0) {
            canvas.beginRelay(width, height, halfX, need.halfY);
            // Rewound first, so cloth blocked in now takes its place in the log among the rest of
            // the underpainting.
            painter.rewind();
            this.extendCloth(true);
            this.needsPaint = true;
        } else {
            const was = canvas.halfX;
            canvas.setSize(width, height, halfX, need.halfY);
            // What a narrower cloth let go of is gone from the paint, and the log no longer has it.
            this.paintedHalfX = Math.min(this.paintedHalfX, was, halfX);
            this.extendCloth(false);
        }
    }

    /**
     * A frame wider than the underpainting reaches: the painter blocks in the cloth it uncovered,
     * at the sides, in the same layers and tubes, the strokes running into the paint already there.
     * `inPlace`: laid at their moment in the log among the rest of the underpainting (the log is
     * about to be laid again from the start), so they lie under the game's paint and have dried
     * with the rest; otherwise the painter lays them now, quickly.
     */
    extendCloth(inPlace) {
        if (!this.composed) return;
        const { halfX } = canvasExtent(this.aspect);
        if (halfX <= this.paintedHalfX + 0.01) return;
        const strokes = composeUnderpainting({
            field: createField({ aspect: this.aspect, seed: this.seed + this.session, heart: this.heart }),
            aspect: this.aspect,
            period: this.period,
            seed: this.seed + this.session * 31 + this.periodIndex * 7 + Math.round(this.paintedHalfX * 977),
            t0: inPlace ? this.introStart : this.time + 0.05,
            span: inPlace ? INTRO_SPAN : EXTEND_SPAN,
            density: this.tier.density,
            card: this.card,
            beyond: this.paintedHalfX,
        });
        // (Laid in place, they come before every stirring the paint has had since, and go through
        // the bakes in the log; their own path is not carried through any twist.)
        if (inPlace) strokes.forEach((s) => { s.twist = false; });
        this.painter.addAll(strokes);
        this.paintedHalfX = halfX;
    }

    setViewport(bufferWidth, bufferHeight, aspect) {
        let changed = false;
        if (bufferWidth > 0 && bufferHeight > 0
            && (bufferWidth !== this.buffer.width || bufferHeight !== this.buffer.height)) {
            this.buffer.width = bufferWidth;
            this.buffer.height = bufferHeight;
            changed = true;
        }
        if (Number.isFinite(aspect) && aspect > 0 && Math.abs(aspect - this.aspect) > 1e-4) {
            this.aspect = aspect;
            changed = true;
            if (!this.layoutLive) this.applyLayout(null);
        }
        if (changed) this.sizeCanvas();
    }

    /**
     * The live board / card / HUD rects (screen fractions), or null when no board is on screen:
     * events then aim at where the solo board would be.
     */
    setLayout(rects, aspect) {
        if (Number.isFinite(aspect) && aspect > 0) this.setViewport(0, 0, aspect);
        this.layoutLive = Boolean(rects);
        this.applyLayout(rects);
    }

    applyLayout(rects) {
        this.layout = rects || fallbackLayout(this.aspect * 1000, 1000);
        const union = cardUnion(this.layout);
        if (union) {
            this.card = {
                x0: (union.x0 * 2 - 1) * this.aspect,
                x1: (union.x1 * 2 - 1) * this.aspect,
                y0: 1 - union.y1 * 2,
                y1: 1 - union.y0 * 2,
            };
        }
        const heartX = (this.card.x0 + this.card.x1) * 0.5;
        const { card } = this;
        const { hud } = this.layout;
        const overlaps = hud && (hud.x0 * 2 - 1) * this.aspect < card.x1
            && (hud.x1 * 2 - 1) * this.aspect > card.x0;
        this.stackedLedger = Boolean(overlaps && 1 - 2 * hud.y0 < card.y0 + 0.04);
        this.gildingFrame = card;
        this.paintStrips = null;
        if (Math.min(card.x0 + this.aspect, this.aspect - card.x1) < 0.3) {
            const top = Math.min(1, Math.max(card.y1, overlaps ? 1 - 2 * hud.y0 : -1) + 0.018);
            const bottom = Math.max(-1, Math.min(card.y0, overlaps ? 1 - 2 * hud.y1 : 1) - 0.018);
            const above = {
                sign: 1, edge: top, depth: Math.max(0, 0.982 - top), halfWidth: this.aspect,
            };
            const below = {
                sign: -1, edge: bottom, depth: Math.max(0, 0.982 + bottom), halfWidth: this.aspect,
            };
            this.paintStrips = [above.depth < 0.07 ? below : above, below.depth < 0.07 ? above : below];
            if (this.stackedLedger) this.gildingFrame = { ...card, y0: Math.min(card.y0, 1 - 2 * hud.y1) };
        }
        const heartY = (this.card.y0 + this.card.y1) * 0.5;
        // The paint is stirred about the board: before the board moves, the turn is baked in.
        if (Math.hypot(heartX - this.heart.x, heartY - this.heart.y) > 1e-3) this.bakeTwist();
        this.heart.x = heartX;
        this.heart.y = heartY;
        this.field = createField({ aspect: this.aspect, seed: this.seed + this.session, heart: this.heart });
        this._post.heart.x = clamp01((this.heart.x / this.aspect) * 0.5 + 0.5);
        this._post.heart.y = clamp01(0.5 - this.heart.y * 0.5);
    }

    setReducedMotion(reduced) {
        this.reducedMotion = reduced === true;
    }

    /** A screen point (fractions, y down) on the canvas at rest. `out` = [x, y]. */
    screenToCanvas(sx, sy, out = [0, 0]) {
        out[0] = (sx * 2 - 1) * this.aspect;
        out[1] = 1 - sy * 2;
        return out;
    }

    // ── The painting ────────────────────────────────────────────────────────────

    /**
     * Block the canvas in: the underpainting is laid over INTRO_SPAN seconds from `introStart`
     * (strokes already due by now are simply there). `keepGame` keeps what the game has painted
     * on top. Deferred to the first frame, when the frame's shape and the board are known.
     */
    compose({ keepGame = false } = {}) {
        const { painter } = this;
        // What the game painted is kept with the stirrings it went through, in their order.
        if (keepGame) this.bakeTwist();
        const kept = keepGame ? painter.log.filter((s) => s.tag !== 'under') : [];
        painter.reset();
        this.field = createField({ aspect: this.aspect, seed: this.seed + this.session, heart: this.heart });
        painter.addAll(composeUnderpainting({
            field: this.field,
            aspect: this.aspect,
            period: this.period,
            seed: this.seed + this.session * 31 + this.periodIndex * 7,
            t0: this.introStart,
            density: this.tier.density,
            card: this.card,
        }));
        painter.addAll(kept);
        this.twistAngle = 0;
        this.twistTarget = 0;
        this.needsPaint = true;
        this.composed = true;
        this.paintedHalfX = canvasExtent(this.aspect).halfX;
    }

    /** Jump the clock (captures): the canvas as it stands `time` seconds after the theme started. */
    seek(time) {
        const t = Math.max(0, time);
        this.resetState(t);
        this.painter.reset();
        this.introStart = 0;
        this.composed = false;
        this.needsPaint = true;
    }

    /** A game ended or was left: the chain is over; the painting stays. */
    resetSession() {
        this.twistTarget = this.twistAngle;
        this.bakeTwist();
        this.combo = 0;
        this.hushUntil = -1;
    }

    /** The last hand to touch this painting signs it once, down in an open corner. */
    signPainting() {
        if (!this.u || this.signed) return;
        this.signed = true;
        const site = this.openCloth(0.72, -0.76, 0.26, 0.6);
        if (site.size < 0.04) return;
        // A wax-red seal under the last flourish catches a speck of leaf.
        const stamp = site.x + site.size * 0.71;
        this.painter.add(createBlob({
            x: stamp,
            y: site.y,
            radius: site.size * 0.19,
            colorA: pigmentFromHex('#b02224'),
            t0: this.time + 1.48,
            height: 1.27,
            fingers: 0.24,
            crater: 0.68,
            seed: this.session,
            tag: 'seal',
        }));
        this.painter.add(createBlob({
            x: stamp,
            y: site.y,
            radius: site.size * 0.085,
            colorA: GOLD,
            special: 1,
            t0: this.time + 1.56,
            height: 1.41,
            fingers: 0.56,
            seed: this.session + 1,
            tag: 'seal',
        }));
        this.painter.addAll(signatureGesture({
            x: site.x,
            y: site.y - site.size * 0.37,
            size: site.size,
            light: this.period.light,
            color: this.recent[0] || this.period.accents[0],
            t0: this.time + 0.08,
            seed: this.session + 97,
        }));
    }

    /**
     * A new game: the canvas is scraped down and blocked in again, at level one: in the period
     * the clock has reached (it keeps turning between games).
     */
    freshCanvas() {
        this.level = 1;
        const period = this.periodFor(this.time);
        const untouched = !this.signed && this.counts.locks === 0
            && this.counts.clears === 0 && this.periodIndex === period;
        if (untouched) return;
        this.resetSession();
        this.signed = false;
        this.landPeriod(period);
        this.session += 1;
        this.recent.length = 0;
        this.counts.locks = 0;
        this.counts.clears = 0;
        this.counts.quads = 0;
        this.field = createField({ aspect: this.aspect, seed: this.seed + this.session, heart: this.heart });
        const t = this.time;
        this.introStart = t + 0.5;
        // The old underpainting leaves the log: after a resize only this game's canvas is laid.
        this.painter.log.forEach((s) => {
            if (s.tag === 'under') s.tag = 'past';
        });
        this.painter.addAll(scrapeGesture({
            field: this.field,
            aspect: this.aspect,
            ground: this.period.ground,
            pickup: this.period.darks,
            t0: t,
            seed: this.session + 3,
        }));
        this.painter.addAll(composeUnderpainting({
            field: this.field,
            aspect: this.aspect,
            period: this.period,
            seed: this.seed + this.session * 31 + this.periodIndex * 7,
            t0: this.introStart,
            density: this.tier.density,
            card: this.card,
        }));
        // (A wider frame later blocks in the cloth past this game's canvas, over what is there.)
        this.paintedHalfX = canvasExtent(this.aspect).halfX;
    }

    bindCamera(camera) {
        this._camera = camera;
    }

    /**
     * The painting, to hand to another world: the theme rebuilds its world on a quality change
     * and after a lost GPU, and the picture a game has made must outlive both. The log is handed
     * over, not copied: this world must not paint again.
     */
    exportPainting() {
        if (!this.composed) return null;
        return {
            time: this.time,
            aspect: this.aspect,
            paintedHalfX: this.paintedHalfX,
            log: this.painter.log.slice(),
            introStart: this.introStart,
            level: this.level,
            periodIndex: this.periodIndex,
            session: this.session,
            signed: this.signed,
            recent: this.recent.map((c) => [...c]),
            counts: { ...this.counts },
            ambientIndex: this.ambientIndex,
            combo: this.combo,
            twist: {
                cx: this._twist.cx, cy: this._twist.cy, angle: this.twistAngle, reach: this.twistReach,
            },
        };
    }

    /**
     * Take over a painting from `exportPainting`. The canvas is laid again from its log on the
     * next frame, with the turn it was holding.
     * @returns {boolean} false when there was nothing to take
     */
    importPainting(painting) {
        if (!painting || !Array.isArray(painting.log) || !painting.log.length) return false;
        this.time = painting.time;
        this.introStart = painting.introStart;
        this.level = painting.level;
        this.landPeriod(painting.periodIndex);
        this.session = painting.session;
        this.signed = painting.signed === true;
        this.recent = painting.recent.map((c) => [...c]);
        this.counts = { ...painting.counts };
        this.ambientIndex = painting.ambientIndex;
        this.combo = 0;
        // The turn the canvas was holding is still on it (the chain that put it there is over).
        const twist = painting.twist || {
            cx: this.heart.x, cy: this.heart.y, angle: 0, reach: TWIST_REACH[0],
        };
        Object.assign(this._twist, {
            cx: twist.cx, cy: twist.cy, angle: twist.angle, reach: twist.reach,
        });
        this.twistAngle = twist.angle;
        this.twistTarget = twist.angle;
        this.twistReach = twist.reach;
        this.painter.reset();
        for (let i = 0; i < painting.log.length; i++) this.painter.log.push(painting.log[i]);
        this.painter.rewind();
        this.composed = true;
        this.needsPaint = true;
        this.field = createField({ aspect: this.aspect, seed: this.seed + this.session, heart: this.heart });
        this.paintedHalfX = Number.isFinite(painting.paintedHalfX)
            ? painting.paintedHalfX
            : canvasExtent(Number.isFinite(painting.aspect) ? painting.aspect : this.aspect).halfX;
        // A long game's log has let go of its oldest strokes, the underpainting first: the canvas
        // is blocked in again under what the game painted. Otherwise the painting is laid as it
        // was, and a frame grown wider while the world was rebuilt is blocked in at the sides.
        if (!this.painter.log.some((s) => s.tag === 'under')) this.compose({ keepGame: true });
        else this.extendCloth(true);
        return true;
    }

    // ── Camera ──────────────────────────────────────────────────────────────────

    updateCamera(camera, sim) {
        const t = sim.time;
        const calm = this.reducedMotion ? 0 : 1;
        if (camera.fov !== REST_RIG.fov || camera.near !== REST_RIG.near || camera.far !== REST_RIG.far) {
            camera.fov = REST_RIG.fov;
            camera.near = REST_RIG.near;
            camera.far = REST_RIG.far;
            camera.updateProjectionMatrix();
        }
        // Someone standing before a large painting, shifting their weight; the pointer leans them.
        const px = (sim.pointerX || 0) * calm;
        const py = (sim.pointerY || 0) * calm;
        const dx = (Math.sin(t * 0.11) * 0.03 + Math.sin(t * 0.067 + 1.3) * 0.02) * calm + px * 0.035;
        const dy = (Math.sin(t * 0.09 + 0.7) * 0.016 + Math.sin(t * 0.053) * 0.012) * calm - py * 0.02;
        camera.position.set(dx, dy, REST_RIG.distance + this.kick * 0.035 * calm);
        // Looking nearly where they stand: the frame slides a little, the relief shifts more.
        this._look.set(dx * 0.72, dy * 0.72, 0);
        camera.up.set(Math.sin(t * 0.05) * 0.003 * calm, 1, 0);
        camera.lookAt(this._look);
        // The shared breath (shared/camera-breath.js) on top of the sway above, pivoting on the
        // point looked at: off under reduced motion.
        applyCameraBreath(camera, t, {
            distance: camera.position.distanceTo(this._look),
            scale: this.reducedMotion ? 0 : 1,
        });
        camera.updateMatrixWorld();
        this._camera = camera;
    }

    // ── Gameplay ────────────────────────────────────────────────────────────────

    /**
     * An ellipse round the card, `gap` clear of its sides: its x radius, and the y scale that
     * makes it hug the card's height. What is wound round the board is wound on this.
     */
    ringRound(gap) {
        const { card } = this;
        const radius = (card.x1 - card.x0) * 0.5 + gap + 0.06;
        const tall = (card.y1 - card.y0) * 0.5 + gap * 0.5 + 0.04;
        return { radius, squash: tall / radius };
    }

    /**
     * The x a stroke leaves from on one side of the card at height `y`: the card's side, or the
     * far side of the HUD when the HUD stands beside the card at that height (paint laid behind
     * the HUD's panels would not be seen).
     */
    sideEdge(side, y) {
        const { card } = this;
        const edge = side < 0 ? card.x0 : card.x1;
        const { hud } = this.layout;
        if (!hud) return edge;
        const y0 = 1 - hud.y1 * 2;
        const y1 = 1 - hud.y0 * 2;
        if (y < y0 - 0.03 || y > y1 + 0.03) return edge;
        const x0 = (hud.x0 * 2 - 1) * this.aspect;
        const x1 = (hud.x1 * 2 - 1) * this.aspect;
        if (side > 0 && x1 > edge && x0 - edge < 0.4) return x1;
        if (side < 0 && x0 < edge && edge - x1 < 0.4) return x0;
        return edge;
    }

    /** Fit a rare finishing mark completely on visible cloth, including in portrait or with several boards. */
    openCloth(aimX, aimY, maxSize, heightRatio = 1) {
        if (this.paintStrips && this.stackedLedger) {
            const strip = this.paintStrips[aimY < 0 ? 1 : 0];
            const size = Math.min(maxSize, this.aspect * 0.6, (strip.depth * 0.46) / heightRatio);
            return {
                x: clamp(aimX * this.aspect, -this.aspect + size + 0.01, this.aspect - size - 0.01),
                y: strip.edge + strip.sign * strip.depth * 0.5,
                size,
            };
        }
        const blocks = [this.card];
        const { hud } = this.layout;
        if (hud) {
            blocks.push({
                x0: (hud.x0 * 2 - 1) * this.aspect,
                x1: (hud.x1 * 2 - 1) * this.aspect,
                y0: 1 - 2 * hud.y1,
                y1: 1 - 2 * hud.y0,
            });
        }
        let best = { x: 0, y: 0, size: 0 };
        let bestScore = 0;
        for (let iy = -5; iy <= 5; iy++) {
            for (let ix = -5; ix <= 5; ix++) {
                const x = (ix / 6) * this.aspect;
                const y = iy / 6;
                let room = Math.min(this.aspect - Math.abs(x), (1 - Math.abs(y)) / heightRatio);
                for (const rect of blocks) {
                    const dx = Math.max(rect.x0 - x, x - rect.x1);
                    const dy = Math.max(rect.y0 - y, y - rect.y1) / heightRatio;
                    room = Math.min(room, Math.max(dx, dy));
                }
                const size = Math.min(maxSize, room - 0.028);
                const score = size / (1 + 0.4 * Math.hypot(ix / 6 - aimX, y - aimY));
                if (score > bestScore) {
                    best = { x, y, size };
                    bestScore = score;
                }
            }
        }
        return best;
    }

    /** The colours of the last pieces laid, newest first, padded from the period's tubes. */
    recentColors(count) {
        const out = [];
        for (let i = 0; i < count; i++) {
            out.push(this.recent[i] || this.period.masses[(i + this.counts.clears) % this.period.masses.length]);
        }
        return out;
    }

    /** Thrown paint: drops leave (x, y) and land where the pool says, leaving a dot each. */
    throwPaint({
        x, y, dx, dy, n, color, time, speed = 1, spread = 0.9, size = 1, special = 0, strip = null,
    }) {
        if (!this.droplets || n <= 0) return;
        // A radial throw has no row to aim from. On a stacked phone layout
        // move its origin as well as solving the flight in the exposed band.
        const band = strip || (this.stackedLedger && this.paintStrips
            ? this.paintStrips[y > this.heart.y || (y === this.heart.y && dy > 0) ? 0 : 1] : null);
        const radial = band && !strip;
        const count = Math.round(n * (this.droplets.count / 384) * (radial ? 0.42 : 1));
        const landings = this.droplets.emit({
            x: radial ? clamp(x, -band.halfWidth * 0.8, band.halfWidth * 0.8) : x,
            y: radial ? band.edge + band.sign * band.depth * 0.39 : y,
            dx,
            dy,
            n: count,
            color,
            time,
            speed,
            spread,
            size,
            special,
            strip: band,
        });
        for (let i = 0; i < landings.length; i++) {
            const l = landings[i];
            this.painter.add(createBlob({
                x: l.x,
                y: l.y,
                radius: l.radius,
                t0: l.time,
                colorA: color,
                load: 1,
                fingers: 0.3 + 0.5 * l.speed,
                height: 0.95,
                special,
                angle: l.angle,
                seed: l.seed,
                tag: 'drop',
            }));
        }
    }

    /**
     * A piece locked. `rows` = visible board rows it occupies (0 top .. 19 floor), `u` = its
     * column as a fraction of the board width, `color` = its CSS hex colour; `screen`
     * ({ x, y } window fractions) replaces the board position for the meditation mode's clicks.
     */
    onLock({
        rows = null, u = 0.5, hardDrop = false, distance = 12, color = null, player = 0, screen = null,
    } = {}) {
        if (!this.u) return;
        const t = this.time;
        const rgb = color ? pigmentFromHex(color) : this.period.masses[this.counts.locks % this.period.masses.length];
        const index = this.counts.locks;
        const rand = mulberry32(index * 6007 + 131);
        const frameX = this.aspect;
        let x;
        let y;
        let out;
        let strip = null;
        let reach = radicalInverse(index + 1);
        if (screen) {
            [x, y] = this.screenToCanvas(screen.x, screen.y);
            const a = rand() * TAU;
            out = [Math.cos(a), Math.sin(a)];
        } else {
            const board = boardFor(this.layout, player);
            const row = Array.isArray(rows) && rows.length ? rows[Math.floor(rows.length / 2)] : BOARD_GRID.rows - 1;
            let px = 0.5;
            let py = 0.5;
            if (board) {
                boardPoint(board, u, row, this._point);
                px = this._point.x;
                py = this._point.y;
            }
            const at = this.screenToCanvas(px, py);
            const side = u < 0.5 ? -1 : 1;
            const edgeX = this.sideEdge(side, at[1]);
            const room = side < 0 ? edgeX + frameX : frameX - edgeX;
            if (room > 0.16 && !(this.stackedLedger && this.paintStrips)) {
                // Out of the card's side, at the piece's height: nearer or farther from lock to lock.
                x = edgeX + side * 0.012;
                y = at[1] + (rand() - 0.5) * 0.03;
                out = [side, (rand() - 0.5) * 0.5];
                reach *= clamp((room - 0.12) / 0.9, 0.2, 1);
            } else {
                // No room beside it (a tall, narrow frame): out of the card's top or foot, over
                // the piece's column.
                const up = at[1] > this.heart.y;
                strip = this.paintStrips?.[up ? 0 : 1];
                x = clamp(at[0], -0.7 * frameX, 0.7 * frameX);
                const cardEdge = up ? this.card.y1 + 0.02 : this.card.y0 - 0.02;
                y = strip ? strip.edge + strip.sign * strip.depth * 0.35 : cardEdge;
                out = [x > 0 ? -1 : 1, 0];
            }
        }
        const under = this.recent[0] || null;
        // A quick hand loads the brush: the stroke reaches further, stands thicker and runs wetter.
        const { energy } = this.drive;
        const impact = 0.64 + 0.58 * clamp01(distance / BOARD_GRID.rows);
        const gesture = lockGesture({
            field: this.field,
            x,
            y,
            out,
            color: rgb,
            under,
            hard: hardDrop,
            reach: reach * (1 + 0.45 * energy) * (hardDrop ? impact : 1),
            t0: t,
            seed: index + 1,
            strip,
        });
        if (energy > 0) {
            gesture.strokes.forEach((s) => {
                s.height *= 1 + 0.22 * energy;
                s.load *= 1 + 0.15 * energy;
                s.dry *= 1 - 0.45 * energy;
            });
        }
        this.painter.addAll(gesture.strokes);
        // A lock carries a fine thread of the previous pigment. A drop
        // breaks the thread into two bright, unequal cuts along the knife.
        const stroke = gesture.strokes[0];
        if (hardDrop) {
            this.painter.add(skimStroke(stroke, this.period.light, -1, 'cut'));
            this.painter.add(skimStroke(stroke, this.period.light, 1, 'cut', { start: 0.1, end: 0.54 }));
            // The slab is driven out of a splat that stands clear of the card.
            this.painter.addAll(splatGesture({
                x: x + out[0] * 0.05,
                y: y + out[1] * 0.05,
                radius: Math.min((0.045 + rand() * 0.015) * impact, strip ? strip.depth * 0.082 : Infinity),
                color: rgb,
                colorB: under,
                t0: t,
                seed: index + 7,
                spatter: 7,
            }));
            this.throwPaint({
                x,
                y,
                dx: out[0],
                dy: out[1],
                n: (12 + 10 * impact) * (1 + 0.8 * energy),
                color: rgb,
                time: t,
                speed: 1.25 * impact * (1 + 0.25 * energy),
                spread: 1.4,
                size: 1.1,
                strip,
            });
        } else {
            this.painter.add(skimStroke(
                stroke,
                under || this.period.light,
                index % 2 ? 1 : -1,
                'thread',
                { start: 0.13, end: 0.7 },
            ));
            // A few drops leave the brush as it lifts.
            const [tipX, tipY] = gesture.tip;
            const [dx, dy] = gesture.heading;
            this.throwPaint({
                x: tipX,
                y: tipY,
                dx,
                dy,
                n: 6 * (1 + energy),
                color: rgb,
                time: t + 0.2,
                speed: 0.6 * (1 + 0.25 * energy),
                spread: 0.7,
                size: 0.8,
                strip,
            });
        }
        this.recent.unshift(rgb);
        if (this.recent.length > 8) this.recent.length = 8;
        this.strike(hardDrop ? 0.5 * impact : 0.1, hardDrop ? 0.08 : 0.015, t);
        this.play.lock({ hardDrop }, t);
        this.counts.locks += 1;
    }

    /** An impact (fringe, the camera's step back) and a flash at `at`, added to what is still lit. */
    strike(kick, flash, at) {
        this.kickSwell.hit(kick, at);
        this.flashSwell.hit(flash, at);
    }

    /**
     * A ring of wet light leaves (x, y) at `time`. One sent from about the same place at about
     * the same moment as a ring still crossing joins it (brighter); otherwise it takes the slot
     * with the least light left in it, so under fast play no ring vanishes mid-crossing while a
     * spent one stands idle.
     */
    sendSheen(x, y, time, strength) {
        const slots = this.u.sheenSlots;
        let weakest = 0;
        let least = Infinity;
        for (let i = 0; i < SHEEN_SLOTS; i++) {
            const v = slots[i];
            if (Math.abs(v.z - time) < 0.12 && Math.hypot(v.x - x, v.y - y) < 0.3) {
                v.w = Math.min(1.5, v.w + strength * 0.5);
                return;
            }
            // The light a ring has left to give: its strength, faded, over what is left of its way.
            const k = Math.max(0, (this.time - v.z) / SHEEN_TRAVEL);
            const left = v.w * (1 - smooth(0.6, 1.25, k)) * clamp01((1.25 - k) / 1.25);
            if (left < least) {
                least = left;
                weakest = i;
            }
        }
        slots[weakest].set(x, y, time, strength);
    }

    /**
     * Lines cleared. `lines` 1..4; `rows` = the cleared visible rows; `twist`, `perfect`, `b2b`;
     * `cascade` = the wave of the lock's cascade (each deeper wave flings harder); `combo` = the
     * true combo; `crown` = a perfect clear settled after its clear's last wave (no rows of its
     * own: the crown on the clear still playing, see crown()).
     */
    onClear({
        rows = null, lines = 1, twist = false, perfect = false, b2b = false, cascade = 1, combo = 1, crown = false,
        player = 0, screen = null,
    } = {}) {
        if (!this.u) return;
        if (crown && perfect) {
            this.crown();
            return;
        }
        const t = this.time;
        const n = Math.max(1, Math.min(4, Math.round(Number(lines) || 1)));
        const quad = n >= 4 || perfect;
        // Waves of a cascade past the first: each one wider, harder and further flung than the last.
        const depth = Math.max(0, Math.min(8, Math.round(Number(cascade) || 1) - 1));
        const { energy } = this.drive;
        const index = this.counts.clears;
        const { card } = this;
        const { halfX } = canvasExtent(this.aspect);
        const board = boardFor(this.layout, player);
        const colors = this.recentColors(6);
        const birth = quad ? t + HUSH_HOLD : t;

        // ── The cleared rows leave the board as loaded brushes, one pair a row ──
        const list = Array.isArray(rows) && rows.length
            ? rows
            : Array.from({ length: n }, (_, i) => BOARD_GRID.rows - 1 - i);
        const rowHeight = board ? ((board.y1 - board.y0) * 2) / BOARD_GRID.rows : 0.074;
        // A tall frame has no cloth beside the board: there the rows leave from under its foot
        // and over its top, both ways from the middle.
        const narrow = !screen && this.paintStrips;
        let centre = this.heart.y;
        for (let i = 0; i < list.length && i < 4; i++) {
            let y;
            let strips = null;
            let { x0, x1 } = card;
            if (screen) {
                const hit = this.screenToCanvas(screen.x, screen.y);
                y = hit[1] + (i - (list.length - 1) / 2) * rowHeight;
                [x0] = hit;
                x1 = x0;
            } else if (board) y = this.screenToCanvas(0.5, boardPoint(board, 0.5, list[i], this._point).y)[1];
            else y = card.y0 + rowHeight * (i + 0.5);
            if (narrow) {
                // Each row crosses both strips of the solo portrait layout. Together they
                // braid or fan above the queue and under the ledger, at the depth of each strip.
                const band = narrow[i % 2 === 0 ? 1 : 0];
                strips = this.stackedLedger ? narrow : [band, band];
                y = stripRowY(strips[0], n, i, 0);
                x0 = this.stackedLedger ? this.aspect * 0.68 : this.heart.x;
                x1 = this.stackedLedger ? -this.aspect * 0.68 : this.heart.x;
            } else if (!screen) {
                x0 = this.sideEdge(-1, y);
                x1 = this.sideEdge(1, y);
            }
            centre = y;
            // A back-to-back's first row leaves in gold leaf: the second difficult clear is gilded.
            const gilt = b2b && i === 0;
            const strokes = sweepGesture({
                y,
                x0,
                x1,
                halfX,
                width: rowHeight * 0.88 * (1 + 0.14 * depth + 0.12 * energy),
                color: gilt ? GOLD : colors[i % colors.length],
                colorB: colors[(i + (gilt ? 0 : 1)) % colors.length],
                t0: birth + i * 0.045,
                seed: index * 5 + i + 1,
                special: gilt ? 1 : 0,
                dur: 0.42 / (1 + 0.12 * depth),
                rows: n,
                lane: i,
                strips,
            });
            this.painter.addAll(strokes);
            if (!quad) {
                for (const stroke of strokes) {
                    const side = stroke.left[0] < this.heart.x ? -1 : 1;
                    const edge = (i % 2 ? -1 : 1) * side;
                    this.painter.add(skimStroke(stroke, this.period.light, edge, 'crest', {
                        start: 0.04 + i * 0.055, end: 0.93 - i * 0.06, gold: gilt,
                    }));
                }
            }
            // Paint flies off the brush as it leaves the card.
            for (let side = -1; side <= 1; side += 2) {
                const strip = strips?.[side < 0 ? 0 : 1];
                if (strip) y = stripRowY(strip, n, i, 0);
                this.throwPaint({
                    x: side < 0 ? x0 - 0.05 : x1 + 0.05,
                    y,
                    dx: side,
                    dy: strip ? strip.sign * 0.07 : 0.15,
                    n: (7 + n * 2 + 4 * depth) * (1 + 0.6 * energy),
                    color: gilt ? GOLD : colors[i % colors.length],
                    time: birth + i * 0.045 + 0.04,
                    speed: 1.1 + n * 0.12 + 0.16 * depth,
                    spread: 0.8,
                    special: gilt ? 1 : 0,
                    strip,
                });
                if (i !== 0) continue;
                const x = side < 0 ? x0 : x1;
                const room = Math.min(1.2, this.aspect - side * x);
                if (room < 0.12) continue;
                const seed = index * 13 + depth * 3 + side + 5;
                if (quad) {
                    this.painter.addAll(wingGesture({
                        x, y, side, room, colors, light: this.period.light, t0: birth + 0.15, seed, strip,
                    }));
                }
                if (depth > 0) {
                    this.painter.addAll(cascadeGesture({
                        x, y, side, room, depth, colors, t0: birth + 0.06, seed, strip,
                    }));
                }
                if (b2b) {
                    this.painter.addAll(doubleCutGesture({
                        x, y, side, room, t0: birth + 0.13, seed, color: colors[1], strip,
                    }));
                }
            }
        }
        this.sendSheen(this.heart.x, centre, birth, Math.min(1, 0.4 + 0.15 * n) + 0.15 * depth + (b2b ? 0.3 : 0));
        if (!quad) {
            const kick = 0.18 + 0.09 * n;
            this.strike(kick + 0.06 * depth + (b2b ? 0.15 : 0), kick * 0.3, birth + 0.05);
        }
        this.swing = Math.max(this.swing, 0.25 + 0.12 * n + 0.05 * depth);
        this.play.clear({
            lines: n, cascade, combo, twist, perfect, b2b,
        }, birth);

        if (quad) {
            // The studio holds its breath; then the paint flies, and the gold goes on. From cold it
            // holds it fully; the hotter play already runs the shallower it goes (a quad mid-fever
            // inhales, it does not black the studio out).
            this.hushUntil = t + HUSH_HOLD;
            this.hushDepth = 1 - HUSH_EASE * this.heat.level;
            this.glow.hit(1 + (b2b ? 0.3 : 0), birth);
            const burst = burstGesture({
                card: this.gildingFrame || card,
                colors: this.recentColors(5),
                t0: birth,
                seed: index + 11,
                count: perfect ? 18 : 16,
                reach: Math.min(0.85, halfX * 0.4 + 0.2),
            });
            this.painter.addAll(burst.strokes);
            for (let i = 0; i < burst.throws.length; i++) {
                const th = burst.throws[i];
                this.throwPaint({
                    ...th, n: 8, time: birth + 0.03, speed: 1.9, spread: 0.6, size: 1.05,
                });
            }
            // Every four-line clear of a game lays its ring outside the last: the board's frame (a
            // back-to-back lays it thicker).
            const leafWidth = b2b ? 0.05 : 0.034;
            this.painter.addAll(haloGesture({
                card: this.gildingFrame || card,
                t0: birth + 0.28,
                seed: index + 3,
                ring: this.counts.quads % 4,
                width: this.stackedLedger ? 0.016 : leafWidth,
            }));
            // Flakes of gold in the air over the board.
            this.throwPaint({
                x: this.heart.x,
                y: card.y1 + 0.02,
                dx: 0,
                dy: 1,
                n: 40,
                color: GOLD,
                time: birth + 0.35,
                speed: 1.5,
                spread: 3.0,
                size: 0.7,
                special: 1,
            });
            this.sendSheen(this.heart.x, this.heart.y, birth + 0.3, 1);
            this.strike(0.9 + (b2b ? 0.15 : 0), 0.27, birth);
            this.counts.quads += 1;
        }
        // A perfect clear named with its clear (the masterstroke laid with the quad).
        if (perfect) this.masterstroke(birth + 0.3, index);
        if (twist) {
            // The canvas itself turns a notch, and the turn is drawn.
            if (!this.reducedMotion) this.twistTarget += 0.42;
            const round = this.ringRound(0.12);
            this.painter.addAll(spiralGesture({
                cx: this.heart.x,
                cy: this.heart.y,
                radius: round.radius * 1.38,
                squash: round.squash,
                colors: [colors[0], this.period.light, colors[1]],
                t0: birth,
                seed: index + 17,
                arms: 3,
                sweep: -3.9,
                width: 0.046,
                grow: -0.5,
            }));
        }
        this.counts.clears += 1;
    }

    /**
     * The masterstroke: two great arcs of light and gold wound round the board, one more ring of
     * gold outside the frame, gold flakes in the air, and wet light across the whole canvas.
     */
    masterstroke(at, index) {
        const round = this.ringRound(0.26);
        this.painter.addAll(spiralGesture({
            cx: this.heart.x,
            cy: this.heart.y,
            radius: round.radius,
            squash: round.squash,
            colors: [this.period.light, GOLD],
            t0: at + 0.2,
            seed: index + 5,
            arms: 2,
            sweep: 4.6,
            width: this.stackedLedger ? 0.014 : 0.04,
            grow: 0.3,
            special: 1,
            dur: 0.8,
            tag: 'gold',
        }));
        this.painter.addAll(haloGesture({
            card: this.gildingFrame || this.card,
            t0: at,
            seed: index + 41,
            ring: this.counts.quads % 4,
            width: this.stackedLedger ? 0.015 : 0.034,
        }));
        const site = this.openCloth(index % 2 === 0 ? -0.49 : 0.49, 0.32, 0.5);
        if (this.stackedLedger) {
            this.painter.addAll(marginLeaves({
                card: this.card, aspect: this.aspect, colors: this.recentColors(4), t0: at + 0.41, seed: index + 9,
            }));
        }
        if (site.size >= 0.035) {
            this.painter.addAll(rosetteGesture({
                x: site.x,
                y: site.y,
                radius: site.size * 0.9,
                colors: this.recentColors(4),
                light: this.period.light,
                t0: at + (this.stackedLedger ? 0.31 : 0.16),
                seed: index + 73,
            }));
            // The final gilding lands at the flower rather than behind the
            // well. Reuse the droplet pool once the first throw has settled.
            this.throwPaint({
                x: site.x,
                y: site.y,
                dx: 0,
                dy: 1,
                n: this.stackedLedger ? 8 : 28,
                color: GOLD,
                time: at + 0.84,
                speed: site.size * 2.2,
                spread: TAU,
                size: Math.min(1, site.size * 2.4),
                special: 1,
                strip: this.stackedLedger ? this.paintStrips?.[0] : null,
            });
            this.sendSheen(site.x, site.y, at + 0.94, 0.9);
        }
        this.counts.quads += 1;
        this.throwPaint({
            x: this.heart.x,
            y: this.heart.y,
            dx: 0,
            dy: 1,
            n: 36,
            color: GOLD,
            time: at + 0.05,
            speed: 1.7,
            spread: TAU,
            size: 0.75,
            special: 1,
        });
        this.sendSheen(this.heart.x, this.heart.y, at, 1.4);
        // The release: the lamp climbs and the raking light settles into a full golden light.
        this.glory.hit(1, at);
        this.swing = Math.max(this.swing, 0.8);
    }

    /**
     * A perfect clear settled after its clear's last wave: the crown on the clear still playing,
     * never a second one (no hush, no second burst of paint, no rows swept again).
     */
    crown() {
        if (!this.u) return;
        const t = this.time;
        this.glow.hit(1.1, t + 0.05);
        this.strike(0.45, 0.2, t + 0.05);
        this.masterstroke(t + 0.05, this.counts.clears + 97);
        this.play.crown(t);
    }

    /** A twist without a clear turns a loaded brush on its tip in one open patch. */
    onSpin() {
        if (!this.u) return;
        const t = this.time;
        if (!this.reducedMotion) this.twistTarget += 0.16;
        const site = this.openCloth(this.counts.locks % 2 === 0 ? -0.56 : 0.56, 0.04, 0.245);
        const colors = this.recentColors(2);
        this.painter.addAll(spiralGesture({
            cx: site.x,
            cy: site.y,
            radius: site.size * 0.82,
            colors: [colors[0], this.period.light, colors[1]],
            t0: t,
            seed: this.counts.locks * 7 + 3,
            arms: 3,
            sweep: -3.5,
            width: Math.max(0.005, site.size * 0.18),
            grow: -0.84,
            dur: 0.4,
        }));
        this.painter.add(createBlob({
            x: site.x,
            y: site.y,
            t0: t + 0.41,
            colorA: this.period.light,
            radius: site.size * 0.114,
            height: 1.23,
            fingers: 0.12,
            seed: this.counts.locks + 17,
            tag: 'pivot',
        }));
        this.sendSheen(site.x, site.y, t, 0.35);
        this.strike(0.15, 0.03, t);
        this.swing = Math.max(this.swing, 0.3);
        this.play.spin(t);
    }

    /** The true combo changed (0 = the chain broke). */
    onCombo(combo) {
        const n = Math.max(0, Math.round(Number(combo) || 0));
        if (!this.u) {
            this.combo = n;
            return;
        }
        if (n > this.combo && n >= SWIRL_FROM) {
            // Every link of the chain is drawn: arcs wound round the board, wider as it grows.
            // From the fifth link the paint is fluorescent; from the eighth it is gold.
            // Past the eighth link the whorl keeps winding: wider and longer every link, with more
            // arms (gold leaf and the pieces' own colours, so the chain fills the picture with
            // colour rather than washing it to cream).
            const t = this.time;
            const links = Math.min(COMBO_WIDEST, n);
            const { radius, squash } = this.ringRound(0.1 + links * 0.03);
            const gilded = n >= COMBO_GOLD;
            const lit = n >= COMBO_GLOW;
            const colors = gilded ? [GOLD, ...this.recentColors(2), this.period.light] : this.recentColors(3);
            const arms = Math.min(6, 1 + Math.floor(n / 2));
            this.painter.addAll(spiralGesture({
                cx: this.heart.x,
                cy: this.heart.y,
                radius,
                squash,
                colors,
                t0: t + 0.05,
                seed: n * 13 + this.counts.clears,
                arms,
                sweep: 2.6 + links * 0.25,
                width: (0.02 + links * 0.0022) * (1 + 0.15 * this.drive.energy),
                grow: 0.22,
                special: Number(gilded) - Number(lit && !gilded),
                // One arc of each link carries the special paint; the rest are the pieces' own.
                specialArms: 1,
                tag: gilded ? 'gold' : 'spiral',
            }));
            // Paint flies off the turning brush, with the turn.
            const rand = mulberry32(n * 919 + this.counts.clears * 31);
            for (let k = 0; k < arms; k++) {
                const a = rand() * TAU;
                this.throwPaint({
                    x: this.heart.x + Math.cos(a) * radius,
                    y: this.heart.y + Math.sin(a) * radius * squash,
                    dx: -Math.sin(a),
                    dy: Math.cos(a) * squash,
                    n: 5 + links,
                    color: colors[k % colors.length],
                    time: t + 0.1 + k * 0.05,
                    speed: 1 + links * 0.08,
                    spread: 0.9,
                    special: gilded ? 1 : 0,
                });
            }
            this.sendSheen(this.heart.x, this.heart.y, t, Math.min(0.9, 0.25 + 0.08 * n));
            // And the canvas turns a notch.
            if (!this.reducedMotion) this.twistTarget += notchForCombo(n);
        }
        if (n === 0 && this.combo >= SWIRL_FROM) {
            // The chain broke: the canvas stops where it is, still turned. (The turn is baked
            // into the paint when it has wound far enough, and when the game ends.) The studio
            // breathes out: a ring of wet light rolls off the board, as wide as the chain was
            // long, and the lamp sways; the heat of play then eases away by itself.
            this.twistTarget = this.twistAngle;
            const colors = this.recentColors(3);
            if (this.combo >= COMBO_GOLD) colors.unshift(GOLD);
            for (const side of [-1, 1]) {
                const strip = this.paintStrips?.[side < 0 ? 0 : 1];
                const y = this.heart.y + 0.26;
                const x = strip ? -side * this.aspect * 0.74 : this.sideEdge(side, y);
                const room = Math.min(1.24, this.aspect - side * x);
                if (room > 0.1) {
                    this.painter.addAll(releaseGesture({
                        x,
                        y,
                        side,
                        room,
                        links: this.combo,
                        colors,
                        t0: this.time,
                        seed: this.counts.clears * 13 + side + 3,
                        strip,
                    }));
                }
            }
            if (this.combo >= SWIRL_FROM + 2) {
                this.sendSheen(this.heart.x, this.heart.y, this.time, Math.min(0.9, 0.3 + 0.05 * this.combo));
                this.swing = Math.max(this.swing, 0.35);
            }
        }
        this.combo = n;
    }

    /**
     * A new level: the next period on top of the clock's. The painter goes over the picture in
     * the new tubes, quickly, with a sheen, a lift and a swing of the lamp.
     */
    levelUp(level, { silent = false, flourish = true } = {}) {
        this.level = Math.max(1, Math.round(Number(level) || 1));
        const next = this.periodFor(this.time);
        if (next === this.periodIndex) return;
        if (!this.u) {
            this.landPeriod(next);
            return;
        }
        if (silent) {
            // The picture as if it had always been of this period.
            this.landPeriod(next);
            this.introStart = Math.min(this.introStart, this.time - INTRO_SPAN - 1);
            this.compose();
            return;
        }
        const seed = this.seed + (this.level + periodTurns(this.time)) * 101;
        this.turnPeriod(next, this.time, flourish ? LEVEL_OVERPAINT : CLOCK_OVERPAINT, seed, 'level');
        if (!flourish) return;
        this.sendSheen(this.heart.x, this.heart.y, this.time, 0.8);
        this.flashSwell.hit(0.12, this.time);
        this.swing = Math.max(this.swing, 0.6);
        this.play.levelUp(this.time);
    }

    /** Freeze the twist into the paint. */
    bakeTwist() {
        // While the painting is laid again out of sight the turn stays on the display (baked
        // now, the paint on screen would spring back until the new painting is shown); it is
        // baked once that painting is shown.
        if (this.canvas?.relaying) {
            if (Math.abs(this.twistAngle) >= 1e-3) this.bakeDeferred = true;
            return;
        }
        const angle = this.twistAngle;
        this.twistAngle = 0;
        this.twistTarget -= angle;
        if (Math.abs(angle) < 1e-3 || !this.canvas) return;
        const { cx, cy, reach } = this._twist;
        // Recorded in the log, so a replay stirs the paint at the same moment.
        const entry = this.painter.addBake(this.time, cx, cy, angle, reach);
        // (While a replay is still being laid the bake waits its turn in the log: baked now, it
        // would stir a half-laid canvas and leave the rest unstirred.)
        if (!this.needsPaint && !this.painter.behind) {
            this.canvas.bake(cx, cy, angle, reach);
            this.painter.carryBack(cx, cy, angle, reach);
            entry.done = true;
        }
        this.counts.bakes += 1;
    }

    // ── Frame ───────────────────────────────────────────────────────────────────

    update(sim, camera = this._camera) {
        const { u, canvas, painter } = this;
        if (!u || !canvas) return;
        const dt = Math.max(0, sim.delta || 0);
        this.time = sim.time;
        if (!this.composed) this.compose();
        // The window has held its size: the paint follows it (see sizeCanvas).
        if (this.settleIn >= 0) {
            this.settleIn -= this.capture ? CANVAS_SETTLE : dt;
            if (this.settleIn <= 0) this.fitCanvas();
        }
        const t = this.time;
        const motion = this.reducedMotion ? 0 : 1;

        // ── The clock turns the period ──
        // At each whole PERIOD_SECONDS the painter goes over the picture in the next period's
        // tubes, unhurried and without a word: in every mode, levelling or not. Dated from the
        // turn, so a run at any frame rate lays the same strokes at the same moments.
        const due = this.periodFor(t);
        if (!this.signed && due !== this.periodIndex) {
            const turns = periodTurns(t);
            const seed = this.seed + (this.level + turns) * 101 + 53;
            this.turnPeriod(due, Math.min(t, turns * PERIOD_SECONDS), CLOCK_OVERPAINT, seed, 'period');
        }

        // ── The charge ──
        const target = powerForCombo(this.combo);
        this.power += (target - this.power) * approach(target > this.power ? 2.4 : 0.9, dt);
        const flashGain = flashScale();
        this.surge = this.glow.valueAt(t) * flashGain;
        this.flash = this.flashSwell.valueAt(t);
        this.kick = this.kickSwell.valueAt(t);
        this.swing *= Math.exp(-dt / 1.1);
        // The hush before four lines: as deep as play is cold, eased in and out.
        const hushing = t < this.hushUntil;
        const hushTarget = hushing ? this.hushDepth * flashGain : 0;
        this.hushLevel += (hushTarget - this.hushLevel) * approach(hushing ? 30 : 12, dt);
        if (dt === 0) this.hushLevel = hushTarget;
        this.breath = 1 - 0.7 * this.hushLevel;

        // ── The heat of play, and the acts the studio makes of it ──
        const heat = this.play.sample(t);
        this.heat.punch = heat.punch;
        this.heat.level = heat.level;
        this.heat.fever = heat.fever;
        this.heat.stage = heat.stage;
        const { drive } = this;
        // Nothing under casual play (the studio as it always was); a quick hand warms it; a long
        // chain makes it hot; the fever is the sustained tide.
        drive.warm = smooth(0.18, 0.5, heat.level);
        drive.hot = smooth(0.45, 0.85, heat.level);
        drive.fever = heat.fever;
        drive.energy = clamp01(0.5 * drive.warm + 0.25 * drive.hot + 0.25 * drive.fever);
        drive.glory = this.glory.valueAt(t);
        const {
            warm, hot, fever, glory,
        } = drive;
        // How hard the light rakes: a crown settles it into a full golden light.
        const rake = (0.4 * warm + 0.3 * hot + 0.3 * fever) * (1 - 0.75 * glory);

        // ── The painter's own strokes, on the studio's clock ──
        const beat = Math.floor((t - INTRO_SPAN - 1) / AMBIENT_BEAT);
        if (!this.signed && beat > this.ambientIndex) {
            this.ambientIndex = beat;
            if (dt > 0) {
                painter.addAll(ambientGesture({
                    field: this.field,
                    aspect: this.aspect,
                    period: this.period,
                    card: this.card,
                    t0: t,
                    index: beat + this.session * 977,
                }));
            }
        }

        // ── The twist: a chain of clears turns the canvas ──
        const tw = this._twist;
        // The stirring's centre and reach are chosen while the canvas is untwisted and held
        // until the twist is baked: changed under a held twist they would drag the paint about.
        if (this.twistAngle === 0) {
            tw.cx = this.heart.x;
            tw.cy = this.heart.y;
            this.twistReach = lerp(TWIST_REACH[0], TWIST_REACH[1], clamp01((this.combo - SWIRL_FROM) / 6))
                * Math.min(1.25, Math.max(0.7, this.aspect / 1.6));
        }
        tw.reach = this.twistReach;
        // Each link moved the target on a notch; the canvas eases after it, and creeps on while
        // the chain holds.
        if (this.combo >= SWIRL_FROM) this.twistTarget += TWIST_CREEP * (1 + 1.2 * fever) * motion * dt;
        this.twistAngle += (this.twistTarget - this.twistAngle) * approach(3.2, dt);
        tw.angle = this.twistAngle;

        // ── Lay what is due ──
        if (this.needsPaint && canvas.ready) {
            canvas.clear(this.period.ground);
            if (!this.warmed) {
                canvas.warm();
                this.warmed = true;
            }
            painter.rewind();
            this.needsPaint = false;
        }
        if (!this.needsPaint) {
            this.counts.strokes += painter.advance(t, canvas.batch, tw, (entry) => {
                canvas.bake(entry.cx, entry.cy, entry.angle, entry.reach);
            }, this.capture ? Infinity : this.frameBudget, (seconds) => {
                // A replay: what is already laid has had this long to dry.
                canvas.flush();
                canvas.dry(Math.exp(-seconds / DRY_TAU));
            });
            canvas.flush();
            // Drying: stepped, and only while something is still wet. Hot play keeps the canvas
            // wet: a fever leaves a glistening, freshly loaded picture.
            this.dryClock += dt;
            const k = Math.exp(-DRY_STEP / (DRY_TAU * (1 + 0.6 * hot + 0.7 * fever)));
            let steps = 0;
            while (this.dryClock >= DRY_STEP && steps < 8) {
                this.dryClock -= DRY_STEP;
                steps += 1;
                if (t - painter.lastPaintTime < DRY_SPAN) canvas.dry(k);
            }
            if (this.dryClock >= DRY_STEP) this.dryClock = 0;
            // The painting laid again out of sight has caught up: it is shown, and the turn held
            // on the display meanwhile is baked into it.
            if (canvas.relaying && !painter.behind) {
                canvas.endRelay();
                if (this.bakeDeferred) {
                    this.bakeDeferred = false;
                    this.bakeTwist();
                    tw.angle = this.twistAngle;
                }
            }
        } else {
            // No paint surface (a CPU-only host): the log still advances.
            this.counts.strokes += painter.advance(t, canvas.batch, tw, null);
            canvas.batch.reset();
        }

        // Wound far enough: the twist is baked into the paint. After the frame's paint is laid,
        // so that what was begun under the twist comes before the bake in the log, as it did on
        // the canvas (a replay must stir the same paint).
        if (Math.abs(this.twistAngle) > TWIST_BAKE_AT) {
            this.bakeTwist();
            tw.angle = this.twistAngle;
        }

        this.droplets?.update(t);
        this.motes?.update(t, this.aspect, VIEW_DISTANCE, this.layoutLive ? this.card : null, this.reducedMotion);

        // ── Uniforms ──
        u.time.value = t;
        u.twist.value.set(tw.cx, tw.cy, tw.angle, tw.reach);
        // The lamp wanders a little on its own and swings when the board asks. As play heats it
        // comes down and rakes the relief harder; running hot it swings slowly across the canvas
        // so every ridge's shadow and every wet facet's window travel with it (a fever's lamp
        // sweeps wide). A crown lifts it into a full golden light.
        this.swingPhase += dt * 4.6;
        this.rakePhase += dt * (0.75 + 0.45 * fever);
        const sweep = (0.16 * hot + 0.4 * fever) * (1 - 0.7 * glory);
        const azimuth = LAMP.azimuth + (Math.sin(t * 0.07) * 0.22 + Math.sin(t * 0.031 + 2) * 0.12) * motion
            + this.swing * Math.sin(this.swingPhase) * 0.16 * motion
            + sweep * Math.sin(this.rakePhase) * motion;
        const elevation = LAMP.elevation
            + (Math.sin(t * 0.05 + 1.1) * 0.05 + this.power * 0.025 + this.surge * 0.025) * (motion * 0.6 + 0.4)
            - rake * 0.15 + glory * 0.08;
        dirFromAngles(azimuth, elevation, u.lightDir.value);
        u.lampPos.value.copy(u.lightDir.value).multiplyScalar(LAMP.distance);
        const key = this.keyNow(t);
        const lift = (1 + this.power * 0.2 + this.surge * 0.2 + 0.1 * warm + 0.08 * hot + 0.1 * fever) * this.breath;
        const tint = mixRgb(key, GOLD, Math.min(0.55, this.surge * 0.38 + 0.1 * fever + 0.12 * glory));
        u.keyColor.value.set(2.5 * tint[0] * lift, 2.5 * tint[1] * lift, 2.5 * tint[2] * lift);
        // The room falls back round the lamp as it rakes: the darks stay dark.
        const fill = 0.255 * (0.4 + 0.6 * this.breath) * (1 - 0.2 * rake);
        u.fillColor.value.set(fill, fill * 1.1, fill * 1.33);
        // A second moving reflection traces the opposite shoulder. Its long
        // cycle falls out of phase with the warm window and the hand.
        const sky = motion * Math.sin(t * 0.19 + 0.36 * Math.sin(t * 0.046));
        dirFromAngles(-32 * DEG + sky * 0.53, 31 * DEG + sky * 0.14, u.rimDir.value);
        u.rimColor.value.set(0.46 + 0.22 * glory, 0.72 + 0.09 * sky, 1.14 - 0.14 * glory);
        // The wet skin: a quick hand keeps the paint wet, and it glistens with the lamp's window.
        u.wetLift.value = clamp01(this.power * 0.35 + this.surge * 0.22 + 0.06 * warm + 0.06 * hot + 0.1 * fever);
        u.focusPaint.value = Math.min(0.56, 0.24 * this.surge + flashGain * (0.32 * glory + 0.13 * hot));
        u.windowGain.value = 3.1 * (1 + this.power * 0.2 + this.surge * 0.22 + 0.12 * hot + 0.22 * fever) * this.breath;
        // The impasto stands thicker (deeper relief, longer shadows), the fluorescents burn.
        u.thickness.value = RELIEF.thickness * (1 + 0.12 * warm + 0.12 * hot + 0.2 * fever);
        u.shadowDepth.value = 0.82 + 0.1 * rake;
        u.glowGain.value = 0.8 * (1 + 0.15 * fever);

        // ── Post ──
        const post = this._post;
        post.flash = this.flash;
        post.kick = this.kick;
        post.hush = this.hushLevel;
        // (the bloom does not swell with the heat: the build is the paint's own light, not a haze)
        post.bloomBoost = this.surge * 0.2 + this.power * 0.08;
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        post.thin = 0.01 + this.surge * 0.04 + 0.02 * hot + 0.05 * fever;
        post.warmth = Math.min(0.7, this.surge * 0.45 + 0.08 * fever + 0.12 * glory);
        // The iris closes a little as the studio flares, never as far as the light it adds: the
        // build reads brighter where the lamp falls and the colours stay saturated.
        // (and as a crown lifts the lamp over the flats)
        post.exposure = 1 / (1 + this.surge * 0.2 + this.power * 0.05 + 0.1 * hot + 0.16 * fever + 0.17 * glory);
        // The colours fill as play heats, and the corners fall back toward the lamp's pool.
        post.saturation = 1.1 + 0.05 * warm + 0.05 * hot + 0.08 * fever;
        post.vignette = 0.5 + 0.06 * hot + 0.1 * fever;
        if (camera) this._camera = camera;
    }

    /** What the post stack reads each frame (a reused object). */
    getPostState() {
        return this._post;
    }

    getState() {
        return {
            quality: this.quality,
            time: this.time,
            combo: this.combo,
            power: this.power,
            surge: this.surge,
            heat: { ...this.heat },
            breath: this.breath,
            level: this.level,
            period: this.period.name,
            twist: this.twistAngle,
            counts: { ...this.counts },
            log: this.painter.log.length,
            cursor: this.painter.cursor,
            dropped: this.painter.dropped,
            canvas: this.canvas ? [this.canvas.width, this.canvas.height] : null,
            relaying: this.canvas ? this.canvas.relaying : false,
            paintedHalfX: this.paintedHalfX,
            draws: this.canvas ? this.canvas.draws : 0,
            droplets: this.droplets ? this.droplets.count : 0,
            motes: this.motes ? this.motes.count : 0,
            layoutLive: this.layoutLive,
            card: { ...this.card },
        };
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.scene?.remove(this.root);
        this.disposables.forEach((part) => {
            part.geometry?.dispose?.();
            part.material?.dispose?.();
            part.dispose?.();
        });
        this.canvas?.dispose();
        this.disposables = [];
        this.parts = {};
        this.canvas = null;
        this.droplets = null;
        this.motes = null;
        this.u = null;
        this._camera = null;
    }
}

export { PARTS as CHROMATIC_IMPASTO_PARTS };
