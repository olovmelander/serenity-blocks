/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Vesper Chrysalis — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME VesperWorld and VesperPost the theme ships, with the theme's camera rig, so
 * composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   ghost=1                  with board=1: the mock board is all but invisible (the layout still
 *                            counts: the chrysalis hangs clear of it and events aim at it)
 *   combo=<n>                hold a combo of n (how far the wings have unfurled)
 *   level=<n>                rest on level n's hour of the evening and hold it there (without it
 *                            the evening also moves on by itself: an hour every 120 s of `t`)
 *   locks=<n>                before anything else, play n locks (the lilies holding their light)
 *   event=lock|drop|clear|quad|twist|spin|b2b|cascade|perfect|crown|levelUp|break|over
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>, eventLevel=<n> for levelUp); `break` ends the held combo
 *   eventAt=<s>              fixed event time for seeks or live play (live default 1s)
 *   ripe=0..1&brood=<n>       preview progress and a specific butterfly
 *   demo=1                   live only: play a looping gameplay script
 *   parts=sky,lake,...       draw only these parts
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   msaa=<n>                 override the scene pass's samples
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   happen=0                 hold off the evening's own happenings (a fish rising, a gust, a
 *                            falling star…): only what the URL asks for plays
 *   cam=ex,ey,ez,tx,ty,tz[,fov]   a free camera for close looks: the eye, what it looks at, and
 *                            (optional) the vertical field of view in degrees; the mirror, the
 *                            shafts and the prism ring follow it
 *   icon=1                   the theme-icon framing: a longer lens on the chrysalis (compose for
 *                            a small circle: capture a square frame); iconFov, iconX, iconY,
 *                            iconZ, iconYaw, iconPitch adjust it
 */
import * as THREE from 'three/webgpu';
import { VesperWorld } from '../../themes/vesper-chrysalis/vesper-chrysalis-world.js';
import { VesperPost, POST_LOOK } from '../../themes/vesper-chrysalis/vesper-chrysalis-post.js';
import { readLayoutRects } from '../../themes/vesper-chrysalis/vesper-chrysalis-composition.js';
import { VESPER_CHRYSALIS_TETROMINOS } from '../../themes/vesper-chrysalis/vesper-chrysalis-tetrominos.js';

export const meta = {
    id: 'vesper-chrysalis',
    title: 'Vesper Chrysalis (full world)',
    description: 'A chrysalis of crystal over a lake at dusk; the board hatches it into wings of light.',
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

/** The game's piece colours. */
const PIECE_COLORS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'].map((k) => VESPER_CHRYSALIS_TETROMINOS.colors[k]);

/** A looping script of locks and clears for the live demo (seconds into the loop). */
const DEMO_LOOP = 36;
const DEMO_SCRIPT = [
    [1.0, 'lock', { rows: [19], u: 0.2 }], [2.1, 'lock', { rows: [19, 18], u: 0.75 }],
    [3.2, 'lock', { rows: [18, 17], u: 0.4, hardDrop: true }], [4.3, 'lock', { rows: [17], u: 0.85 }],
    [5.4, 'lock', { rows: [19], u: 0.55 }],
    [5.4, 'clear', { rows: [19], lines: 1, combo: 1 }], [6.6, 'lock', { rows: [19, 18], u: 0.3 }],
    [6.6, 'clear', { rows: [19], lines: 1, combo: 2 }], [7.8, 'lock', { rows: [19, 18, 17], u: 0.8, hardDrop: true }],
    [7.8, 'clear', { rows: [19, 18], lines: 2, combo: 3 }], [9.0, 'lock', { rows: [19], u: 0.1 }],
    [9.0, 'clear', { rows: [19], lines: 1, combo: 4 }], [10.2, 'lock', { rows: [19, 18], u: 0.6 }],
    [10.2, 'clear', { rows: [19, 18, 17], lines: 3, combo: 5 }], [11.4, 'lock', { rows: [19], u: 0.5 }],
    [11.4, 'clear', { rows: [19], lines: 1, combo: 6 }], [12.6, 'lock', { rows: [19, 18], u: 0.15 }],
    [12.6, 'clear', { rows: [19, 18], lines: 2, combo: 7 }], [13.8, 'lock', { rows: [18, 17], u: 0.85 }],
    [13.8, 'clear', { rows: [19], lines: 1, combo: 8 }],
    [15.4, 'lock', { rows: [17, 16], u: 0.35 }], [16.4, 'lock', { rows: [16, 15], u: 0.6, hardDrop: true }],
    [17.4, 'lock', { rows: [15, 14], u: 0.9 }], [18.4, 'lock', { rows: [14, 13], u: 0.05 }],
    [19.6, 'lock', { rows: [19, 18, 17, 16], u: 0.95, hardDrop: true }],
    [19.6, 'clear', { rows: [19, 18, 17, 16], lines: 4, combo: 1 }],
    [27.0, 'lock', { rows: [19], u: 0.45 }], [28.0, 'lock', { rows: [19, 18], u: 0.7 }],
    [29.0, 'lock', { rows: [18], u: 0.25, hardDrop: true }],
    [29.0, 'clear', {
        rows: [19, 18], lines: 2, twist: true, combo: 1,
    }],
    [31.0, 'lock', { rows: [19], u: 0.5 }],
];

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    if (params.has('msaa')) look.msaa = Math.max(0, Math.round(num(params, 'msaa')));
    const world = new VesperWorld({
        scene, quality, capture: true, renderer, mirrorSamples: params.get('noPost') === '1' ? 0 : look.msaa ?? 0,
    }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reduce') === '1');
    // A capture that names its level wants that hour, not that hour plus however long `t` is.
    if (params.has('level')) world.setHourDrift(false);
    if (params.get('happen') === '0') world.setHappenings(false);
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new VesperPost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;
    if (overlay && params.get('ghost') === '1') {
        overlay.querySelectorAll('.player-card, .single-player-stats-bar').forEach((el) => {
            el.style.opacity = '0.06';
        });
    }

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const freeCam = (params.get('cam') || '').split(',').map(Number);
    const hasFreeCam = freeCam.length >= 6 && freeCam.every((v) => Number.isFinite(v));
    const camTarget = new THREE.Vector3();
    let lastSeek = null;
    const size = new THREE.Vector2(1, 1);
    const syncViewport = () => {
        lastSeek = null;
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        renderer.getDrawingBufferSize(size);
        world.setViewport(size.x, size.y, aspect);
        post?.setSize(window.innerWidth, window.innerHeight, size.x, size.y);
        const rects = overlay ? readLayoutRects() : null;
        world.setLayout(rects, aspect);
        post?.setCalmRects(rects ? [...rects.cards, rects.hud].filter(Boolean) : [], rects ? 1 : 0);
    };
    syncViewport();

    const sim = (time, delta) => ({
        time, delta, pointerX: pointer.x, pointerY: pointer.y,
    });
    const pushPost = (time) => {
        post?.update({ ...world.getPostState(), time });
    };
    const frame = (time, delta) => {
        world.updateCamera(camera, sim(time, delta));
        world.update(sim(time, delta), camera);
        if (hasFreeCam) {
            camera.position.set(freeCam[0], freeCam[1], freeCam[2]);
            camera.up.set(0, 1, 0);
            camera.lookAt(camTarget.set(freeCam[3], freeCam[4], freeCam[5]));
            if (freeCam[6] > 0 && freeCam[6] < 180) camera.fov = freeCam[6];
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (iconPose) {
            camera.fov = num(params, 'iconFov', 30);
            camera.position.x += num(params, 'iconX', 0);
            camera.position.y += num(params, 'iconY', 0);
            camera.position.z += num(params, 'iconZ', 0);
            camera.rotateY(num(params, 'iconYaw', 0));
            camera.rotateX(num(params, 'iconPitch', 0.05));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        // The post's shafts and prism ring start where this camera sees the chrysalis.
        if (hasFreeCam || iconPose) world.projectMarks(camera);
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        for (let i = 1; i <= steps; i++) frame(from + i * h, h);
    };

    const eventName = params.get('event');
    const eventAt = num(params, 'eventAt', NaN);
    const holdCombo = Math.max(0, Math.round(num(params, 'combo', 0)));
    const level = Math.max(1, Math.round(num(params, 'level', 1)));
    const warmLocks = Math.max(0, Math.round(num(params, 'locks', 0)));
    const colorParam = params.get('color');
    const eventColor = colorParam ? `#${colorParam.replace('#', '')}` : PIECE_COLORS[2];
    const fireEvent = () => {
        const row = Math.round(num(params, 'row', 12));
        const u = num(params, 'u', 0.3);
        const lines = Math.max(1, Math.min(4, Math.round(num(params, 'lines', 2))));
        const bottom = (n) => Array.from({ length: n }, (_, i) => 19 - i);
        if (eventName === 'lock') world.onLock({ rows: [row, row - 1], u, color: eventColor });
        else if (eventName === 'drop') {
            world.onLock({
                rows: [row, row - 1], u, hardDrop: true, color: eventColor,
            });
        } else if (eventName === 'clear') world.onClear({ rows: bottom(lines), lines });
        else if (eventName === 'quad') world.onClear({ rows: bottom(4), lines: 4 });
        else if (eventName === 'twist') world.onClear({ rows: bottom(2), lines: 2, twist: true });
        else if (eventName === 'perfect') world.onClear({ rows: bottom(4), lines: 4, perfect: true });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
        else if (eventName === 'break') world.onCombo(0);
        else if (eventName === 'spin') world.onSpin();
        else if (eventName === 'b2b') world.backToBack(world.time);
        else if (eventName === 'cascade') world.onClear({ lines, cascade: 3 });
        else if (eventName === 'crown') world.onCrown();
        else if (eventName === 'over') world.onGameOver();
    };

    const seekTo = (time) => {
        const eventStart = Number.isFinite(eventAt) ? eventAt : time - num(params, 'eventAge', 0.4);
        const fire = eventName && time >= eventStart;
        const lead = (fire ? time - eventStart : 0) + 9 + warmLocks * 0.5;
        const start = Math.max(0, time - lead);
        world.seek(start);
        world.cycle.preview(num(params, 'brood'), num(params, 'ripe'));
        if (level > 1) world.levelUp(level, { silent: true });
        frame(start, 0);
        // Locks played before the event: the lilies holding their light.
        let cursor = start;
        const eventTime = fire ? Math.max(eventStart, start) : time;
        for (let i = 0; i < warmLocks && cursor + 0.5 <= eventTime; i++) {
            const at = start + 0.5 + i * 0.5;
            stepTo(cursor, at, 0.1);
            cursor = at;
            world.onLock({
                rows: [19 - (i % 9), 18 - (i % 9)],
                u: ((i * 0.37) % 1) * 0.9 + 0.05,
                color: PIECE_COLORS[i % PIECE_COLORS.length],
                hardDrop: i % 4 === 3,
            });
        }
        // The chain is built one clear at a time, so the wings arrive the way they do in play.
        if (holdCombo > 0) {
            const span = Math.min(6, eventTime - cursor, Math.max(0.4, eventTime - cursor - 2.5));
            for (let n = 1; n <= holdCombo; n++) {
                const at = cursor + span / holdCombo;
                stepTo(cursor, at, 0.05);
                cursor = at;
                world.onCombo(n);
            }
        }
        if (eventTime > cursor) stepTo(cursor, eventTime, 0.05);
        if (fire) {
            fireEvent();
            stepTo(eventTime, time, 1 / 120);
        }
        frame(time, 0);
        pushPost(time);
    };

    const demo = params.get('demo') === '1';
    let liveStart = true;
    let played = false;
    let demoCursor = 0;
    let demoLoop = -1;
    let demoPiece = 0;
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
                world.onLock({ ...detail, color: PIECE_COLORS[demoPiece % PIECE_COLORS.length] });
            } else {
                world.onClear(detail);
                world.onCombo(detail.combo);
            }
            demoCursor += 1;
        }
        // A chain that is not continued breaks on the next lock that clears nothing.
        if (local > 15.4 && local < 19.6 && world.combo > 0) world.onCombo(0);
        if (local > 21 && local < 29 && world.combo > 0) world.onCombo(0);
        if (local > 31 && world.combo > 0) world.onCombo(0);
    };

    return {
        cameraRadius: 1,
        camera(time, cam) {
            world.updateCamera(cam, sim(time, 0));
        },
        update(time, dt) {
            lastSeek = null;
            if (liveStart) {
                world.cycle.preview(num(params, 'brood'), num(params, 'ripe'));
                if (level > 1) world.levelUp(level, { silent: true });
                liveStart = false;
            }
            if (demo) runDemo(time);
            frame(time, dt);
            // On a cold start compiling the sky can take several seconds.
            // Date the cue on this frame so the opening never skips ahead.
            if (!played && eventName && time >= (Number.isFinite(eventAt) ? eventAt : 1)) {
                fireEvent();
                played = true;
            }
            pushPost(time);
        },
        seek(time) {
            // A fixed capture can be redrawn indefinitely. Reapply the camera
            // after the playground's camera pass without replaying the flight.
            if (time === lastSeek) {
                frame(time, 0);
                return;
            }
            seekTo(time);
            liveStart = false;
            played = Boolean(eventName) && (!Number.isFinite(eventAt) || time >= eventAt);
            lastSeek = time;
        },
        render() {
            if (post) post.render();
            else renderer.render(scene, camera);
        },
        resize() {
            syncViewport();
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                calls: renderer.info?.render?.calls ?? null,
                triangles: renderer.info?.render?.triangles ?? null,
                duskReady: world.u.hasDusk.value === 1,
                ...world.getState(),
            };
        },
        dispose() {
            overlay?.remove();
            post?.dispose();
            world.dispose();
            renderer.toneMapping = saved.toneMapping;
            camera.fov = saved.fov;
            camera.near = saved.near;
            camera.far = saved.far;
            camera.layers.set(0);
            camera.updateProjectionMatrix();
        },
    };
}
