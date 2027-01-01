// What stands at the start of a field that opens the search, and beside the name on a start screen.
import type { ReactNode } from "react";
import { Icon } from "./icons.tsx";

export const FieldMark = (): ReactNode => <Icon name="magnifyingglass" />;
/** The app's icon, small. Only the new look has it (mark.next.tsx). */
export const Tile: ((props: { size: number }) => ReactNode) | undefined = undefined;
