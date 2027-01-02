import { themeCollectionDependencies } from './theme-collection-integration.js';

/** Wire the UI and board services that game modes receive from the running app. */
export function gameModeDependencies(app) {
    return {
        ...themeCollectionDependencies(app),
        phaserGame: app.phaserGame,
        soundManager: app.soundManager,
        themeManager: app.themeManager,
        prepareStillfallHud: async () => {
            const { installStillfallHud } = await import('./stillfall/stillfall-hud.js');
            installStillfallHud();
        },
        settingsManager: app.settingsManager,
        highScoreManager: app.highScoreManager,
        modalManager: app.modalManager,
        gamepadController: app.gamepadController,
        inputController: app.inputController,
        frameRateController: app.frameRateController,
        BoardSceneClass: app.BoardSceneClass || null,
        MultiplayerBoardSceneClass: app.MultiplayerBoardSceneClass || null,
        getMultiplayerPhysicsCallbacks: (...args) => app.getMultiplayerPhysicsCallbacks(...args),
    };
}
