import { csIcon } from '../components/cosmic-icons.js';
import { BreathworkAudioManager } from '../effects/breathwork-audio-manager.js';
import { recordedVoiceFile, VOICE_CAPTIONS } from '../effects/breathwork-recorded-voices.js';
import { scrollHubElementIntoView } from './hub-scroll-utils.js';

const label = (playing) => (playing ? `${csIcon('stop', 16)} Stop preview` : `${csIcon('volume', 16)} Hear guide`);

export const PREVIEW_BUTTON = `<button type="button" class="sb-btn sb-btn--quiet guide-preview"
    aria-live="polite">${label(false)}</button>
    <div class="guide-preview-text" hidden><span role="status"></span><q></q></div>`;

/** A preview plays only on request, without changing either practice's voice preference. */
export class VoicePreview {
    toggle(button, clip) {
        const playing = Boolean(this.audio);
        this.stop();
        if (playing) return;
        this.button = button;
        this.caption = button.nextElementSibling;
        if (this.caption) {
            this.caption.querySelector('q').textContent = VOICE_CAPTIONS[clip] || '';
            this.caption.hidden = false;
        }
        const audio = new BreathworkAudioManager({ resolveClip: recordedVoiceFile });
        this.audio = audio;
        if (!audio.canHearVoice()) {
            this.finish(audio.getSound()?.isMuted
                ? 'Unmute the game to hear the guide.'
                : 'Turn up sound effects to hear the guide.');
        } else {
            button.innerHTML = label(true);
            audio.playVoiceWithCallback(clip, (error) => {
                this.finish(error ? 'The preview couldn’t play. Try again.' : '');
            });
        }
        scrollHubElementIntoView(this.caption);
    }

    // Leave the words in place for reading, including when audio is unavailable.
    finish(message) {
        this.audio?.destroy();
        this.audio = null;
        if (this.button) this.button.innerHTML = label(false);
        if (this.caption) this.caption.querySelector('[role="status"]').textContent = message;
    }

    stop() {
        this.finish('');
        if (this.caption) this.caption.hidden = true;
        this.caption = null;
        this.button = null;
    }
}
