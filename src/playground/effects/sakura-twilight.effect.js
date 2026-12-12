import * as THREE from 'three/webgpu';
import { sceneSamples } from '../../themes/shared/scene-antialias.js';
import { loadSakuraAssets, disposeSakuraAssets } from '../../themes/sakura-twilight/sakura-assets.js';
import { SakuraWorld } from '../../themes/sakura-twilight/sakura-world.js';
import { SAKURA_CALM_MOTION, SakuraReactions } from '../../themes/sakura-twilight/sakura-reactions.js';
import { SakuraPost } from '../../themes/sakura-twilight/sakura-post.js';

export const meta = {
    id: 'sakura-twilight',
    title: 'Sakura Twilight — the moonlit garden',
    description: 'Blender-grown cherries over a mirror lake: a low moon, lantern light and living petals.',
};

export function create({
    scene, camera, renderer, params, rng,
}) {
    const saved = {
        fov: camera.fov,
        near: camera.near,
        far: camera.far,
        tone: renderer.toneMapping,
        exposure: renderer.toneMappingExposure,
        shadows: renderer.shadowMap.enabled,
    };
    const quality = params.get('quality') || 'High';
    // ?msaa=<n> overrides the scene pass's samples (the theme's own: 4 from High up, else 0 + FXAA).
    const samples = params.has('msaa')
        ? Math.max(0, Math.round(Number(params.get('msaa')) || 0)) : sceneSamples(quality);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    let disposed = false;
    let world = null;
    let post = null;
    let assets = null;
    let lastFrame = null;
    let pendingSeek = null;
    let sought = null;
    let overlay;
    const randomTape = [];
    let randomIndex = 0;
    // ?level=<n> stands the night <n - 1> hours on from the clock's (every level is an hour on);
    // ?event=level steps it one more, eased, as a level-up in play does.
    const startLevel = Math.max(1, Math.round(Number(params.get('level')) || 1));
    // ?weather=clear|wind|mackerel|haze|mist|mirror (or 0..5) holds one air still, and ?hour=0..4
    // one hour; without them the two clocks run as they do in play.
    const standLevel = () => {
        if (!world) return;
        world.hourStep = 0;
        world.setLevel(startLevel, { silent: true });
        world.pinWeather(params.get('weather'));
        world.pinHour(params.get('hour'));
    };
    const reactions = new SakuraReactions({
        quality,
        rng: () => {
            if (randomTape[randomIndex] === undefined) randomTape[randomIndex] = rng();
            randomIndex += 1;
            return randomTape[randomIndex - 1];
        },
    });
    if (params.get('board') === '1') {
        overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;left:50%;top:51%;transform:translate(-50%,-50%);'
            + 'width:23vw;height:84vh;border:1px solid #ffc9d950;'
            + 'border-radius:14px;background:#140f1fd9;pointer-events:none;z-index:3';
        document.body.appendChild(overlay);
    }
    // ?icon=1 is the theme-icon framing: a long lens on the torii under the mountain, with
    // the moon brought round beside it. Wide framings read dark and off-centre at 80 px.
    const frameIcon = () => {
        if (params.get('icon') !== '1' || !world) return;
        camera.fov = 40;
        camera.position.set(5.1, 4.9, 12.5);
        camera.lookAt(-19.3, 11.6, -42.3);
        camera.updateProjectionMatrix();
        world.light.setMoon(-13.5, 17.5);
        world.stage.refresh();
    };
    const ready = loadSakuraAssets().then((loaded) => {
        if (disposed) {
            disposeSakuraAssets(loaded);
            return;
        }
        assets = loaded;
        world = new SakuraWorld({
            scene, camera, quality, rng, assets, samples,
        }).build();
        standLevel();
        if (params.get('motion') === 'reduced') reactions.setMotion(SAKURA_CALM_MOTION);
        // ?expose=1 hands the world to a probe (window.__SAKURA_WORLD__) for as long as it lives.
        if (params.get('expose') === '1') window.__SAKURA_WORLD__ = world;
        if (params.get('layout') === 'solo') {
            world.setBoard(
                {
                    x0: 0.403, x1: 0.597, y0: 0.12, y1: 0.88,
                },
                {
                    x0: 0.62, x1: 0.77, y0: 0.194, y1: 0.53,
                },
            );
        }
        post = new SakuraPost({
            renderer, scene, camera, quality, light: world.light, samples, prime: () => world.primeShadows(renderer),
        });
        post.setSize(window.innerWidth, window.innerHeight);
        frameIcon();
    });
    // ?foxCam=<metres> is a lens that keeps that far from the fox and follows it:
    // round it from its front by ?foxCamYaw=<deg> (or `viewer`: the side the game sees it from),
    // with ?foxCamFov=<deg>. ?foxAct=<acts|hunt> stops that fox ?foxActAge seconds before the
    // frame and has it do them (Sit, LookAround, Stretch, Greet, CurlSleep…). ?foxTurn=<s> has it
    // pull up that long before the frame and turn back the way it came (as it does now and then).
    const number = (name, fallback) => {
        const value = Number(params.get(name));
        return params.has(name) && Number.isFinite(value) ? value : fallback;
    };
    const foxCam = number('foxCam', 0);
    const foxAct = (params.get('foxAct') || '').split(',').map((name) => name.trim()).filter(Boolean);
    const foxLook = new THREE.Vector3();
    const frameFox = () => {
        const fox = world?.foxes?.foxes[0];
        if (!(foxCam > 0) || !fox) return;
        const { pose } = fox.mind;
        const around = params.get('foxCamYaw') === 'viewer'
            ? Math.atan2(world.camera.position.x - pose.x, 16 - pose.z)
            : pose.heading + number('foxCamYaw', 40) * (Math.PI / 180);
        foxLook.set(pose.x, pose.y + pose.lift + 0.45, pose.z);
        camera.position.set(
            foxLook.x + Math.sin(around) * foxCam,
            foxLook.y + foxCam * 0.2 + 0.1,
            foxLook.z + Math.cos(around) * foxCam,
        );
        camera.fov = number('foxCamFov', 30);
        camera.up.set(0, 1, 0);
        camera.lookAt(foxLook);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
    };
    // ?cranes=fly sends a flight of cranes out ?craneAge seconds before the frame (12 by default) on
    // route ?craneRoute=<n> (0 by default; the routes are sakura-crane-routes.js's, best first), the
    // other way with ?craneBack=1, of ?craneCount birds (the tier's most by default). With a fixed
    // ?t= that stages any moment of any route; without one the flight sets out as the page opens.
    // ?craneCam=<metres> is a lens that far from the skein's leader (or bird ?craneBird=<n>), round
    // it from its heading by ?craneCamYaw=<deg> and above it by ?craneCamPitch=<deg>, ?craneCamFov=<deg>.
    const stageCranes = () => {
        if (params.get('cranes') !== 'fly' || !world?.cranes) return false;
        return world.cranes.fly({
            route: number('craneRoute', 0),
            age: number('craneAge', 12),
            reversed: params.get('craneBack') === '1',
            count: number('craneCount', undefined),
        });
    };
    // (Without a fixed ?t= the staged flight sets out on the first frame the garden is there.)
    let cranesOut = params.has('t');
    const craneCam = number('craneCam', 0);
    const craneLook = new THREE.Vector3();
    const frameCrane = () => {
        const cranes = world?.cranes;
        if (!(craneCam > 0) || !cranes?.flying) return;
        const o = Math.min(cranes.flying - 1, Math.max(0, Math.round(number('craneBird', 0)))) * 12;
        const { data } = cranes;
        craneLook.set(data[o], data[o + 1], data[o + 2]);
        const around = Math.atan2(data[o + 4], data[o + 6]) + number('craneCamYaw', 60) * (Math.PI / 180);
        const pitch = number('craneCamPitch', -12) * (Math.PI / 180);
        camera.position.set(
            craneLook.x + Math.sin(around) * Math.cos(pitch) * craneCam,
            craneLook.y + Math.sin(pitch) * craneCam,
            craneLook.z + Math.cos(around) * Math.cos(pitch) * craneCam,
        );
        camera.fov = number('craneCamFov', 30);
        camera.up.set(0, 1, 0);
        camera.lookAt(craneLook);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
    };
    const update = (time, dt) => {
        const frame = reactions.advance(dt);
        lastFrame = frame;
        world?.update(time, dt, frame);
        post?.update(frame);
        frameFox();
        frameCrane();
    };
    // ?event=lock|drop|clear|double|triple|quad|combo|streak|turn|spin|b2b|perfect|level|over|fever|sequence,
    // placed with ?col=0..9 and ?row=0..19 (0 is the top visible row). `b2b` is ?combo back-to-backs
    // in a row (one by default); `fever` is hot play kept up from the event to the frame, and
    // `drops` a quick hand: a hard drop every 0.42 s from the event to the frame, column by column.
    const levelUp = () => {
        reactions.onLevelUp();
        world.setLevel(world.level + 1);
    };
    const fire = (event, at = null) => {
        const column = at ?? Number(params.get('col') ?? 1);
        const row = Number(params.get('row') ?? 12) + 4;
        const piece = {
            shapeKey: 'T', x: column, y: row, shape: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
        };
        const lines = {
            clear: 1, double: 2, triple: 3, quad: 4,
        }[event];
        if (event === 'lock') reactions.onPieceLock({ piece });
        else if (event === 'drop') {
            reactions.onHardDrop({ piece, distance: 16 });
            reactions.onPieceLock({ piece });
        } else if (lines) {
            reactions.onPieceLock({ piece });
            reactions.onLineClear(lines, { clearedRows: Array.from({ length: lines }, (_, i) => row + 1 - i) });
        } else if (event === 'combo') reactions.onCombo(Number(params.get('combo') || 6));
        else if (event === 'streak') {
            for (let i = 0; i < Number(params.get('combo') || 5); i += 1) {
                reactions.onPieceLock({ piece });
                reactions.onLineClear(1, { clearedRows: [row + 1] });
            }
        } else if (event === 'turn') reactions.onTwist({ piece, lineCount: 0 });
        else if (event === 'spin') reactions.onTwist({ piece });
        else if (event === 'b2b') {
            for (let i = 0; i < Math.max(1, Number(params.get('combo') || 1)); i += 1) reactions.onBackToBack();
        } else if (event === 'perfect') reactions.onPerfectClear();
        else if (event === 'level') levelUp();
        else if (event === 'over') reactions.onGameOver();
    };
    if (params.get('expose') === '1') window.__SAKURA_REHEARSAL__ = { params, fire };
    const seek = (time) => {
        if (!Number.isFinite(time)) return;
        if (!world) {
            pendingSeek = time;
            return;
        }
        if (time === sought) return;
        const target = Math.max(0, time);
        reactions.reset();
        world.resetEffects();
        standLevel();
        randomIndex = 0;
        const age = Number(params.get('eventAge') ?? 0.35);
        const eventTime = Math.max(0, target - (Number.isFinite(age) ? Math.max(0, age) : 0.35));
        const steps = Math.max(1, Math.ceil(target * 60));
        const dt = target / steps;
        const actTime = foxAct.length ? Math.max(0, target - Math.max(0, number('foxActAge', 1))) : Infinity;
        const turnTime = params.has('foxTurn') ? Math.max(0, target - Math.max(0, number('foxTurn', 2))) : Infinity;
        let fired = false;
        let acted = false;
        let turned = false;
        // (`fever`: a double every 0.45 s from the event to the frame, as a hot hand plays.)
        const suite = params.get('event') === 'sequence';
        const hot = params.get('event') === 'fever';
        const quick = params.get('event') === 'drops';
        let nextClear = eventTime;
        let dropped = 0;
        for (let i = 1; i <= steps; i += 1) {
            if (suite && i * dt >= nextClear && dropped < 9) {
                nextClear += 0.24;
                fire(['drop', 'double', 'triple', 'spin', 'quad', 'b2b', 'level', 'perfect', 'drop'][dropped]);
                dropped += 1;
            }
            if (hot && i * dt >= nextClear) {
                nextClear += 0.45;
                fire('double');
            }
            if (quick && i * dt >= nextClear) {
                nextClear += 0.42;
                dropped += 1;
                fire('drop', (dropped * 3) % 9);
            }
            if (!fired && i * dt >= eventTime) {
                fired = true;
                fire(params.get('event'));
            }
            if (!acted && i * dt >= actTime) {
                acted = true;
                const { foxes } = world;
                foxes.mind.rehearse(foxAct[0] === 'hunt' ? ['Listen', 'Pounce', 'Dig', 'Shake'] : foxAct, foxes.time);
            }
            // (Only once it is under way: stopped, it tries again the next step.)
            if (!turned && i * dt >= turnTime) turned = world.foxes.mind.turnHere(world.foxes.time);
            update(i * dt, dt);
        }
        // (The staged flight is laid at the frame's own time, and its birds written once more.)
        if (stageCranes()) update(target, 0);
        sought = time;
    };
    return {
        cameraRadius: 1,
        camera() {},
        seek,
        update(time, dt) {
            if (params.has('t')) return;
            if (!cranesOut && world) {
                cranesOut = true;
                stageCranes();
            }
            update(time, Math.max(0, Math.min(0.05, dt)));
        },
        render() {
            frameFox();
            frameCrane();
            if (post) post.render();
        },
        async renderAsync() {
            await ready;
            if (disposed || !post) return;
            if (pendingSeek !== null) seek(pendingSeek);
            else update(0, 0);
            // A few frames let async pipelines land and the static shadow map settle.
            for (let i = 0; i < 4; i += 1) post.render();
        },
        resize(width, height) {
            world?.prepareCamera(camera.aspect);
            post?.setSize(width, height);
            frameIcon();
            frameFox();
            frameCrane();
        },
        getDiagnostics() {
            return {
                ready: Boolean(world),
                ...(world?.getDiagnostics() || {}),
                ...(post?.getDiagnostics() || {}),
                lead: lastFrame?.lead ?? null,
                power: lastFrame?.power ?? 0,
                activeEmitters: lastFrame?.lead ? 1 : 0,
                foxes: (world?.foxes?.foxes || []).map((fox) => ({
                    rigged: fox.rigged,
                    mode: fox.mind.mode,
                    clip: fox.mind.pose.clip,
                    act: fox.mind.act?.join('+') ?? null,
                    x: fox.mind.pose.x,
                    z: fox.mind.pose.z,
                    turns: fox.mind.walk?.turns.length ?? 0,
                    restless: fox.mind.restless ?? null,
                })),
            };
        },
        dispose() {
            disposed = true;
            if (window.__SAKURA_WORLD__ === world) delete window.__SAKURA_WORLD__;
            if (window.__SAKURA_REHEARSAL__?.params === params) delete window.__SAKURA_REHEARSAL__;
            overlay?.remove();
            post?.dispose();
            reactions.dispose();
            world?.dispose();
            disposeSakuraAssets(assets);
            camera.fov = saved.fov;
            camera.near = saved.near;
            camera.far = saved.far;
            camera.updateProjectionMatrix();
            renderer.toneMapping = saved.tone;
            renderer.toneMappingExposure = saved.exposure;
            renderer.shadowMap.enabled = saved.shadows;
        },
    };
}
