/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Synthwave Sunset — the full world + post stack, mounted in isolation.
 *
 * Mounts the SAME SynthwaveWorld and SynthwaveSunsetPost the theme ships, with the theme's lens,
 * camera rig and composition solver, so composition and grade are judged exactly as they will
 * look in game.
 *
 * URL params:
 *   quality=High|Ultra|...   content + post tier (default High)
 *   board=0                  no mock board (default: a mock gameplay board + HUD, the solo
 *                            proportions approximate the solo well). The solver reads its rect
 *                            exactly as in game. board=0 gives the centred menu shot.
 *   hud=0                    board without the HUD mock
 *   event=lock|hardDrop|clear|quad|twist|b2b|salute|cascade|candles|perfect|chain|ride|levelUp|gameOver|combo|shell
 *                            fire a gameplay event (quad: four lines; twist with lines=<n> clears
 *                            them; cascade: waves=<n>; perfect: bare=1 without its clear;
 *                            shell: kind=<SHELL_KINDS>)...
 *   eventAge=<s>             ...and show it <s> seconds later (lines=<n>, chain=<n> links)
 *                            chain: the coaster lifted n notches; ride: a chain of n that broke
 *   parts=sky,sea,...        draw only these parts (SYNTHWAVE_PARTS: sky sea wheel pier coaster
 *                            promenade palms gulls fireworks)
 *   hour=<0..3>              hold the evening's hour: 0 golden hour, 1 sunset, 2 afterglow,
 *                            3 night; temper=<0..3> tonight's colours (tangerine, flamingo,
 *                            ember, peach); weather=<0..3> (streaks, mackerel, clear, towers);
 *                            sea=<0.5..1.4> the sea's liveliness. Each stands whatever the clock
 *   dusk=<0..1>              hold the evening by its old measure: 0.14 the sunset, 1 afterglow (default:
 *                            the clock walks it, DUSK.rest → afterglow → DUSK.rest, a stop every
 *                            EVENING_WALK.seconds, the neon ring turning at each)
 *   level=<n>                the run is at level n: its steps along the walk on top of ?t=
 *   icon=1                   the theme-icon framing: a narrow lens on the wheel in front of the
 *                            setting sun, its reflection below (iconFov=36; iconYaw=2.4 and
 *                            iconPitch=4.5 aim it, azimuth and elevation in degrees)
 *   eye=x,y,z&aim=x,y,z      an inspection lens from eye toward aim, world metres (fov=<deg>,
 *                            default 40), in place of the game camera: e.g. the coaster's
 *                            circuit from above the sea, eye=95,38,-45&aim=37,12,-88&fov=42
 *   follow=<i>               a long lens from the rest eye that keeps gull i in the middle of the
 *                            frame (fov=<deg>, default 4): its shape, wingbeat and light up close
 *   person=<i>               a lens that walks beside person i on the pier (personView=dist,az,h,fov:
 *                            metres off, degrees round from their front toward their left, eye
 *                            height over the deck, fov; default 6,90,1.4,22): their figure and gait
 *   noPost=1                 raw scene (no bloom/grade)
 *   noMist=1 / noShafts=1    the post without its sea mist / without the sun's shafts (A/B)
 *   pointerX / pointerY      hold a pointer-parallax offset (-1..1)
 */
import * as THREE from 'three/webgpu';
import { seededRandom } from '../../utils/helpers.js';
import { RIG } from '../../themes/synthwave-sunset/synthwave-sunset-tsl.js';
import { SynthwaveWorld, readBoardRect } from '../../themes/synthwave-sunset/synthwave-sunset-world.js';
import { SynthwaveSunsetPost, POST_LOOK } from '../../themes/synthwave-sunset/synthwave-sunset-post.js';
import { gullPosition } from '../../themes/synthwave-sunset/synthwave-sunset-gull-flight.js';

export const meta = {
    id: 'synthwave-sunset',
    title: 'Synthwave Sunset (full world)',
    description: 'The shipping world + post: a retro seaside at dusk, the sun setting into the sea.',
};

function num(params, key, fallback = 0) {
    const v = Number.parseFloat(params.get(key));
    return Number.isFinite(v) ? v : fallback;
}

/**
 * Stand-in for the solo well. Keep the stamp used by existing comparisons
 * and reserve the width of the ledger in public/styles/keystone-solo.css.
 * The board carries the real selector so readBoardRect() finds it.
 */
function mountBoardOverlay(withHud) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5';
    const board = document.createElement('div');
    board.className = 'player-card';
    board.dataset.player = 'solo';
    board.style.cssText = [
        'position:absolute', 'left:50%', 'top:50%',
        'width:calc(min(clamp(220px, 22vw, 300px), (100vh - 250px) / 2) + 24px)',
        'height:calc(2 * min(clamp(220px, 22vw, 300px), (100vh - 250px) / 2) + 24px)',
        'transform:translate(-50%, -50%)', 'background:rgba(21,26,35,0.866)',
        'border:1px solid rgba(139,92,246,0.45)', 'border-radius:20px',
    ].join(';');
    root.append(board);
    if (withHud) {
        const hud = document.createElement('div');
        hud.className = 'single-player-stats-bar';
        hud.style.cssText = [
            'position:absolute', 'top:19.5%', 'height:min(33.5vh, 300px)',
            'left:calc(50% + min(clamp(220px, 22vw, 300px), (100vh - 250px) / 2) / 2 + clamp(20px, 2.4vw, 40px))',
            'width:clamp(196px, 15vw, 240px)',
            'background:rgba(14,11,26,0.8)', 'border:1px solid rgba(150,110,255,0.25)', 'border-radius:10px',
        ].join(';');
        root.append(hud);
    }
    document.body.appendChild(root);
    return root;
}

export function create({
    scene, camera, renderer, params, rng,
}) {
    const quality = params.get('quality') || 'High';
    const saved = {
        fov: camera.fov, near: camera.near, far: camera.far, up: camera.up.clone(),
    };
    camera.near = RIG.near;
    camera.far = RIG.far;
    camera.up.set(0, 1, 0);
    camera.updateProjectionMatrix();

    const savedClear = { color: renderer.getClearColor(new THREE.Color()).clone(), alpha: renderer.getClearAlpha() };
    // The sea's reflection pass composites by alpha: clear to nothing (the sky covers the frame).
    renderer.setClearColor(0x000000, 0);
    const world = new SynthwaveWorld({ scene, quality, random: rng || Math.random }).build();
    // Rewind the show's random stream on seek, independently of scene
    // construction and the number of frames the playground has rendered.
    const showSeed = Math.floor((rng || Math.random)() * 0x7fffffff);
    const showRandom = seededRandom(showSeed);
    world.rand = showRandom;
    world.fireworks.rand = showRandom;
    world.bindCamera(camera);
    if (params.has('dusk')) world.setDusk(num(params, 'dusk', 0), { hold: true });
    if (params.has('hour')) world.setHour(num(params, 'hour', 1), { hold: true });
    if (params.has('temper')) world.temperHeld = num(params, 'temper', 0);
    if (params.has('weather')) world.weatherHeld = num(params, 'weather', 0);
    if (params.has('sea')) world.seaHeld = num(params, 'sea', 1);
    const partsParam = params.get('parts');
    if (partsParam) world.showOnlyParts(partsParam.split(',').map((p) => p.trim()));

    const usePost = params.get('noPost') !== '1';
    const look = POST_LOOK[quality] || POST_LOOK.High;
    const post = usePost ? new SynthwaveSunsetPost(renderer, scene, camera, {
        look,
        grain: false,
        uniforms: world.u,
        mist: params.get('noMist') !== '1',
        shafts: params.get('noShafts') !== '1',
    }) : null;
    const overlay = params.get('board') === '0' ? null : mountBoardOverlay(params.get('hud') !== '0');

    const pointerX = num(params, 'pointerX');
    const pointerY = num(params, 'pointerY');
    const eventName = params.get('event');
    const eventAge = num(params, 'eventAge', 0.4);
    const fireEvent = () => {
        const lines = num(params, 'lines', 2);
        if (eventName === 'lock') {
            world.onPieceLock({ type: 'T', x: 1, rotation: 0 });
        } else if (eventName === 'hardDrop') {
            world.onPieceLock({ type: 'Z', x: 6, rotation: 0 }, { hardDrop: true, distance: num(params, 'distance', 16) });
        } else if (eventName === 'clear') {
            world.onPieceLock({ type: 'S', x: 4, rotation: 0 });
            world.onLineClear(lines);
        } else if (eventName === 'quad') {
            world.onPieceLock({ type: 'I', x: 6, rotation: 1 });
            world.onLineClear(4);
        } else if (eventName === 'twist') {
            world.onPieceLock({ type: 'T', x: 4, rotation: 2 });
            if (params.has('lines')) world.onLineClear(lines, { twist: true });
            else world.onTwist();
        } else if (eventName === 'b2b') {
            world.b2bStreak = Math.max(0, num(params, 'streak', 2) - 1);
            world.onPieceLock({ type: 'I', x: 6, rotation: 1 });
            world.onLineClear(4, { b2b: true });
        } else if (eventName === 'salute') {
            // The back-to-back's own part alone (no clear under it).
            world.b2bStreak = num(params, 'streak', 3);
            world.salute(world.q.stars0);
        } else if (eventName === 'cascade') {
            world.onPieceLock({ type: 'L', x: 3, rotation: 0 });
            const waves = num(params, 'waves', 3);
            for (let w = 1; w <= waves; w += 1) world.onLineClear(w === 1 ? lines : 1, { cascade: w });
            if (waves > 1) world.onCombo(waves);
        } else if (eventName === 'combo') {
            world.onCombo(num(params, 'waves', 3));
        } else if (eventName === 'gameOver') {
            world.onGameOver();
        } else if (eventName === 'candles') {
            world.onPieceLock({ type: 'L', x: 3, rotation: 0 });
            world.candles(num(params, 'waves', 3));
        } else if (eventName === 'perfect') {
            world.onPieceLock({ type: 'O', x: 4, rotation: 0 });
            if (params.get('bare') !== '1') world.onLineClear(lines);
            world.onPerfectClear();
        } else if (eventName === 'chain') {
            world.onChain(num(params, 'chain', 4));
        } else if (eventName === 'ride') {
            world.onChain(num(params, 'chain', 5));
            world.coaster.t = world.track.marks.liftTop;
            world.onChain(0);
        } else if (eventName === 'levelUp') {
            world.onLevelUp();
        } else if (eventName === 'shell') {
            // One shell of a kind (kind=<SHELL_KINDS>), to judge its figure.
            world.fireworks.launch(world.time, {
                kind: params.get('kind') || 'peony', scale: num(params, 'scale', 1.1), stars: world.q.stars0, x: num(params, 'x', -0.1),
            });
        }
    };

    const size = new THREE.Vector2();
    const sunUv = new THREE.Vector2();
    const syncViewport = () => {
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        world.setLayout(aspect, overlay ? readBoardRect() : null, { immediate: true });
        camera.fov = world.lens.vfov;
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        renderer.getDrawingBufferSize(size);
        post?.setSize(window.innerWidth, window.innerHeight, size.x, size.y);
    };
    syncViewport();

    const iconPose = params.get('icon') === '1';
    const iconTarget = new THREE.Vector3();
    const triple = (key) => (params.get(key) || '').split(',').map(Number);
    const lens = [...triple('eye'), ...triple('aim')];
    const inspect = params.has('eye') && params.has('aim') && lens.length === 6 && lens.every(Number.isFinite)
        ? { eye: lens.slice(0, 3), aim: lens.slice(3), fov: num(params, 'fov', 40) } : null;
    /** The icon framing (or an inspection lens): applied after the world's camera rig. */
    const follow = params.has('follow') ? Math.max(0, Math.round(num(params, 'follow', 0))) : -1;
    const followAt = [0, 0, 0, 1];
    /** Aim at gull `follow` where the vertex stage puts it (the CPU twin, with its roost and startle). */
    const aimFollow = (cam) => {
        const { gulls } = world;
        if (!gulls || follow >= gulls.count) return;
        const t = world.u.gullTime.value;
        const st = gulls.startle;
        gullPosition(follow, t, followAt, {
            leaveAt: gulls.roost.leaveAt[follow], backAt: gulls.roost.backAt[follow], startle: st, now: st.clock,
        });
        cam.fov = num(params, 'fov', 4);
        cam.updateProjectionMatrix();
        cam.up.set(0, 1, 0);
        cam.lookAt(followAt[0], followAt[1], followAt[2]);
        cam.updateMatrixWorld();
    };
    const person = params.has('person') ? Math.max(0, Math.round(num(params, 'person', 0))) : -1;
    const personView = [6, 90, 1.4, 22];
    (params.get('personView') || '').split(',').forEach((v, i) => {
        if (i < 4 && v !== '' && Number.isFinite(Number(v))) personView[i] = Number(v);
    });
    /** Beside person `person` where the poser last put them. */
    const aimPerson = (cam) => {
        const st = world.people?.life?.state?.[person];
        if (!st || st.x === undefined) return false;
        const [dist, az, h, fov] = personView;
        const a = st.heading + THREE.MathUtils.degToRad(az);
        cam.position.set(st.x + Math.sin(a) * dist, 4.5 + h, st.z + Math.cos(a) * dist);
        cam.fov = fov;
        cam.updateProjectionMatrix();
        cam.up.set(0, 1, 0);
        cam.lookAt(st.x, 4.5 + 0.95, st.z);
        cam.updateMatrixWorld();
        return true;
    };
    const aimIcon = (cam) => {
        if (person >= 0 && aimPerson(cam)) return;
        if (follow >= 0) {
            aimFollow(cam);
            return;
        }
        if (inspect) {
            cam.fov = inspect.fov;
            cam.updateProjectionMatrix();
            cam.position.set(...inspect.eye);
            cam.up.set(0, 1, 0);
            cam.lookAt(...inspect.aim);
            cam.updateMatrixWorld();
            return;
        }
        if (!iconPose) return;
        const az = THREE.MathUtils.degToRad(num(params, 'iconYaw', 2.4));
        const el = THREE.MathUtils.degToRad(num(params, 'iconPitch', 4.5));
        cam.fov = num(params, 'iconFov', 36);
        cam.updateProjectionMatrix();
        cam.up.set(0, 1, 0);
        iconTarget.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).add(cam.position);
        cam.lookAt(iconTarget);
        cam.updateMatrixWorld();
    };

    const sim = (time, delta) => ({
        time, delta, pointerX, pointerY,
    });
    const pushPost = (time) => {
        if (!post) return;
        const vis = world.getSunScreen(camera, sunUv);
        post.update({
            time, sun: sunUv, sunVis: vis, exposure: world.exposure, bloomBoost: Math.min(1, world.bloomBoost),
        });
    };
    const step = (time, dt) => {
        world.updateCamera(camera, sim(time, dt));
        aimIcon(camera);
        world.update(sim(time, dt));
        pushPost(time);
    };
    // level=<n>: the run is at level n, its n − 1 steps along the evening's walk (and turns of the
    // neon ring) already eased in, on top of the clock's walk.
    const levelSteps = Math.max(0, Math.round(num(params, 'level', 1)) - 1);
    const reachLevel = () => {
        for (let i = 0; i < levelSteps; i += 1) world.onLevelUp({ react: false });
        world.hourSteps = world.hourTarget;
        world.neonPhase = world.neonTarget;
    };
    reachLevel();
    // Seek: rebuild the event state at (t − age) so every capture of `t` is identical.
    const seekTo = (time) => {
        const t0 = Math.max(0, time - (eventName ? eventAge : 0));
        showRandom.setState(showSeed);
        world.seek(t0);
        reachLevel();
        step(t0, 0);
        if (eventName) {
            fireEvent();
            const steps = Math.max(1, Math.round(eventAge * 60));
            const dt = eventAge / steps;
            for (let i = 1; i <= steps; i += 1) step(t0 + i * dt, dt);
        }
        step(time, 0);
    };

    return {
        cameraRadius: 1,
        camera(time, cam) {
            world.updateCamera(cam, sim(time, 0));
            aimIcon(cam);
        },
        update(time, dt) {
            step(time, dt);
        },
        seek(time) {
            seekTo(time);
        },
        /** The first frame waits (not for long) for the gulls' and the people's models, so a capture shows them. */
        async renderAsync() {
            await Promise.race([
                Promise.all([world.gullsReady, world.peopleReady]),
                new Promise((resolve) => { setTimeout(resolve, 6000); }),
            ]);
            for (let i = 0; i < 2; i += 1) {
                if (post) post.render();
                else renderer.render(scene, camera);
            }
        },
        render() {
            if (post) post.render();
            else renderer.render(scene, camera);
        },
        resize() {
            syncViewport();
        },
        dispose() {
            renderer.setClearColor(savedClear.color, savedClear.alpha);
            overlay?.remove();
            post?.dispose();
            world.dispose();
            camera.fov = saved.fov;
            camera.near = saved.near;
            camera.far = saved.far;
            camera.up.copy(saved.up);
            camera.updateProjectionMatrix();
        },
    };
}
