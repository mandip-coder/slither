import { defaults, type Settings } from "./settings";

// One graph per mounted game. Only a direct user gesture creates the context.
export class AudioCue {
  private ctx?: AudioContext;
  private master?: GainNode;
  private sfx?: GainNode;
  private music?: GainNode;
  private motor?: GainNode;
  private tones = 0;
  private beat?: number;
  private boosting = false;
  private inRound = false;
  private config = defaults;
  configure(s: Settings) {
    this.config = s;
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    this.master!.gain.setTargetAtTime(s.sound ? s.master / 100 : 0, at, 0.015);
    this.sfx!.gain.setTargetAtTime(s.effects / 100, at, 0.015);
    this.music!.gain.setTargetAtTime(s.music / 100, at, 0.04);
    this.schedule();
  }
  unlock() {
    if (!this.config.sound || !window.AudioContext) return;
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      this.master = c.createGain();
      this.master.connect(c.destination);
      this.sfx = c.createGain();
      this.sfx.connect(this.master);
      this.music = c.createGain();
      this.music.connect(this.master);
      const oscillator = c.createOscillator();
      oscillator.type = "triangle";
      oscillator.frequency.value = 84;
      this.motor = c.createGain();
      this.motor.gain.value = 0;
      oscillator.connect(this.motor).connect(this.sfx);
      oscillator.start();
      this.configure(this.config);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }
  private tone(
    from: number,
    to: number,
    duration: number,
    volume = 0.085,
    music = false,
  ) {
    const c = this.ctx;
    if (!c || !this.config.sound || c.state !== "running" || this.tones >= 10)
      return;
    const node = c.createOscillator(),
      gain = c.createGain(),
      t = c.currentTime;
    this.tones++;
    node.frequency.setValueAtTime(from, t);
    node.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(
      volume,
      t + Math.min(duration * 0.2, 0.08),
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    node.connect(gain).connect(music ? this.music! : this.sfx!);
    node.onended = () => {
      node.disconnect();
      gain.disconnect();
      this.tones--;
    };
    node.start(t);
    node.stop(t + duration);
  }
  private schedule() {
    clearInterval(this.beat);
    if (!this.inRound || !this.config.sound || !this.config.music || !this.ctx)
      return;
    const notes = [196, 294, 392, 247, 220, 330, 494, 392];
    let i = 0;
    this.beat = window.setInterval(() => {
      const f = notes[i++ % notes.length];
      this.tone(f, f, 1.45, 0.07, true);
      if (i % 4 === 1) this.tone(f / 2, f / 2, 2.4, 0.06, true);
    }, 850);
  }
  boost(on: boolean) {
    if (on === this.boosting) return;
    this.boosting = on;
    if (this.motor)
      this.motor.gain.setTargetAtTime(
        on ? 0.047 : 0,
        this.ctx!.currentTime,
        0.055,
      );
    if (on) this.tone(155, 410, 0.18);
  }
  click() {
    this.unlock();
    this.tone(540, 420, 0.06, 0.042);
  }
  spawn() {
    this.inRound = true;
    this.schedule();
    this.tone(285, 660, 0.22);
    this.tone(430, 875, 0.25, 0.045);
  }
  pickup(kill: boolean) {
    if (kill) {
      this.tone(370, 1150, 0.31);
      this.tone(740, 1480, 0.25, 0.06);
    } else this.tone(660 + Math.random() * 75, 950, 0.1, 0.07);
  }
  powerup() {
    this.tone(440, 880, 0.16, 0.09);
    this.tone(660, 1320, 0.22, 0.07);
  }
  streak(level: number) {
    const base = 420 + Math.min(level, 5) * 70;
    this.tone(base, base * 1.5, 0.2, 0.09);
    this.tone(base * 1.25, base * 2, 0.28, 0.07);
  }
  stopRound() {
    this.boost(false);
    this.inRound = false;
    clearInterval(this.beat);
  }
  death() {
    this.stopRound();
    this.tone(365, 51, 0.47);
    this.tone(175, 62, 0.38, 0.065);
  }
  close() {
    this.stopRound();
    void this.ctx?.close();
  }
}
