/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Waves — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME WavesWorld and WavesPost the theme ships, with the theme's camera rig, so
 * composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   combo=<n>                hold a chain of n clears
 *   level=<n>                rest on level n (each level is one hour further round the wheel)
 *   hour=<place>             hold the light at a place on the wheel of hours, whatever the level
 *                            and the clock say: 0 golden hour, 1 sunset, 2 afterglow, 3 moonrise,
 *                            4 first light, 5 the day; 2.5 is half-way from afterglow to moonrise
 *   locks=<n>                before anything else, play n locks
 *   event=lock|drop|clear|quad|twist|spin|cascade|b2b|perfect|levelUp   fire a gameplay event...
 *         incoming|outgoing|counter|topout|respawn|round|goal|victory|end
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>)
 *   leap=<n>&leapAge=<s>     send n dolphins over the water and show them <s> seconds later
 *                            (hero=1: the first is thrown across the sun)
 *   sea=<place>              hold the sea at a place on the wheel of its states: 0 glass,
 *                            1 offshore wind, 2 heavy, 3 sparkling (1.5: half-way between two)
 *   life=0                   the sea sends no visits of its own (only what the board calls)
 *   visit=<name>&visitAge=<s>   send one of the sea's visits and show it <s> seconds later:
 *                            ridePod, troughPod, farPod, loneLeap, turtle, manta,
 *                            whaleBlow, whaleFluke, whaleBreach, birds (visitSeed=<n>: another one)
 *   look=x,y,z[,fov]         point the lens at a place in the world (metres), with a field of view
 *   eye=x,y,z                and stand it somewhere else
 *   demo=1                   live only: play a looping gameplay script
 *   parts=sky,water,...      draw only these parts (sky, water, life, mist, rain, whitewater,
 *                            landing, spray, foam)
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   msaa=<n>                 override the scene pass's samples (4 from High up, else 0)
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   sunAz=<deg>&sunEl=<deg>  move the sun (degrees left of the line, degrees above the horizon)
 *   icon=1                   a tighter lens on the eye of the barrel (capture a square frame);
 *                            iconFov, iconYaw, iconPitch adjust it
 */
import * as THREE from 'three/webgpu';
import { WavesWorld } from '../../themes/waves/waves-world.js';
import { WAVES_TETROMINOS } from '../../themes/waves/waves-tetrominos.js';
import { WavesPost, POST_LOOK } from '../../themes/waves/waves-post.js';
import { readLayoutRects } from '../../themes/waves/waves-composition.js';
import { sceneSamples } from '../../themes/shared/scene-antialias.js';

export const meta = {
    id: 'waves',
    title: 'Waves (full world)',
    description: 'The green room: inside the barrel of a breaking wave through the hours of a day; the board plays it.',
};

function num(params, key, fallback = 0) {
    const v = Number.parseFloat(params.get(key));
    return Number.isFinite(v) ? v : fallback;
}

// The solo well, queue and ledger stand in for the real Keystone layout during captures.
function mountBoardOverlay(withHud) {
    const root = document.createElement('div');
    root.id = 'waves-board-preview';
    const css = document.createElement('style');
    css.textContent = `
        #waves-board-preview { --well:min(30vw, 35vh); --queue:clamp(22px, 6vh, 52px);
            --gap:clamp(16px, 2.4vw, 40px); position:fixed; inset:0; z-index:5; pointer-events:none;
            font:600 12px/1.2 system-ui,sans-serif; color:#f0e9db; }
        #waves-board-preview .player-card { position:absolute; top:50%; left:50%; width:var(--well);
            height:calc(2 * var(--well) + var(--queue) + 8px); transform:translate(-50%,-50%); }
        #waves-board-preview .preview-queue { display:flex; align-items:center; justify-content:flex-end;
            height:var(--queue); gap:5px; }
        #waves-board-preview small { font-size:clamp(8px,0.9vh,11px); letter-spacing:0.15em; color:#c3dad4; }
        #waves-board-preview .preview-queue small { background:#0e262ceb; color:#f5e3c3;
            padding:0.44em 0.55em; border-radius:3px; }
        #waves-board-preview .preview-piece { display:grid; grid-template-columns:repeat(3, 1em);
            grid-template-rows:repeat(2, 1em); background:linear-gradient(150deg,#143942f7,#081924f7);
            padding:0.4em 0.7em; border-radius:4px;
            font-size:calc(var(--queue) * 0.32); border:1px solid #47746e; }
        #waves-board-preview #single-player-game-canvas { position:absolute; bottom:0; left:0; right:0;
            height:calc(2 * var(--well)); box-sizing:border-box; overflow:hidden; border:2px solid #85c8bd;
            border-top:0; border-radius:0 0 9px 9px; background:linear-gradient(#081c2cc9,#081924e8 26%,#071721ed);
            box-shadow:0 8px 25px #08252e38; }
        #waves-board-preview .cell { position:absolute; width:10%; height:5%; }
        #waves-board-preview .single-player-stats-bar { position:absolute; box-sizing:border-box;
            left:calc(50% + var(--well) / 2 + var(--gap)); top:calc(50% - var(--well) + var(--queue) / 2 + 4px);
            width:clamp(115px, 15vw, 235px); background:
                linear-gradient(90deg, #edb374, #ffe2af 26%, #6bd8cc 76%, transparent)
                    top center / calc(100% - 28px) 1px no-repeat,
                radial-gradient(ellipse 85% 44% at 108% 107%, #26787852 51%, #83e7cc45 52%, transparent 54%),
                radial-gradient(ellipse 110% 45% at 95% 110%, #3bada822 64%, transparent 65%),
                linear-gradient(148deg, #143c41f7, #09242df5 46%, #071b29f5);
            border:1px solid #86cdc181; border-radius:12px; }
        #waves-board-preview .stat { display:grid; gap:5px; padding:clamp(10px,1.2vw,20px);
            border-bottom:1px solid #b2d1c91c; }
        #waves-board-preview .stat:last-child { border-bottom:0; }
        #waves-board-preview .stat strong { color:#efd6ab; font-size:clamp(18px,2.1vw,33px); }
        @media(max-aspect-ratio:1/1) {
            #waves-board-preview { --well:min(82vw, (100dvh - 158px) / 2); --queue:32px; }
            #waves-board-preview .player-card { top:calc(50% - 21px); }
            #waves-board-preview .single-player-stats-bar { display:flex; left:50%; width:var(--well);
                top:calc(50% + var(--well) + var(--queue) / 2 - 12px); transform:translateX(-50%); }
            #waves-board-preview .stat { flex:1; padding:6px 9px; border:0; }
            #waves-board-preview .stat strong { font-size:16px; }
        }`;
    const card = document.createElement('div');
    card.className = 'player-card';
    card.dataset.player = 'solo';
    const queue = document.createElement('div');
    queue.className = 'preview-queue';
    const { colors } = WAVES_TETROMINOS;
    const previews = [['T', '111010'], ['S', '011110'], ['L', '001111']]
        .map(([key, pattern]) => `<span class="preview-piece">${[...pattern].map((cell) => (
            cell === '1' ? `<i style="background:${colors[key]}"></i>` : '<i></i>'
        )).join('')}</span>`).join('');
    queue.innerHTML = `<small>NEXT</small>${previews}`;
    const board = document.createElement('div');
    board.id = 'single-player-game-canvas';
    const rows = [
        ...Array(4).fill(''), '....TTT...', '.....T....', ...Array(10).fill(''),
        '...SSZZ...', 'J.SS..ZZ..', 'JJJ.OOL...', 'IIIIOOLLL.',
    ];
    board.innerHTML = rows.map((row, y) => [...row].map((key, x) => (
        colors[key] ? `<i class="cell" style="background:${colors[key]};left:${x * 10}%;top:${y * 5}%"></i>` : ''
    )).join('')).join('');
    card.append(queue, board);
    root.append(css, card);
    if (withHud) {
        const hud = document.createElement('div');
        hud.className = 'single-player-stats-bar';
        hud.innerHTML = [['SCORE', '2840'], ['LEVEL', '3'], ['LINES', '28']].map(([label, value]) => (
            `<div class="stat"><small>${label}</small><strong>${value}</strong></div>`
        )).join('');
        root.append(hud);
    }
    document.body.appendChild(root);
    return root;
}

/** The game's piece colours (waves-tetrominos.js). */
const PIECE_COLORS = ['O', 'I', 'T', 'L', 'Z', 'S', 'J'].map((piece) => WAVES_TETROMINOS.colors[piece]);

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
    [13.8, 'clear', { rows: [19], lines: 1, combo: 8 }], [15.0, 'lock', { rows: [17, 16], u: 0.35 }],
    [15.0, 'clear', { rows: [19, 18], lines: 2, combo: 9 }],
    [16.6, 'lock', { rows: [16, 15], u: 0.6, hardDrop: true }],
    [18.0, 'lock', { rows: [15, 14], u: 0.9 }], [19.4, 'lock', { rows: [14, 13], u: 0.05 }],
    [21.0, 'lock', { rows: [19, 18, 17, 16], u: 0.95, hardDrop: true }],
    [21.0, 'clear', { rows: [19, 18, 17, 16], lines: 4, combo: 1 }],
    [28.0, 'lock', { rows: [19], u: 0.45 }], [29.0, 'lock', { rows: [19, 18], u: 0.7 }],
    [30.0, 'lock', { rows: [18], u: 0.25, hardDrop: true }],
    [30.0, 'clear', {
        rows: [19, 18], lines: 2, twist: true, combo: 1,
    }],
    [32.0, 'lock', { rows: [19], u: 0.5 }],
];

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    const sun = params.has('sunAz') || params.has('sunEl')
        ? { azimuth: num(params, 'sunAz', 15), elevation: num(params, 'sunEl', 8.5) } : null;
    const world = new WavesWorld({
        scene,
        quality,
        capture: true,
        seed: Math.round(num(params, 'seed', 187)),
        sun,
        hour: params.has('hour') ? num(params, 'hour', 0) : null,
        ambient: params.get('life') !== '0',
        sea: params.has('sea') ? num(params, 'sea', 0) : null,
    }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reduce') === '1');
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new WavesPost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
        samples: params.has('msaa') ? Math.max(0, Math.round(num(params, 'msaa', 0))) : sceneSamples(quality),
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const triple = (key) => (params.has(key) ? params.get(key).split(',').map(Number) : null);
    const lookAt = triple('look');
    const eyeAt = triple('eye');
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
    /** The theme's camera, or the icon's tighter lens on the eye of the barrel. */
    const aim = (time, delta) => {
        world.updateCamera(camera, sim(time, delta));
        if (iconPose) {
            camera.fov = num(params, 'iconFov', 58);
            camera.rotateY(num(params, 'iconYaw', 0.3));
            camera.rotateX(num(params, 'iconPitch', 0.04));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (lookAt) {
            if (eyeAt) camera.position.set(eyeAt[0], eyeAt[1], eyeAt[2]);
            camera.up.set(0, 1, 0);
            camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
            if (Number.isFinite(lookAt[3])) camera.fov = lookAt[3];
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
            camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
        }
    };
    const frame = (time, delta) => {
        aim(time, delta);
        world.update(sim(time, delta), camera);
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
    const leapers = Math.max(0, Math.round(num(params, 'leap', 0)));
    const leapAge = num(params, 'leapAge', 2.6);
    const visitName = params.get('visit');
    const visitAge = num(params, 'visitAge', 4);
    const colorParam = params.get('color');
    const eventColor = colorParam ? `#${colorParam.replace('#', '')}` : PIECE_COLORS[4];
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
        else if (eventName === 'cascade') {
            world.onClear({ rows: bottom(lines), lines, cascade: num(params, 'depth', 3) });
        } else if (eventName === 'b2b') world.onClear({ rows: bottom(4), lines: 4, b2b: true });
        else if (eventName === 'spin') world.onSpin();
        else if (eventName === 'perfect') world.onClear({ rows: bottom(4), lines: 4, perfect: true });
        else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
        else if (eventName) world.onSeaCue(eventName, lines);
    };

    /** How long the world is played before a capture: the eased state settles. */
    const LEAD = 6;
    let sought = null;
    const seekTo = (time) => {
        // The playground seeks every frame while ?t= is pinned: replay once, then hold.
        if (sought === time) return;
        sought = time;
        const lead = Math.max(eventName ? eventAge : 0, leapers > 0 ? leapAge : 0, visitName ? visitAge : 0) + LEAD
            + warmLocks * 0.5
            + (holdCombo ? 6 : 0);
        const start = Math.max(0, time - lead);
        world.seek(start);
        if (level > 1) world.levelUp(level, { silent: true });
        frame(start, 0);
        let cursor = start;
        if (holdCombo > 0) {
            const settle = Math.min(1, lead * 0.2);
            stepTo(cursor, start + settle, 1 / 60);
            cursor = start + settle;
            world.onCombo(holdCombo);
        }
        const actions = [];
        // The warm-up locks are the last things before the event (or the frame), half a second
        // apart, so their strokes and rings are still in the water when the frame is taken.
        const warmEnd = (eventName ? time - eventAge : time) - 0.5;
        for (let i = 0; i < warmLocks; i++) {
            actions.push([warmEnd - (warmLocks - 1 - i) * 0.5, () => world.onLock({
                rows: [19 - (i % 9), 18 - (i % 9)],
                u: ((i * 0.37) % 1) * 0.9 + 0.05,
                color: PIECE_COLORS[i % PIECE_COLORS.length],
                hardDrop: i % 4 === 3,
            })]);
        }
        if (eventName) actions.push([time - eventAge, fireEvent]);
        if (leapers > 0) actions.push([time - leapAge, () => world.sendPod(leapers, params.get('hero') === '1')]);
        if (visitName) {
            actions.push([time - visitAge, () => world.sendVisit(visitName, Math.round(num(params, 'visitSeed', 1)))]);
        }
        actions.sort((a, b) => a[0] - b[0]);
        actions.forEach(([at, act]) => {
            if (at > cursor) {
                stepTo(cursor, at, 1 / 60);
                cursor = at;
            }
            act();
        });
        if (time > cursor) stepTo(cursor, time, 1 / 60);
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
        if (local > 16.6 && local < 21 && world.combo > 0) world.onCombo(0);
        if (local > 23 && local < 30 && world.combo > 0) world.onCombo(0);
        if (local > 32 && world.combo > 0) world.onCombo(0);
    };

    const counters = { drawCalls: null, triangles: null };
    const render = () => {
        const info = renderer.info?.render;
        const callsBefore = info?.drawCalls ?? 0;
        const trianglesBefore = info?.triangles ?? 0;
        if (post) post.render();
        else renderer.render(scene, camera);
        // Sample this complete picture before the next (possibly skipped) animation tick resets it.
        if (info) {
            counters.drawCalls = info.drawCalls - callsBefore;
            counters.triangles = info.triangles - trianglesBefore;
        }
    };
    return {
        cameraRadius: 1,
        camera(time) {
            aim(time, 0);
        },
        update(time, dt) {
            sought = null;
            if (demo) runDemo(time);
            frame(time, dt);
            pushPost(time);
        },
        seek(time) {
            seekTo(time);
        },
        render,
        async renderAsync() {
            // A capture shows the sea life: wait for the animals' bodies (but not for long), then
            // play the frame again with them in the water.
            await Promise.race([world.lifeReady, new Promise((resolve) => { setTimeout(resolve, 6000); })]);
            if (sought !== null) {
                const time = sought;
                sought = null;
                seekTo(time);
            }
            for (let i = 0; i < 3; i += 1) render();
        },
        resize() {
            syncViewport();
        },
        getRendererCounters() {
            return { ...counters };
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                calls: counters.drawCalls,
                triangles: counters.triangles,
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
            camera.up.set(0, 1, 0);
            camera.updateProjectionMatrix();
        },
    };
}
