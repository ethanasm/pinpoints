import type { SFSymbol } from "expo-symbols";
import type { Hit } from "../../../web/src/flights/search.ts";

export const HINT = "Airline, airport or route";
export const KIND_ICON = { airline: "airplane", airport: "mappin.and.ellipse", route: "point.topleft.down.to.point.bottomright.curvepath" } as const satisfies Record<Hit["kind"], SFSymbol>;
