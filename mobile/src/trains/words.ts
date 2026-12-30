import type { SFSymbol } from "expo-symbols";
import type { Hit } from "../../../web/src/trains/search.ts";

export const HINT = "Train, company, city or route";
export const KIND_ICON = { train: "tram.fill", company: "tram", city: "building.2", station: "mappin.and.ellipse", route: "point.topleft.down.to.point.bottomright.curvepath", missing: "exclamationmark.triangle" } as const satisfies Record<Hit["kind"], SFSymbol>;
