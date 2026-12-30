import { useRouter } from "expo-router";
import { Programs } from "../src/programs.tsx";

export default function Change() {
  const router = useRouter();
  return <Programs onDone={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
}
