/**
 * @fileoverview The game's one icon set: own-designed line SVGs, never emojis or stock icons.
 *
 * Every glyph inherits the element's text colour (`stroke: currentColor`). Use `csIcon(name)`
 * to get an `<svg>` string for innerHTML, `csIconEl(name)` for a DOM node, or `csIconInner(name)`
 * for the shapes alone when a surface builds its own `<svg>` (mp-sheet.js, the Odyssey orb art).
 * All icons share a 24×24 viewBox, 1.8 stroke, round caps/joins, so they read as one family.
 *
 * The filled mass gives a mark its silhouette. A cut through it exposes the ground
 * behind the icon. Fine strokes carry the second read (water, trajectory or walls).
 * Static copies in index.html are checked against these paths by keystone-glyphs.
 */

const ink = (d) => `<path fill="currentColor" fill-rule="evenodd" stroke="none" d="${d}"/>`;
const line = (d) => `<path d="${d}"/>`;

const PATHS = {
    // A stack, an open shaft, a waiting socket. Keep at least two units of air between solids.
    'mode-single': line('M3 4v14q0 3 3 3h12q3 0 3-3V4') + ink('M6 13h4V9h4v4h4v5H6ZM10 2h4v4h-4Z'),
    'mode-infinity': line('M4 3v6m0 4v8M20 3v6m0 4v8M9 17h6M9 7l3-4 3 4') + ink('M8 10h8v4H8Z'),
    'mode-stillfall': line('M2 14h6.5v5h7v-5H22') + ink('M4 3h16v5h-5.5v5h-5V8H4Z'),
    'mode-local': line('M2 3v14q0 3 3 3h2q3 0 3-3V3m4 0v14q0 3 3 3h2q3 0 3-3V3') + ink('M4.5 12q0-1.5 1.5-1.5T7.5 12v5h-3ZM16.5 8q0-1.5 1.5-1.5T19.5 8v9h-3Z'),
    'mode-online': line('M3 9a9.5 9.5 0 0 1 18 0M3 15a9.5 9.5 0 0 0 18 0M12 3q-7 9 0 18 7-9 0-18M6 12h12') + ink('M1 9h5v6H1ZM18 9h5v6h-5Z'),
    'mode-serenity': line('M2 14q4-2 10 0t10 0M4 19q3-2 8 0t8 0') + ink('M5 10a7 7 0 0 1 14 0Q12 8 5 10Z'),
    'mode-sukha': line('M3 11q0 9 9 9t9-9M8 6q-3 5 4 10 7-5 4-10') + ink('M12 1q-5 6 0 11 5-5 0-11Z'),
    'mode-odyssey': line('M2 20h6v-5h5v-5h4') + ink('M18 1l1.5 4L23 7l-3.5 1.5L18 13l-2-4.5L12 7l4-2ZM12 21l6-6 4 6Z'),

    // Destinations
    bookmark: ink('M5 2h14v20l-7-5-7 5ZM8 5v3h8V5Z'),
    records: line('M2 21h20') + ink('M3 19v-6q0-2 2-2h1q2 0 2 2v6Zm6.5 0V6q0-2 2-2h1q2 0 2 2v13Zm6.5 0v-8q0-2 2-2h1q2 0 2 2v8Z'),
    'import-file': line('M3 11v6q0 4 4 4h10q4 0 4-4v-6M3 15h5q4 4 8 0h5')
        + ink('M10.5 2h3v6H18l-6 6-6-6h4.5Z'),
    'export-file': line('M3 11v6q0 4 4 4h10q4 0 4-4v-6M3 15h5q4 4 8 0h5')
        + ink('M10.5 13h3V7H18l-6-6-6 6h4.5Z'),
    trash: line('M3 6h18M8.5 5.5V4q0-2 2-2h3q2 0 2 2v1.5')
        + ink('M5 8h14l-1 11q-.25 3-3 3H9q-2.75 0-3-3Zm4 2 .5 9h1.7L11 10Zm4 0-.2 9h1.7l.5-9Z'),
    replays: line('M4 7a9 9 0 1 1-1 8M3 3v6h6') + ink('M10 7.5v9l7-4.5Z'),
    settings: line('M2 6.5h9m7 0h4M2 17.5h3m7 0h10') + ink('M10.7 6.5a3.8 3.8 0 1 1 7.6 0 3.8 3.8 0 0 1-7.6 0ZM4.7 17.5a3.8 3.8 0 1 1 7.6 0 3.8 3.8 0 0 1-7.6 0Z'),
    vista: line('M2 11Q12-2 22 11Q12 23 2 11ZM5 19q3-1 7 0t7 0')
        + ink('M12 6q.4 4.5 4.5 5Q12.4 11.5 12 16q-.4-4.5-4.5-5Q11.6 10.5 12 6Z'),
    panorama: line('M2 5Q12 8.5 22 5V19Q12 15.5 2 19ZM3 14l5-4 5 5 4-3 5 4')
        + ink('M14 9a1.6 1.6 0 1 1 3.2 0A1.6 1.6 0 1 1 14 9'),
    themes: line('M3 19V9a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v10Z') + ink('M3 18l6-8 4 5 3-3 5 6ZM14 9a2 2 0 1 1 4 0 2 2 0 0 1-4 0'),
    breathing: line('M3 8c0-6 7-7 8-2 1 6-7 5-7 10 0 4 5 5 7 2M21 16c0 6-7 7-8 2-1-6 7-5 7-10 0-4-5-5-7-2'),
    note: line('M9 17V6l11-3v12') + ink('M8 6l12-3v4L8 10ZM2 18a4 3.4-20 1 0 8-1 4 3.4-20 1 0-8 1M13 16a4 3.4-20 1 0 8-1 4 3.4-20 1 0-8 1'),
    lotus: line('M2 12q1 9 10 9t10-9M2 12l5 2m15-2-5 2') + ink('M12 2l6 8-6 8-6-8ZM12 7l-2 3 2 3 2-3Z'),

    // Living worlds
    wave: line('M2 17q4 3 10 1t10-5M2 12c6 0 6-9 13-9 4 0 6 3 5 6-2-3-7-2-7 1s4 4 6 2') + ink('M3 15q5-1 8-6-1 6 4 6-6 3-12 0'),
    moon: line('M19 15A9 9 0 0 1 8 4a9 9 0 1 0 12 11Z') + ink('M17 2l1.5 4L22 7l-3.5 1-1.5 4-1.5-4L12 7l3.5-1Z'),
    leaf: line('M3 21 15 9') + ink('M4 16Q2 4 21 3q0 18-13 17l8-8-2-2Z'),
    tree: line('M12 14v8M5 21h14') + ink('M12 1l8 11h-4l5 6H3l5-6H4Z'),
    flower: ink('M12 5C16-3 25 6 19 11 28 16 17 26 12 19 7 26-4 16 5 11-1 6 8-3 12 5ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'),
    cloud: line('M6 18a4 4 0 1 1 1-8 6 6 0 0 1 12 1q6 4 0 7Z') + ink('M5 14h9v2H5Z'),
    bolt: ink('M14 1 3 14h7l-1 9 12-14h-8Z'),
    flame: ink('M12 1q12 12 7 18Q12 25 5 19q-4-6 2-12l2 5q4-5 3-11ZM12 12q-6 8 0 8t0-8Z'),
    star: line('M12 2 15 8.5 22 10 17 15l1 7-6-3.5L6 22l1-7-5-5 7-1.5Z'),

    // Competition
    'match-start': line('M3 21l4-4M2 16l2-2m4 8 2-2') + ink('M7 12Q12 2 22 2 22 12 12 17l-2-2Zm7-4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2 10l5-4h2l-3 5ZM13 18l5-3v2l-4 5Z'),
    crown: line('M4 21h16M2 6l6 5 4-8 4 8 6-5-2 11H4Z'),
    'crown-solid': ink('M1 5l7 6 4-9 4 9 7-6-3 15H4Z'),
    trophy: line('M7 5H2q0 7 6 7m9-7h5q0 7-6 7m-4 2v5m-6 2h12') + ink('M6 3h12v5q0 7-6 7T6 8ZM9 6h2v5H9Z'),
    'chart-up': line('M3 3v18h18M6 15l5-6 4 3 6-8') + ink('M15 3h7v7Z'),
    'crossed-swords': line('M3 21l7-7m-6 1 5 5m12 1-7-7m1 6 5-5') + ink('M2 2l6 2 10 12-2 2L4 8ZM22 2l-2 6-5 4-3-3 4-5Z'),
    skull: ink('M5 18q-8-16 7-16t7 16h-2v4h-3v-4h-4v4H7v-4Zm1-9 5 2q-4 7-5-2Zm12 0-5 2q4 7 5-2Zm-6 4-2 3h4Z'),
    'line-stack': line('M2 21h20') + ink('M3 17h18v2H3Zm0-5h18v3H3Zm0-5h8v3H3Zm10-5h8v8h-8Z'),
    burst: line('M12 2v2m0 16v2M2 12h2m16 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2') + ink('M12 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z'),
    inbox: line('M6 8l-4 7v5h20v-5l-4-7M3 15h5l2 2h4l2-2h5') + ink('M10 2h4v6h3l-5 5-5-5h3Z'),
    chain: line('M9 15l6-6M6 11l-2 2a5 5 0 0 0 7 7l3-3M10 7l3-3a5 5 0 0 1 7 7l-2 2'),
    folder: line('M2 19V5h7l2 3h11v11Z') + ink('M4 12h16v5H4Z'),
    home: ink('M1 12 12 2l11 10h-4v9h-5v-7h-4v7H5v-9Z'),
    power: line('M6 5a9 9 0 1 0 12 0') + ink('M10.5 1h3v12h-3Z'),
    map: line('M2 6l6-3 8 3 6-3v15l-6 3-8-3-6 3ZM8 3v15m8-12v15'),
    potato: line('M5 10Q13-1 19 9t-6 12Q0 22 5 10ZM18 3l2-2m0 5 2-1') + ink('M8 12h3v3H8Zm5-4h2v2h-2Zm1 7h2v2h-2Z'),
    charm: '<rect x="5.25" y="5.25" width="13.5" height="13.5" rx="1" transform="rotate(45 12 12)"/><path d="M12 9l3 3-3 3-3-3Z"/>',
    target: line('M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0') + ink('M10 10h4v4h-4Z'),
    gem: line('M2 9l5-6h10l5 6-10 12ZM2 9h20M12 3 8 9l4 12 4-12Z'),
    balance: line('M12 3v18M6 21h12M3 7l18-2M5 8l-3 7h6Zm14-2-3 7h6Z'),
    shield: line('M12 2 3 5v6q0 6 9 11 9-5 9-11V5Z') + ink('M12 6v12q6-4 6-10Z'),
    sprout: line('M12 21V11M4 21h16') + ink('M11 15Q1 14 2 5q10 0 9 10ZM13 11Q12 2 22 2q0 9-9 9'),
    breath: line('M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h9a3 3 0 1 1-3 3'),
    cycle: line('M20 9A9 9 0 1 0 21 14') + ink('M14 10h8V2Z'),
    clock: line('M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0') + ink('M11 5h2v6l4 3-2 2-4-4Z'),
    'sukha-base': line('M2 13q10 16 20 0M2 9q5-3 10 0t10 0') + ink('M8 12q4 8 8 0ZM10 2h4v4h-4Z'),

    // Transport
    play: ink('M6 3v18l15-9Z'),
    pause: ink('M5 6q0-2 2-2h1q2 0 2 2v12q0 2-2 2H7q-2 0-2-2ZM14 6q0-2 2-2h1q2 0 2 2v12q0 2-2 2h-1q-2 0-2-2Z'),
    stop: ink('M7 4h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3V7q0-3 3-3Z'),
    prev: line('M4 4v16') + ink('M20 3 6 12l14 9Z'),
    next: line('M20 4v16') + ink('M4 3l14 9-14 9Z'),
    volume: line('M16 9q3 3 0 6m3-10q6 7 0 14') + ink('M2 9h4l7-6v18l-7-6H2Z'),
    mute: line('M16 9l6 6m-6 0 6-6') + ink('M2 9h4l7-6v18l-7-6H2Z'),
    equalizer: line('M3 10v4m4-8v12m5-16v20m5-15v10m4-8v6'),
    gamepad: line('M3 9q1-6 6-4h6q5-2 6 4l1 7q0 6-6 0H8q-6 6-6 0Zm3 1h4m-2-2v4') + ink('M14 10h2v2h-2Zm3-2h2v2h-2Z'),

    // Collections
    mountain: line('M2 20l9-16 5 8 2-3 5 11ZM7 11l4 2 3-3') + ink('M10 20l5-7 5 7Z'),
    snowflake: line('M12 2v20M3 7l18 10M3 17 21 7M8 4l4 3 4-3M8 20l4-3 4 3'),
    sun: line('M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1') + ink('M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0'),
    sunrise: line('M3 16h18M7 20h10M12 2v3M4 6l2 2m14-2-2 2') + ink('M6 13a6 6 0 0 1 12 0Z'),
    droplet: line('M12 2C10 6 5 10 5 15a7 7 0 1 0 14 0c0-5-5-9-7-13Z') + ink('M9 12q0 5 5 6-7 2-5-6'),
    aurora: line('M2 18Q6 1 12 8t10-5M6 21Q8 9 14 13t8-2M11 21q2-4 6-2t5-1'),
    galaxy: line('M2 15C6 3 19 1 18 10M22 9C18 21 5 23 6 14') + ink('M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'),
    spiral: line('M12 12q-2-3 1-4c6-1 6 8-1 9C1 18 2 3 12 3c13 0 12 18-1 18'),
    island: line('M2 20q10-8 20 0M10 17Q7 7 13 6') + ink('M11 7Q5 1 2 9l8-1-6 6q6 0 7-6l6 5-2-6 7 1Q18 0 11 7'),
    temple: line('M12 2v3M3 21h18M7 16v5m10-5v5') + ink('M1 15l11-5 11 5ZM3 9l9-5 9 5Z'),
    city: line('M2 21V9h6V3h8v10h6v8Z') + ink('M5 13h3v5H5Zm6-7h2v3h-2Zm0 5h2v3h-2Zm0 5h2v3h-2Zm6 0h3v3h-3Z'),
    bamboo: line('M8 3v18M5 8h6m-6 7h6M16 13v9') + ink('M10 13Q12 4 22 4q-3 8-12 9ZM6 14Q1 13 1 8Z'),
    'ocean-tide': line('M2 8q5-5 10 0t10 0M2 13q5-5 10 0t10 0M2 18q5-5 10 0t10 0'),
    wolf: ink('M2 2l7 5h6l7-5-2 13-8 8-8-8Zm4 8 5 2v3Zm12 0-5 2v3Zm-8 7 2 3 2-3Z'),
    fish: line('M7 12q7-11 15 0-8 11-15 0Z') + ink('M8 12 2 6v12ZM15 10h3v3h-3Z'),
    jellyfish: line('M5 15q3 1 1 5m5-5q3 1 1 7m5-7q3 1 1 5') + ink('M2 13q0-11 10-11t10 11ZM6 10h2l2-5q-4 1-4 5'),
    lantern: line('M8 4h8M8 19h8m-4 0v3M5 7h14v9H5Z') + ink('M10 9h4v5h-4Z'),
    candle: line('M7 11h10v10H7ZM4 21h16') + ink('M12 1q6 8 0 8t0-8Z'),
    palette: line('M21 10q0 3-5 3t-3 5q2 5-5 2C-1 16 2 3 12 3q8 0 9 7Z') + ink('M6 11h3v3H6Zm3-5h3v3H9Zm6 1h3v3h-3Z'),
    dice: line('M3 3h18v18H3Z') + ink('M6 6h3v3H6Zm4.5 4.5h3v3h-3ZM15 15h3v3h-3Z'),

    // Actions and states
    check: line('M3 12l6 6L21 5'),
    lock: line('M7 10V7a5 5 0 0 1 10 0v3') + ink('M4 10h16v12H4Zm7 3v5h2v-5Z'),
    headphones: line('M3 13q0-10 9-10t9 10') + ink('M2 12h6v9H5q-3 0-3-3ZM22 12h-6v9h3q3 0 3-3Z'),
    sliders: line('M6.5 2v9m0 7v4M17.5 2v4m0 7v9') + ink('M2.7 14.5a3.8 3.8 0 1 1 7.6 0 3.8 3.8 0 0 1-7.6 0ZM13.7 9a3.8 3.8 0 1 1 7.6 0 3.8 3.8 0 0 1-7.6 0Z'),
    display: line('M2 3h20v14H2Zm10 14v4m-5 0h10') + ink('M5 6h5v5H5Z'),
    visual: line('M2 12q10-15 20 0-10 15-20 0Z') + ink('M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 9h2v2h-2Z'),
    keyboard: line('M2 5h20v14H2ZM8 15h8') + ink('M5 8h2v3H5Zm4 0h2v3H9Zm4 0h2v3h-2Zm4 0h2v3h-2Z'),
    tip: line('M9 17q-9-10 0-14t9 8l-3 6ZM10 21h4') + ink('M11 8h2v6h-2Z'),
    code: line('M8 6l-6 6 6 6m8-12 6 6-6 6m-2-16-4 20'),
    document: line('M5 2h10l5 5v15H5Zm9 1v5h5M8 12h9m-9 4h6'),
    close: line('M5 5l14 14M5 19 19 5'),
    chevron: line('M9 5l7 7-7 7'),
    plus: line('M3 12h18M12 3v18'),
    minus: line('M3 12h18'),
    watch: line('M2 12q10-15 20 0-10 15-20 0Z') + ink('M10 8v8l6-4Z'),
    join: line('M14 3h7v18h-7M2 12h14m-5-5 5 5-5 5'),
    dropin: line('M3 15v6h18v-6') + ink('M10 2h4v8h5l-7 7-7-7h5Z'),
    copy: line('M6 16H3V3h13v3M8 8h13v13H8Z'),
    send: line('M2 10l20-8-8 20-3-9Zm9 3 6-6'),
    human: line('M3 21q0-8 9-8t9 8Z') + ink('M7 7a5 5 0 1 0 10 0A5 5 0 1 0 7 7'),
    bot: line('M3 7h18v13H3Zm9 0V3m-2 0h4') + ink('M6 11h4v4H6Zm8 0h4v4h-4Z'),
    invite: line('M2 21q0-8 8-8 4 0 5 2m4-6v7m-3.5-3.5h7') + ink('M5 7a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0'),
    leave: line('M10 3H3v18h7M8 12h14m-5-5 5 5-5 5'),
    remove: line('M2 21q0-8 8-8 4 0 5 2m2-6 5 5m-5 0 5-5') + ink('M5 7a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0'),
    search: line('M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0') + ink('M14 16l2-2 6 6-2 2Z'),
    people: line('M2 21q0-8 7-8t7 8m-1-8q7 0 7 7') + ink('M4 7a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M14 4q6-1 6 4t-6 3q3-4 0-7'),
    rematch: line('M2 11q1-7 9-7h9m-4 4 4-4-3-3M22 13q-1 7-9 7H4m4-4-4 4 3 3'),
    info: line('M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0') + ink('M10.5 6h3v3h-3Zm0 5h3v7h-3Z'),
    alert: line('M12 2 1 21h22Z') + ink('M11 9h2v5h-2Zm0 7h2v2h-2Z'),
    error: line('M7 2h10l5 5v10l-5 5H7l-5-5V7ZM8 8l8 8m0-8-8 8'),
};

/** One drawing per thing: these names are the same glyph under the words other surfaces use. */
PATHS.refresh = PATHS.cycle;

// At a two-thirds scale, open the counters and drop the internal engraving.
const SMALL = {
    'import-file': line('M3 11v6q0 4 4 4h10q4 0 4-4v-6M3 15h5q4 4 8 0h5')
        + ink('M10.5 2h3v6H18l-6 6-6-6h4.5Z'),
    'export-file': line('M3 11v6q0 4 4 4h10q4 0 4-4v-6M3 15h5q4 4 8 0h5')
        + ink('M10.5 13h3V7H18l-6-6-6 6h4.5Z'),
    trash: line('M3 5.5h18M9 4V2.5h6V4') + ink('M5 8h14l-1 11q-.2 3-3 3H9q-2.8 0-3-3Zm6 2v9h2v-9Z'),
    gamepad: line('M3 8q1-4 5-3h8q4-1 5 3l1 9q0 5-6-1H8q-6 6-6 1Z') + ink('M6 9h5v4H6Zm9-1h3v3h-3Z'),
    breathing: line('M10 6C1-3 0 18 10 10M14 18c9 9 10-12 0-4M3 17q2 6 7 2M21 7q-2-6-7-2'),
    'mode-sukha': line('M2 11q2 10 10 10t10-10') + ink('M12 1q-8 8 0 15 8-7 0-15'),
    'mode-online': line('M3 7a10 10 0 0 1 18 0M3 17a10 10 0 0 0 18 0M6 12h12')
        + ink('M1 9h6v6H1ZM17 9h6v6h-6Z'),
    'match-start': line('M3 21l4-4') + ink('M6 12Q12 2 22 2 22 12 12 18ZM2 10l6-6-3 7ZM13 19l7-3-6 6Z'),
    bookmark: ink('M5 2h14v20l-7-5-7 5Z'),
};

/**
 * @param {string} name  icon key (falls back to lotus)
 * @param {number} [size=22] px width/height
 * @param {string} [cls=''] extra class on the svg
 * @returns {string} inline <svg> markup
 */
export function csIcon(name, size = 22, cls = '') {
    const inner = (size <= 16 && SMALL[name]) || PATHS[name] || PATHS.lotus;
    return `<svg class="cs-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

/** DOM-node variant. */
export function csIconEl(name, size = 22, cls = '') {
    const span = document.createElement('span');
    span.innerHTML = csIcon(name, size, cls);
    return span.firstChild;
}

/**
 * A glyph's shapes without the `<svg>`, for a surface that builds its own element.
 * @param {string} name icon key (falls back to lotus)
 * @returns {string}
 */
export function csIconInner(name) {
    return PATHS[name] || PATHS.lotus;
}

export const COSMIC_ICON_NAMES = Object.keys(PATHS);
