// @ts-check

/**
 * The menu, save restoration and Records only need puzzle IDs and tier order.
 * Keep these in bank order. The catalog parity test checks every entry against
 * the playable definitions, including their published save keys.
 */
const tierIds = [
    [
        'first-fall', 'second-wave', 'lanterns', 'clean-break', 'footstep', 'lantern-rain', 'look-below',
        'leftovers', 'domino', 'staircase',
    ],
    [
        'the-relic', 'footing', 'lantern-home', 'square-peg', 'slant', 'long-wait', 'slip', 'top-down',
        'two-by-two', 'lantern-row', 'clean-sweep', 'half-a-relic', 'step-by-step', 'undermine',
    ],
    [
        'stairwell', 'lantern-well', 'ride-the-lantern', 'trapdoor', 'two-columns', 'last-in-line', 'wide-gap',
        'lean-to', 'four-gaps', 'double-drop', 'foundation', 'underpass', 'above-the-floor', 'landslide',
    ],
    [
        'double-footing', 'row-of-your-own', 'standing-relic', 'on-the-ledge', 'side-by-side', 'roof', 'lintel',
        'overhead', 'twin-rows', 'wings', 'clear-path', 'bookends',
    ],
    [
        'riders', 'escort', 'crown', 'twice-over', 'keep-the-relic', 'loose-stone', 'lantern-fall', 'pillars',
        'two-and-three', 'nothing-left', 'clean-slate', 'third-row',
    ],
    [
        'corners', 'keystone', 'standing-stone', 'long-drops', 'two-hooks', 'right-hand', 'avalanche',
        'fault-line', 'floor-last', 'plumb-line',
    ],
    [
        'the-seal', 'hanging-seal', 'sinking-seal', 'split-seal', 'corner-seal', 'reach-down', 'two-at-once',
        'deep-column', 'square-drop', 'lantern-pair', 'three-steps-down', 'second-pass',
    ],
    [
        'two-relics', 'two-seals', 'give-and-take', 'high-seal', 'top-layer', 'piggyback', 'top-and-bottom',
        'sentries', 'passenger', 'shared-floor', 'two-cuts', 'keyhole',
    ],
    [
        'rooftop', 'every-gap', 'high-row', 'four-floors', 'riding-the-seal', 'shared-gap', 'overhang',
        'two-squares', 'divide', 'totem',
    ],
    [
        'first-strike', 'both-hang', 'two-floors', 'rebuild', 'square-one', 'worn-down', 'three-below',
        'middle-out', 'twin-lanterns', 'bare-rock',
    ],
    [
        'floorboards', 'ratchet', 'cellar', 'pile-driver', 'shaft', 'lamplight', 'battlements', 'relay',
        'descent', 'flagpole', 'gatehouse', 'cornerstone',
    ],
    [
        'capstone', 'upper-storey', 'neighbours', 'plank-and-post', 'rubble', 'last-word', 'watchtower',
        'lantern-stair', 'long-way-down', 'lantern-tower',
    ],
];

export const STILLFALL_CATALOG = Object.freeze(
    tierIds.flatMap((ids, index) => ids.map((id) => ({ id, tier: index + 1 }))),
);

/** The tiers, in order, as the player sees them. */
export const TIERS = Object.freeze([
    { tier: 1, name: 'First light' },
    { tier: 2, name: 'Undertow' },
    { tier: 3, name: 'Deep fault' },
    { tier: 4, name: 'Rift' },
    { tier: 5, name: 'Bedrock' },
    { tier: 6, name: 'Epicentre' },
    { tier: 7, name: 'Aftershock' },
    { tier: 8, name: 'Cross fault' },
    { tier: 9, name: 'Mantle' },
    { tier: 10, name: 'Core' },
    { tier: 11, name: 'Uplift' },
    { tier: 12, name: 'Pinnacle' },
]);

/** Puzzles solved in a tier before the next one opens. */
export const SOLVES_TO_OPEN_NEXT_TIER = 3;

/**
 * Ids of the puzzles a player can choose, given the ones they've solved.
 * @param {Iterable<string>} solvedIds
 * @param {readonly { id: string, tier: number }[]} [bank]
 * @returns {Set<string>}
 */
export function openPuzzleIds(solvedIds, bank = STILLFALL_CATALOG) {
    const solved = new Set(solvedIds);
    const open = new Set();
    const tiers = [...new Set(bank.map((puzzle) => puzzle.tier))].sort((a, b) => a - b);
    for (const [index, tier] of tiers.entries()) {
        if (index > 0) {
            const below = bank.filter((puzzle) => puzzle.tier === tiers[index - 1]);
            if (below.filter((puzzle) => solved.has(puzzle.id)).length < SOLVES_TO_OPEN_NEXT_TIER) break;
        }
        bank.filter((puzzle) => puzzle.tier === tier).forEach((puzzle) => open.add(puzzle.id));
    }
    return open;
}

/** @param {number} tier */
export function tierName(tier) {
    return TIERS.find((entry) => entry.tier === tier)?.name || `Tier ${tier}`;
}
