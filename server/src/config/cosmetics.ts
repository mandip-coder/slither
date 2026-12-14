// Only declarative appearance parameters cross the wire. No client-supplied drawing commands.
export const choices = {
  pattern: [
    "Solid",
    "Gradient",
    "Bands",
    "Scales",
    "Spots",
    "Circuit",
    "Spectrum",
    "Racer",
  ],
  material: ["Satin", "Chrome", "Neon", "Pulse"],
  head: ["Round", "Dragon", "Viper", "Visor"],
  eyes: ["Bright", "Slit", "Star", "Fierce"],
  accessory: ["None", "Crown", "Fins"],
  tail: ["Round", "Sting", "Comet", "Fork"],
  trail: ["Sparks", "Ribbon", "Stars", "None"],
  spawn: ["Ripple", "Halo", "Flash"],
  burst: ["Spark", "Nova", "Confetti"],
} as const;
export const colors = [
  "primary",
  "secondary",
  "accent",
  "iris",
  "light",
  "particle",
] as const;
type Choice = keyof typeof choices;
export type Appearance = {
  [K in Choice]: (typeof choices)[K][number];
} & Record<(typeof colors)[number], string> & { glow: number };
export type Custom = Partial<Appearance>;
export interface Outfit {
  id: string;
  custom?: Custom;
}
export interface Skin {
  id: string;
  name: string;
  look: Appearance;
}
function theme(
  id: string,
  name: string,
  primary: string,
  secondary: string,
  accent: string,
  style: Custom,
): Skin {
  return {
    id,
    name,
    look: {
      primary,
      secondary,
      accent,
      iris: secondary,
      light: primary,
      particle: accent,
      pattern: "Solid",
      material: "Satin",
      head: "Round",
      eyes: "Bright",
      accessory: "None",
      tail: "Round",
      trail: "Sparks",
      glow: 1,
      spawn: "Ripple",
      burst: "Spark",
      ...style,
    },
  };
}
// Preserve the first nine legacy positions for local profiles.
export const SKINS: Skin[] = [
  theme("neon-green", "Lime", "#adf636", "#21c775", "#fcffbb", {
    pattern: "Bands",
    tail: "Round",
  }),
  theme("neon-cyan", "Lagoon", "#35f2dd", "#007cb9", "#ddfff8", {
    pattern: "Scales",
    accessory: "Fins",
    tail: "Fork",
    trail: "Ribbon",
  }),
  theme("ice", "Frost", "#8cecff", "#4368ff", "#f1ffff", {
    pattern: "Gradient",
    material: "Chrome",
    head: "Dragon",
    eyes: "Slit",
    tail: "Sting",
    burst: "Nova",
  }),
  theme("neon-purple", "Nova", "#5539c3", "#c96eff", "#61fffb", {
    pattern: "Spots",
    material: "Pulse",
    eyes: "Star",
    tail: "Comet",
    trail: "Stars",
    spawn: "Halo",
    burst: "Nova",
    glow: 3,
  }),
  theme("neon-pink", "Bubblegum", "#ff77d2", "#fd3675", "#fffdad", {
    pattern: "Spots",
    eyes: "Star",
    tail: "Comet",
    burst: "Confetti",
  }),
  theme("neon-red", "Cherry", "#ff465a", "#900e54", "#ffcf80", {
    pattern: "Racer",
    head: "Viper",
    eyes: "Fierce",
    tail: "Sting",
    trail: "Ribbon",
  }),
  theme("fire", "Blaze", "#ff5128", "#ffad1a", "#fff185", {
    pattern: "Gradient",
    material: "Pulse",
    head: "Dragon",
    tail: "Sting",
    eyes: "Fierce",
    glow: 3,
    spawn: "Flash",
    burst: "Nova",
  }),
  theme("gold", "Honey", "#ffe552", "#b67211", "#fffcca", {
    pattern: "Scales",
    head: "Dragon",
    material: "Chrome",
    accessory: "Crown",
    tail: "Fork",
    trail: "Stars",
  }),
  theme("dark", "Eclipse", "#384279", "#17153d", "#d6a5ff", {
    pattern: "Circuit",
    head: "Visor",
    eyes: "Slit",
    material: "Neon",
    light: "#ae79ff",
    glow: 3,
    tail: "Comet",
    spawn: "Halo",
  }),
  theme("prism", "Prism", "#ff506d", "#ed5dde", "#fffedd", {
    pattern: "Spectrum",
    eyes: "Star",
    tail: "Comet",
    accessory: "Fins",
    trail: "Stars",
    burst: "Confetti",
  }),
  theme("volt", "Voltage", "#2a73ed", "#0d3992", "#f9ff37", {
    pattern: "Circuit",
    head: "Visor",
    material: "Pulse",
    trail: "Ribbon",
    eyes: "Fierce",
    spawn: "Flash",
  }),
  theme("toxic", "Venom", "#46ef80", "#148355", "#daff35", {
    pattern: "Racer",
    head: "Viper",
    material: "Neon",
    eyes: "Slit",
    accessory: "Fins",
    tail: "Sting",
    burst: "Nova",
  }),
];
export function skinById(id: unknown) {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}
export function validCustom(value: unknown): value is Custom {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return false;
  return Object.entries(value).every(([key, v]) => {
    if (key === "glow") return Number.isInteger(v) && v >= 0 && v <= 3;
    if (typeof v !== "string") return false;
    if (colors.some((k) => k === key)) return /^#[0-9a-fA-F]{6}$/.test(v);
    return (
      Object.prototype.hasOwnProperty.call(choices, key) &&
      (choices[key as Choice] as readonly string[]).includes(v)
    );
  });
}
export function resolveLook(outfit: Outfit): Appearance {
  const base = skinById(outfit.id).look;
  return validCustom(outfit.custom) ? { ...base, ...outfit.custom } : base;
}
export function equip(id: string, look: Appearance): Outfit {
  const base = skinById(id);
  const custom = Object.fromEntries(
    Object.entries(look).filter(
      ([k, v]) => base.look[k as keyof Appearance] !== v,
    ),
  );
  return Object.keys(custom).length ? { id: base.id, custom } : { id: base.id };
}
