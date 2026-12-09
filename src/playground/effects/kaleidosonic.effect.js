/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Kaleidosonic — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME KaleidosonicWorld and KaleidosonicPost the theme ships, with the theme's eye,
 * so composition and grade are judged exactly as they will look in game. Replays deliver the
 * resolved gameplay contexts the theme's director hands the world.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules)
 *   statsHud=0               with board=1: board only, no HUD mock
 *   level=<n>                level n's mood (the moods also turn with the clock alone: one mood
 *                            every 100 s of `t`, resting 15 s at each end, so t=10 is still on the
 *                            level's own mood)
 *   mood=<place>             hold the moods at a wheel place (0 rose mandala, 1 violet hum,
 *                            2 azure bell, 3 teal chime, 4 jade drone, 5 amber gong; fractions mix)
 *   parts=temple             draw only these parts
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   scout=0                  march every pixel from the eye (no scout pass): the A/B for the scout
 *   fxaa=1                   close the picture with FXAA, as the game does from Medium up with its
 *                            antialiasing on (one more full-screen pass: for timings like the game's)
 *   fields=0|1               0: every frame marches every pixel of the temple; 1: every frame marches
 *                            one field of it, whatever the frame rate (the theme splits its frames
 *                            only when they outrun a 240 Hz panel: kaleidosonic-fields.js)
 *   fieldAge=<ms>            with a fixed t: the picture one split frame shows, the whole frame drawn
 *                            this many ms before t with one field of the frame at t over it, then
 *                            held (2 is the pace at 480 frames a second, 8.3 the oldest field kept)
 *   early=<ms>               with a fixed t: the events are laid out for the frame this many ms
 *                            after t, so t and t + early are two frames of one play (the whole
 *                            frames a split one is made of)
 *   pace=0                   draw the bloom and the light map on every frame they change (the theme
 *                            draws them at most 120 times a second: shared/paced-passes.js)
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   event=lock|drop|clear|quad|cascade|twist|spin|b2b|perfect|crown|levelUp|release|over
 *   eventAge=<s>             ...and show it <s> seconds later (u=<0..1> column, row=<0..19>,
 *                            lines=<1..4>, color=<hex>, piece=<I|O|T|S|Z|J|L>, peak=<n> for release)
 *   combo=<n>                hold a chain of n (the trance; the kaleidoscope opens at 2, 5 and 8)
 *   b2b=<0..4>               hold a back-to-back level (the drone)
 *   locks=<n>                before the event, play n locks (and clears=<n> single-line clears)
 *   eventLevel=<n>           the level an event=levelUp steps to (default level + 1)
 *   demo=1                   live: a looping gameplay script
 *   icon=1                   the icon's lens: aimed at the core from the eye, tighter
 *   iconFov=<deg>            ...its vertical field of view (default 34)
 *   iconYaw=<deg>            ...turned right of the core by this much (default 0)
 *   iconPitch=<deg>          ...tilted up from the core by this much (default 0)
 */
import * as THREE from 'three/webgpu';
import { KaleidosonicWorld } from '../../themes/kaleidosonic/kaleidosonic-world.js';
import { KaleidosonicPost, POST_LOOK } from '../../themes/kaleidosonic/kaleidosonic-post.js';
import { sceneFxaa } from '../../themes/shared/scene-antialias.js';
import { readLayoutRects } from '../../themes/kaleidosonic/kaleidosonic-composition.js';
import { KALEIDOSONIC_TETROMINOS } from '../../themes/kaleidosonic/kaleidosonic-tetrominos.js';

/** The game's piece colours, and a ten-cell row of codes for synthetic clears. */
const PIECE_COLORS = Object.values(KALEIDOSONIC_TETROMINOS.colors).slice(0, 7);
const PIECE_KEYS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const ROW_CODES = (k) => Array.from({ length: 10 }, (_, c) => (k * 3 + c * 2 + (c > 5 ? 1 : 0)) % 7);

/** A looping script for the live demo (seconds into the loop). */
const DEMO_LOOP = 40;
const DEMO_SCRIPT = [
    [1.0, 'lock', { rows: [19], u: 0.15 }], [2.2, 'lock', { rows: [18, 17], u: 0.82 }],
    [3.4, 'lock', {
        rows: [17], u: 0.35, hardDrop: true, distance: 14,
    }], [4.6, 'lock', { rows: [16], u: 0.66 }],
    [5.8, 'lock', { rows: [19], u: 0.5 }], [5.8, 'clear', { lines: 1, combo: 1 }],
    [7.0, 'lock', { rows: [19, 18], u: 0.25 }], [7.0, 'clear', { lines: 1, combo: 2 }],
    [8.2, 'lock', {
        rows: [19, 18], u: 0.75, hardDrop: true, distance: 10,
    }], [8.2, 'clear', { lines: 2, combo: 3 }],
    [9.4, 'lock', { rows: [19], u: 0.1 }], [9.4, 'clear', { lines: 1, combo: 4 }],
    [10.6, 'lock', { rows: [18], u: 0.9 }], [10.6, 'clear', { lines: 3, combo: 5 }],
    [12.0, 'lock', { rows: [17], u: 0.45 }], [13.2, 'lock', { rows: [16, 15], u: 0.6 }],
    [14.4, 'lock', { rows: [15], u: 0.2 }], [15.6, 'lock', {
        rows: [14], u: 0.8, hardDrop: true, distance: 16,
    }],
    [17.0, 'lock', {
        rows: [19, 18, 17, 16], u: 0.95, hardDrop: true, distance: 18,
    }], [17.0, 'clear', { lines: 4, combo: 1 }],
    [24.0, 'lock', { rows: [19], u: 0.3 }], [25.2, 'lock', { rows: [18], u: 0.7 }],
    [26.4, 'lock', { rows: [19, 18], u: 0.2 }], [26.4, 'clear', { lines: 2, twist: true, combo: 1 }],
    [30.0, 'lock', { rows: [19], u: 0.55 }],
];

export const meta = {
    id: 'kaleidosonic',
    title: 'Kaleidosonic (full world)',
    description: 'A ray-marched temple of folded light; every lock strikes a note through the stone.',
};

function num(params, key, fallback = 0) {
    const v = Number.parseFloat(params.get(key));
    return Number.isFinite(v) ? v : fallback;
}

const BOARD_PX = 'min(clamp(220px, 22vw, 300px), (100vh - 250px) / 2)';

/** A stand-in for the real solo layout (public/styles/main.css) with the real class names. */
function mountBoardOverlay(withHud) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5';
    const card = document.createElement('div');
    card.className = 'player-card';
    card.dataset.player = 'solo';
    card.style.cssText = [
        'position:absolute', 'left:50%', 'top:50%',
        `width:calc(${BOARD_PX} * 1.19)`,
        `height:calc(2 * ${BOARD_PX} + 158px)`,
        'transform:translate(-50%, -50%)', 'background:rgba(21,26,35,0.866)',
        'border:1px solid rgba(139,92,246,0.45)', 'border-radius:20px',
    ].join(';');
    const board = document.createElement('div');
    board.id = 'single-player-game-canvas';
    board.style.cssText = [
        'position:absolute', 'left:50%', 'bottom:24px', `width:calc(${BOARD_PX})`, `height:calc(2 * ${BOARD_PX})`,
        'transform:translateX(-50%)', 'border:1px solid rgba(255,255,255,0.08)',
    ].join(';');
    card.append(board);
    root.append(card);
    if (withHud) {
        const hud = document.createElement('div');
        hud.className = 'single-player-stats-bar';
        hud.style.cssText = [
            'position:absolute', 'top:25%', 'height:50%',
            'left:calc(50% + min(max(300px, min(35vw, 400px)), (100vh - 200px) / 2) / 2 + 60px)',
            'width:140px',
            'background:rgba(14,11,26,0.8)', 'border:1px solid rgba(150,110,255,0.25)', 'border-radius:10px',
        ].join(';');
        root.append(hud);
    }
    document.body.appendChild(root);
    return root;
}

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    let world = null;
    let disposed = false;
    let assets = 'loading';
    let settledFrames = 0;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;
    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    const noPost = params.get('noPost') === '1';
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    let post = null;
    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const level = Math.max(1, Math.round(num(params, 'level', 1)));
    const moodHold = params.has('mood') ? num(params, 'mood', 0) : null;
    const eventName = params.get('event');
    const eventAge = num(params, 'eventAge', 0.6);
    const holdCombo = Math.max(0, Math.round(num(params, 'combo', 0)));
    const holdB2B = Math.max(0, Math.min(4, Math.round(num(params, 'b2b', 0))));
    const warmLocks = Math.max(0, Math.round(num(params, 'locks', 0)));
    const warmClears = Math.max(0, Math.round(num(params, 'clears', 0)));
    const colorParam = params.get('color');
    const pieceParam = (params.get('piece') || '').toUpperCase();
    const pieceIndex = Math.max(0, PIECE_KEYS.indexOf(pieceParam));
    const eventColor = colorParam ? `#${colorParam.replace('#', '')}` : PIECE_COLORS[pieceIndex];
    const demo = params.get('demo') === '1';
    const icon = params.get('icon') === '1';
    const iconFov = num(params, 'iconFov', 34);
    const iconYaw = num(params, 'iconYaw', 0);
    const iconPitch = num(params, 'iconPitch', 0);
    const aim = new THREE.Vector3();
    let demoCursor = 0;
    let demoLoop = -1;
    let demoPiece = 0;
    const size = new THREE.Vector2(1, 1);
    let lastSeek = null;
    let simTime = 0;
    // fieldAge (see the header). The stage: 0 until the scene has settled, 1 once the whole frame
    // is drawn, 2 once the field is over it and the picture is held.
    const fieldAge = Math.max(0, num(params, 'fieldAge', 0));
    const earlyBy = Math.max(0, num(params, 'early', 0)) / 1000;
    const FIELD_SETTLE = 12;
    let fieldStage = 0;
    let fieldTime = 0;

    const syncViewport = () => {
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        renderer.getDrawingBufferSize(size);
        if (!world) return;
        world.setViewport(size.x, size.y, aspect, window.innerWidth, window.innerHeight);
        post?.setSize(window.innerWidth, window.innerHeight, size.x, size.y);
        const rects = overlay ? readLayoutRects() : null;
        world.setLayout(rects, aspect);
        post?.setCalmRects(rects ? [...rects.cards, rects.hud].filter(Boolean) : [], rects ? 1 : 0);
    };

    const sim = (time, delta) => ({
        time, delta, pointerX: pointer.x, pointerY: pointer.y,
    });
    const aimIcon = () => {
        // The icon: the core and its pillar, from the eye, turned by iconYaw / iconPitch.
        aim.copy(world.heartWorld).sub(camera.position).normalize();
        const yaw = Math.atan2(-aim.x, -aim.z) - (iconYaw * Math.PI) / 180;
        const pitch = Math.asin(Math.max(-1, Math.min(1, aim.y))) + (iconPitch * Math.PI) / 180;
        camera.rotation.set(pitch, yaw, 0, 'YXZ');
        camera.fov = iconFov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
    };
    const frame = (time, delta) => {
        if (!world) return;
        world.updateCamera(camera, sim(time, delta));
        if (icon) aimIcon();
        world.update(sim(time, delta), camera);
        post?.update({ ...world.getPostState(), time });
    };
    const lockAt = (detail) => world.onLock({
        shape: PIECE_KEYS[pieceIndex], color: eventColor, ...detail,
    });
    const fireEvent = () => {
        const row = num(params, 'row', 13);
        const u = num(params, 'u', 0.22);
        const lines = Math.max(1, Math.min(4, Math.round(num(params, 'lines', 2))));
        const codes = (n) => Array.from({ length: n }, (_, k) => ROW_CODES(k)).flat();
        if (eventName === 'lock') lockAt({ rows: [row, row - 1], u });
        else if (eventName === 'drop') {
            lockAt({
                rows: [row, row - 1], u, hardDrop: true, distance: 16,
            });
        } else if (eventName === 'clear' || eventName === 'cascade' || eventName === 'b2b') {
            const count = eventName === 'b2b' ? 4 : lines;
            world.onClear({
                lines: count,
                rowCodes: codes(count),
                combo: Math.max(1, holdCombo),
                cascade: eventName === 'cascade' ? 2 : 1,
                b2b: eventName === 'b2b',
            });
            if (eventName === 'b2b') world.onB2B(Math.max(1, holdB2B));
        } else if (eventName === 'quad') world.onClear({ lines: 4, rowCodes: codes(4), combo: Math.max(1, holdCombo) });
        else if (eventName === 'twist') {
            world.onClear({
                lines: 2, rowCodes: codes(2), twist: true, combo: Math.max(1, holdCombo),
            });
        } else if (eventName === 'spin') world.onClear({ lines: 0, twist: true });
        else if (eventName === 'crown') world.onClear({ lines: 0, perfect: true, crown: true });
        else if (eventName === 'perfect') world.onClear({ lines: 4, rowCodes: codes(4), perfect: true });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
        else if (eventName === 'release') {
            const peak = Math.max(3, Math.round(num(params, 'peak', 6)));
            for (let n = 1; n <= peak; n++) world.onCombo(n);
            world.onCombo(0);
        } else if (eventName === 'over') world.onGameOver();
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        for (let i = 1; i <= steps; i++) frame(from + i * h, h);
    };
    // `early` (s): the replay is laid out for the frame at asked + early and stops at asked, as the
    // frame drawn that long before it was.
    const seekTo = (asked, early = earlyBy) => {
        lastSeek = asked;
        simTime = asked;
        if (!world) return;
        // Events fire inside a short replay before the asked frame (a chain needs time to rise).
        const lead = (eventName ? eventAge : 0) + (holdCombo ? 6 : 0) + (holdB2B ? 4 : 0) + warmLocks * 0.6 + 0.5;
        const time = Math.max(asked + early, lead);
        const end = time - (eventName ? Math.min(early, eventAge) : early);
        const start = time - lead;
        world.seek(start);
        if (level > 1) world.levelUp(level, { silent: true, time: start });
        if (holdB2B) world.onB2B(holdB2B);
        frame(start, 0);
        let cursor = start;
        if (holdCombo) {
            for (let n = 1; n <= holdCombo; n++) {
                world.onClear({ lines: 1, rowCodes: ROW_CODES(n), combo: n });
                world.onCombo(n);
                const at = cursor + 6 / holdCombo;
                stepTo(cursor, at, 0.05);
                cursor = at;
            }
        }
        for (let i = 0; i < warmLocks; i++) {
            const at = cursor + 0.6;
            stepTo(cursor, at, 0.05);
            cursor = at;
            world.onLock({
                rows: [19 - (i % 9)],
                u: ((i * 0.37) % 1) * 0.9 + 0.05,
                color: PIECE_COLORS[i % PIECE_COLORS.length],
                shape: PIECE_KEYS[i % 7],
                hardDrop: i % 4 === 3,
                distance: 12,
            });
            if (warmClears > 0 && i % Math.max(1, Math.floor(warmLocks / warmClears)) === 0) {
                world.onClear({ lines: 1, rowCodes: ROW_CODES(i), combo: 1 });
            }
        }
        const eventTime = eventName ? time - eventAge : end;
        if (eventTime > cursor) stepTo(cursor, eventTime, 0.05);
        if (eventName) {
            fireEvent();
            stepTo(eventTime, end, 1 / 60);
        }
        frame(end, 0);
    };
    const runDemo = (time) => {
        const loop = Math.floor(time / DEMO_LOOP);
        if (loop !== demoLoop) {
            demoLoop = loop;
            demoCursor = 0;
            world.resetSession();
        }
        const local = time - loop * DEMO_LOOP;
        while (demoCursor < DEMO_SCRIPT.length && DEMO_SCRIPT[demoCursor][0] <= local) {
            const [, verb, detail] = DEMO_SCRIPT[demoCursor];
            if (verb === 'lock') {
                demoPiece += 1;
                world.onLock({
                    color: PIECE_COLORS[demoPiece % PIECE_COLORS.length], shape: PIECE_KEYS[demoPiece % 7], ...detail,
                });
            } else {
                const base = demoPiece;
                const rowCodes = Array.from({ length: detail.lines }, (_, k) => ROW_CODES(k + base)).flat();
                world.onClear({ rowCodes, ...detail });
                world.onCombo(detail.combo);
            }
            demoCursor += 1;
        }
        if (local > 12.0 && local < 17 && world.combo > 0) world.onCombo(0);
        if (local > 20 && local < 26 && world.combo > 0) world.onCombo(0);
        if (local > 30 && world.combo > 0) world.onCombo(0);
    };

    KaleidosonicWorld.prepare(quality).then((prepared) => {
        if (disposed) return;
        world = new KaleidosonicWorld({
            scene, quality, capture: true, prepared, scout: params.get('scout') !== '0',
        }).build();
        world.bindCamera(camera);
        world.setReducedMotion(params.get('reduce') === '1');
        if (moodHold !== null) world.setCaptureOverrides({ mood: moodHold });
        const partsParam = params.get('parts');
        if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));
        if (!noPost) {
            const fields = world.parts.temple?.fields;
            post = new KaleidosonicPost(renderer, scene, camera, {
                look,
                fxaa: params.get('fxaa') === '1' && sceneFxaa(quality, true),
                falseColor: params.get('falseColor') === '1',
                fields,
            });
            if (fields && (params.get('fields') === '0' || fieldAge > 0)) fields.hold = 'whole';
            else if (fields && params.get('fields') === '1') fields.hold = 'field';
            if (params.get('pace') === '0') {
                post.paced.interval = 0;
                for (const part of world.partList) if (part.lightMap) part.lightMap.pace.interval = 0;
            }
        }
        syncViewport();
        seekTo(lastSeek ?? simTime);
        assets = 'ready';
    }).catch((error) => {
        assets = 'failed';
        console.error('[kaleidosonic effect] prepare failed:', error);
    });

    return {
        cameraRadius: 1,
        camera() {
            // frame() moves the eye before copying its matrices into the march.
            // Suppress the playground orbit, including on a cached fixed frame.
        },
        update(time, dt) {
            simTime = time;
            lastSeek = null;
            if (world && demo) runDemo(time);
            frame(time, dt);
        },
        seek(time) {
            demoLoop = -1;
            // fieldAge: the pair of frames is being drawn, or is held
            if (fieldStage > 0) return;
            // The harness calls seek on every fixed-time frame. A burst of eight
            // clears only needs replaying once; resize explicitly rebuilds the pose.
            if (time !== lastSeek) seekTo(time);
        },
        render() {
            if (!world) {
                renderer.render(scene, camera);
                return;
            }
            const fields = world.parts.temple?.fields;
            if (fieldAge > 0 && fields && post && (lastSeek !== null || fieldStage > 0)) {
                // The picture one split frame shows: a whole frame fieldAge before t, then one
                // field of the frame at t over it, then nothing more (the canvas keeps it).
                if (fieldStage === 2) return;
                if (fieldStage === 1) {
                    seekTo(fieldTime, 0);
                    fields.hold = 'field';
                    fieldStage = 2;
                } else if (settledFrames >= FIELD_SETTLE) {
                    fieldTime = lastSeek;
                    seekTo(fieldTime - fieldAge / 1000, fieldAge / 1000);
                    fieldStage = 1;
                }
            }
            world.prerender(renderer);
            if (post) post.render();
            else renderer.render(scene, camera);
            settledFrames += 1;
        },
        resize() {
            syncViewport();
            if (lastSeek !== null && fieldStage === 0) seekTo(lastSeek);
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                assets,
                settledFrames,
                fields: world?.parts.temple?.fields?.getState() ?? null,
                calls: renderer.info?.render?.calls ?? null,
                triangles: renderer.info?.render?.triangles ?? null,
                ...(world ? world.getState() : {}),
            };
        },
        dispose() {
            disposed = true;
            overlay?.remove();
            post?.dispose();
            world?.dispose();
            renderer.toneMapping = saved.toneMapping;
            camera.fov = saved.fov;
            camera.near = saved.near;
            camera.far = saved.far;
            camera.updateProjectionMatrix();
        },
    };
}
