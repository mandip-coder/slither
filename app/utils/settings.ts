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
  reduced: 7.5,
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
  auto = 2;
  private elapsed = 0;
  private frames = 0;
  sample(ms: number, quality: Quality) {
    if (ms > 0 && ms < 200) {
      this.elapsed += ms;
      this.frames++;
    }
    if (this.elapsed > 3000) {
      const avg = this.elapsed / this.frames;
      if (avg > 21 && this.auto > 0) this.auto--;
      if (avg < 17.7 && this.auto < 3) this.auto++;
      this.elapsed = this.frames = 0;
    }
    return levels[
      quality === "Auto" ? this.auto : qualities.indexOf(quality) - 1
    ];
  }
}
