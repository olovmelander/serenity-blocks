/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Halcyon Apex — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME HalcyonApexWorld and HalcyonApexPost the theme ships, with the theme's camera
 * rig, so composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   combo=<n>                hold a combo of n (how far the sanctuary has lifted)
 *   level=<n>                level n's step on top of the clock's hour
 *   locks=<n>                before anything else, play n locks (the great crystals holding
 *                            their light)
 *   event=lock|drop|clear|quad|spin|twist|perfect|levelUp   fire a gameplay event...
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>)
 *   sequence=<id>            replay a Serenity Mode script, e.g. cascade-10, rush, fever,
 *                            b2b or perfect-clear. eventAge is measured from the first lock.
 *   demo=1                   live only: play a looping gameplay script
 *   visitor=<sortie>         fly a sortie (far: lane, convoy, ark, flotilla; mid: flyby, braid,
 *                            scissors, orbit, chase, glide, haul, string; hero: skim, loop, ray,
 *                            spire, hang, rite, tack, switchback,
 *                            trio, dock, saucer, halcyon, orbs, capsule; the board's: salute, crown):
 *                            with t=, show it visitorAge=<s> into its flight; live, fly it again and
 *                            again. visitorSeed=<n> draws its numbers (side, height, formation...)
 *   traffic=0                no scheduled traffic (only what visitor= and the board call)
 *   zoom=<az>,<el>,<fov>     turn the capture camera <az> degrees right and <el> up of its rest
 *                            aim, with a lens of <fov> degrees (a close look at a hull);
 *                            zoom=ship,<fov> follows the called sortie's leader
 *   parts=sky,crystals,...   draw only these parts
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   msaa=<n>                 override the scene pass's samples
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   icon=1                   the theme-icon framing: a longer lens turned to the pyramid and the
 *                            Apex (compose for a small circle: capture a square frame)
 */
import * as THREE from 'three/webgpu';
import { HalcyonApexWorld } from '../../themes/halcyon-apex/halcyon-apex-world.js';
import { HalcyonApexPost, POST_LOOK } from '../../themes/halcyon-apex/halcyon-apex-post.js';
import { readLayoutRects } from '../../themes/halcyon-apex/halcyon-apex-composition.js';
import { makeSortie } from '../../themes/halcyon-apex/halcyon-apex-flight.js';
import { HalcyonApexDirector } from '../../themes/halcyon-apex/halcyon-apex-director.js';
import { HALCYON_APEX_TETROMINOS } from '../../themes/halcyon-apex/halcyon-apex-tetrominos.js';
import { buildEffect, createEffectContext } from '../../ui/serenity-mode/serenity-effects.js';

export const meta = {
    id: 'halcyon-apex',
    title: 'Halcyon Apex (full world)',
    description: 'Dawn over a clear lagoon: a causeway to the terraced pyramid and its Apex crystal, the sun behind the Halcyon; the board plays the sanctuary.',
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

/** The game's piece colours (halcyon-apex-tetrominos.js). */
const PIECE_COLORS = [...'IOTSZJL'].map((key) => HALCYON_APEX_TETROMINOS.colors[key]);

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
    const world = new HalcyonApexWorld({
        scene, quality, capture: true, renderer,
    }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reduce') === '1');
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    if (params.has('msaa')) look.msaa = Math.max(0, Math.round(num(params, 'msaa')));
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new HalcyonApexPost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;

    if (params.get('traffic') === '0') world.setTraffic(false);
    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const zoomParam = params.get('zoom') || '';
    const zoomShip = zoomParam.startsWith('ship');
    const zoom = zoomParam ? zoomParam.split(',').map((s) => Number.parseFloat(s)) : null;
    const size = new THREE.Vector2(1, 1);
    let lastSeek = null;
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
    const captureLens = () => {
        if (iconPose) {
            camera.fov = num(params, 'iconFov', 40);
            camera.position.x += num(params, 'iconX', 0);
            camera.position.z += num(params, 'iconZ', 0);
            camera.rotateY(num(params, 'iconYaw', 0.11));
            camera.rotateX(num(params, 'iconPitch', 0.36));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (zoomShip) {
            // zoom=ship,<fov>: follow the called sortie's leader.
            const at = world.getState().visitor?.at;
            camera.fov = Number.isFinite(zoom[1]) ? zoom[1] : 12;
            if (at) camera.lookAt(at[0], at[1], at[2]);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        } else if (zoom) {
            camera.fov = Number.isFinite(zoom[2]) ? zoom[2] : 20;
            camera.rotateY(-(zoom[0] || 0) * (Math.PI / 180));
            camera.rotateX(((zoom[1] || 0) - 5) * (Math.PI / 180));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
    };
    const frame = (time, delta) => {
        world.updateCamera(camera, sim(time, delta));
        world.update(sim(time, delta), camera);
        captureLens();
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        for (let i = 1; i <= steps; i++) frame(from + i * h, h);
    };

    const eventName = params.get('event');
    const script = buildEffect(params.get('sequence'), createEffectContext({
        colorFor: (key) => HALCYON_APEX_TETROMINOS.colors[key],
    }));
    // Replay the real payloads through the same frame folds, without emitting on the game's bus.
    const director = script && new HalcyonApexDirector({
        sink: {
            lock: (c) => world.onLock(c),
            clear: (c) => world.onClear(c),
            combo: (n) => world.onCombo(n),
            spin: (c) => world.onSpin(c),
            crown: () => world.onCrown(),
            levelUp: (n) => world.levelUp(n),
        },
    });
    const eventAge = num(params, 'eventAge', 0.4);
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
        else if (eventName === 'spin') world.onSpin();
        else if (eventName === 'perfect') world.onClear({ rows: bottom(4), lines: 4, perfect: true });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
    };

    const visitorName = params.get('visitor');
    const visitorSeed = Math.max(1, Math.round(num(params, 'visitorSeed', 1)));
    const visitorRoute = visitorName ? makeSortie(visitorName, visitorSeed) : null;
    const visitorAge = num(params, 'visitorAge', 4);
    let visitorNext = 1;

    const seekTo = (time) => {
        const lead = (eventName || script ? eventAge : 0) + 9 + warmLocks * 0.5;
        const start = Math.max(0, time - lead);
        world.seek(start);
        if (visitorRoute) world.callVisitor(visitorName, time - visitorAge, visitorSeed);
        if (level > 1) world.levelUp(level, { silent: true });
        if (holdCombo > 0) world.onCombo(holdCombo);
        frame(start, 0);
        // Locks played before the event: the great crystals holding their light.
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
        }
        const eventTime = eventName || script ? Math.max(cursor, time - eventAge) : time;
        if (eventTime > cursor) stepTo(cursor, eventTime, 0.1);
        if (script) {
            director.reset();
            cursor = eventTime;
            for (let i = 0; i < script.length;) {
                const ms = script[i].at;
                const at = eventTime + ms / 1000;
                if (at > time) break;
                if (at > cursor) stepTo(cursor, at, 1 / 60);
                do {
                    const { type, payload } = script[i++];
                    const handler = type === 'b2b' ? 'onB2B' : `on${type[0].toUpperCase()}${type.slice(1)}`;
                    director[handler](payload);
                } while (script[i]?.at === ms);
                director.flush();
                cursor = at;
            }
            if (cursor < time) stepTo(cursor, time, 1 / 60);
        } else if (eventName) {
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
            lastSeek = null;
            if (demo) runDemo(time);
            if (visitorRoute && time >= visitorNext) {
                world.callVisitor(visitorName, time, visitorSeed);
                visitorNext = time + visitorRoute.duration + 2.5;
            }
            frame(time, dt);
            pushPost(time);
        },
        seek(time) {
            // The playground calls seek on every fixed tick. Avoid re-simulating an entire
            // chain per frame, but still reapply the capture lens after its camera callback.
            if (lastSeek === time) {
                captureLens();
                return;
            }
            seekTo(time);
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
