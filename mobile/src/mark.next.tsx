// The new look's: the app's icon as a tile, in place of mark.tsx (mobile/metro.config.js).
import type { ReactNode } from "react";
import { Image } from "react-native";

export const Tile = ({ size }: { size: number }): ReactNode => <Image source={require("../assets/mark.png") as number} accessible={false} style={{ width: size, height: size }} />;
export const FieldMark = (): ReactNode => <Tile size={28} />;
