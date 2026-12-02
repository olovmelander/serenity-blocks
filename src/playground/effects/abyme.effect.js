import * as THREE from 'three/webgpu';
import { AbymePost } from '../../themes/abyme/abyme-post.js';
import { AbymeWorld } from '../../themes/abyme/abyme-world.js';

export const meta = {
    id: 'abyme',
    title: 'Abyme — the board inside the board',
    description: 'Your board carved in black stone at every scale, the camera falling for ever into its keystone.',
};

const STEP = 1 / 60;

/**
 * URL parameters (all optional):
 *   quality=High              tier
 *   eye=7.4,-5.2,6.4          the camera's rest eye in board cells (the dive scales it)
 *   look=2.2,5.4,0.6          the point it looks at
 *   fov=52                    vertical field of view (degrees)
 *   phase=0.5                 hold the dive this far into a scale (0..1)
 *   level=2                   the game's level (one mood forward a level)
 *   event=lock|clear|quad|twist|b2b|cascade|perfect|reset|pulse|level|over   replay a gameplay cue under ?t=
 *   orbit=90  crane=0.5       hold the camera's orbit about the keystone (degrees) and its crane (0 low..1 high)
 *   px=0.25  py=0.55          where a pulse (a meditation tap) lands, screen fractions
 *   eventAge=0.4              seconds between the cue and the frame
 *   lines=1  column=4  row=3  piece=T  depth=3 (the cascade's)
 *   exposure=1  bloom=0.6     set the post outright
 *   reduce=1                  reduced motion
 *   board=1                   a stand-in board card (composition, calm boxes)
 *   whirl=0.4  combo=8        hold the spiral outright, or wind it as a chain would
 *   stress=0.2                play live as a very fast player: a hard drop every 0.2 s, clears, combos, quads
 *   icon=1                    the theme icon's framing (with quality=Ultra; crop the middle square)
 *   sun=0.6,0.3               the light's bearing from +y and elevation (radians)
 *   debug=1|2|3               hit and distance | normals | occlusion, shadow, engraving
 */
export function create({
    scene, camera, renderer, params,
}) {
    const number = (key, fallback) => {
        const value = Number(params.get(key) ?? fallback);
        return Number.isFinite(value) ? value : fallback;
    };
    const triple = (key) => {
        const raw = params.get(key);
        if (!raw) return null;
        const values = raw.split(',').map(Number);
        return values.length === 3 && values.every(Number.isFinite) ? values : null;
    };
    const quality = params.get('quality') || 'High';
    const world = new AbymeWorld({ scene, camera, quality });
    const post = new AbymePost({
        renderer, scene, camera, preset: world.preset,
    });
    world.setReducedMotion(params.get('reduce') === '1');
    const eye = triple('eye');
    const look = triple('look');
    if (params.get('icon') === '1') {
        // The theme icon: looking down into the keystone in the moonstone light, the spiral
        // wound, so the nested boards whirl into the pit at the centre.
        world.pose = { eye: [6.5, -3.5, 9.5], look: [3.44, 2.19, 1.51], fov: 44 };
        world.whirlOverride = 0.38;
        world.setLevel(1, { silent: true });
    } else if (eye || look || params.has('fov')) {
        world.pose = {
            eye: eye ?? undefined, look: look ?? undefined, fov: params.has('fov') ? number('fov', 52) : undefined,
        };
    }
    if (params.has('level')) world.setLevel(number('level', 1), { silent: true });
    if (params.has('debug')) world.uniforms.debug.value = number('debug', 0);
    if (params.has('whirl')) world.whirlOverride = number('whirl', 0);
    if (params.has('orbit')) world.orbitOverride = (number('orbit', 0) * Math.PI) / 180;
    if (params.has('crane')) world.craneOverride = Math.min(1, Math.max(0, number('crane', 0.5)));
    if (params.has('combo')) world.combo(number('combo', 0));
    let phaseHold = params.get('icon') === '1' ? 0.3 : null;
    if (params.has('phase')) phaseHold = number('phase', 0);
    const sun = params.get('sun')?.split(',').map(Number);

    // board=1: a stand-in for the game's board card, sized like the real single-player one,
    // so the composition and the calm boxes can be judged with it in place.
    let board = null;
    if (params.get('board') === '1') {
        board = document.createElement('div');
        board.style.cssText = 'position:fixed;left:50%;top:52.5%;transform:translate(-50%,-50%);'
            + 'width:min(24vw,calc((100vh - 250px) / 2 * 1.19));height:88vh;border:1px solid #c4d1ff33;'
            + 'border-radius:14px;background:#06070acc;pointer-events:none;z-index:3';
        document.body.appendChild(board);
    }
    const size = new THREE.Vector2();
    const syncViewport = () => {
        renderer.getDrawingBufferSize(size);
        world.prepareCamera(window.innerWidth / window.innerHeight);
        world.setViewport(size.x, size.y);
        post.setSize(window.innerWidth, window.innerHeight);
        if (board) {
            const rect = board.getBoundingClientRect();
            const card = {
                x0: rect.left / window.innerWidth,
                y0: rect.top / window.innerHeight,
                x1: rect.right / window.innerWidth,
                y1: rect.bottom / window.innerHeight,
            };
            world.setLayout({ cards: [card], hud: null });
            post.setCalmRects([card], 1);
        }
    };
    syncViewport();

    const SHAPES = {
        I: [[1, 1, 1, 1]],
        O: [[1, 1], [1, 1]],
        T: [[0, 1, 0], [1, 1, 1]],
        S: [[0, 1, 1], [1, 1, 0]],
        Z: [[1, 1, 0], [0, 1, 1]],
        J: [[1, 0, 0], [1, 1, 1]],
        L: [[0, 0, 1], [1, 1, 1]],
    };
    const CODES = {
        I: 1, O: 2, T: 3, S: 4, Z: 5, J: 6, L: 7,
    };
    const fire = (kind) => {
        if (kind === 'reset') {
            world.resetBoard();
            return;
        }
        if (kind === 'pulse') {
            world.pulse(number('px', 0.25), number('py', 0.55), 2);
            return;
        }
        if (kind === 'level') {
            world.setLevel(world.gameLevel + 1);
            return;
        }
        if (kind === 'over') {
            world.gameOver();
            return;
        }
        const type = (params.get('piece') || 'T').toUpperCase();
        const shape = SHAPES[type] ?? SHAPES.T;
        const column = number('column', 4);
        const row = 23 - number('row', 8); // visible y (bottom-up) → absolute row of the shape's top
        const cells = [];
        shape.forEach((line, r) => line.forEach((on, c) => {
            if (on) cells.push([column + c, row - (shape.length - 1) + r]);
        }));
        world.lock(cells, CODES[type] ?? 3, { drop: number('drop', 4) });
        if (kind === 'lock') return;
        const lines = kind === 'quad' ? 4 : Math.max(1, Math.min(4, number('lines', 1)));
        const clearRows = Array.from({ length: lines }, (_, i) => 23 - number('clearRow', 1) - i);
        world.clear(clearRows, {
            lines, twist: kind === 'twist', b2b: kind === 'b2b', cascade: kind === 'cascade' ? number('depth', 3) : 1,
        });
        if (kind === 'quad') world.plunge(1);
        if (kind === 'perfect') world.perfect();
    };

    // stress=0.2: play live as a very fast player would: a hard drop every 0.2 s, clears on
    // half of them (four lines on one in ten), the combo climbing while clears keep coming.
    const stressGap = params.has('stress') ? Math.max(0.05, number('stress', 0.2)) : 0;
    let stressNext = 1;
    let stressSeed = 4242;
    let stressCombo = 0;
    const stressRandom = () => {
        stressSeed = (Math.imul(stressSeed, 1103515245) + 12345) >>> 0;
        return stressSeed / 4294967296;
    };
    const stress = (time) => {
        if (!stressGap) return;
        while (time >= stressNext) {
            stressNext += stressGap;
            const col = Math.floor(stressRandom() * 7);
            const type = 'IOTSZJL'[Math.floor(stressRandom() * 7)];
            const shape = SHAPES[type];
            const cells = [];
            shape.forEach((line, r) => line.forEach((on, c) => {
                if (on) cells.push([col + c, 22 - (shape.length - 1) + r]);
            }));
            world.lock(cells, CODES[type], { drop: 16 });
            const r = stressRandom();
            if (r < 0.5) {
                const lines = r < 0.1 ? 4 : 1 + Math.floor(stressRandom() * 3);
                world.clear(Array.from({ length: lines }, (_, k) => 23 - k), { lines });
                stressCombo += 1;
                if (lines === 4) world.plunge(1);
            } else stressCombo = 0;
            world.combo(stressCombo);
        }
    };

    const frame = (time, dt) => {
        stress(time);
        if (phaseHold !== null) {
            world.plunged = phaseHold - time / 150;
        }
        world.update(time, dt);
        if (sun?.length === 2 && sun.every(Number.isFinite)) {
            world.uniforms.lightDir.value.set(Math.sin(sun[0]) * Math.cos(sun[1]), Math.cos(sun[0]) * Math.cos(sun[1]), Math.sin(sun[1]));
        }
        const state = world.getPostState();
        post.update(state);
        if (params.has('exposure')) post.update({ exposure: number('exposure', 1) });
        if (params.has('bloom')) post.update({ bloom: number('bloom', 0.6) });
    };

    let sought = null;
    const seek = (time) => {
        if (!Number.isFinite(time) || time === sought) return;
        sought = Math.max(0, time);
        world.reset();
        const kind = params.get('event');
        const at = Math.max(0, sought - Math.max(0, number('eventAge', 0.4)));
        const steps = Math.max(1, Math.ceil(sought / STEP));
        const dt = sought / steps;
        let fired = !kind;
        for (let i = 1; i <= steps; i += 1) {
            const t = dt * i;
            if (!fired && t >= at) {
                world.time = t;
                fire(kind);
                fired = true;
            }
            frame(t, dt);
        }
    };

    window.__ABYME_ART__ = { world, post, fire };
    return {
        cameraRadius: 1,
        camera() {},
        seek,
        update(time, dt) { if (!params.has('t')) frame(time, Math.min(0.05, Math.max(0, dt))); },
        render() { post.render(); },
        resize: syncViewport,
        getDiagnostics() { return { ...world.getDiagnostics(), post: post.getDiagnostics() }; },
        dispose() {
            post.dispose();
            world.dispose();
            board?.remove();
            delete window.__ABYME_ART__;
        },
    };
}
