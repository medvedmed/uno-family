class SoundManager {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume: number = 0.14,
    delay: number = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTap() {
    this.playTone(520, 0.06, 'triangle', 0.08, 0, 380);
  }

  playCard() {
    this.playTone(340, 0.09, 'triangle', 0.14, 0, 560);
  }

  playDraw() {
    this.playTone(260, 0.08, 'sine', 0.1, 0, 340);
  }

  playSpecial() {
    this.playTone(440, 0.1, 'triangle', 0.14, 0);
    this.playTone(660, 0.14, 'triangle', 0.14, 0.08);
  }

  playPenalty() {
    this.playTone(280, 0.12, 'sawtooth', 0.1, 0, 180);
    this.playTone(200, 0.16, 'sawtooth', 0.1, 0.1, 140);
  }

  playUno() {
    this.playTone(523.25, 0.12, 'triangle', 0.18, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.18, 0.09);
    this.playTone(783.99, 0.22, 'triangle', 0.2, 0.18);
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.22, 'triangle', 0.16, i * 0.1);
    });
  }

  playError() {
    this.playTone(190, 0.15, 'sawtooth', 0.09, 0, 140);
  }
}

export const soundFX = new SoundManager();
