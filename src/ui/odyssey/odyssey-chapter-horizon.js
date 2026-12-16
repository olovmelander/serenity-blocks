/**
 * Pen drawings for the eight chapter titles. The long hairline is the
 * same horizon in both appearances, at map scale and at a full arrival.
 * The surrounding chapter supplies the ink. No image fetch on a crossing.
 */
const HORIZONS = [
    // The lake and the two shoulders of the shaft.
    `<path d="M22 24h19l9-10 6 3 6-10 7 11 8 6m38 0 7-6 7-14 3 9 6-2 4 9 8 4h15"/>
    <path d="M43 24l16-5 3-10 1 11 12 4m41 0 10-7 3-10 1 15 13 2" fill="currentColor" opacity=".27"/>
    <path d="M72 24h42M85 24q-2-12-10-10 9-5 15 8c0-22 8-7 6-20 8 10-4 9 0 20q4-10 11-9-5 2-6 11M69 28h25m4 0h19m-35 4h20"/>`,
    // A fluke above the swell.
    `<path d="M20 24h22q8 0 12-4c9-7 10 5 24 4l8-1m16 0c19 7 24-11 34-3q4 4 17 4h14"/>
    <path d="M89 24C87 10 74 20 66 5c12 5 19-4 28 8 9-12 16-3 28-8-8 15-21 5-23 19" fill="currentColor" fill-opacity=".26"/>
    <path d="M73 9q13 6 19 11M82 26q11-4 23 0M48 28q11-4 24 0m35 0q14-5 25-2M70 31q9-3 17 0t21 0"/>
    <circle cx="127" cy="12" r="1.7"/><circle cx="60" cy="9" r="1"/>`,
    // The island and its double bow.
    `<path d="M19 24h30l8-6 6 3L77 8l13 14 9-8 9 9 9-4 14 5h37M79 24a32 32 0 0 1 61 0m-55 0a26 26 0 0 1 49 0"/>
    <path d="M57 24l20-15-9 13 10-4 16 6m14 0 4-6-2 1 5-7 4 7-2-1 4 6" fill="currentColor" opacity=".55"/>
    <path d="M52 27h39m8 0h36m-65 4h34M42 10l5 2 4-4m-9 7 3 1 3-2"/>`,
    // The summit and its wind banner.
    `<path d="M19 24h24L63 9l8 6 8-2L92 3l18 15 11-9 20 15h28M50 24l15-10 4 6 23-17-12 21m14-15 1 7 8 8m7 0 11-15-4 11 12 4M46 28h56m6 0h21"/>
    <path d="M76 17 92 3l-5 8-5 2-2 5m12-8 2 8-9 6m33-4 4-8 11 12" fill="currentColor" opacity=".42"/>
    <path d="M87 4C72 4 75 1 61 4m18 2-14 1" opacity=".68"/>`,
    // The moon over the cloud sea.
    `<path d="M20 24h33q2-9 12-7c4-10 19-8 19 4q6-2 9 3h7q5-7 14-4c3-10 18-11 22 3h29M44 28h53m7 0h26m-58 4h38"/>
    <path d="M101 2a10 10 0 1 0 8 13 11 11 0 0 1-8-13Z" fill="currentColor" fill-opacity=".45"/>
    <path d="M48 13 76 2M42 13l15-4m63-3h6m-3-3v6m18 4h4m-2-2v4"/>`,
    // The giant and its moons.
    `<path d="M20 24h32M131 24h34M80 10a14 14 0 0 1 26 4M79 17a14 14 0 0 1 1-7m0 12a14 14 0 0 0 26-4"/>
    <path d="M79 15a14 14 0 0 1 24-7 20 20 0 0 0-19 9m2 6 19-7a13 13 0 0 1-19 7" fill="currentColor" opacity=".45"/>
    <path d="M79 14C44 30 82 24 97 19s48-21 8-11m-1 3c31-7-31 16-29 10"/>
    <circle cx="54" cy="13" r="3"/><circle cx="126" cy="26" r="2"/><circle cx="139" cy="9" r="1.4"/>`,
    // The folded light on either side of the shadow.
    `<path d="M20 24h32l88-13M46 28l94-14m-62 6c-2-17 19-26 28-7M84 23c5 12 26 9 26-6M54 19l23-3m32 4 28-4"/>
    <path d="M80 17c0-15 19-20 25-4-10-12-21-5-25 4M87 23q12 11 22-5c0 11-16 17-22 5" fill="currentColor"/>
    <path d="M37 24l25 1 17-1m27-1 18 1h42M72 11h-7m62 9h19" opacity=".7"/>`,
    // The Retrosun rises behind the spire.
    `<path d="M20 24h28V13h6v11h5V8h7v10h6v6h15l4-9 1-13 1 13 4 9h14V14h5V6h5v18h6V11h6v13h33M44 28h93m-64 4h36"/>
    <path d="M75 22a17 17 0 0 1 34 0M79 12h10m6 0h10m-28 4h11m9 0h10m-31 4h11m10 0h11m-56-2v3m10-10v4m67-1v5"/>
    <path d="M80 10q11-11 24 0" fill="currentColor" opacity=".6"/>`,
];

/** The drawing contains no text, titles are always native type. */
export function odysseyChapterHorizon(id) {
    const drawing = HORIZONS[id - 1];
    if (!drawing) return '';
    return `<svg class="ody-horizon" viewBox="0 0 184 36" aria-hidden="true" focusable="false"
        fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M1 24h28m122 0h32" opacity=".46"/>
        <path d="M12 22l2 2-2 2-2-2zm146 0 2 2-2 2-2-2z" fill="currentColor"/>
        ${drawing}
    </svg>`;
}
