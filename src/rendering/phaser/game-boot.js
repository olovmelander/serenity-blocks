// Phaser 4.2.1 enables every texture compression extension in WebGLRenderer.init.
// Board graphics and ordinary images need none of them. Preserve Phaser's full
// context-specific table for any loader that does request compressed textures.
function deferCompression(renderer, discover) {
    let formats;
    Object.defineProperty(renderer, 'compression', {
        configurable: true,
        enumerable: true,
        get() {
            formats ??= discover.call(this);
            return formats;
        },
        // init assigns undefined below. Context recovery writes a fresh table.
        set(value) { formats = value; },
    });
}

export function createPhaserGame(Phaser, config) {
    const api = Phaser.Renderer?.WebGL?.WebGLRenderer?.prototype;
    const method = api && Object.getOwnPropertyDescriptor(api, 'getCompressedTextures');
    if (Phaser.VERSION !== '4.2.1' || !method?.writable || typeof method.value !== 'function') {
        return new Phaser.Game(config);
    }

    // Phaser constructs the renderer between preBoot and postBoot with no
    // per-game factory. Match just this synchronous boot by callback identity.
    // Unrelated games and deferred DOM boots retain Phaser's normal discovery.
    const discover = method.value;
    const before = config.callbacks?.preBoot;
    function preBoot(game) {
        before?.call(this, game);
    }
    let pending = true;
    api.getCompressedTextures = function getCompressedTextures() {
        if (!pending || this.game?.config?.preBoot !== preBoot) return discover.call(this);
        pending = false;
        deferCompression(this, discover);
        return undefined;
    };
    try {
        return new Phaser.Game({ ...config, callbacks: { ...config.callbacks, preBoot } });
    } finally {
        api.getCompressedTextures = discover;
    }
}
