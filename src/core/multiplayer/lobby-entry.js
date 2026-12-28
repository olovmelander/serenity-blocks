// @ts-check

// Steam keeps only one live Lobby object. Even leave and metadata writes
// target that object, so a superseded native request has to finish and
// release its lobby before the next request can use the same transport.
const opening = new WeakMap();
const owners = new WeakMap();

/** @param {any} mode */
export function cancelLobbyEntry(mode) {
    owners.delete(mode);
    mode._lobbyStartup?.release();
    mode._lobbyStartup = null;
}

/**
 * Serialize membership changes only. A slow name lookup or UI refresh
 * must not stop another invitation. Rejoining the same ID is a new attempt.
 * @param {any} mode
 * @param {() => Promise<string | void>} request
 * @param {string} [joinId] A create returns its new ID. A join already knows it.
 */
export function openLobby(mode, request, joinId) {
    const network = mode.steamNetworking;
    const current = () => owners.get(mode) === current && mode.steamNetworking === network;
    owners.set(mode, current);
    const startup = mode._lobbyStartup;
    if (startup) startup.selected = true;
    const run = async () => {
        if (startup) await startup.ready;
        if (!current()) return;
        try {
            const createdId = await request();
            if (current()) mode.currentLobbyId = joinId ?? createdId;
            else network.leaveLobby();
        } catch (error) {
            // Steam may have joined before an owner read or settings write failed.
            if (network.currentLobbyId) network.leaveLobby();
            if (current()) throw error;
        }
    };
    const previous = opening.get(network);
    const ready = previous ? previous.then(run, run) : run();
    opening.set(network, ready);
    const done = () => {
        if (opening.get(network) === ready) opening.delete(network);
    };
    ready.then(done, done);
    return { ready, current };
}
