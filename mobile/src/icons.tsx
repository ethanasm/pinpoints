import { SymbolView, type SFSymbol } from "expo-symbols";
import { C } from "./theme.ts";

/** Apple's own symbols. Always beside words, or in a button that has a label. */
export const Icon = ({ name, size = 20, color = C.teal }: { name: SFSymbol; size?: number; color?: string }) => <SymbolView name={name} size={size} tintColor={color} weight="semibold" resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
