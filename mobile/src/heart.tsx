// The button that saves what is on screen.
import { Pressable } from "react-native";
import { has, type Item } from "../../web/src/saved.ts";
import { Icon } from "./icons.tsx";
import { toggle, useSaved } from "./keep.ts";
import { C } from "./theme.ts";

export function Heart({ item }: { item: Item & { when?: number } }) {
  const on = has(useSaved(), item.at);
  return (
    <Pressable testID="heart" accessibilityRole="button" accessibilityHint={item.note} accessibilityLabel={on ? `Remove ${item.name} from Saved` : `Save ${item.name}`} onPress={() => toggle(item)} style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.6 }]}>
      <Icon name={on ? "heart.fill" : "heart"} size={24} color={on ? C.coral : C.teal} />
    </Pressable>
  );
}
