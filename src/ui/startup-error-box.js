// Both the background and Phaser can fail to acquire a context. Keep the
// original message in Show details and give the player the same next steps.
export function explainGraphicsFailure(lead, error) {
    if (lead && /^Cannot create WebGL context\b/i.test(error?.message)) {
        lead.textContent = 'WebGL is unavailable. Enable graphics acceleration or update your graphics driver.';
    }
}

/**
 * The last-resort box when bootstrap() throws after the startup shell is gone. The
 * message is text, not markup, and a release build has no console to point at, so it
 * offers a restart instead (audit BOOT-02). It is the startup shell's failure panel
 * (index.html, main.css `.startup-failure`): one plain sentence, Restart, and the error
 * folded behind Show details.
 * @param {unknown} error
 * @returns {HTMLElement}
 */
export function showStartupErrorBox(error) {
    const make = (tag, className, text = '') => {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    };
    const box = make('div', 'startup-failure startup-failure--late sb-panel');
    box.setAttribute('role', 'alert');
    const title = make('h2', 'startup-failure__title', 'Serenity Blocks could not start');
    const sentence = 'Something went wrong while the game was starting. Restarting usually fixes it.';
    const lead = make('p', 'startup-failure__lead', sentence);
    explainGraphicsFailure(lead, error);
    const restart = make('button', 'sb-btn sb-btn--primary startup-failure__restart', 'Restart');
    restart.type = 'button';
    restart.addEventListener('click', () => window.location.reload());
    const details = make('details', 'startup-failure__details');
    const summary = make('summary', 'startup-failure__summary', 'Show details');
    const text = (error instanceof Error ? error.message : '') || String(error);
    const message = make('pre', 'startup-failure__detail', text);
    details.append(summary, message);
    box.append(title, lead, restart, details);
    document.body.appendChild(box);
    restart.focus();
    return box;
}
