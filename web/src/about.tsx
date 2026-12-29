import { Data } from "./data.ts";
import { Dialog } from "./dialog.tsx";
import { CloseIcon } from "./icons.tsx";
import { HAS_GOOGLE } from "./google.tsx";
import { getState, set } from "./store.ts";
import { day } from "./text.ts";

export const FootNote = () => (
  <footer class="foot">Not affiliated with, or endorsed by, any hotel company. <button type="button" onClick={() => set({ about: true })}>About and credits</button></footer>
);

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;

export function About() {
  const { data } = getState();
  const close = () => set({ about: false });
  return (
    <Dialog label="About Pinpoints" class="about" onClose={close}>
      <div class="head"><h2 tabIndex={-1} autofocus>About Pinpoints</h2><button type="button" class="shut" aria-label="Close" onClick={close}><CloseIcon /></button></div>
      <p>A free map of the hotels that belong to seven chains. The list refreshes every week{data instanceof Data ? `, last on ${day(data.built)}` : ""}. It can still miss a hotel, or show one that has closed or changed hands, so check with the hotel before you book.</p>
      <p>Pinpoints is not affiliated with, sponsored by or endorsed by any hotel company. Chain and brand names belong to their owners and are used only to say which hotels are shown.</p>
      <h3>Where the hotels come from</h3>
      <ul>
        <li><Out to="https://www.alltheplaces.xyz/">All The Places</Out> (CC0)</li>
        <li><Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out>, places (CDLA Permissive 2.0). Includes Foursquare data: Copyright 2024 Foursquare Labs, Inc. All rights reserved. (Apache 2.0)</li>
        <li>Four Seasons and Rosewood were checked by hand.</li>
      </ul>
      <h3>Where the places come from</h3>
      <ul>
        <li><Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (ODbL)</li>
        <li>geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (CC BY 4.0)</li>
        <li>© Microsoft, Maps Entity Variant Names (ODbL)</li>
      </ul>
      <h3>The map</h3>
      <ul>
        <li><Out to="https://openfreemap.org/">OpenFreeMap</Out>, <Out to="https://www.openmaptiles.org/">© OpenMapTiles</Out>, data from <Out to="https://www.openstreetmap.org/copyright">OpenStreetMap</Out>, drawn by <Out to="https://maplibre.org/">MapLibre</Out></li>
      </ul>
      {HAS_GOOGLE && (
        <>
          <h3>Ratings and photos</h3>
          <p>Pinpoints includes Google Maps features and content. Star ratings and photos come from Google Maps, and only load when you open a hotel. Your use of them is subject to the <Out to="https://maps.google.com/help/terms_maps/">Google Maps terms</Out> and the <Out to="https://policies.google.com/privacy">Google Privacy Policy</Out>.</p>
        </>
      )}
      <p>What was changed, and how to reuse it: <Out to="https://github.com/ethanasm/pinpoints/blob/main/NOTICE.md">licenses and credits</Out>. The code is <Out to="https://github.com/ethanasm/pinpoints">on GitHub</Out>.</p>
    </Dialog>
  );
}
