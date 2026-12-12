/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Solar Eclipse — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME SolarEclipseWorld and SolarEclipsePost the theme ships, with the theme's camera
 * rig, so composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   combo=<n>                hold a combo of n (a longer exposure: the outer corona, the stars,
 *                            earthshine)
 *   level=<n>                level n's light (the light also turns with the clock alone: one
 *                            step every 100 s of `t`, resting 15 s, so t=14 is still on the
 *                            level's own)
 *   locks=<n>                before anything else, play n locks (the prominences they raise)
 *   clears=<n>               ...and n single-line clears among them (eruptions)
 *   event=lock|drop|clear|quad|spin|twist|perfect|crown|levelUp|b2b|cascade|gameOver|return   fire a gameplay
 *                            event (clear takes lines=1..3: 2 sends shadow bands, 3 a wave
 *                            through the corona; b2b a halo CME; gameOver is third contact;
 *                            return a run's end and the next run 3.5 s later)...
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>)
 *   weather=banks|towers|clear|deck|storm   hold one weather (else the clock turns them)
 *   comet=<s>                show the first comet <s> seconds into its life (it stands 80 s)
 *   demo=1                   live only: play a looping gameplay script
 *   parts=sky,motes          draw only these parts (SOLAR_ECLIPSE_PARTS)
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   flamingo=<s>             a flight of flamingos <s> seconds into its crossing at the frame's
 *                            `t` (every other flight held back; flamingoFlight=<k> picks which
 *                            flight: its line, lane and way, default 0)
 *   icon=1                   the theme-icon framing: the lens turned to the sun
 *                            (iconFov=13, iconYaw and iconPitch in radians, both 0, adjust it;
 *                            iconHorizon=1 turns it level at the horizon under the sun, so the
 *                            sun and its reflection stand one above the other)
 *                            (compose for a small circle: capture a square frame)
 */
import * as THREE from 'three/webgpu';
import { SolarEclipseWorld } from '../../themes/solar-eclipse/solar-eclipse-world.js';
import { SolarEclipsePost, POST_LOOK } from '../../themes/solar-eclipse/solar-eclipse-post.js';
import { readLayoutRects } from '../../themes/solar-eclipse/solar-eclipse-composition.js';
import { SOLAR_ECLIPSE_TETROMINOS } from '../../themes/solar-eclipse/solar-eclipse-tetrominos.js';

export const meta = {
    id: 'solar-eclipse',
    title: 'Solar Eclipse (full world)',
    description: 'Totality over the salt mirror: locks raise prominences on the black sun, clears ring the water.',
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
    if (window.innerWidth <= window.innerHeight) {
        Object.assign(card.style, {
            top: '7.6%', height: '81.4%', width: '80%', transform: 'translateX(-50%)',
        });
        Object.assign(board.style, { height: '91%', width: '100%', bottom: 0 });
    }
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
        if (window.innerWidth <= window.innerHeight) {
            Object.assign(hud.style, {
                top: '90.4%', left: '10%', height: '7%', width: '80%',
            });
        }
        root.append(hud);
    }
    document.body.appendChild(root);
    return root;
}

/** The game's piece colours (solar-eclipse-tetrominos.js). */
const PIECE_COLORS = Object.values(SOLAR_ECLIPSE_TETROMINOS.colors).slice(0, 7);

/** A looping script of locks and clears for the live demo (seconds into the loop). */
const DEMO_LOOP = 34;
const DEMO_SCRIPT = [
    [1.0, 'lock', { rows: [19], u: 0.2 }], [2.1, 'lock', { rows: [19, 18], u: 0.75 }],
    [3.2, 'lock', { rows: [18, 17], u: 0.4, hardDrop: true }], [4.3, 'lock', { rows: [17], u: 0.85 }],
    [5.4, 'lock', { rows: [19], u: 0.55 }],
    [5.4, 'clear', { rows: [19], lines: 1, combo: 1 }], [6.6, 'lock', { rows: [19, 18], u: 0.3 }],
    [6.6, 'clear', { rows: [19], lines: 1, combo: 2 }], [7.8, 'lock', { rows: [19, 18, 17], u: 0.8, hardDrop: true }],
    [7.8, 'clear', { rows: [19, 18], lines: 2, combo: 3 }], [9.0, 'lock', { rows: [19], u: 0.1 }],
    [9.0, 'clear', { rows: [19], lines: 1, combo: 4 }], [10.2, 'lock', { rows: [19, 18], u: 0.6 }],
    [10.2, 'clear', { rows: [19, 18, 17], lines: 3, combo: 5 }], [11.6, 'lock', { rows: [19], u: 0.5 }],
    [12.6, 'lock', { rows: [19, 18], u: 0.15 }], [13.6, 'lock', { rows: [18, 17], u: 0.85 }],
    [14.6, 'lock', { rows: [17, 16], u: 0.35 }], [15.6, 'lock', { rows: [16, 15], u: 0.6, hardDrop: true }],
    [16.6, 'lock', { rows: [15, 14], u: 0.9 }], [17.6, 'lock', { rows: [14, 13], u: 0.05 }],
    [18.6, 'lock', { rows: [19, 18, 17, 16], u: 0.95, hardDrop: true }],
    [18.6, 'clear', { rows: [19, 18, 17, 16], lines: 4, combo: 1 }],
    [26.0, 'lock', { rows: [19], u: 0.45 }], [27.0, 'lock', { rows: [19, 18], u: 0.7 }],
    [28.0, 'lock', { rows: [18], u: 0.25, hardDrop: true }],
    [28.0, 'clear', {
        rows: [19, 18], lines: 2, twist: true, combo: 1,
    }],
    [30.0, 'lock', { rows: [19], u: 0.5 }],
];

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    const world = new SolarEclipseWorld({ scene, quality, capture: true }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reduce') === '1');
    if (params.get('weather')) world.pinWeather(params.get('weather'));
    if (params.has('comet')) world.cometPin = num(params, 'comet', 30);
    if (params.has('flamingo')) {
        world.flamingos?.pin(num(params, 'flamingoFlight', 0), num(params, 't', 0) - num(params, 'flamingo', 0));
    }
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new SolarEclipsePost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    let overlay = null;

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const size = new THREE.Vector2(1, 1);
    const syncViewport = () => {
        // Recreate the mock on resize so a rotation uses the portrait queue
        // and bottom strip, then restores the landscape ledger.
        if (params.get('board') === '1') {
            overlay?.remove();
            overlay = mountBoardOverlay(params.get('statsHud') !== '0');
        }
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

    const sim = (time, delta, draw = true) => ({
        time, delta, pointerX: pointer.x, pointerY: pointer.y, draw,
    });
    const pushPost = (time) => {
        post?.update({ ...world.getPostState(), time });
    };
    const aimIcon = () => {
        // The icon lens, turned to the sun.
        const sun = world.u.sunDir.value;
        camera.fov = num(params, 'iconFov', 13);
        camera.updateProjectionMatrix();
        camera.up.set(0, 1, 0);
        // iconHorizon=1: level, at the horizon under the sun, so the sun and its reflection
        // stand one above the other.
        const lift = params.get('iconHorizon') === '1' ? 0 : sun.y;
        camera.lookAt(camera.position.x + sun.x, camera.position.y + lift, camera.position.z + sun.z);
        camera.rotateY(num(params, 'iconYaw', 0));
        camera.rotateX(num(params, 'iconPitch', 0));
        world.adoptCamera(camera);
        world.updatePixelAngle();
    };
    const frame = (time, delta, draw = true) => {
        world.updateCamera(camera, sim(time, delta, draw));
        if (iconPose) aimIcon();
        world.update(sim(time, delta, draw), camera);
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        // A replay: the choreography runs.
        for (let i = 1; i <= steps; i++) frame(from + i * h, h, false);
    };

    const eventName = params.get('event');
    const eventAge = num(params, 'eventAge', 0.4);
    const holdCombo = Math.max(0, Math.round(num(params, 'combo', 0)));
    const level = Math.max(1, Math.round(num(params, 'level', 1)));
    const warmLocks = Math.max(0, Math.round(num(params, 'locks', 0)));
    const warmClears = Math.max(0, Math.round(num(params, 'clears', 0)));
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
        else if (eventName === 'spin') world.onSpin();
        else if (eventName === 'cascade') world.onClear({ rows: bottom(lines), lines, cascade: 3 });
        else if (eventName === 'crown') {
            world.onClear({
                rows: [], lines: 1, perfect: true, crown: true,
            });
        } else if (eventName === 'twist') world.onClear({ rows: bottom(2), lines: 2, twist: true });
        else if (eventName === 'perfect') world.onClear({ rows: bottom(4), lines: 4, perfect: true });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
        else if (eventName === 'b2b') world.onClear({ rows: bottom(lines), lines, b2b: true });
        else if (eventName === 'gameOver') world.onGameOver();
        else if (eventName === 'return') {
            // A run ends, and the next starts 3.5 s later: the shadow sweeps back in.
            world.onGameOver();
            world.schedule(world.time + 3.5, () => world.onSessionStart());
        }
    };

    let lastSeek = null;
    const seekTo = (asked) => {
        const lead = (eventName ? eventAge : 0) + 6 + warmLocks * 0.5 + (warmLocks ? 2.5 : 0);
        // A frame earlier than its own lead-in is shown at the lead-in's end instead (the events
        // would otherwise fire after the frame they were asked for).
        const time = Math.max(asked, lead);
        lastSeek = asked;
        const start = Math.max(0, time - lead);
        world.seek(start);
        if (level > 1) world.levelUp(level, { silent: true });
        if (holdCombo > 0) world.onCombo(holdCombo);
        frame(start, 0, false);
        // Locks played before the event: the prominences they have raised.
        let cursor = start;
        for (let i = 0; i < warmLocks; i++) {
            const at = start + 0.5 + i * 0.5;
            stepTo(cursor, at, 0.1);
            cursor = at;
            world.onLock({
                rows: [19 - (i % 9), 18 - (i % 9)],
                u: ((i * 0.37) % 1) * 0.9 + 0.05,
                color: PIECE_COLORS[i % PIECE_COLORS.length],
                hardDrop: i % 4 === 3,
            });
            // A clear now and then among them: eruptions.
            if (warmClears > 0 && (i + 1) % Math.max(1, Math.floor(warmLocks / warmClears)) === 0
                && Math.floor((i + 1) / Math.max(1, Math.floor(warmLocks / warmClears))) <= warmClears) {
                world.onClear({ rows: [19], lines: 1 });
            }
        }
        const eventTime = eventName ? time - eventAge : time;
        if (eventTime > cursor) stepTo(cursor, eventTime, 0.05);
        if (eventName) {
            fireEvent();
            stepTo(eventTime, time, 1 / 120);
        }
        frame(time, 0);
        pushPost(time);
    };

    const demo = params.get('demo') === '1';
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
        if (local > 11.6 && local < 18.6 && world.combo > 0) world.onCombo(0);
        if (local > 20 && local < 28 && world.combo > 0) world.onCombo(0);
        if (local > 30 && world.combo > 0) world.onCombo(0);
    };

    return {
        cameraRadius: 1,
        camera(time, cam) {
            world.updateCamera(cam, sim(time, 0));
        },
        update(time, dt) {
            if (demo) runDemo(time);
            frame(time, dt);
            pushPost(time);
        },
        seek(time) {
            demoLoop = -1;
            seekTo(time);
        },
        render() {
            if (post) post.render();
            else renderer.render(scene, camera);
        },
        resize() {
            syncViewport();
            // Under a frozen clock the sun has just been re-stood: replay onto the new layout.
            if (lastSeek !== null) seekTo(lastSeek);
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                calls: renderer.info?.render?.calls ?? null,
                triangles: renderer.info?.render?.triangles ?? null,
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
            camera.updateProjectionMatrix();
        },
    };
}
