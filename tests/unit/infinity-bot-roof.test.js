import { describe, expect, it } from 'vitest';
import { LocalBotManager } from '../../src/core/ai/local-bot-manager.js';
import { findReachablePlacements } from '../../src/core/ai/reachability-pathfinder.js';
import { gravityLandings } from '../../src/core/ai/gravity-search.js';
import { canPlacePiece, spawnPiece } from '../../src/core/game.js';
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
        // The same occupancy can also be queried under standard rules.
        const standard = gravityLandings(boardGrid, currentPiece);
        const reachable = findReachablePlacements(player);
        const planned = planner === 'reference' ? reachable : gravityLandings(boardGrid, currentPiece, true);
        expect(planned.length).toBeGreaterThan(0);
        for (const p of planned) expect(canPlacePiece(player, p, p.x, p.y)).toBe(true);
        expect(planned.length).toBeLessThan(standard.length);
        expect(planned.map(pose)).toEqual(reachable.map(pose));
        expect(gravityLandings(boardGrid, currentPiece)).toEqual(standard);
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
