import { SymbolView, type SFSymbol } from "expo-symbols";
import type { ColorValue } from "react-native";
import { C } from "./theme.ts";

/** Apple's own symbols. Always beside words, or in a button that has a label. */
export const Icon = ({ name, size = 20, color = C.deep }: { name: SFSymbol; size?: number; color?: ColorValue }) => <SymbolView name={name} size={size} tintColor={color} weight="semibold" resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
