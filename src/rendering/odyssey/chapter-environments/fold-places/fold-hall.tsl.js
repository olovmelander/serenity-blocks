/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE HALL — the fold's last place: the way out.
 *
 * It opens as a round tube whose lines still sway, and straightens as the eye goes down it into
 * a hall with a floor, two walls and a roof, with the city's neon grid on it: cyan along the
 * way, magenta round the turn, a few squares lit like the windows of the towers it runs out
 * into. The mouth opens in its far end, and the city's light pours in along the walls.
 *
 * Met exactly. The eye is on the hall's own line (the mouth's middle), so the wall is met at its
 * distance in the ray's direction round that line, whatever shape the cross-section has.
 */
import {
    abs, atan, exp, float, floor, fract, length, max, min, mix, select, smoothstep, step, vec2, vec3,
} from 'three/tsl';
import { hash21 } from '../shared/odyssey-tsl-noise.js';
import { N, gauss, stroke } from './fold-tools.tsl.js';

export const HALL = Object.freeze({
    halfWidth: 3.1,
    ceiling: 2.6,
    floor: 1.7,
    /** The tube's radius before it straightens. */
    round: 3.0,
    grid: 1.0,
    fog: 0.05,
});

export function placeHall({
    rd, tm, zEye, pix, straight, event, eventAge, pour,
}) {
    const V = HALL;
    const sinT = max(length(rd.xy), 1e-4).toVar();
    const cx = rd.x.div(sinT).toVar();
    const cy = rd.y.div(sinT).toVar();
    const toWall = float(V.halfWidth).div(max(abs(cx), 1e-3)).toVar();
    const height = select(cy.greaterThan(0.0), float(V.ceiling), float(V.floor)).toVar();
    const toFlat = height.div(max(abs(cy), 1e-3)).toVar();
    const rho = mix(float(V.round), min(toWall, toFlat), straight).toVar();
    const t = rho.div(sinT).toVar();
    const hx = cx.mul(rho).toVar();
    const hy = cy.mul(rho).toVar();
    const hz = rd.z.mul(t).add(zEye).toVar();
    // Which face: the floor or roof (lines by x) or a wall (lines by y), eased round the corner.
    const flat = smoothstep(-0.25, 0.25, toWall.sub(toFlat)).toVar();
    // While it straightens the lines still sway.
    const sway = N(vec3(hx.mul(0.3), hy.mul(0.3), hz.mul(0.12).add(tm.mul(0.05)))).sub(0.5)
        .mul(float(1).sub(straight)).mul(1.6)
        .toVar();
    const acrossAt = mix(hy, hx, flat).add(sway).div(V.grid).toVar();
    const alongAt = hz.add(sway.mul(1.3)).div(V.grid).toVar();
    const aa = t.mul(pix).div(max(sinT, 0.05)).mul(1.2).toVar();
    const ac = abs(acrossAt.sub(floor(acrossAt.add(0.5)))).mul(V.grid).toVar();
    const al = abs(alongAt.sub(floor(alongAt.add(0.5)))).mul(V.grid).toVar();
    // At a corner the wall and ceiling use different grid axes.
    // Fade their detail before the projection changes direction.
    const face = smoothstep(0.39, 0.499, abs(flat.sub(0.5))).toVar();
    const lineWay = stroke(ac, 0.018, aa.mul(0.6)).mul(face).toVar();
    const lineTurn = stroke(al, 0.018, aa).toVar();
    // Where the squares shrink under a few pixels the lines give way to their mean.
    const small = smoothstep(0.25, 0.8, aa.div(V.grid)).toVar();
    const cellId = vec2(floor(acrossAt).add(64.0), floor(alongAt)).toVar();
    // Each bay keeps its lights through the unbending of the tunnel.
    // Hashing the continuous corner weight made them flicker with travel.
    const wh = hash21(cellId.add(vec2(31.0, 3.0))).toVar();
    const inset = max(abs(fract(acrossAt).sub(0.5)), abs(fract(alongAt).sub(0.5)));
    // The lit squares: on the walls and the roof, never the floor.
    const focus = float(1).sub(smoothstep(0.036, 0.16, aa)).toVar();
    const louvre = abs(fract(acrossAt.mul(6)).sub(0.5));
    const slats = stroke(louvre, 0.29, aa.mul(4.0).add(0.05));
    const divider = smoothstep(0.01, 0.05, abs(fract(alongAt).sub(0.5)));
    const windows = mix(float(0.59), slats.mul(divider).mul(0.89).add(0.11), focus);
    const pane = stroke(inset, 0.36, aa.div(V.grid).add(0.014)).mul(smoothstep(0.63, 0.96, wh))
        .mul(windows).mul(face)
        .mul(float(1).sub(flat.mul(step(hy, 0.0))))
        .mul(straight)
        .mul(float(1).sub(small))
        .toVar();
    const paneCol = mix(vec3(1.0, 0.56, 0.16), vec3(0.14, 0.80, 1.0), step(0.5, fract(wh.mul(17.0))));
    // A pulse of light running down the lines toward the way out; the happening sends a bright one.
    const run = gauss(fract(alongAt.mul(0.035).sub(tm.mul(0.11))).sub(0.5).mul(9.0));
    const rush = gauss(hz.sub(zEye).sub(eventAge.mul(8.0)).add(4.0).div(4.0)).mul(event);
    const fog = exp(t.mul(-V.fog)).toVar();
    const cyan = vec3(0.10, 0.78, 1.0);
    const magenta = vec3(1.0, 0.12, 0.66);
    const lines = cyan.mul(lineWay).mul(run.mul(0.7).add(0.34).add(rush.mul(1.2)))
        .add(magenta.mul(lineTurn).mul(0.32))
        .mul(float(1).sub(small))
        .add(mix(cyan, magenta, 0.5).mul(small).mul(0.035));
    // P2-F / Act III Beat 1: enrich the Hall corridor with a wet-floor neon sheen and distant
    // Retrosun ember reflection down its center so it launches directly into the Neon Boulevard.
    const isFloor = flat.mul(step(hy, 0.0)).toVar();
    const centerStrip = exp(hx.mul(hx).mul(-0.42)).mul(isFloor).mul(straight);
    const floorSheen = mix(magenta, vec3(1.0, 0.52, 0.32), smoothstep(0.0, 0.14, pour))
        .mul(centerStrip).mul(run.mul(0.45).add(0.35)).mul(0.18);
    // The city's light pouring in through the mouth (`pour`: the mouth's angle), strongest on the
    // walls beside it and reaching out along them in soft rays.
    const fromMouth = max(atan(sinT, max(rd.z, 1e-3)).sub(pour), 0.0);
    const rays = N(vec3(cx.mul(2.6), cy.mul(2.6), tm.mul(0.06))).mul(0.6).add(0.4);
    const spill = exp(fromMouth.mul(-2.4)).mul(rays).mul(smoothstep(0.0, 0.12, pour));
    // As the grid straightens, reflect the warm city in broken patches
    // along the two lanes that continue out through the door.
    const lanes = exp(abs(abs(hx).sub(1.35)).mul(-3.1)).mul(isFloor).mul(straight);
    const trace = lanes.mul(rays).mul(smoothstep(0.0, 0.22, pour)).mul(run.add(0.35));
    // The last ranks of ribs become pairs of runway lights. Their
    // broken reflections lead to the two lanes of the real boulevard.
    const period = abs(fract(hz.mul(0.25).add(0.5)).sub(0.5)).mul(4);
    const hoop = stroke(period, 0.052, aa).mul(float(1).sub(small));
    const elbow = gauss(abs(hx).sub(2.84).mul(4.8)).add(gauss(hy.sub(2.39).mul(4.8)));
    const fixtures = hoop.mul(elbow.add(0.046)).mul(straight).mul(run.mul(0.65).add(0.42));
    const glass = N(vec3(hx.mul(1.7), hz.mul(3.9), tm.mul(0.21))).sub(0.5).mul(focus);
    const strip = abs(hx).sub(1.35).add(glass.mul(0.4));
    const road = gauss(strip.mul(6.7)).add(gauss(strip.mul(1.9)).mul(0.39));
    const glint = road.mul(isFloor).mul(straight).mul(glass.add(0.55)).mul(run.add(0.17))
        .mul(0.4);
    const headlamps = mix(vec3(1.0, 0.16, 0.17), vec3(0.31, 0.81, 1.0), smoothstep(-0.2, 0.2, hx));
    // The last bays are already the street. Reproject a row of windows
    // across the wet floor from a reflected eye. At grazing angles a
    // footprint spans a whole pane, so resolve it to tinted glass.
    const wallScale = float(V.halfWidth).div(max(abs(hx), 0.21)).toVar();
    const reflectedY = wallScale.sub(2).mul(V.floor).add(glass.mul(0.52));
    const reflectedZ = hz.sub(zEye).mul(wallScale).add(zEye).add(glass.mul(0.28));
    const mirror = mix(vec2(hy, hz), vec2(reflectedY, reflectedZ), isFloor).toVar();
    const wet = isFloor.mul(0.76);
    const clarity = focus.mul(straight).mul(face)
        .mul(float(1).sub(smoothstep(2.15, 2.64, abs(mirror.x))));
    const address = mirror.mul(vec2(1.0, 0.5)).add(vec2(17, 40)).toVar();
    const room = hash21(floor(address)).toVar();
    const unit = abs(fract(address).sub(0.5)).toVar();
    const bar = abs(fract(address.x.mul(4)).sub(0.5));
    const slat = stroke(bar, 0.27, aa.mul(3.0).add(0.04));
    const frame = stroke(unit.x, 0.32, 0.12).mul(stroke(unit.y, 0.31, 0.075));
    const smoked = mix(vec3(0.06, 0.23, 0.63), vec3(1, 0.35, 0.065), smoothstep(0.38, 0.68, room));
    const lit = slat.mul(0.62).add(0.29).mul(frame).mul(clarity)
        .mul(room.mul(room))
        .mul(wet.mul(-0.74).add(1))
        .mul(0.57);
    // Opposing trains of lamps slip by, then vanish into the existing
    // taillight streaks on the boulevard. Use a whole period at the join.
    const direction = step(0, hx).mul(2).sub(1);
    const phase = fract(hz.mul(0.079).add(tm.mul(direction).mul(0.29))).sub(0.5);
    const traffic = gauss(phase.mul(13)).mul(gauss(strip.mul(9)).add(gauss(strip.mul(2.8)).mul(0.25)))
        .mul(isFloor).mul(straight)
        .mul(focus)
        .mul(glass.add(0.7))
        .mul(1.05);
    const sill = gauss(abs(hx).sub(2.59).mul(9)).mul(isFloor).mul(straight).mul(focus);
    const wall = vec3(0.004, 0.002, 0.012)
        .add(smoked.mul(lit))
        .add(headlamps.mul(traffic.add(sill.mul(0.68)).add(glint))).add(vec3(1, 0.58, 0.26).mul(fixtures))
        .add(vec3(0.45, 0.12, 0.036).mul(trace))
        .add(vec3(0.016, 0.004, 0.030).mul(float(1).sub(flat).mul(0.6).add(0.2)))
        .add(vec3(1.0, 0.42, 0.38).mul(spill).mul(0.085))
        .add(floorSheen);
    return wall.add(lines.mul(straight.mul(-0.41).add(0.88))).add(paneCol.mul(pane).mul(0.59)).mul(fog)
        .add(vec3(0.016, 0.004, 0.032).mul(float(1).sub(fog)));
}
