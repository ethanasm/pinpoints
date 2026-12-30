// The site's colours and type (web/src/style.css).
import { StyleSheet } from "react-native";

/** Coral is only for a heart that is filled. */
export const C = { ink: "#2a2b36", soft: "#5a5b69", teal: "#0e6470", tint: "#e1f0f1", edge: "#8b8c9a", rule: "#e3e3ea", ground: "#f3f4f6", glass: "rgba(255,255,255,0.94)", white: "#ffffff", coral: "#ff6b4a" };

/** iOS knows an embedded font by the name inside the file, not by the file's own name. */
export const FONT = { head: "Gabarito-SemiBold", text: "Figtree-Regular", bold: "Figtree-SemiBold" };

export const T = StyleSheet.create({
  head: { fontFamily: FONT.head, color: C.ink },
  text: { fontFamily: FONT.text, color: C.ink, fontSize: 16, lineHeight: 22 },
  bold: { fontFamily: FONT.bold, color: C.ink, fontSize: 16, lineHeight: 21 },
  sub: { fontFamily: FONT.text, color: C.soft, fontSize: 15, lineHeight: 20 },
  shadow: { shadowColor: "#2a2b36", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
});
