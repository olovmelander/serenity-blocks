import { csIcon } from '../components/cosmic-icons.js';
import { BreathworkAudioManager } from '../effects/breathwork-audio-manager.js';
import { recordedVoiceFile } from '../effects/breathwork-recorded-voices.js';

const label = (playing) => (playing ? `${csIcon('stop', 16)} Stop preview` : `${csIcon('volume', 16)} Hear guide`);

export const PREVIEW_BUTTON = `<button type="button" class="sb-btn sb-btn--quiet guide-preview"
    aria-live="polite">${label(false)}</button>`;

/** A preview plays only on request, without changing either practice's voice preference. */
export class VoicePreview {
    toggle(button, clip) {
        const playing = Boolean(this.audio);
        this.stop();
        if (playing) return;
        this.button = button;
        const audio = new BreathworkAudioManager({ resolveClip: recordedVoiceFile });
        this.audio = audio;
        if (!audio.canHearVoice()) {
            audio.destroy();
            this.audio = null;
            button.textContent = 'Sound muted';
            return;
        }
        button.innerHTML = label(true);
        audio.playVoiceWithCallback(clip, () => this.stop());
    }

    stop() {
        this.audio?.destroy();
        this.audio = null;
        if (this.button) this.button.innerHTML = label(false);
        this.button = null;
    }
}
