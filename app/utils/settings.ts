export const qualities = ["Auto", "Low", "Medium", "High", "Ultra"] as const;
export type Quality = (typeof qualities)[number];
export interface Settings {
  quality: Quality;
  sound: boolean;
  master: number;
  effects: number;
  music: number;
  motion: boolean;
}
export const defaults: Settings = {
  quality: "Auto",
  sound: true,
  master: 75,
  effects: 80,
  music: 0,
  motion: true,
};
export const bodyDetail = {
  near: 5,
  reduced: 5,
  maxCurvePoints: 260,
  crowdEnter: 7,
  crowdExit: 5,
  busyParticles: 24,
};
export const levels = [
  { dpr: 1, particles: 20, glow: false, pulse: false },
  { dpr: 1.25, particles: 50, glow: true, pulse: false },
  { dpr: 1.75, particles: 110, glow: true, pulse: true },
  { dpr: 2.5, particles: 200, glow: true, pulse: true },
];
export class AdaptiveQuality {
  auto: number;
  // Highest level Auto may pick. A level that once ran slow is never retried:
  // a 60 Hz screen averages 16.7 ms when smooth, so climbing back and dropping
  // again would stutter for seconds every few seconds.
  private ceiling: number;
  private good = 0;
  private elapsed = 0;
  private frames = 0;
  // Touch devices start lower and skip Ultra, whose 2.5x canvas costs phones
  // about three times the pixels of High.
  constructor(touch = false) {
    this.auto = touch ? 1 : 2;
    this.ceiling = touch ? 2 : 3;
  }
  sample(ms: number, quality: Quality) {
    if (ms > 0 && ms < 200) {
      this.elapsed += ms;
      this.frames++;
    }
    if (this.elapsed > 3000) {
      const avg = this.elapsed / this.frames;
      if (avg > 21 && this.auto > 0) {
        this.ceiling = --this.auto;
        this.good = 0;
      } else if (avg < 17.7 && this.auto < this.ceiling) {
        if (++this.good >= 2) {
          this.auto++;
          this.good = 0;
        }
      } else this.good = 0;
      this.elapsed = this.frames = 0;
    }
    return levels[
      quality === "Auto" ? this.auto : qualities.indexOf(quality) - 1
    ];
  }
}
