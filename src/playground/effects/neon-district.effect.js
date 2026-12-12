/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Neon District — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME NeonDistrictWorld and NeonDistrictPost the theme ships, with the theme's camera
 * rig, so composition and grade are judged exactly as they will look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content tier (default High)
 *   layout=<n>               build the district from layout seed n (the game uses the default)
 *   board=1                  overlay a mock gameplay board + HUD (the solo layout rules); events
 *                            aim at its rects and the post's calm zones read them
 *   statsHud=0               with board=1: board only, no HUD mock
 *   reducedMotion=1          preview reduced motion and steady lighting
 *   combo=<n>                hold a combo of n (the district's charge)
 *   level=<n>                level n's step on top of the clock's palette
 *   event=lock|drop|clear|quad|twist|spin|b2b|cascade|perfect|levelUp   fire a gameplay event...
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, row=<r>, u=<0..1>,
 *                            color=<hex>)
 *   eventAt=<s>              ...or fire it at that time on the clock, whatever t is: one page load
 *                            then shows it at any age (__PLAYGROUND__.seek(eventAt + age))
 *   dragon=<recipe>          choose a flight by recipe name or number
 *                            (neon-district-dragon.js: serpent, spire, ouroboros, skimmer, borer,
 *                            phoenix, leap, vanish, lantern, gyre, eight, comet, alley, waterfall,
 *                            vault, relay); dragonSeed=<n>
 *                            its seed, dragonScheme=<0..5> its colours, dragonSide=-1|1 its lane.
 *                            getDiagnostics().flights names the flights in the street
 *   dragonCam=<m>            an inspection camera that rides beside the dragon, <m> metres off
 *                            (dragonCamBack=<0..1> the part of the body it looks at, 0 = the head)
 *   weather=<state>          hold the night's weather on one state (neon-district-night.js:
 *                            rain, downpour, easing, clear, fog, mizzle) instead of letting the
 *                            clock turn it; getDiagnostics().weather names the one showing
 *   demo=1                   live only: play a looping gameplay script
 *   parts=sky,facades,...    draw only these parts
 *   falseColor=1             post debug view: band the pre-tone-map max channel
 *   noPost=1                 raw scene (no bloom/grade)
 *   bloom=0|1                override the tier's bloom
 *   msaa=<n>                 override the scene pass's samples
 *   glass=0|1|2              override the rain on the glass (layers; 0 = none)
 *   glassDebug=1             draw the glass alone (drops pale, mist and wiped trails violet);
 *                            pair with bloom=0
 *   px=-1..1&py=-1..1        hold a pointer-parallax offset
 *   icon=1                   the theme-icon framing: a long lens straight down the canyon, a
 *                            touch brighter (compose for a small circle: capture a square frame)
 *   cam=x,y,z,lx,ly,lz[,fov] an inspection camera: stand at (x, y, z), look at (lx, ly, lz)
 *   shop=<trade>             follow a generated shop of that trade (diner, laundry, mart, arcade,
 *                            boutique, bar, studio, office, calm) as the street scrolls, from across
 *                            the street: shopN=<k> the k-th open one, shopAngle=<deg> how far up the
 *                            street the camera stands (0 = straight on; the game sees 45-85),
 *                            shopDist=<m> its distance from the wall, shopFov=<deg>
 *   screen=<cell id prefix>  follow a street screen whose playlist holds that advert (an id from
 *                            neon-district-atlas.js, e.g. street-glance-pay), square on:
 *                            screenN=<k> the k-th such screen, screenDist=<m>, screenFov=<deg>.
 *                            getDiagnostics().screen says when in its cycle each advert shows
 *                            (pass one of those times as t= to see it)
 */
import * as THREE from 'three/webgpu';
import { NeonDistrictWorld } from '../../themes/neon-district/neon-district-world.js';
import { NeonDistrictPost, POST_LOOK } from '../../themes/neon-district/neon-district-post.js';
import { readLayoutRects } from '../../themes/neon-district/neon-district-composition.js';
import { SHOP_ARCHETYPES } from '../../themes/neon-district/neon-district-campaigns.js';
import { BILLBOARD_CELLS } from '../../themes/neon-district/neon-district-atlas.js';
import { STREET, wrapZ } from '../../themes/neon-district/neon-district-core.js';
import { DRAGON_RECIPE_NAMES, flightPoint, flightState } from '../../themes/neon-district/neon-district-dragon.js';
import { WEATHER, weatherTime } from '../../themes/neon-district/neon-district-night.js';

export const meta = {
    id: 'neon-district',
    title: 'Neon Quarter (full world)',
    description: 'A rain-soaked neon canyon that flows past the board: rooms behind every window, the city mirrored in the street.',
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

/** The game's piece colours (neon-district-tetrominos.js). */
const PIECE_COLORS = [0xff2ea6, 0x7a5cff, 0x20e0d0, 0xff6a1a, 0x3a86ff, 0xffd21a, 0xc04bff];

/** A looping script of locks and clears for the live demo (seconds into the loop). */
const DEMO_LOOP = 30;
const DEMO_SCRIPT = [
    [1.0, 'lock', { rows: [19], u: 0.2 }], [2.2, 'lock', { rows: [19, 18], u: 0.75 }],
    [3.3, 'lock', { rows: [18, 17], u: 0.4, hardDrop: true }], [4.4, 'lock', { rows: [19], u: 0.55 }],
    [4.4, 'clear', { rows: [19], lines: 1, combo: 1 }], [5.6, 'lock', { rows: [19, 18], u: 0.3 }],
    [5.6, 'clear', { rows: [19], lines: 1, combo: 2 }], [6.8, 'lock', { rows: [19, 18, 17], u: 0.8, hardDrop: true }],
    [6.8, 'clear', { rows: [19, 18], lines: 2, combo: 3 }], [8.0, 'lock', { rows: [19], u: 0.1 }],
    [8.0, 'clear', { rows: [19], lines: 1, combo: 4 }], [9.2, 'lock', { rows: [19, 18], u: 0.6 }],
    [9.2, 'clear', { rows: [19, 18, 17], lines: 3, combo: 5 }], [10.6, 'lock', { rows: [19], u: 0.5 }],
    [11.6, 'lock', { rows: [19, 18], u: 0.15 }], [12.6, 'lock', { rows: [18, 17], u: 0.85 }],
    [13.6, 'lock', { rows: [17, 16], u: 0.35 }], [14.6, 'lock', { rows: [16, 15], u: 0.6, hardDrop: true }],
    [15.6, 'lock', { rows: [19, 18, 17, 16], u: 0.95, hardDrop: true }],
    [15.6, 'clear', { rows: [19, 18, 17, 16], lines: 4, combo: 1 }],
    [23.0, 'lock', { rows: [19], u: 0.45 }], [24.0, 'lock', { rows: [19, 18], u: 0.7 }],
    [25.0, 'lock', { rows: [18], u: 0.25, hardDrop: true }],
    [25.0, 'clear', {
        rows: [19, 18], lines: 2, twist: true, combo: 1,
    }],
    [27.0, 'lock', { rows: [19], u: 0.5 }],
];

export function create({
    scene, camera, renderer, params,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, toneMapping: renderer.toneMapping,
    };
    const layoutSeed = params.has('layout') ? Math.round(num(params, 'layout')) : undefined;
    const world = new NeonDistrictWorld({
        scene, quality, capture: true, renderer, seed: layoutSeed,
    }).build();
    world.bindCamera(camera);
    world.setReducedMotion(params.get('reducedMotion') === '1');
    world.loadTextures();
    if (WEATHER.some((state) => state.name === params.get('weather'))) world.weatherHold = weatherTime(params.get('weather'));
    // A chosen flight for the dragon.
    if (params.has('dragon') || params.has('dragonSeed') || params.has('dragonScheme') || params.has('dragonSide')) {
        const named = DRAGON_RECIPE_NAMES.indexOf(params.get('dragon'));
        const recipe = named >= 0 ? named : Number.parseInt(params.get('dragon'), 10);
        world.dragonChoice = {
            recipe: Number.isFinite(recipe) ? recipe : undefined,
            seed: params.has('dragonSeed') ? Math.round(num(params, 'dragonSeed')) : undefined,
            scheme: params.has('dragonScheme') ? Math.round(num(params, 'dragonScheme')) : undefined,
            mirror: params.has('dragonSide') ? Math.sign(num(params, 'dragonSide')) || undefined : undefined,
        };
    }
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const look = { ...(POST_LOOK[quality] || POST_LOOK.High) };
    if (params.has('bloom')) look.bloom = params.get('bloom') === '1';
    if (params.has('msaa')) look.msaa = Math.max(0, Math.round(num(params, 'msaa')));
    if (params.get('glassDebug') === '1') look.glassDebug = true;
    if (params.has('glass')) look.glass = Math.max(0, Math.min(2, Math.round(num(params, 'glass'))));
    const noPost = params.get('noPost') === '1';
    const post = noPost ? null : new NeonDistrictPost(renderer, scene, camera, {
        look,
        falseColor: params.get('falseColor') === '1',
    });
    if (noPost) renderer.toneMapping = THREE.AgXToneMapping;
    const overlay = params.get('board') === '1' ? mountBoardOverlay(params.get('statsHud') !== '0') : null;

    const pointer = { x: num(params, 'px'), y: num(params, 'py') };
    const iconPose = params.get('icon') === '1';
    const dragonCam = num(params, 'dragonCam', 0);
    const camPose = (params.get('cam') || '').split(',').map(Number.parseFloat);
    const inspect = camPose.length >= 6 && camPose.slice(0, 6).every(Number.isFinite);
    // A shop to follow: the open generated shops of one trade, the k-th of them.
    const shopParam = params.get('shop');
    const shopTrade = shopParam ? SHOP_ARCHETYPES.indexOf(shopParam) : -1;
    const followed = shopTrade >= 0
        ? world.plan.shops.filter((s) => s.kind === 1 && s.archetype === shopTrade && s.shutter < 0.5)
        : [];
    const followShop = followed.length
        ? followed[Math.max(0, Math.round(num(params, 'shopN', 0))) % followed.length] : null;
    // A screen to look at: the k-th whose playlist holds an advert with that id prefix.
    const screenParam = params.get('screen');
    const screensWith = screenParam
        ? world.plan.screens.filter((s) => s.playlist.some((c) => BILLBOARD_CELLS[c].id.startsWith(screenParam)))
        : [];
    const followScreen = screensWith.length
        ? screensWith[Math.max(0, Math.round(num(params, 'screenN', 0))) % screensWith.length] : null;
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
        const state = world.getPostState();
        post?.update({ ...state, time, exposure: state.exposure * (iconPose ? 1.12 : 1) });
    };
    const frame = (time, delta) => {
        world.updateCamera(camera, sim(time, delta));
        world.update(sim(time, delta), camera);
        if (iconPose) {
            // Level with the horizon, so the wet road fills the lower half of the circle.
            camera.fov = 54;
            camera.rotateX(-0.15);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
        }
        if (followShop) {
            const z = wrapZ(followShop.z + world.scroll);
            const angle = (num(params, 'shopAngle', 0) * Math.PI) / 180;
            const dist = num(params, 'shopDist', 6.5);
            const wall = followShop.side * (STREET.halfStreet - 0.03);
            camera.position.set(wall - followShop.side * dist * Math.cos(angle), 1.55, z + dist * Math.sin(angle));
            camera.fov = num(params, 'shopFov', 40);
            camera.updateProjectionMatrix();
            camera.up.set(0, 1, 0);
            camera.lookAt(wall, 1.35, z);
            camera.updateMatrixWorld();
        }
        if (followScreen) {
            const z = wrapZ(followScreen.z + world.scroll);
            camera.fov = num(params, 'screenFov', 40);
            const fit = (followScreen.h * 0.5) / Math.tan((camera.fov * Math.PI) / 360);
            const dist = num(params, 'screenDist', fit * 1.35);
            camera.position.set(followScreen.x, followScreen.y, z + dist);
            camera.updateProjectionMatrix();
            camera.up.set(0, 1, 0);
            camera.lookAt(followScreen.x, followScreen.y, z);
            camera.updateMatrixWorld();
        }
        if (dragonCam > 0 && world.flights[0]) {
            // Beside the dragon, looking at a point of its body.
            const { plan, at } = world.flights[0];
            const state = flightState(plan, time - at);
            const aim = flightPoint(plan, state.head - plan.body * num(params, 'dragonCamBack', 0.12));
            camera.position.set(aim.x + dragonCam * 0.55, aim.y + dragonCam * 0.18, aim.z + dragonCam * 0.8);
            camera.fov = 50;
            camera.updateProjectionMatrix();
            camera.up.set(0, 1, 0);
            camera.lookAt(aim.x, aim.y, aim.z);
            camera.updateMatrixWorld();
        }
        if (inspect) {
            camera.position.set(camPose[0], camPose[1], camPose[2]);
            if (Number.isFinite(camPose[6])) {
                camera.fov = camPose[6];
                camera.updateProjectionMatrix();
            }
            camera.up.set(0, 1, 0);
            camera.lookAt(camPose[3], camPose[4], camPose[5]);
            camera.updateMatrixWorld();
        }
    };
    const stepTo = (from, to, dt) => {
        const steps = Math.max(1, Math.round((to - from) / dt));
        const h = (to - from) / steps;
        for (let i = 1; i <= steps; i++) frame(from + i * h, h);
    };

    const eventName = params.get('event');
    const eventAge = num(params, 'eventAge', 0.4);
    const holdCombo = Math.max(0, Math.round(num(params, 'combo', 0)));
    const level = Math.max(1, Math.round(num(params, 'level', 1)));
    const colorParam = params.get('color');
    const eventColor = colorParam ? Number.parseInt(colorParam.replace('#', ''), 16) : PIECE_COLORS[2];
    const fireEvent = () => {
        const row = Math.round(num(params, 'row', 19));
        const u = num(params, 'u', 0.3);
        const lines = Math.max(1, Math.min(4, Math.round(num(params, 'lines', 2))));
        const bottom = (n) => Array.from({ length: n }, (_, i) => 19 - i);
        const combo = Math.max(1, holdCombo);
        if (eventName === 'lock') world.onLock({ rows: [row, row - 1], u, color: eventColor });
        else if (eventName === 'drop') {
            world.onLock({
                rows: [row, row - 1], u, hardDrop: true, color: eventColor,
            });
        } else if (eventName === 'clear') world.onClear({ rows: bottom(lines), lines, combo });
        else if (eventName === 'quad') world.onClear({ rows: bottom(4), lines: 4, combo });
        else if (eventName === 'spin') world.onSpin();
        else if (eventName === 'b2b') {
            world.onClear({
                rows: bottom(lines), lines, combo, b2b: true,
            });
        } else if (eventName === 'cascade') {
            world.onClear({
                rows: bottom(lines), lines, combo, cascade: 3,
            });
        } else if (eventName === 'twist') {
            world.onClear({
                rows: bottom(2), lines: 2, twist: true, combo,
            });
        } else if (eventName === 'perfect') {
            world.onClear({
                rows: bottom(4), lines: 4, perfect: true, combo,
            });
        } else if (eventName === 'levelUp') world.levelUp(num(params, 'eventLevel', level + 1));
    };

    const eventAt = params.has('eventAt') ? num(params, 'eventAt', 0) : null;
    const seekTo = (time) => {
        // The event's moment: eventAge before the frame shown, or a fixed time on the clock.
        const fires = Boolean(eventName) && (eventAt === null || eventAt <= time);
        const eventTime = fires ? (eventAt ?? time - eventAge) : time;
        const start = Math.max(0, eventTime - 8);
        world.seek(start);
        if (level > 1) world.levelUp(level, { silent: true });
        if (holdCombo > 0) world.onCombo(holdCombo);
        frame(start, 0);
        if (eventTime > start) stepTo(start, eventTime, 0.1);
        if (fires) {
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
        if (local > 10.6 && local < 15.6 && world.combo > 0) world.onCombo(0);
        if (local > 17 && local < 25 && world.combo > 0) world.onCombo(0);
        if (local > 27 && world.combo > 0) world.onCombo(0);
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
        },
        resize() {
            syncViewport();
        },
        getDiagnostics() {
            // When each advert of the followed screen is on: the middle of its slot in the
            // screen's cycle (the screens' shader: fract(t / (3 period) + 0.137 seed) * 3).
            const screen = followScreen && {
                shape: followScreen.shape,
                showAt: followScreen.playlist.map((c, k) => {
                    const cycle = followScreen.period * 3;
                    const phase = ((k + 0.5) / 3 - ((followScreen.seed * 0.137) % 1) + 2) % 1;
                    return { id: BILLBOARD_CELLS[c].id, t: Number((phase * cycle).toFixed(3)) };
                }),
            };
            return {
                screen,
                atlases: world.atlasReady.slice(),
                people: world.peopleReady,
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
