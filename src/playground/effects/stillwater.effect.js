/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Stillwater — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME StillwaterWorld and StillwaterPost the theme ships, with the theme's camera
 * rig, so composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   combo=<n>                hold a combo of n (how far the spirit and the troll have come)
 *   level=<n>                rest on level n's hour of the night and hold it there (without it
 *                            the night also moves on by itself: an hour every 110 s of `t`)
 *   locks=<n>                before anything else, play n locks (wisps standing over the water)
 *   event=lock|drop|clear|quad|turn|twist|cascade|backToBack|perfect|levelUp|break|gameOver   fire a gameplay event...
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>, eventLevel=<n> for levelUp); `break` ends the held combo
 *   demo=1                   live only: play a looping gameplay script
 *   trollLook=stone|earth|forest   colour the troll one of TROLL_LOOKS (stillwater-troll.js)
 *   story=<script>           seekable: events at absolute times, replayed from 0 for every frame,
 *                            so a strip of frames shows one continuous story. Comma-separated
 *                            kind@time[:arg]: c combo n, l lock at u, d hard drop at u, x clear n
 *                            lines, q four lines, v level up, g game over (e.g. c@6:1,x@6:1,q@14)
 *   air=still|mist|clear|rain|breeze   hold the night's weather on one air (without it the
 *                            weather turns by its own clock: stillwater-night.js)
 *   visitors=0               nobody comes by the clock (only who `visitor=` asks for)
 *   visitor=<kind>@<t>,...   one of the night's visitors at that time: fish, star, shower, owl,
 *                            flock, elk
 *   kin=<0..1>               how near the two have grown (which of their scenes may come)
 *   reach=<hers>,<his>,<braid>   hold how far each one's light lies out on the water (0..1.5)
 *   pulse=<s|t>@<time>,...   one of them (s the spirit, t the troll) sends a pulse of light over
 *                            the water at that time
 *   scene=<name@t,...>       begin one of their scenes (stillwater-life.js SCENES) at time t,
 *                            whatever they are doing (e.g. scene=skip@4 or scene=greet@3,gift@20)
 *   parts=sky,water,crowns,veil,...   draw only these parts (STILLWATER_PARTS)
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   brush=0|1                override the tier's painterly pass
 *   msaa=<n>                 override the scene pass's samples (the water's mirror follows it)
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   icon=1                   the theme-icon framing: a longer lens (compose for a small circle:
 *                            capture a square frame); iconFov, iconX, iconY, iconZ, iconYaw,
 *                            iconPitch adjust it
 *   cam=x,y,z&camAt=x,y,z    a camera of your own, anywhere on the stage, looking at camAt
 *                            (camFov its lens; e.g. beside the troll's path into the wood, with
 *                            parts= leaving the trunks out, to see his walk side on)
 */
import * as THREE from 'three/webgpu';
import { StillwaterWorld } from '../../themes/stillwater/stillwater-world.js';
import { StillwaterPost, POST_LOOK } from '../../themes/stillwater/stillwater-post.js';
import { readLayoutRects } from '../../themes/stillwater/stillwater-composition.js';
import { STILLWATER_TETROMINOS } from '../../themes/stillwater/stillwater-tetrominos.js';

export const meta = {
    id: 'stillwater',
    title: 'Stillwater (full world)',
    description: 'A forest tarn at night after John Bauer: a spirit, a troll with a lantern, and water the board writes on.',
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
const PIECE_COLORS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'].map((k) => STILLWATER_TETROMINOS.colors[k]);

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
    if (params.has('brush')) look.brush = params.get('brush') === '1' ? (look.brush || 2) : 0;
    if (params.has('msaa')) look.msaa = Math.max(0, Math.round(num(params, 'msaa')));
    const noPost = params.get('noPost') === '1';
    // The water's mirror takes the scene pass's samples, as in the theme.
    const world = new StillwaterWorld({
        scene, quality, capture: true, renderer, samples: noPost ? 0 : look.msaa,
    }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reduce') === '1');
    if (params.has('kin')) world.setKin(num(params, 'kin', 0.1));
    /** Scenes of theirs asked for at set times (`scene=`): cued again after every seek. */
    const sceneCues = (params.get('scene') || '').split(',').map((token) => {
        const m = /^([a-z]+)@([\d.]+)$/.exec(token.trim());
        return m ? { name: m[1], at: Number(m[2]) } : null;
    }).filter(Boolean);
    const cueScenes = () => sceneCues.forEach((c) => world.cueScene(c.name, c.at));
    if (params.has('reach')) world.setReachHold(params.get('reach').split(','));
    if (params.has('air')) world.setAirHold(params.get('air'));
    if (params.get('visitors') === '0') world.setVisitors(false);
    /** Visitors asked for at set times (`visitor=`): cued again after every seek. */
    const visitorCues = (params.get('visitor') || '').split(',').map((token) => {
        const m = /^([a-z]+)@([\d.]+)$/.exec(token.trim());
        return m ? { kind: m[1], at: Number(m[2]) } : null;
    }).filter(Boolean);
    const cueVisitors = () => visitorCues.forEach((c, i) => world.visitor(c.kind, c.at, (0.37 + i * 0.21) % 1));
    /** Pulses of light asked for at set times (`pulse=`): sent again after every seek. */
    const pulseCues = (params.get('pulse') || '').split(',').map((token) => {
        const m = /^([st])@([\d.]+)$/.exec(token.trim());
        return m ? { who: m[1] === 't' ? 'troll' : 'spirit', at: Number(m[2]) } : null;
    }).filter(Boolean);
    const cuePulses = () => pulseCues.forEach((c) => world.sendPulse(c.who, c.at, 1));
    if (params.has('trollLook')) world.troll?.setLook(params.get('trollLook'));
    // A capture that names its level wants that hour, not that hour plus however long `t` is.
    if (params.has('level')) world.setHourDrift(false);
    const partsParam = params.get('parts');
    const applyParts = () => {
        if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));
    };
    applyParts();
    /** 'loading' until the troll's model is in (captures wait for it, and for a few frames after). */
    let assets = 'loading';
    let settledFrames = 0;
    world.prepare().then(() => {
        assets = 'ready';
        applyParts();
    }, () => {
        assets = 'failed';
    });

    const post = noPost ? null : new StillwaterPost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const vec = (text) => {
        const v = (text || '').split(',').map(Number);
        return v.length === 3 && v.every(Number.isFinite) ? new THREE.Vector3(v[0], v[1], v[2]) : null;
    };
    const ownCam = vec(params.get('cam'));
    const ownCamAt = vec(params.get('camAt'));
    const size = new THREE.Vector2(1, 1);
    const syncViewport = () => {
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
        if (iconPose) {
            camera.fov = num(params, 'iconFov', 30);
            camera.position.x += num(params, 'iconX', 0);
            camera.position.y += num(params, 'iconY', 0);
            camera.position.z += num(params, 'iconZ', 0);
            camera.rotateY(num(params, 'iconYaw', 0));
            camera.rotateX(num(params, 'iconPitch', 0));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (ownCam && ownCamAt) {
            camera.fov = num(params, 'camFov', 30);
            camera.position.copy(ownCam);
            camera.up.set(0, 1, 0);
            camera.lookAt(ownCamAt);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        for (let i = 1; i <= steps; i++) frame(from + i * h, h);
    };

    const eventName = params.get('event');
    const eventAge = num(params, 'eventAge', 0.6);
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
        else if (eventName === 'turn') world.onClear({ lines: 0, twist: true });
        else if (eventName === 'cascade') world.onClear({ rows: bottom(lines), lines, cascade: 3 });
        else if (eventName === 'backToBack') {
            world.onClear({
                rows: bottom(2), lines: 2, twist: true, b2b: true,
            });
        } else if (eventName === 'gameOver') world.onGameOver();
        else if (eventName === 'twist') world.onClear({ rows: bottom(2), lines: 2, twist: true });
        else if (eventName === 'perfect') world.onClear({ rows: bottom(4), lines: 4 });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
        else if (eventName === 'break') world.onCombo(0);
    };

    /** An absolute-time event script (`story=`): [{ at, kind, arg }] in time order. */
    const storyScript = (params.get('story') || '').split(',').map((token) => {
        const m = /^([a-z])@([\d.]+)(?::([\d.]+))?$/.exec(token.trim());
        return m ? { kind: m[1], at: Number(m[2]), arg: m[3] === undefined ? null : Number(m[3]) } : null;
    }).filter(Boolean).sort((a, b) => a.at - b.at);
    const fireScripted = (e, n) => {
        const u = e.arg ?? 0.3;
        if (e.kind === 'c') world.onCombo(e.arg ?? 1);
        else if (e.kind === 'l' || e.kind === 'd') {
            world.onLock({
                rows: [19 - (n % 6), 18 - (n % 6)], u, hardDrop: e.kind === 'd', color: PIECE_COLORS[n % PIECE_COLORS.length],
            });
        } else if (e.kind === 'x') {
            const lines = e.arg ?? 1;
            world.onClear({ rows: Array.from({ length: lines }, (_, i) => 19 - i), lines });
        } else if (e.kind === 'q') world.onClear({ rows: [19, 18, 17, 16], lines: 4 });
        else if (e.kind === 'v') world.levelUp(world.level + 1);
        else if (e.kind === 'g') world.onGameOver();
    };
    const seekStory = (time) => {
        world.seek(0);
        cueScenes();
        cuePulses();
        cueVisitors();
        if (level > 1) world.levelUp(level, { silent: true });
        frame(0, 0);
        let cursor = 0;
        storyScript.forEach((e, n) => {
            if (e.at > time) return;
            stepTo(cursor, e.at, 1 / 30);
            cursor = e.at;
            fireScripted(e, n);
        });
        stepTo(cursor, time, 1 / 30);
        frame(time, 0);
        pushPost(time);
    };

    const seekTo = (time) => {
        if (storyScript.length || sceneCues.length) {
            seekStory(time);
            return;
        }
        const lead = (eventName ? eventAge : 0) + 9 + warmLocks * 0.5;
        const start = Math.max(0, time - lead);
        world.seek(start);
        cueScenes();
        cuePulses();
        cueVisitors();
        if (level > 1) world.levelUp(level, { silent: true });
        frame(start, 0);
        // Locks played before the event: the wisps they leave standing over the water.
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
        // The chain is built one clear at a time, so the two figures arrive the way they do in play.
        const eventTime = eventName ? time - eventAge : time;
        if (holdCombo > 0) {
            const span = Math.min(6, Math.max(0.4, eventTime - cursor - 2.5));
            for (let n = 1; n <= holdCombo; n++) {
                const at = cursor + span / holdCombo;
                stepTo(cursor, at, 0.05);
                cursor = at;
                world.onCombo(n);
            }
        }
        if (eventTime > cursor) stepTo(cursor, eventTime, 0.05);
        if (eventName) {
            fireEvent();
            // (A perfect clear settles on its four lines a moment after them, as in the game.)
            const crownAt = eventTime + 0.36;
            if (eventName === 'perfect' && time > crownAt) {
                stepTo(eventTime, crownAt, 1 / 120);
                world.onClear({ crown: true });
                stepTo(crownAt, time, 1 / 120);
            } else stepTo(eventTime, time, 1 / 120);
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
            if (demo) runDemo(time);
            frame(time, dt);
            pushPost(time);
        },
        seek(time) {
            seekTo(time);
        },
        render() {
            if (post) post.render();
            else renderer.render(scene, camera);
            if (assets !== 'loading') settledFrames += 1;
        },
        resize() {
            syncViewport();
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                assets,
                settledFrames,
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
