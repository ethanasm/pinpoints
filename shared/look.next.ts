// The new look's values, in place of look.ts when the site is built with PINPOINTS_NEXT=1 (tools/site/next.ts). Nobody gets them yet.
// From the approved design, Direction B. What the names mean is in look.ts, and a test checks that each one is here.
import type { Colors as Now } from "./look.ts";

// `././` is the old file itself, also for the app (mobile/metro.config.js).
export { TOUCH, SPACE, TYPE } from "././look.ts";

export interface Colors extends Now {
  /** A small warm inset: what is known about one hotel, typical weather. */
  ivory: string;
  "ivory-line": string;
  /** The filled heart on a panel or a tint. Coral alone is too pale on white. */
  "saved-heart": string;
  /** The outer line around what the keyboard is on. It goes by what is behind the line, which style.next.css says. */
  "focus-surface": string;
  /** A note to be careful, such as about a holiday week. */
  warn: string;
  "warn-ink": string;
  /** Several hotels in one pin. */
  cluster: string;
  "cluster-ink": string;
  "cluster-rim": string;
  shadow: string;
}

export const LIGHT = {
  panel: "#ffffff", ink: "#0e262a", soft: "#4b6266", line: "#dae4e4", edge: "#6f8487", deep: "#08383e", on: "#faf8f3", tint: "#e9f1f0", hover: "#f2f7f6",
  ivory: "#faf7f0", "ivory-line": "#e3ddd0", "saved-heart": "#d94326", "focus-surface": "#08383e", warn: "#fdf2dc", "warn-ink": "#5c3600",
  cluster: "#ffffff", "cluster-ink": "#0e262a", "cluster-rim": "#ffffff", shadow: "0 12px 36px rgb(6 30 36 / 0.18), 0 2px 6px rgb(6 30 36 / 0.08)",
} satisfies Colors & Record<string, string>;
export const DARK = {
  panel: "#0c2126", ink: "#f2f6f6", soft: "#a2bcbf", line: "#1e3f47", edge: "#6e9196", deep: "#f5f3ec", on: "#082024", tint: "#14323a", hover: "#112b32",
  ivory: "#1a3236", "ivory-line": "#2c4e54", "saved-heart": "#ff6b4a", "focus-surface": "#f5f3ec", warn: "#382f1b", "warn-ink": "#ffeac7",
  cluster: "#0c2126", "cluster-ink": "#f2f6f6", "cluster-rim": "#588c94", shadow: "0 14px 40px rgb(0 8 10 / 0.56)",
} satisfies Colors & Record<string, string>;

export const BRAND = { teal: "#08383e", cream: "#faf8f3", coral: "#ff6b4a", /** A bar or a dot on a light tint. */ "coral-mark": "#e85d3f", /** On a coral button. */ "on-coral": "#082024" } as const;
export const MARK = { stroke: 124, dot: 86 } as const;

export const NIGHT = { ground: "#061e24", ink: "#f6f4ee", soft: "#bfd8da", faint: "#95b8bc", field: "#ffffff", chip: "rgba(246, 244, 238, 0.12)", picked: "rgba(246, 244, 238, 0.2)", bar: "#04151a", rule: "#173b42" } as const;
/** The same as style.css names them. */
export const OVER_NIGHT = { night: NIGHT.ground, "night-soft": NIGHT.soft, "night-faint": NIGHT.faint, "night-bar": NIGHT.bar, "night-rule": NIGHT.rule, field: NIGHT.field } as const;

export const RADIUS = { panel: 26, field: 18, photo: 22, button: 15, row: 15, chip: 13, tab: 14 } as const;
export const SHADOW = { color: "#061e24", opacity: 0.2, radius: 20, x: 0, y: 12 } as const;
export const MOTION = { quick: 180, slide: 360, curve: [0.2, 0.8, 0.2, 1] } as const;

export const GROUND = {
  light: { land: "#f1f4f3", water: "#d6e4e7", green: "#dce7da", built: "#eaefef", building: "#e3e9ea", road: "#ffffff", casing: "#d4dfdf", border: "#a7bcbf", label: "#3d5559", halo: "#ffffff" },
  dark: { land: "#102e34", water: "#06181d", green: "#153d3e", built: "#13353c", building: "#19424a", road: "#1f4f58", casing: "#0c2126", border: "#3b6e76", label: "#b4ced0", halo: "#06181d" },
  night: { land: "#14444c", water: "#04161b", green: "#14444c", built: "#14444c", building: "#14444c", road: "#1c535c", casing: "#14444c", border: "#2f6c73", label: "#a4c4c7", halo: "#04161b" },
} as const;

export const MARKS = {
  pin: { size: 16, rim: 2.5, open: 24 },
  cluster: { size: 36, wide: 48, ring: 4, face: LIGHT.cluster, ink: LIGHT["cluster-ink"] },
  lights: { few: "#f5c9aa", many: "#faf8f3" },
  route: { color: "#f3dec8", picked: "#ff6b4a", end: "#faf8f3" },
  rail: { light: "#3a7c86", dark: "#7fb3ba", night: "#faf8f3", route: "#7fb3ba", ridden: "#ff6b4a", casing: "#ffffff" },
} as const;

/** Each chain's pins. Any two can be told apart with the common kinds of color blindness too, better than before. */
export const CHAIN = {
  marriott: "#9c2e1e", hilton: "#1660c8", hyatt: "#722296", ihg: "#e06810", accor: "#0d7b70",
  fourseasons: "#212730", rosewood: "#cf8fd0", auberge: "#7e9b70", wyndham: "#c9289e", onehotels: "#2b556b",
} as const;
