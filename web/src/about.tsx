import { Data } from "./data.ts";
import { Dialog } from "./dialog.tsx";
import { CloseIcon } from "./icons.tsx";
import { HAS_GOOGLE } from "./google.tsx";
import { getState, HAS_FLIGHTS, HAS_TRAINS, set } from "./store.ts";
import { day } from "./text.ts";

declare const __PAID__: boolean;
declare const __TRAIN_CREDITS__: [country: string, source: string, license: string][];

export const FootNote = () => (
  <footer class="foot">Not affiliated with, or endorsed by, any hotel company, airline or railway. <button type="button" onClick={() => set({ about: true })}>About and credits</button> <a href="/privacy">Privacy policy</a> <a href="/terms">Terms</a>{__PAID__ && <> <a href="/account">Account</a></>}</footer>
);

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noopener noreferrer">{children}</a>;

/** Text with its addresses made links, each named by its site. */
const Linked = ({ text }: { text: string }) => <>{text.split(/(https?:\/\/[^\s,)]+)/).map((part, i) => (i % 2 ? <Out key={part} to={part}>{part.replace(/^https?:\/\/(?:www\.)?|\/$/g, "")}</Out> : part))}</>;

export function About() {
  const { data, phone } = getState();
  const close = () => set({ about: false });
  return (
    <Dialog label="About Pinpoints" class={phone ? "about up" : "about"} onClose={close}>
      <div class="head"><h2 tabIndex={-1} autofocus>About Pinpoints</h2><button type="button" class="shut" aria-label="Close" onClick={close}><CloseIcon /></button></div>
      <p>A map of the hotels that belong to ten chains{HAS_FLIGHTS && HAS_TRAINS ? ", of where airlines fly and of where trains go" : HAS_FLIGHTS ? ", and of where airlines fly" : HAS_TRAINS ? ", and of where trains go" : ""}. The list of hotels refreshes every week{data instanceof Data ? `, last on ${day(data.built)}` : ""}. It can still miss a hotel, or show one that has closed or changed hands, so check with the hotel before you book.</p>
      <p>Found a mistake, or need help? See <a href="/support">Support</a>.</p>
      <p>Pinpoints is not affiliated with, sponsored by or endorsed by any hotel company, airline or railway. Their names belong to their owners and are used only to say which hotels, flights and trains are shown.</p>
      <h3>Where the hotels come from</h3>
      <ul>
        <li><Out to="https://www.alltheplaces.xyz/">All The Places</Out> (CC0)</li>
        <li><Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out>, places (CDLA Permissive 2.0). Includes Foursquare data: Copyright 2024 Foursquare Labs, Inc. All rights reserved. (Apache 2.0)</li>
        <li>Four Seasons, Rosewood, Auberge Collection and 1 Hotels were checked by hand.</li>
      </ul>
      <h3>Where the places come from</h3>
      <ul>
        <li><Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (ODbL)</li>
        <li>geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (CC BY 4.0)</li>
        <li>© Microsoft, Maps Entity Variant Names (ODbL)</li>
      </ul>
      {HAS_FLIGHTS && (
        <>
          <h3>Where the flights come from</h3>
          <p>From the signals planes send as they fly, collected by volunteers. A route is shown when an airline was tracked on it both ways, at least six times in four weeks and at least once, either way, in the last seven days. Flights one way only count when there are about five a week, and flights between two airports of one city never do, since they are nearly always planes being moved. Regional airlines count as the airline that sells the ticket: SkyWest flying as United Express is United. This is not a timetable, and it misses flights where few volunteers listen, such as much of China and Africa. Check with the airline before you plan around a route.</p>
          <ul>
            <li>Contains information from <Out to="https://www.adsb.lol/">adsb.lol</Out>, which is made available under the <Out to="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License (ODbL)</Out></li>
            <li>Airports: <Out to="https://whatflieswhere.com/data">WhatFliesWhere</Out> (CC BY 4.0), shortened, with some names changed</li>
            <li>Callsigns: <Out to="https://vrs-standing-data.adsb.lol/">VRS standing data</Out> (CC0). Airline names: <Out to="https://www.wikidata.org/">Wikidata</Out> (CC0). US regional flights: <Out to="https://www.transtats.bts.gov/">Bureau of Transportation Statistics</Out></li>
          </ul>
        </>
      )}
      {HAS_TRAINS && (
        <>
          <h3>Where the trains come from</h3>
          <p>From timetables that railways and volunteers publish. All but one that nobody updates are read again every week. They show one ordinary week of long-distance trains; local and most regional trains are left out, and so are some railways. The same train in two timetables is counted once, and one that is cut at a border is joined up. Some names and times were corrected. Planned works and strikes aren't in it, so check with the railway before you plan around a train.</p>
          <ul>
            {__TRAIN_CREDITS__.map(([country, source, license]) => <li key={country + source}><Linked text={`${country}: ${source} (${license})`} /></li>)}
            <li>Trains that cross from one of these into another are put together, and that file is under the ODbL.</li>
            <li>Which town each station is in, and where the tracks go: <Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (ODbL)</li>
          </ul>
        </>
      )}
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
