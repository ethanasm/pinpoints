// How Pinpoints looks, for the site and the iPhone app: colours, type, corners, shadows and what is drawn on the maps.
// Values only, with nothing of the page or of React Native in them. The site's copy in CSS is web/src/style.css, and a test keeps the two the same.

export interface Colors {
  /** Behind panels, cards and sheets. */
  panel: string;
  ink: string;
  soft: string;
  line: string;
  /** Edges that say "this can be pressed", dark enough to be seen. */
  edge: string;
  /** Filled buttons and what is picked, and the text on it. */
  deep: string;
  on: string;
  /** Behind chips, search fields and the row that is open. */
  tint: string;
  hover: string;
}

export const LIGHT: Colors = { panel: "#ffffff", ink: "#10292d", soft: "#4f666a", line: "#dce6e5", edge: "#76898c", deep: "#0b3f45", on: "#fff6e9", tint: "#e8f1ef", hover: "#f1f6f5" };
export const DARK: Colors = { panel: "#0f343a", ink: "#f3f1ea", soft: "#a9c2c3", line: "#25525a", edge: "#7a989d", deep: "#fff6e9", on: "#0b3f45", tint: "#1b4b52", hover: "#153f46" };

/** Teal, cream and coral, from the icon. Coral is for one thing at a time: what is picked, playing or being typed in. It is never a colour for text on white. */
export const BRAND = { teal: "#0b3f45", cream: "#fff6e9", coral: "#ff6b4a" } as const;
/** How thick the P of the icon is, and the radius of its dot, in a square of 1024. */
export const MARK = { stroke: 117, dot: 82 } as const;

/** Over the globe, which is always dark. */
export const NIGHT = { ground: "#0b3f45", ink: "#fff6e9", soft: "#c9dedd", faint: "#a9c6c6", field: "#fffdf9", chip: "rgba(255, 246, 233, 0.12)", picked: "rgba(255, 246, 233, 0.2)", bar: "#082d33", rule: "#1e5057" } as const;

/** Gabarito for headings and Figtree for everything else, in points or CSS pixels. Weights are 500 for text, 600 for names and buttons. */
export const TYPE = { hero: 80, heroPhone: 50, title: 25, titlePhone: 22, field: 17, text: 15, small: 14, fine: 13 } as const;

export const RADIUS = { panel: 26, field: 18, photo: 22, button: 15, row: 15, chip: 13, tab: 14 } as const;
/** Between a floating panel and the edge of the window, inside a panel, and between chips. */
export const SPACE = { edge: 16, edgePhone: 12, pad: 20, gap: 8, chips: 6 } as const;
/** The least a finger needs. */
export const TOUCH = 44;
export const SHADOW = { color: "#06232a", opacity: 0.2, radius: 20, x: 0, y: 12 } as const;
/** Milliseconds, and the curve things slide in with. */
export const MOTION = { quick: 180, slide: 360, curve: [0.2, 0.8, 0.2, 1] } as const;

/** The ground of the map. `night` is the globe, on the start screen and under flights. */
export const GROUND = {
  light: { land: "#f3f1ed", water: "#cbe0e4", green: "#dde8d3", built: "#ece9e3", building: "#e6e2db", road: "#ffffff", casing: "#e2ddd3", border: "#b9c6c8", label: "#56626f", halo: "#ffffff" },
  dark: { land: "#123b41", water: "#0a262b", green: "#15454a", built: "#143f45", building: "#1a4a51", road: "#23575e", casing: "#0f343a", border: "#3f7076", label: "#a9c2c3", halo: "#0a262b" },
  night: { land: "#185056", water: "#07272e", green: "#185056", built: "#185056", building: "#185056", road: "#1f5e62", casing: "#185056", border: "#2f6d70", label: "#a9c6c6", halo: "#07272e" },
} as const;

/** What is drawn on the ground. Sizes are across, in points. */
export const MARKS = {
  /** One hotel: a dot in its chain's colour with a white rim. */
  pin: { size: 16, rim: 2.5, open: 24 },
  /** Several: their number inside a ring, each chain's share of it in its colour. */
  cluster: { size: 36, wide: 48, ring: 4, face: "#ffffff", ink: "#10292d" },
  /** Hotels seen from far away, as lights on the globe. */
  lights: { few: "#ffc9a8", many: "#fff6e9" },
  /** Flights over the globe. The busier the route, the wider and stronger. */
  route: { color: "#ffd9c2", picked: "#ff6b4a", end: "#fff6e9" },
  /** Railways: the network, one route, and the part already travelled. */
  rail: { light: "#4d8b94", dark: "#8fb3b5", night: "#fff6e9", route: "#8fb3b5", ridden: "#ff6b4a", casing: "#ffffff" },
} as const;

/** Each chain's pins. They were picked together, so that any two can be told apart on the map, with the common kinds of
    colour blindness too. They are not the chains' own colours. */
export const CHAIN = {
  marriott: "#9c2d13", hilton: "#0066ff", hyatt: "#8100a5", ihg: "#ff6300", accor: "#137670",
  fourseasons: "#2a2b36", rosewood: "#bc7ace", auberge: "#849c84", wyndham: "#c818c8", onehotels: "#205060",
} as const;
