// The hotels near an airport, over the route they were opened from. Only the new look leads here.
import { useLocalSearchParams } from "expo-router";
import { PlaceView } from "../../../src/place.tsx";

export default function AirportHotels() {
  const { id, hotel } = useLocalSearchParams<{ id: string; hotel?: string }>();
  return <PlaceView key={id} id={id} open={hotel} over />;
}
