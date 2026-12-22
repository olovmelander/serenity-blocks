/**
 * The ascent from Earth Core. Each stop represents one chapter. A small bead on
 * its rim corresponds to one level, in registry order from the top clockwise.
 * The menu only reads a save. Navigation still belongs to the playable map.
 */
const STOPS = [
    [48, 362], [158, 341], [227, 274], [156, 233],
    [73, 203], [53, 123], [138, 82], [233, 42],
];
const ROUTE = 'M48 362C157 362 250 302 227 274S100 229 73 203S42 141 53 123S88 93 138 82S208 64 233 42';

function chapterMark({ levels }, index, active, cleared, next) {
    const [x, y] = STOPS[index];
    const current = index === active;
    const complete = levels.length > 0 && levels.every((id) => cleared.has(id));
    const radius = current ? 31 : 21;
    const inactiveHue = complete ? '#87f1de' : '#a8becf';
    const hue = current ? '#ffcd80' : inactiveHue;
    const beads = levels.map((id, i) => {
        const angle = ((i / levels.length) * 2 - 0.5) * Math.PI;
        const cx = (radius * Math.cos(angle)).toFixed(2);
        const cy = (radius * Math.sin(angle)).toFixed(2);
        const fill = cleared.has(id) ? hue : '#071d27';
        const pointed = id === next;
        return `<circle cx="${cx}" cy="${cy}" r="${pointed ? 4.2 : 2.45}" stroke="${hue}"
            fill="${pointed ? '#fff7dd' : fill}" stroke-width="1.25"/>`;
    });
    const halo = '<circle r="65" fill="url(#route-light)"/>'
        + '<circle r="39" fill="none" stroke="#ffe0a6" stroke-dasharray="1 3.9"/>';
    return `<g transform="translate(${x} ${y})">
        ${current ? halo : ''}
        <circle r="${radius}" fill="#071d27" stroke="${hue}" stroke-opacity=".6"/>
        <circle r="${radius - 6}" fill="${hue}" fill-opacity="${current ? 1 : 0.09}"/>
        ${beads.join('')}
        <text y="0.35em" text-anchor="middle" fill="${current ? '#122636' : hue}"
            font-size="${current ? 28 : 18}" font-weight="650">${index + 1}</text>
    </g>`;
}

export function chapterRoute(chapters, activeChapter, { completedIds = new Set(), currentLevel = 1 } = {}) {
    if (!chapters.length || chapters.length > STOPS.length) return '';
    const active = Math.max(0, chapters.findIndex((c) => c.id === activeChapter));
    const orbs = chapters.flatMap((c) => c.levels);
    const count = orbs.filter((id) => completedIds.has(id)).length;
    return `<svg class="chapter-route" viewBox="0 0 280 410" role="img" focusable="false"
        aria-label="Chapter ${active + 1} of ${chapters.length}. ${count} of ${orbs.length} orbs cleared.">
        <defs>
            <radialGradient id="route-light">
                <stop stop-color="#ffce76" stop-opacity=".85"/>
                <stop offset="1" stop-color="#ffce76" stop-opacity="0"/>
            </radialGradient>
        </defs>
        <path d="${ROUTE}" fill="none" stroke="#031621" stroke-width="3" opacity=".7"/>
        <path d="${ROUTE}" fill="none" stroke="#fff1d2" stroke-width="1.4" stroke-dasharray="3 4"/>
        ${chapters.map((c, i) => chapterMark(c, i, active, completedIds, currentLevel)).join('')}
    </svg>`;
}
