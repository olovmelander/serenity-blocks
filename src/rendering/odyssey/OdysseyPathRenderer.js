/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview OdysseyPathRenderer - Renders the ascending path through chapters
 *
 * Creates a glowing 3D spline path that represents the player's odyssey
 * from Earth Core to Black Hole transcendence.
 *
 * The ribbon is two draws: an opaque BODY and an additive HAZE shell, both TSL
 * NodeMaterials built by odyssey-path-renderer.tsl.js on CENTRE-LINE geometry (the radius
 * is applied in the vertex shader so the ribbon can collapse near the lens, hold a pixel
 * floor in the distance and taper at its ends). The old third "core" tube sat entirely
 * inside the opaque body and was never visible; its hot centre line now lives in the body.
 * Public API (buildPath/rebuildPath/update/triggerChapterTransition/setSeamPhase/pathCurve/…)
 * is unchanged.
 */

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { buildOdysseyPathCurve } from './path-utils.js';
import {
    createPathOuterTSL,
    createPathGlowTSL,
    createPathInflowTSL,
    createPathChapterUniforms,
    createPathCentreLineGeometry,
    ODYSSEY_PATH_CROSS_SECTION,
} from './odyssey-path-renderer.tsl.js';
import {
    ODYSSEY_CHAPTER_PROFILES,
} from './chapter-environments/shared/chapter-profile.js';
import { PATH_HORIZON_OPEN } from './odyssey-path-horizon.js';
import { RAIL_RIPPLE, resolveRailRipple } from './odyssey-flow-answers.js';
import {
    ODYSSEY_PATH_INFLOW,
    buildOdysseyPathInflow,
    createOdysseyPathInflowStream,
    writeOdysseyPathInflowStrip,
} from './odyssey-path-inflow.js';

const _inflowRight = new THREE.Vector3();

// ── Path-tube tessellation ───────────────────────────────────────────────────────
// The path is ALWAYS ON (drawn in every chapter). Centre-line geometry: the radius lives in
// the vertex shader, so these counts only decide how smooth the spline reads. 1536 rings
// (~1.65 u apart over the 2533-u journey) remove the elbows 256 drew at every tight turn;
// the haze is a soft additive shell and keeps half that. Body 1536x8 + haze 768x6 =
// 33.8k triangles, replacing outer 256x8 + core 256x6 + glow 256x8 (11.3k) + 8 lit torus
// markers (4.1k): +18k triangles of trivially cheap vertex work for -1 draw / -1 pipeline
// here (and -8 draws / the only lit pipeline when the markers fold into the shader).
const PATH_LOD = Object.freeze({
    radialSegments: ODYSSEY_PATH_CROSS_SECTION.radialSegments,
    tubularSegments: ODYSSEY_PATH_CROSS_SECTION.tubularSegments,
    glowRadialSegments: ODYSSEY_PATH_CROSS_SECTION.glowRadialSegments,
    glowTubularSegments: ODYSSEY_PATH_CROSS_SECTION.glowTubularSegments,
});

/**
 * OdysseyPathRenderer - Renders the cosmic ascent path
 */
export class OdysseyPathRenderer {
    constructor(scene, options = {}) {
        this.scene = scene;
        this.aaa = !!options.aaa; // Diegetic per-chapter path styling.
        this.pathCurve = null;
        this.pathMesh = null;
        this.pathGlowMesh = null;
        this.chapterMarkers = [];
        this.progress = 0;
        this.focus = null; // path position of the current node (frontier spark)
        this.time = 0;
        this.chapterTransition = null;
        this.positionSeam = null;
        this.transitionResetColor = new THREE.Color(0xffffff);
        // QW12: per-chapter THREE.Color cache. getChapterColor() ran new THREE.Color()
        // per marker inside an 8-ring forEach EVERY frame on the always-on path; the
        // colours are static-per-chapterId, so build them once. Lazily filled (length 8).
        this._chapterColorCache = [];
        this._chapterUniforms = null; // TSL per-chapter uniform set (createPathChapterUniforms)
        this._chapterBounds = [];
        // Shared TSL time uniform ticked once per frame; passed into every builder so
        // the existing update() loop drives all three tubes.
        this._uTime = uniform(0);
        // Per-tube builder uniform sets ({ uTime, uProgress, uTransition* }) wired into
        // applyTransitionUniforms()/update() so animation still ticks (TSL .value setter).
        this._outerUniforms = null;
        this._glowUniforms = null;
        // QW12: applyTransitionUniforms() built a fresh [...].filter(Boolean) array per
        // call (twice/frame via updateChapterTransition). Build the targets array once
        // when the tubes are created and reuse it.
        this._transitionTargets = [];
        // Perf (zero-visual): the steady-state (no-transition) branch of
        // updateChapterTransition re-wrote all 8 ring materials (emissive.copy +
        // emissiveIntensity + scale) AND the tube transition uniforms EVERY frame on the
        // always-on path, even though every write is idempotent at rest. This latch is
        // cleared whenever a transition branch runs, so the steady-state reset is applied
        // exactly ONCE per return-to-rest and then skipped — byte-identical end state.
        this._steadyStateApplied = false;
        // The rail's last reach into the black hole (setInflow).
        this._inflow = null;
    }

    /**
     * Build shared per-chapter uniform values (bounds, base/emissive colours, style)
     * from the chapter profiles + the layout's chapter positions.
     * @param {number[]} chapterPositions
     */
    _buildChapterUniforms(chapterPositions = []) {
        const bounds = chapterPositions.filter((p) => Number.isFinite(p));
        // bounds must have 9 entries: 8 chapter starts + a trailing 1.0.
        while (bounds.length < 9) bounds.push(1);
        if (bounds[bounds.length - 1] < 1) bounds.push(1);

        this._chapterBounds = bounds.slice(0, 9);
        // TSL per-chapter uniform set ({ uBounds[9], uBase[8], uEmissive[8], uStyle[8],
        // uWidth[8], uArc, uFlow, uHead, uBeat }) shared by the body + haze builders. uArc
        // turns the arc parameter into world units so every pattern is sized in metres.
        this._chapterUniforms = createPathChapterUniforms(bounds.slice(0, 9), {
            arcLength: this.pathCurve?.getLength?.(),
        });
    }

    /**
     * Build the path from control points
     * @param {Object} pathData - Path configuration data
     */
    async buildPath(pathData) {
        this.pathCurve = buildOdysseyPathCurve(pathData);

        // P3: build per-chapter path uniforms (diegetic colour/style). Both the legacy and
        // AAA paths now route through the TSL builders (WebGPURenderer cannot render raw
        // GLSL ShaderMaterial), so the chapter uniform set is always built.
        this._buildChapterUniforms(pathData.chapterPositions);

        // Create tube geometry along path
        this.createPathTube(pathData);

        // Create outer glow tube
        this.createPathGlow(pathData);

        // Chapter thresholds live in the ribbon shader (no marker meshes).
        this.createChapterMarkers(pathData.chapterPositions);

        this.createPathInflow();

        console.log('[OdysseyPath] Path built with', pathData.controlPoints.length, 'control points');
    }

    async rebuildPath(pathData) {
        const { progress } = this;
        this.dispose();
        await this.buildPath(pathData);
        this.setProgress(progress);
    }

    /**
     * Build a body/haze material on centre-line geometry (radius applied in-shader).
     * @param {Function} builder createPathOuterTSL / createPathGlowTSL
     * @param {THREE.BufferGeometry} geometry centre-line geometry
     * @param {number} radius body radius (the haze builder scales it by glowScale)
     * @returns {{ mesh: THREE.Mesh, uniforms: object }}
     */
    _buildTSLTube(builder, geometry, radius) {
        const built = builder(this._uTime, {
            chapter: this._chapterUniforms,
            curve: this.pathCurve,
            geometry,
            radius,
        });
        return { mesh: built.mesh, uniforms: built.uniforms };
    }

    createPathTube(pathData) {
        // BODY — the visible ribbon. Its hot centre line replaces the old core tube.
        const radius = pathData.radius || ODYSSEY_PATH_CROSS_SECTION.outerRadius;
        const geometry = createPathCentreLineGeometry(
            this.pathCurve,
            PATH_LOD.tubularSegments,
            PATH_LOD.radialSegments,
            true,
            this._chapterUniforms,
        );
        const outer = this._buildTSLTube(createPathOuterTSL, geometry, radius);
        this.pathMesh = outer.mesh;
        this._outerUniforms = outer.uniforms;
        this.scene.add(this.pathMesh);
    }

    createPathGlow(pathData) {
        // HAZE — the additive shell around the body.
        const radius = pathData.radius || ODYSSEY_PATH_CROSS_SECTION.outerRadius;
        const geometry = createPathCentreLineGeometry(
            this.pathCurve,
            PATH_LOD.glowTubularSegments,
            PATH_LOD.glowRadialSegments,
            false,
        );
        const glow = this._buildTSLTube(createPathGlowTSL, geometry, radius);
        this.pathGlowMesh = glow.mesh;
        this._glowUniforms = glow.uniforms;
        this.scene.add(this.pathGlowMesh);

        // QW12: build the applyTransitionUniforms targets array ONCE (was rebuilt per call).
        this._transitionTargets = [
            this._outerUniforms,
            this._glowUniforms,
        ].filter(Boolean);
    }

    /**
     * Chapter THRESHOLDS are drawn by the ribbon shader itself (two collars standing proud of
     * the rail either side of each boundary — see thresholdCollars() in
     * odyssey-path-renderer.tsl.js). The eight lit Standard-material torus rings that used to
     * mark them cost 8 draws and the journey's only light-set-dependent pipeline, and every one
     * sat around the first orb of its chapter (each chapter starts ON a level node). Kept as a
     * no-op so callers and the rebuild path keep their shape; `chapterMarkers` stays empty.
     */
    createChapterMarkers() {
        // Fresh tube uniform sets start at the rest pose but the transition uniforms still need
        // their one-time reset applied — clear the latch so updateChapterTransition re-applies.
        this._steadyStateApplied = false;
    }

    /**
     * THE INFLOW (odyssey-path-inflow.js): the rail's last reach, from the mouth orb (chapter 7's
     * first, where the rail ends through chapter 6) into the black hole. Hidden until setInflow().
     */
    createPathInflow() {
        const mouth = this._chapterBounds?.[6];
        if (!this.pathCurve || !Number.isFinite(mouth) || mouth >= 1) return;
        const built = createPathInflowTSL(this._uTime, {
            segments: ODYSSEY_PATH_INFLOW.segments,
            glow: ODYSSEY_PATH_INFLOW.glow,
        });
        this._inflow = {
            ...built,
            start: this.pathCurve.getPointAt(mouth),
            tangent: this.pathCurve.getTangentAt(mouth).normalize(),
            stream: createOdysseyPathInflowStream(ODYSSEY_PATH_INFLOW.segments),
        };
        this.scene.add(built.mesh);
    }

    /**
     * Lay the inflow into this frame's hole, or hide it.
     * @param {{ weight: number, camera: THREE.PerspectiveCamera, centre: THREE.Vector3,
     *   radius: number }|null} frame the hole as posed this frame (world) and the inflow's weight
     *   (resolveOdysseyPathInflowWeight)
     */
    setInflow(frame) {
        const inflow = this._inflow;
        if (!inflow) return;
        const camera = frame?.camera;
        if (!(frame?.weight > 0.001) || !camera?.position || !frame.centre || !(frame.radius > 0)) {
            inflow.mesh.visible = false;
            return;
        }
        const laid = buildOdysseyPathInflow({
            eye: camera.position,
            right: _inflowRight.set(1, 0, 0).applyQuaternion(camera.quaternion),
            tanHalfFov: Math.tan(THREE.MathUtils.degToRad((camera.fov ?? 60) / 2)),
            centre: frame.centre,
            radius: frame.radius,
            start: inflow.start,
            tangent: inflow.tangent,
        }, inflow.stream);
        const weight = frame.weight * inflow.stream.visibility;
        if (!laid || !(weight > 0.001)) {
            inflow.mesh.visible = false;
            return;
        }
        const { position, aInflow } = inflow.geometry.attributes;
        writeOdysseyPathInflowStrip(inflow.stream, camera.position, position.array, aInflow.array);
        position.needsUpdate = true;
        aInflow.needsUpdate = true;
        inflow.uniforms.uWeight.value = weight;
        inflow.mesh.visible = true;
    }

    /**
     * Set player progress along path
     * @param {number} normalizedProgress - 0 to 1
     */
    setProgress(normalizedProgress) {
        this.progress = THREE.MathUtils.clamp(normalizedProgress, 0, 1);
    }

    /**
     * Path position of the "current" node (the one to play next) — where the ribbon's
     * frontier spark sits. null → the spark follows the lit frontier (setProgress).
     * @param {number|null} position
     */
    setFocus(position) {
        this.focus = Number.isFinite(position) ? THREE.MathUtils.clamp(position, 0, 1) : null;
    }

    /**
     * The orbs the rail passes behind this frame (ODYSSEY_PATH_ORB_OCCLUSION): packed
     * (x, y, z, glass radius) per orb in world units, nearest first; missing slots are emptied.
     * @param {ArrayLike<number>|null} spheres up to ODYSSEY_PATH_ORB_OCCLUDERS * 4 numbers
     */
    setOrbOccluders(spheres) {
        const slots = this._chapterUniforms?.uOrbs?.array;
        if (!slots) return;
        const count = spheres ? Math.floor(spheres.length / 4) : 0;
        slots.forEach((slot, k) => {
            if (k < count) slot.fromArray(spheres, k * 4);
            else slot.set(0, 0, 0, 0);
        });
    }

    /**
     * The path position past which the rail is not drawn (resolveOdysseyPathHorizon): through
     * chapter 6 the rail vanishes into the black hole. A uniform, so it never recompiles.
     * @param {number} horizon path progress (>= 1 + the taper: nothing hidden)
     */
    setHorizon(horizon) {
        const uHorizon = this._chapterUniforms?.uHorizon;
        if (uHorizon) uHorizon.value = Number.isFinite(horizon) ? horizon : PATH_HORIZON_OPEN;
    }

    /**
     * Smoothly harmonize Chapter 7's rail emissive/haze color with the active Fold room's palette
     * (P2-E). Mutates only row 6 of the shared uniform arrays — zero allocations, zero recompiles.
     * @param {number} r linear/sRGB-normalized 0..1 red
     * @param {number} g 0..1 green
     * @param {number} b 0..1 blue
     * @param {number} blend 0 = default accretion amber, 1 = full room tint
     */
    setFoldRailTint(r, g, b, blend = 0) {
        const recipe = this._chapterUniforms?.recipe;
        const emis = recipe?.emis?.array?.[6];
        const haze = recipe?.haze?.array?.[6];
        if (!emis || !haze) return;
        if (!this._ch7BaseRail) {
            this._ch7BaseRail = {
                emis: [emis.x, emis.y, emis.z],
                haze: [haze.x, haze.y, haze.z],
            };
        }
        const t = Math.min(1, Math.max(0, Number.isFinite(blend) ? blend : 0));
        const be = this._ch7BaseRail.emis;
        const bh = this._ch7BaseRail.haze;
        // Convert room palette sRGB-like [r,g,b] softly into linear energy (~pow 2.0) to match colorVec.
        const lr = r * r;
        const lg = g * g;
        const lb = b * b;
        emis.set(
            be[0] + ((lr - be[0]) * t),
            be[1] + ((lg - be[1]) * t),
            be[2] + ((lb - be[2]) * t),
            emis.w,
        );
        haze.set(
            bh[0] + ((lr - bh[0]) * t),
            bh[1] + ((lg - bh[1]) * t),
            bh[2] + ((lb - bh[2]) * t),
            haze.w,
        );
    }

    getChapterColor(chapterId) {
        // QW12: return a cached per-chapter THREE.Color (built once) instead of allocating
        // a new THREE.Color on every call. This is called ~8×/frame on the always-on path
        // (marker forEach in updateChapterTransition). Callers treat the result as
        // read-only (they .copy()/.lerp()/feed it to material ctors which copy the value),
        // so sharing the cached instance is safe.
        const len = ODYSSEY_CHAPTER_PROFILES.length;
        const idx = (((chapterId - 1) % len) + len) % len; // safe modulo for any chapterId
        let cached = this._chapterColorCache[idx];
        if (!cached) {
            const profile = ODYSSEY_CHAPTER_PROFILES[idx] || ODYSSEY_CHAPTER_PROFILES[0];
            cached = new THREE.Color(
                profile.path?.emissiveColor ?? profile.palette?.accent ?? 0xffffff,
            );
            this._chapterColorCache[idx] = cached;
        }
        return cached;
    }

    triggerChapterTransition({
        fromChapter,
        toChapter,
        direction = 1,
        boundaryPosition = 0.5,
        durationMs = 850,
    } = {}) {
        this.chapterTransition = {
            active: true,
            startTime: performance.now(),
            duration: Math.max(1, durationMs),
            direction: Math.sign(direction) || 1,
            fromChapter,
            toChapter,
            boundaryPosition: THREE.MathUtils.clamp(boundaryPosition ?? 0.5, 0, 1),
            incomingColor: this.getChapterColor(toChapter || fromChapter || 1),
        };
    }

    setSeamPhase({
        boundaryId,
        fromChapter,
        toChapter,
        boundaryPosition = 0.5,
        seamWidth = 0.018,
        seamPhase = 0,
        envelope = 0,
    } = {}) {
        if (!boundaryId) return;
        this.positionSeam = {
            active: true,
            boundaryId,
            fromChapter,
            toChapter,
            boundaryPosition: THREE.MathUtils.clamp(boundaryPosition ?? 0.5, 0, 1),
            width: Math.max(0.006, seamWidth || 0.018),
            seamPhase: THREE.MathUtils.clamp(seamPhase || 0, -1, 1),
            envelope: THREE.MathUtils.clamp(envelope || 0, 0, 1),
            incomingColor: this.getChapterColor(toChapter || fromChapter || 1),
        };
    }

    clearSeamPhase() {
        this.positionSeam = null;
    }

    /**
     * THE RIPPLE: a run of light along the rail from one path position to another (the orb
     * just finished to the orb ahead). A uniform the ribbon's shader always reads, so it costs
     * nothing to start and never compiles; the newest ripple replaces one still running.
     * @param {object} ripple
     * @param {number} ripple.from path position (0..1) it starts at
     * @param {number} ripple.to path position it runs to
     * @param {number} [ripple.durationMs]
     * @param {number} [ripple.delayMs] held dark this long first
     * @param {boolean} [ripple.unveiling] reveal the newly earned length behind the pulse
     * @param {number} [ripple.strength]
     * @param {number} [ripple.width] world units
     * @param {() => void} [ripple.onArrive] called once, as the light reaches `to`
     * @returns {boolean} whether it started
     */
    playRipple({
        from, to, durationMs = 1400, delayMs = 0, strength = 1, width = RAIL_RIPPLE.width, onArrive = null,
        unveiling = false,
    } = {}) {
        if (!this._chapterUniforms?.uRipple || !Number.isFinite(from) || !Number.isFinite(to) || from === to) {
            return false;
        }
        this._ripple = {
            from: THREE.MathUtils.clamp(from, 0, 1),
            to: THREE.MathUtils.clamp(to, 0, 1),
            elapsed: -Math.max(0, delayMs) / 1000,
            duration: Math.max(0.05, durationMs / 1000),
            strength,
            width,
            unveiling: unveiling && from < to && Math.abs(this.progress - to) < 1e-6,
            onArrive,
        };
        return true;
    }

    /** @private advance the ripple on the renderer's own clock (a paused board holds it). */
    _updateRipple(deltaTime) {
        const uRipple = this._chapterUniforms?.uRipple;
        const ripple = this._ripple;
        if (!uRipple) return this.progress;
        if (!ripple) {
            if (uRipple.value.z !== 0) uRipple.value.z = 0;
            return this.progress;
        }
        ripple.elapsed += Math.min(0.1, Math.max(0, deltaTime || 0));
        const state = resolveRailRipple(ripple, this._chapterUniforms.uArc.value);
        uRipple.value.set(state.head, ripple.width, state.strength, ripple.to >= ripple.from ? 1 : -1);
        if (state.arrived && ripple.onArrive) {
            const { onArrive } = ripple;
            ripple.onArrive = null;
            try { onArrive(); } catch (error) { console.warn('[OdysseyPath] ripple arrival failed:', error); }
        }
        if (state.done) this._ripple = null;
        // The saved frontier never retreats. Only the two tube uniforms
        // follow this pulse, and only while its destination is still current.
        if (ripple.unveiling && !state.arrived && this._chapterUniforms.uArc.value > 0
            && Math.abs(this.progress - ripple.to) < 1e-6) {
            return state.head / this._chapterUniforms.uArc.value;
        }
        return this.progress;
    }

    /**
     * Get position on path at normalized t
     * @param {number} t - 0 to 1
     * @returns {THREE.Vector3}
     */
    getPointAt(t) {
        return this.pathCurve?.getPointAt(THREE.MathUtils.clamp(t, 0, 1));
    }

    /**
     * Update animation
     * @param {number} deltaTime
     * @param {object} [directorState] - OdysseyDirector.getState() (AAA flow/beat)
     */
    update(deltaTime, directorState = null) {
        this.time += deltaTime;

        // Shared TSL time uniform drives both tubes (body/haze).
        this._uTime.value = this.time;

        const litThrough = this._updateRipple(deltaTime);
        // Per-tube progress (TSL uniform nodes returned by the builders).
        if (this._outerUniforms) this._outerUniforms.uProgress.value = litThrough;
        if (this._glowUniforms) this._glowUniforms.uProgress.value = litThrough;
        // Frontier spark: the current node (or the lit frontier when none is set).
        if (this._chapterUniforms?.uFocus) {
            this._chapterUniforms.uFocus.value = Number.isFinite(this.focus) ? this.focus : -1;
        }

        // Integrate the director's extra radians. Multiplying the *whole*
        // journey clock by the latest speed jumped whenever the music or
        // chapter changed. The shader adds its steady 2 rad/s separately.
        if (this.aaa && this._chapterUniforms) {
            this._chapterUniforms.uHead.value = this.progress;
            const flow = this._chapterUniforms.uFlow;
            const speed = directorState?.path?.flowSpeed ?? 0;
            flow.value = (flow.value + (deltaTime * 3 * speed)) % (Math.PI * 2);
            this._chapterUniforms.uBeat.value = directorState?.path?.beatPulse ?? 0;
        }

        this.updateChapterTransition();
    }

    updateChapterTransition() {
        if (this.positionSeam?.active) {
            // A transition is animating the rings/uniforms — invalidate the steady-state
            // latch so the rest pose is re-applied once when this branch stops running.
            this._steadyStateApplied = false;
            const seam = this.positionSeam;
            const envelope = THREE.MathUtils.clamp(seam.envelope, 0, 1);
            this.applyTransitionUniforms(
                envelope,
                seam.boundaryPosition,
                Math.max(0.006, seam.width),
                seam.incomingColor,
            );
            return;
        }

        if (!this.chapterTransition?.active) {
            // Steady state: every write below is idempotent at rest, so apply the rest
            // pose exactly ONCE per return-to-rest and skip it on subsequent frames. The
            // latch is cleared by the two transition branches (and on rebuild via
            // createChapterMarkers), so a fresh transition still re-applies the rest pose
            // afterward — byte-identical end state, no per-frame material churn idle.
            if (this._steadyStateApplied) {
                return;
            }
            this.applyTransitionUniforms(0, 0.5, 0.08, this.transitionResetColor);
            this._steadyStateApplied = true;
            return;
        }

        // A transition is animating the rings/uniforms — invalidate the steady-state
        // latch so the rest pose is re-applied once when this branch stops running.
        this._steadyStateApplied = false;
        const elapsed = performance.now() - this.chapterTransition.startTime;
        const rawProgress = THREE.MathUtils.clamp(elapsed / this.chapterTransition.duration, 0, 1);
        const envelope = Math.sin(rawProgress * Math.PI);
        const head = THREE.MathUtils.clamp(
            this.chapterTransition.boundaryPosition
                + (rawProgress - 0.35) * 0.18 * this.chapterTransition.direction,
            0,
            1,
        );
        this.applyTransitionUniforms(
            envelope,
            head,
            0.08 + ((1 - rawProgress) * 0.04),
            this.chapterTransition.incomingColor,
        );

        if (rawProgress >= 1) {
            this.chapterTransition.active = false;
        }
    }

    applyTransitionUniforms(transitionMix, head, width, color) {
        // QW12: reuse the prebuilt targets array (this._transitionTargets, populated in
        // createPathTube/createPathGlow) instead of allocating a fresh
        // [...].filter(Boolean) array on every call.
        const targets = this._transitionTargets;
        for (let i = 0; i < targets.length; i += 1) {
            const uniforms = targets[i];
            uniforms.uTransitionMix.value = transitionMix;
            uniforms.uTransitionHead.value = head;
            uniforms.uTransitionWidth.value = width;
            uniforms.uTransitionColor.value.copy(color);
        }
    }

    /**
     * Dispose resources
     */
    dispose() {
        if (this.pathMesh) {
            this.pathMesh.geometry.dispose();
            this.pathMesh.material.dispose();
            this.scene.remove(this.pathMesh);
            this.pathMesh = null;
        }

        if (this.pathGlowMesh) {
            this.pathGlowMesh.geometry.dispose();
            this.pathGlowMesh.material.dispose();
            this.scene.remove(this.pathGlowMesh);
            this.pathGlowMesh = null;
        }

        if (this._inflow) {
            this._inflow.geometry.dispose();
            this._inflow.material.dispose();
            this.scene.remove(this._inflow.mesh);
            this._inflow = null;
        }

        this.chapterMarkers = [];
        this.pathCurve = null;
        this.positionSeam = null;
        this.chapterTransition = null;
        this._outerUniforms = null;
        this._glowUniforms = null;
        this._transitionTargets = [];
        this._chapterUniforms = null;
        this._steadyStateApplied = false;
    }
}

export default OdysseyPathRenderer;
