/** Export the game's exact facet order, including the diadem, to Blender. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// The game loads the baked performance through Vite. Its own output needn't
// exist to export a new rest mesh, so skip that data in this offline tool.
registerHooks({
    resolve(specifier, context, next) {
        return specifier === './assets/emergence.json'
            ? { shortCircuit: true, url: 'data:text/javascript,export default {}' }
            : next(specifier, context);
    },
});
const { buildChrysalisGeometry } = await import('../../src/themes/vesper-chrysalis/vesper-chrysalis-relic.js');

const dir = new URL('../../.artifacts/vesper/', import.meta.url);
mkdirSync(dir, { recursive: true });
const { position, aGem } = buildChrysalisGeometry().attributes;
writeFileSync(new URL('cut.json', dir), JSON.stringify({
    xyz: Array.from(position.array), id: Array.from(aGem.array),
}));
