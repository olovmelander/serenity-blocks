/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Ocean — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME OceanWorld and OceanPost the theme ships, with the theme's camera rig, so
 * composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   combo=<n>                hold a combo of n (which of the large animals have been called)
 *   level=<n>                rest on level n's hour and hold it there (without it the light also
 *                            moves on by itself: an hour every 100 s of `t`)
 *   hour=<place>             hold the light at a place on the wheel of hours (0 = the high sun,
 *                            1 = the gold, ... 5 = first light; fractions are crossings)
 *   sea=<place>              hold the sea state at a place on its wheel (0 = the trade wind,
 *                            1 = glass, 2 = the long swell, 3 = a plankton bloom, 4 = a squall,
 *                            5 = crystal water; fractions are crossings). Without it the weather
 *                            turns by itself: a state every 73 s of `t`
 *   locks=<n>                before anything else, play n locks (colonies holding their colours)
 *   event=lock|drop|clear|quad|twist|perfect|levelUp|break   fire a gameplay event...
 *                            or replay a Serenity Mode script, e.g. event=tray-cascade-6
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>, eventLevel=<n> for levelUp); `break` ends the held combo
 *   eventAt=<s>              ...or fire it at this moment of `t` instead, so one page can be
 *                            seeked through the event (window.__PLAYGROUND__.seek(t))
 *   pass=turtle|manta|whale|whaleFar|pod   send for one of the large animals (pod: the dolphins
 *                            a three-line clear sends)...
 *   passAge=<s>              ...and show it <s> seconds into its pass
 *   visit=humpback|humpbackRise|blueWhale|whaleShark|manta|mantaLoop|eagleRays|turtle|turtleRise|
 *         hammerheads|dolphins|sunfish   one of the sea's own visits (ocean-visits.js ACTS)...
 *   visitK=<0..1>            ...this far through its crossing (default 0.5), or
 *   visitAge=<s>             ...this many seconds in; visitSide=1|-1 which side it comes from;
 *                            with visit= the sea sends nobody else unless visits=1
 *   visitSeed=<n>            which schedule of the sea's own visits (default 1)
 *   visits=0|1               the sea's own visits off or on
 *   follow=humpback|blueWhale|dolphin|whaleShark|hammerhead|manta|eagleRay|turtle|sunfish
 *                            model review: from the rest eye, turn to that kind's first live animal
 *                            (followIndex=<n> for another) and fit the lens to it (followFit=<x>
 *                            its length across the frame, default 1.5)
 *   demo=1                   live only: play a looping gameplay script
 *   parts=surface,seabed,... draw only these parts
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no shafts/bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   shafts=0|1               switch the march of the light shafts off or on
 *   msaa=<n>                 override the scene pass's samples
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   reduce=1                 reduced motion
 *   icon=1                   the theme-icon framing: a longer lens (compose for a small circle:
 *                            capture a square frame); iconFov, iconX, iconY, iconZ, iconYaw,
 *                            iconPitch adjust it
 */
import * as THREE from 'three/webgpu';
import { oceanReplay } from '../ocean-replay.js';
import { OceanWorld } from '../../themes/ocean/ocean-world.js';
import { OceanPost, POST_LOOK } from '../../themes/ocean/ocean-post.js';
import { readLayoutRects } from '../../themes/ocean/ocean-composition.js';
import { OCEAN_TETROMINOS } from '../../themes/ocean/ocean-tetrominos.js';

export const meta = {
    id: 'ocean',
    title: 'Ocean (full world)',
    description: 'A reef canyon at the edge of the blue: shafts of light, a silver school, and corals that hold the board\'s colours.',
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
const PIECE_COLORS = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'].map((k) => OCEAN_TETROMINOS.colors[k]);

/** A looping script of locks and clears for the live demo (seconds into the loop). */
const DEMO_LOOP = 40;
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
    [29.0, 'lock', { rows: [19], u: 0.45 }], [30.0, 'lock', { rows: [19, 18], u: 0.7 }],
    [31.0, 'lock', { rows: [18], u: 0.25, hardDrop: true }],
    [31.0, 'clear', {
        rows: [19, 18], lines: 2, twist: true, combo: 1,
    }],
    [33.0, 'lock', { rows: [19], u: 0.5 }],
];

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    const visitSeed = Math.max(1, Math.round(num(params, 'visitSeed', 1)));
    const world = new OceanWorld({
        scene, quality, capture: true, renderer, visitSeed,
    }).build();
    world.bindCamera(camera);
    const visitName = params.get('visit');
    if (visitName || params.has('visits')) world.setVisits(params.get('visits') === '1');
    world.setReducedMotion(params.get('reduce') === '1');
    // A capture that names its level (or its place on the wheel) wants that hour, not that hour
    // plus however long `t` is.
    if (params.has('level') || params.has('hour')) world.setHourDrift(false);
    if (params.has('sea')) world.holdSea(num(params, 'sea', 0));
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    if (params.has('msaa')) look.msaa = Math.max(0, Math.round(num(params, 'msaa')));
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new OceanPost(renderer, scene, camera, {
        look,
        u: world.u,
        shafts: params.get('shafts') !== '0',
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const followKind = params.get('follow');
    const followIndex = Math.max(0, Math.round(num(params, 'followIndex', 0)));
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
        // Model review: from the rest eye, turn to the first live animal of a kind and fit the lens
        // to it (the water between is the game's own).
        const there = followKind && world.giants ? world.giants.where(followKind, followIndex) : null;
        if (there) {
            const dist = Math.hypot(there.x - camera.position.x, there.y - camera.position.y, there.z - camera.position.z);
            camera.lookAt(there.x, there.y, there.z);
            const span = there.metres * num(params, 'followFit', 1.5);
            camera.fov = Math.max(2, Math.min(60, (2 * Math.atan((span * 0.5) / camera.aspect / Math.max(dist, 0.1)) * 180) / Math.PI));
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (iconPose) {
            camera.fov = num(params, 'iconFov', 34);
            camera.position.x += num(params, 'iconX', 0);
            camera.position.y += num(params, 'iconY', 0);
            camera.position.z += num(params, 'iconZ', 0);
            camera.rotateY(num(params, 'iconYaw', 0));
            camera.rotateX(num(params, 'iconPitch', 0));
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
    const eventAt = params.has('eventAt') ? num(params, 'eventAt', 0) : null;
    const passName = params.get('pass');
    const passAge = num(params, 'passAge', 12);
    const holdCombo = Math.max(0, Math.round(num(params, 'combo', 0)));
    const level = Math.max(1, Math.round(num(params, 'level', 1)));
    const replay = eventName?.startsWith('tray-') ? oceanReplay(world, eventName.slice(5), level) : null;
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
    };

    const seekTo = (time) => {
        // An animal's pass, a held chain and warm-up locks all have to be played up to `time`.
        const eventTime = eventName ? (eventAt ?? time - eventAge) : time;
        const lead = Math.max((eventName ? Math.max(0, time - eventTime) : 0) + 9 + warmLocks * 0.5, passName ? passAge + 1 : 0);
        const start = Math.max(0, time - lead);
        // (A level-up played before this seek must not stand in the way of playing it again.)
        replay?.reset();
        world.level = 1;
        world.seek(start);
        if (visitName) {
            world.extraVisits.length = 0;
            const visit = world.addVisit(visitName, 0, visitSeed, num(params, 'visitSide', 1) < 0 ? -1 : 1);
            if (visit) {
                const age = params.has('visitAge') ? num(params, 'visitAge', 0) : num(params, 'visitK', 0.5) * visit.seconds;
                const span = visit.end - visit.start;
                visit.start = time - age;
                visit.end = visit.start + span;
            }
        }
        if (level > 1) world.levelUp(level, { silent: true });
        if (params.has('hour')) world.holdHour(num(params, 'hour', 0));
        frame(start, 0);
        let cursor = start;
        if (passName) {
            const at = Math.max(start, time - passAge);
            stepTo(cursor, at, 0.1);
            cursor = at;
            if (passName === 'whaleFar') world.call('whale', at, true);
            else world.call(passName, at);
        }
        // Locks played before the event: the colonies they leave holding their colours.
        for (let i = 0; i < warmLocks; i++) {
            const at = cursor + 0.5;
            stepTo(cursor, at, 0.1);
            cursor = at;
            world.onLock({
                rows: [19 - (i % 9), 18 - (i % 9)],
                u: ((i * 0.37) % 1) * 0.9 + 0.05,
                color: PIECE_COLORS[i % PIECE_COLORS.length],
                hardDrop: i % 4 === 3,
            });
        }
        // The chain is built one clear at a time, so the animals are called the way they are in play.
        if (holdCombo > 0) {
            const span = Math.min(6, Math.max(0.4, eventTime - cursor - 2.5));
            for (let n = 1; n <= holdCombo; n++) {
                const at = cursor + span / holdCombo;
                stepTo(cursor, at, 0.05);
                cursor = at;
                world.onCombo(n);
            }
        }
        const until = Math.min(eventTime, time);
        if (until > cursor) stepTo(cursor, until, 0.05);
        if (eventName && eventTime <= time) {
            let tick = Math.max(start, eventTime);
            if (replay) {
                replay.play(time - eventTime, (offset) => {
                    const next = eventTime + offset;
                    if (next > tick) stepTo(tick, next, 1 / 60);
                    tick = Math.max(tick, next);
                });
            } else fireEvent();
            if (time > tick) stepTo(tick, time, 1 / 60);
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
        if (local > 21 && local < 31 && world.combo > 0) world.onCombo(0);
        if (local > 33 && world.combo > 0) world.onCombo(0);
    };

    let frames = 0;
    let lastSeek = null;
    let lastCast = null;
    const draw = () => {
        world.paint(renderer);
        if (post) post.render();
        else renderer.render(scene, camera);
        frames += 1;
    };
    return {
        cameraRadius: 1,
        camera(time, cam) {
            if (lastSeek === time && lastCast === world.giants) return;
            world.updateCamera(cam, sim(time, 0));
        },
        update(time, dt) {
            lastSeek = null;
            if (demo) runDemo(time);
            replay?.play(time - (eventAt ?? 0));
            frame(time, dt);
            pushPost(time);
        },
        seek(time) {
            // A pinned capture gets a seek on every draw. Rebuild the timeline only
            // when the requested frame, viewport or asynchronously loaded cast changes.
            if (lastSeek === time && lastCast === world.giants) return;
            lastSeek = time;
            lastCast = world.giants;
            seekTo(time);
        },
        render() {
            draw();
        },
        async renderAsync() {
            // A capture shows the large animals: wait for their bodies (but not for long), then
            // play the frame again with them in the water.
            await Promise.race([world.creaturesReady, new Promise((resolve) => { setTimeout(resolve, 6000); })]);
            if (lastSeek !== null && lastCast !== world.giants) {
                lastCast = world.giants;
                seekTo(lastSeek);
            }
            for (let i = 0; i < 3; i++) draw();
        },
        resize() {
            lastSeek = null;
            syncViewport();
        },
        getDiagnostics() {
            return {
                backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2',
                settledFrames: frames,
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
