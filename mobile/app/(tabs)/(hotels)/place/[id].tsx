// A place and its hotels, or the ones near the phone.
import { useLocalSearchParams } from "expo-router";
import { NearView } from "../../../../src/nearview.tsx";
import { PlaceView } from "../../../../src/place.tsx";
import { NEAR } from "../../../../src/store.ts";

/** Another place starts afresh, whichever way it was reached. */
export default function PlaceScreen() {
  const { id, hotel } = useLocalSearchParams<{ id: string; hotel?: string }>();
  return id === NEAR ? <NearView key={id} open={hotel} /> : <PlaceView key={id} id={id} open={hotel} />;
}
