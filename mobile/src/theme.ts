// The site's colours and type (web/src/style.css).
import { StyleSheet } from "react-native";

export const C = { ink: "#2a2b36", soft: "#5a5b69", teal: "#0e6470", tint: "#e1f0f1", edge: "#8b8c9a", rule: "#e3e3ea", ground: "#f3f4f6", glass: "rgba(255,255,255,0.94)", white: "#ffffff" };

export const T = StyleSheet.create({
  head: { fontFamily: "Gabarito_600SemiBold", color: C.ink },
  text: { fontFamily: "Figtree_400Regular", color: C.ink, fontSize: 16, lineHeight: 22 },
  bold: { fontFamily: "Figtree_600SemiBold", color: C.ink, fontSize: 16, lineHeight: 21 },
  sub: { fontFamily: "Figtree_400Regular", color: C.soft, fontSize: 15, lineHeight: 20 },
  shadow: { shadowColor: "#2a2b36", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
});
