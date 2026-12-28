import { describe, expect, it } from 'vitest';
import { LocalBotManager } from '../../src/core/ai/local-bot-manager.js';
import { findReachablePlacements } from '../../src/core/ai/reachability-pathfinder.js';
import { gravityLandings } from '../../src/core/ai/gravity-search.js';
import {
    canPlacePiece, hardDrop, move, rotate, spawnPiece,
} from '../../src/core/game.js';
import { MultiPlayerState } from '../../src/core/multi-player-state.js';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';

function lastStanding(stacks, key = 'I') {
    const match = new MultiPlayerState(2);
    match.setMatchConfig({ ...match.matchConfig, isInfinityLMS: true, infinityMaxRows: 40 });
    match.reset();
    match.sharedPieceSeed = 17;
    const player = match.players[0];
    player.nextPieces = [key, 'O', 'S', 'T', 'T', 'I', 'L', 'J', 'Z', 'Z', 'I'];
    player.lockedPieces = stacks.map(([x, y, width, height], i) => ({
        x, y, pieceId: i + 1, shapeKey: 'I', shape: Array.from({ length: height }, () => Array(width).fill(1)),
    }));
    player._pieceIdCounter = stacks.length;
    rebuildBoardGridFromPieces(player.lockedPieces, player.boardGrid);
    expect(spawnPiece(player)?.y).toBe(-1);
    return match;
}

function pose({
    x, y, rotation, actions,
}) {
    return {
        x, y, rotation, actions,
    };
}

describe('Last Standing bot decisions at the roof', () => {
    it.each(['reference', 'cached'])('only offers reachable kicks in the %s planner', (planner) => {
        const match = lastStanding([[0, 1, 6, 1], [7, 1, 3, 1], [1, 2, 8, 38]]);
        const player = match.players[0];
        const { boardGrid, currentPiece } = player;
        const cached = gravityLandings(boardGrid, currentPiece);
        const reachable = findReachablePlacements(player);
        const planned = planner === 'reference' ? reachable : cached;
        expect(planned).toHaveLength(34);
        for (const p of planned) expect(canPlacePiece(player, p, p.x, p.y)).toBe(true);
        expect(cached.map(pose)).toEqual(reachable.map(pose));
        expect(gravityLandings(boardGrid, currentPiece)).toBe(cached);
        match.reset();
    });

    it.each([[0, 1], [-1, 3]])('replays a J roof escape to column %i at rotation %i', async (x, rotation) => {
        const match = lastStanding([
            [0, 8, 2, 32], [2, 2, 2, 38], [4, 4, 4, 36], [2, 1, 4, 1], [4, 3, 4, 1], [7, 1, 2, 2],
        ], 'J');
        const player = match.players[0];
        player.isSeeking = true;
        player.nextPieces[0] = 'I';
        const route = gravityLandings(player.boardGrid, player.currentPiece)
            .find((p) => p.x === x && p.y === 5 && p.rotation === rotation);
        expect(route).toBeDefined();
        for (const action of route.actions) {
            const apply = action.type === 'move' ? move : rotate;
            expect(apply(player, action.dir)).toBe(true);
        }
        expect(player.currentPiece).toMatchObject({ x, y: -2, rotation });
        hardDrop(player, null, {});
        await player.latestPhysicsPromise;
        expect(player.lockedPieces.at(-1)).toMatchObject({ x, y: 5, shapeKey: 'J' });
        expect(spawnPiece(player)).toMatchObject({ shapeKey: 'I', x: 3, y: -1 });
        match.reset();
    });

    it.each([[4, 'O'], [5, 'O'], [4, 'I'], [5, 'I']])('checks a tower at %i before planning %s', (column, key) => {
        const match = lastStanding([[column, 1, 1, 39]]);
        match.players[0].nextPieces[0] = key;
        const manager = new LocalBotManager({ multiplayerState: match, actionFactory: () => ({}) });
        try {
            manager.configure([{ kind: 'bot', difficulty: 10 }, { kind: 'human' }]);
            const plan = manager.controllers.get(0).plan();
            expect(plan.candidate.shapeKey).toBe('I');
            // A single I cannot clear any row on this tower. An O has no
            // padding to lift it over the occupied second row.
            if (key === 'O') expect(plan.candidate.futurePlan).toBeFalsy();
            else expect(plan.candidate.futurePlan.candidate.shapeKey).toBe('I');
        } finally {
            manager.destroy();
            match.reset();
        }
    });
});
