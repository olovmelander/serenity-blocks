/**
 * The two side windows of the pass. One whole, fused piece per window INCLUDING
 * the one going down. A hit can colour the travelling light again, never rewind
 * the rise or evict a visible shape. No queue of past locks to drain after play.
 */
import { GRID_SPACING, RIG } from './neon-dusk-tsl.js';
import { pieceOutlineBits } from './neon-dusk-fx.js';

export const ECHO = Object.freeze({
    join: 0.46,
    rise: 0.32,
    release: 0.64,
    sink: 15,
    age: 6.4,
    glide: 2,
    push: 22,
    pushTime: 1.65,
    height: 0.69,
    minWindow: 0.065,
});

const smooth = (t) => {
    const k = Math.min(1, Math.max(0, t));
    return k * k * (3 - 2 * k);
};

// The outline and rotated footprint are immutable, even when the game reuses a piece.
export function makeFootprints(shapes) {
    return Object.fromEntries(Object.entries(shapes).map(([type, original]) => {
        let cells = original;
        const rotations = Array.from({ length: 4 }, () => {
            const xs = cells.map(([x]) => x);
            const ys = cells.map(([, y]) => y);
            const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
            const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
            const bits = pieceOutlineBits(cells);
            const shape = cells.map(([x, y], i) => ({ x: x - midX, z: midY - y, bits: bits[i] }));
            cells = cells.map(([x, y]) => [-y, x]);
            return shape;
        });
        return [type, rotations];
    }));
}

function lane(side) {
    return {
        side,
        live: false,
        t0: -Infinity,
        retiring: Infinity,
        beat: -Infinity,
        x: 0,
        z: 0,
        dx: 0,
        dz: 0,
        run: 0,
        travel: 0,
        scale: 1,
        fade: 0,
        height: 0,
        red: 0,
        green: 0,
        blue: 0,
    };
}

/** A straight path on the glass between two view depths. The board turns the
 * camera: simply travelling in +z on the right would run straight off screen.
 * Inset both ends for the rotated footprint, the pointer and the camera drift.
 */
function layPath(slot, world, cells, column, width) {
    const {
        lens, yaw, tileRun, u, rand,
    } = world;
    const fx = Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const tan = Math.tan((lens.vfov * Math.PI) / 360) * lens.aspect;
    const narrow = Math.max(0, 1 - lens.aspect);
    const far = (slot.side ? 75 : 88) + rand() * 12;
    const near = 43 + rand() * 5 + narrow * 18;
    const edge = slot.side ? 1 : -1;
    const middle = edge * (1 - width - 0.04 * narrow);
    // Bound the x projection of every corner, including displacement along depth.
    let reach = 0;
    for (const cell of cells) {
        const ax = Math.abs(cell.x) + 0.5;
        const az = Math.abs(cell.z) + 0.5;
        reach = Math.max(reach, GRID_SPACING * (
            ax * Math.abs(-fz - middle * tan * fx) + az * Math.abs(fx - middle * tan * fz)
        ));
    }
    const half = width * near * tan;
    const sway = 3.8 * world.sway;
    const usable = Math.max(0, half * (0.85 - narrow * 0.12) - sway);
    const scale = Math.min(1, usable / Math.max(1, reach));
    if (scale < 0.055) return false;
    const unit = scale * GRID_SPACING;
    const room = Math.max(0, usable - reach * scale);
    const offset = (column / 4.5 - 1) * room;
    const target = middle * near * tan + offset;
    const start = middle * far * tan + offset * 0.65 - edge * room * 0.42;
    const x = RIG.x + fx * far - fz * start;
    const z = RIG.z + fz * far + fx * start;
    // Snap the full-size shape to actual scrolling cell centres, including even spans.
    const scroll = u.scroll.value;
    const snap = (p, first) => (Math.floor(p / unit + first) + 0.5 - first) * unit;
    slot.x = snap(x, cells[0].x);
    slot.z = snap(z - scroll, cells[0].z) + scroll;
    slot.dx = RIG.x + fx * near - fz * target - slot.x;
    slot.dz = RIG.z + fz * near + fx * target - slot.z;
    slot.scale = scale;
    slot.yaw = yaw;
    slot.run = tileRun;
    slot.travel = far - near;
    return true;
}

export class DuskEchoes {
    constructor() {
        this.slots = [lane(0), lane(1)];
        this.reset();
    }

    reset() {
        this.latest = null;
        this.launches = 0;
        this.merges = 0;
        for (const slot of this.slots) {
            slot.live = false;
            slot.fade = 0;
        }
    }

    release(t) {
        for (const s of this.slots) {
            if (s.live) s.retiring = Math.min(s.retiring, t);
        }
    }

    strike(world, cells, col, color) {
        const { time, board } = world;
        const last = this.latest;
        let s = null;
        const first = last ? 1 - last.side : 0;
        if (!last?.live || time - last.t0 >= ECHO.join) {
            for (let k = 0; k < 2; k += 1) {
                const free = this.slots[(first + k) % 2];
                if (free.live) continue;
                const open = free.side ? 1 - (board?.rightLimit ?? board?.x1 ?? 0) : board?.x0 ?? 1;
                const width = Math.min(board ? 0.335 : 0.255, open - (world.lens.aspect < 0.85 ? 0.014 : 0.03));
                if (width < ECHO.minWindow || !layPath(free, world, cells, col, width)) continue;
                s = free;
                break;
            }
        }
        const arriving = s !== null;
        if (s) {
            this.release(time);
            s.t0 = time;
            s.red = color.r;
            s.green = color.g;
            s.blue = color.b;
            s.retiring = Infinity;
            s.live = true;
            s.fade = 0;
            s.height = 0;
            s.atX = s.x;
            s.atZ = s.z;
            world.fx.spawnPiece(s, cells, color);
            this.latest = s;
            this.launches += 1;
        } else if (last?.live) {
            s = last;
            this.merges += 1;
            // A single usable side needs a breathing space before the next shape.
            if (time - s.t0 > 1.05) s.retiring = Math.min(s.retiring, time);
        } else return null;
        // Keep a wave moving through a burst of same-frame input.
        s.arriving = arriving;
        if (time - s.beat > 0.4 || s.arriving) s.beat = time;
        s.targetR = color.r;
        s.targetG = color.g;
        s.targetB = color.b;
        return s;
    }

    update(world, dt) {
        const { time, tileRun, u } = world;
        const glass = u.echoes.array;
        const mix = 1 - Math.exp(-13 * dt);
        const flow = world.fx.tiles.iFlow;
        let count = 0;
        let dirty = false;
        for (const s of this.slots) {
            if (!s.live) continue;
            const age = Math.max(0, time - s.t0);
            const push = ECHO.push * (0.3 + 0.7 * u.ambient.value) * (1 - Math.exp(-age / ECHO.pushTime));
            const run = tileRun - s.run + push;
            const remaining = s.travel - run;
            const lift = smooth(age / ECHO.rise);
            const down = smooth((time - s.retiring) / ECHO.release);
            const end = smooth((ECHO.age - age) / 1.2);
            const beatAge = time - s.beat;
            s.red += (s.targetR - s.red) * mix;
            s.green += (s.targetG - s.green) * mix;
            s.blue += (s.targetB - s.blue) * mix;
            const beat = smooth(beatAge / 0.075) * (1 - smooth(beatAge / 0.4));
            s.fade = smooth(age / 0.19) * (1 - down) * end * smooth((remaining + 4) / 13);
            s.height = ECHO.height * GRID_SPACING * s.scale * u.tileLift.value
                * lift * (1 - down) * end * smooth(remaining / ECHO.sink) * (1 + 0.12 * beat);
            const k = Math.min(1, Math.max(0, run / s.travel));
            // A lock can arrive while the camera is still swinging from
            // the menu to the board. Turn the path with it about the lens,
            // keeping the four cells parallel to the grid.
            const turn = world.yaw - s.yaw;
            const cs = Math.cos(turn);
            const sn = Math.sin(turn);
            const x = s.x + s.dx * k - RIG.x;
            const z = s.z + s.dz * k - RIG.z;
            s.atX = RIG.x + cs * x - sn * z;
            s.atZ = RIG.z + sn * x + cs * z;
            if (age > 0 && s.fade <= 0) s.live = false;
            for (let i = s.side * 4; i < s.side * 4 + 4; i += 1) {
                flow.setXYZW(i, s.atX - s.x, s.atZ - s.z, s.height, s.fade);
            }
            dirty = true;
            if (!s.live) continue;
            glass[count * 2].set(s.atX, s.atZ, s.scale, s.fade);
            glass[count * 2 + 1].set(s.red, s.green, s.blue, beatAge);
            count += 1;
        }
        if (dirty) flow.needsUpdate = true;
        u.echoCount.value = count;
    }
}
