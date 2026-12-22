/**
 * The menu's miniature stage. Rows run from the floor up. Each connected
 * letter is one solid body. The falling piece and its shadow share an outline.
 */
import { shapeOutline } from '../stillfall/stillfall-piece-glyphs.js';

const HUES = {
    T: '#ffcb70',
    I: '#68dbef',
    O: '#aadb7a',
    Z: '#fa87a4',
    S: '#57d9bf',
    L: '#bc96ff',
    J: '#70aff9',
};
const CELL = 20;
const FLOOR = 320;

const SINGLE = {
    piece: ['TTT', '.T.'],
    x: 3,
    y: 13,
    rows: [
        '...IIII...',
        'LLZZ.SSTTT',
        'LZZ...SSTJ',
        'LSL....JJJ',
        'SSL....OOI',
        'SLL....OOI',
        'JJ.......I',
        '.J.......I',
        '.J........',
    ],
};
const CLIMB = {
    piece: ['.T.', 'TTT'],
    x: 4,
    y: 7,
    rows: [
        'TTTZZI.ZJJ', 'ITZZLI.ZZJ', 'IJJJLI.IZJ', 'IJSLLI.IOO',
        'ISSTJJ.IOO', 'TSTTTJ.IJJ', 'TTILLJ.OOJ', 'TSIL...OOJ',
        'SSIL...LLL', 'STI.....TL', 'TT......TT', '.T......T.',
    ],
};
// First fall has three fixed puzzle bodies and a single vertical I.
const PUZZLE = {
    piece: ['I', 'I', 'I', 'I'],
    x: 6,
    y: 12,
    rows: ['OOOOOO.LLL', '.TT.......'],
};
const RIVAL = {
    piece: ['ZZ', '.ZZ'],
    x: 4,
    y: 12,
    rows: [
        'SSLLL.JJJI', 'ISSTL.JOOI', 'IZTT...OOI', 'IZZT...SSI',
        'ITZ.....SS', '.TT.....OO', '.T......OO',
    ],
};

export const MENU_POSITIONS = {
    single: [SINGLE],
    infinity: [CLIMB],
    stillfall: [PUZZLE],
    'local-multiplayer': [SINGLE, RIVAL],
    'online-multiplayer': [RIVAL, CLIMB],
};

// The board puts the light and white rim around the entire silhouette.
const MATERIAL = `
    ${Object.entries(HUES).map(([type, color]) => `
        <linearGradient id="sb-body-${type}" x2="0" y2="1">
            <stop stop-color="color-mix(in srgb, ${color} 68%, white)"/>
            <stop offset=".22" stop-color="color-mix(in srgb, ${color} 88%, white)"/>
            <stop offset=".58" stop-color="${color}"/>
            <stop offset="1" stop-color="color-mix(in srgb, ${color} 83%, #061927)"/>
        </linearGradient>`).join('')}
    <linearGradient id="sb-drop-light" x2="0" y2="1">
        <stop stop-color="#fff5c3" stop-opacity="0"/>
        <stop offset="1" stop-color="#fff5c3" stop-opacity=".24"/>
    </linearGradient>
    <linearGradient id="sb-bank" x2="0" y2="1">
        <stop stop-color="#cefefc" stop-opacity="0"/>
        <stop offset=".26" stop-color="#cefefc" stop-opacity=".62"/>
        <stop offset=".89" stop-color="#fff5c6" stop-opacity=".85"/>
        <stop offset="1" stop-color="#fff5c6"/>
    </linearGradient>
    <linearGradient id="sb-window" x2="0" y2="1">
        <stop stop-color="#04111c" stop-opacity="0"/>
        <stop offset=".75" stop-color="#04111c" stop-opacity=".55"/>
        <stop offset="1" stop-color="#04111c" stop-opacity=".9"/>
    </linearGradient>
    <radialGradient id="sb-glint">
        <stop stop-color="#fff8d3" stop-opacity=".9"/>
        <stop offset=".36" stop-color="#c5fff3" stop-opacity=".4"/>
        <stop offset="1" stop-color="#51e1fd" stop-opacity="0"/>
    </radialGradient>
    <path id="sb-joint" d="M0-6Q.6-.6 4 0Q.6.6 0 6Q-.6.6-4 0Q-.6-.6 0-6" fill="#fff9cd"/>`;

function outline(rows) {
    return shapeOutline(rows).map(([x, y]) => `${x * CELL},${y * CELL}`).join(' ');
}

function solid(type, points) {
    return `<polygon fill="url(#sb-body-${type})" points="${points}"
        stroke="#fff" stroke-opacity=".43" stroke-width=".85" stroke-linejoin="round"/>`;
}

// Edge neighbours belong to the same body. Diagonal contact never joins pieces.
function settled(rows) {
    const grid = rows.map((row) => [...row]).reverse();
    const bodies = [];
    grid.forEach((row, y) => row.forEach((type, x) => {
        if (type === '.') return;
        const mask = rows.map(() => Array(row.length).fill('.'));
        const fill = (col, line) => {
            if (grid[line]?.[col] !== type) return;
            grid[line][col] = '.';
            mask[line][col] = '#';
            fill(col + 1, line);
            fill(col - 1, line);
            fill(col, line + 1);
            fill(col, line - 1);
        };
        fill(x, y);
        bodies.push(solid(type, outline(mask.map((r) => r.join('')))));
    }));
    return `<g transform="translate(0 ${FLOOR - rows.length * CELL})">${bodies.join('')}</g>`;
}

// Clip copies of the same continuous silhouettes at the clear boundaries.
// A body keeps its original lighting when a line is cut out of it.
function cascadeLayers(pile) {
    const band = (name, bottom, height) => `
        <clipPath id="sb-band-${name}"><rect x="-1" y="${FLOOR - (bottom + height) * CELL}"
            width="202" height="${height * CELL}"/></clipPath>
        <use href="#sb-pile" clip-path="url(#sb-band-${name})"/>`;
    return `<defs><g id="sb-pile">${pile}</g></defs>
        <g class="landing__floor">${band('base', 0, 1)}</g>
        <g class="landing__pair">${band('pair', 1, 2)}</g>
        <g class="landing__banks">
            <g class="landing__floor">${band('third', 3, 1)}</g>
            <g class="landing__peaks">${band('peaks', 4, 12)}</g>
        </g>`;
}

function bank() {
    const ticks = Array.from({ length: 15 }, (_, i) => {
        const height = CELL * (i + 1);
        const length = i % 5 === 0 ? 6 : 2;
        return `M-4 ${height}h-${length}M204 ${height}h${length}`;
    });
    return `<path d="M-1 0V312Q-1 321 8 321H192Q201 321 201 312V0"
        fill="url(#sb-window)" stroke="url(#sb-bank)" stroke-width="1.2"/>
        <path d="${ticks.join('')}" stroke="url(#sb-bank)" stroke-width=".85"/>
        <ellipse cx="100" cy="322" rx="133" ry="3" fill="url(#sb-glint)"/>
        <use href="#sb-joint" x="-1" y="220"/><use href="#sb-joint" x="201" y="120"/>`;
}

// Short refracted streaks follow each run of colour across the surface.
function mirror(rows) {
    return rows.slice(0, 4).map((band, n) => {
        const paths = Array.from(band.matchAll(/([A-Z])\1*/g), (match, index) => {
            const [run, type] = match;
            const offset = (index * 7 + n * 13) % 12;
            const x = match.index;
            const y = FLOOR + 5 + n * 7 + (offset % 3);
            return `<path d="M${x * CELL + offset} ${y}h${run.length * CELL - offset}m-13 3h7"
                stroke="${HUES[type]}" stroke-width="1.4"/>`;
        });
        return `<g opacity="${[0.36, 0.21, 0.12, 0.06][n]}">${paths.join('')}</g>`;
    }).join('');
}

function stack({
    rows, piece, x, y,
}, cascade) {
    const points = outline(piece.map((r) => r.replace(/[A-Z]/g, '#')));
    const type = piece[0].replaceAll('.', '')[0];
    const width = piece[0].length * CELL;
    const pile = settled(rows);
    return `${bank()}
        <g>
            <g class="landing__position">${cascade ? cascadeLayers(pile) : pile}</g>
            <g transform="translate(${x * CELL} ${y * CELL})">
                <g class="landing__trace">
                    <rect y="${-y * CELL}" width="${width}" height="${y * CELL}"
                        fill="url(#sb-drop-light)" opacity=".34"/>
                    <polygon points="${points}" fill="url(#sb-body-${type})" opacity=".36"/>
                </g>
                <g class="landing__stone" style="--lift:${(2 - y) * CELL}px">
                    <rect x="0" y="-65" width="${width}" height="70" fill="url(#sb-drop-light)"/>
                    <ellipse cx="${width / 2}" cy="14" rx="${width * 1.15}" ry="42"
                        opacity=".42" fill="url(#sb-glint)"/>
                    ${solid(type, points)}
                    <use href="#sb-joint" x="${piece[0].search(/[^.]/) * CELL + 4}" y="1"/>
                </g>
            </g>
            <g class="landing__mirror">${mirror(rows)}</g>
        </g>`;
}

/** One decorative diagram at a time. Text and controls stay in the regular menu. */
export function landingIllustration(mode) {
    const views = MENU_POSITIONS[mode];
    if (!Array.isArray(views)) return '';
    const paired = views.length > 1;
    const markup = views.map((view, index) => (
        `<g transform="translate(${index * 246} 0)">${stack(view, mode === 'single')}</g>`
    )).join('');
    return `<svg class="landing${paired ? ' landing--pair' : ''}" aria-hidden="true" focusable="false"
        viewBox="-26 -12 ${paired ? 498 : 252} 372"><defs>${MATERIAL}</defs>${markup}</svg>`;
}
