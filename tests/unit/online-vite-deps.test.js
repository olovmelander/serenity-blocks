import { fileURLToPath } from 'node:url';
import { loadConfigFromFile } from 'vite';
import { expect, it } from 'vitest';

it('prebundles the recovery codec before a first online lobby can trigger a dev reload', async () => {
    const file = fileURLToPath(new URL('../../vite.config.js', import.meta.url));
    const loaded = await loadConfigFromFile({ command: 'serve', mode: 'development' }, file);
    expect(loaded.config.optimizeDeps.include).toContain('fflate');
    expect(loaded.config.optimizeDeps.exclude).not.toContain('fflate');
});
