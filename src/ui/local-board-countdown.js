// @ts-check

/** Owns the local board fade from the first visible count until the match leaves. */
export class LocalBoardCountdown {
    cancel() {
        const reveal = this.pending;
        if (!reveal) return;
        this.pending = null;
        if (reveal.frame != null) cancelAnimationFrame(reveal.frame);
        if (reveal.timer != null) {
            clearTimeout(reveal.timer);
            reveal.clearTransition();
        }
    }

    hide() {
        this.cancel();
        const container = document.getElementById('multiplayer-container');
        if (!container) return;

        container.style.transition = 'none';
        container.style.opacity = '0';
    }

    reveal({ fadeMs = 260 } = {}) {
        this.cancel();
        const container = document.getElementById('multiplayer-container');
        if (!container) return;

        container.style.transition = `opacity ${fadeMs}ms ease-out`;
        const { transition } = container.style;
        const reveal = {
            frame: null,
            timer: null,
            clearTransition() {
                if (container.isConnected && container.style.transition === transition) {
                    container.style.transition = '';
                }
            },
        };
        this.pending = reveal;

        // A hidden tab can run the timeout before the frame. Own both until
        // they finish so a retired countdown cannot uncover the next match.
        reveal.timer = setTimeout(() => {
            if (this.pending !== reveal) return;
            reveal.timer = null;
            reveal.clearTransition();
            if (reveal.frame == null) this.pending = null;
        }, fadeMs + 60);
        reveal.frame = requestAnimationFrame(() => {
            if (this.pending !== reveal) return;
            reveal.frame = null;
            container.style.opacity = '1';
            if (reveal.timer == null) this.pending = null;
        });
    }
}
