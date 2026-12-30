# Rights and third-party material

## This repository's own code

Copyright © 2026 Ethan Smith. The [MIT License](LICENSE) covers the source
code, workflows, tests, documentation and the site icon. Third-party
materials, datasets and trademarks keep their own terms.

## Trademarks

Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood and their
brand names are trademarks of their owners. They are used here only to say
which hotels are shown. Airline names are used the same way, to say who flies a
route. This project is not affiliated with, sponsored by or endorsed by any
hotel company or airline. No hotel or airline logos are included.

## Data and map sources

The MIT License doesn't cover anything in `data/`. Each file keeps the terms of
the sources it is made from.

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [All The Places](https://www.alltheplaces.xyz/) | Marriott, Hilton, Hyatt, IHG and Accor hotels (`data/hotels.json`, `"src": "atp"`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), places | Marriott brands All The Places skips, and a few missing positions (`data/hotels.json`, `"src": "overture"`, and positions in `data/extra.json`, `data/four-seasons.json` and `data/rosewood.json`) | [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/); places from Foursquare are [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Overture Maps Foundation, overturemaps.org. Copyright 2024 Foursquare Labs, Inc. All rights reserved. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), divisions | Names of places and which hotels are in each (`data/regions.json`, `data/hotel-regions.json`, `data/region-ids.json`) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors, Overture Maps Foundation. Also geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (each [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and © Microsoft - Maps Entity Variant Names (ODbL). |
| [Wikidata](https://www.wikidata.org/wiki/Q2696772) | The position of one island hotel, Four Seasons Voavah (`data/four-seasons.json`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| The chains' own hotel lists | `data/four-seasons.json`, `data/rosewood.json` and `data/extra.json`, checked by hand | Facts only: names, addresses, positions. No text or pictures copied. | None |
| Drawn for this project | `data/travel-regions.json` | MIT, as the code | None |

`data/regions.json`, `data/hotel-regions.json` and `data/region-ids.json` are databases derived from
OpenStreetMap, so they are offered under the ODbL too: reuse them freely, keep
the credit, and share changes to them on the same terms.

### Flights

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [adsb.lol](https://www.adsb.lol/docs/open-data/historical/) daily archive | Which airline flew between which airports, and how often (`data/flights.json`) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | Contains information from adsb.lol, which is made available under the ODbL. |
| [VRS standing data](https://vrs-standing-data.adsb.lol/) | Where a callsign usually flies, for flights that were only partly tracked (`data/flights.json`), and how high airports are (`data/airports.json`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| [US Bureau of Transportation Statistics](https://www.transtats.bts.gov/), on-time performance | Which airline a US regional flight is sold by. It never adds a route (`data/flights.json`) | Public domain, as a work of the US government | None required. Credited anyway. |
| [WhatFliesWhere](https://whatflieswhere.com/data) `airports.csv` | Airport names, positions and usual departures a week (`data/airports.json`) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | WhatFliesWhere, whatflieswhere.com/data. Shortened: some columns are left out, positions rounded, city names cut at the first comma or bracket. |
| [Wikidata](https://www.wikidata.org/) | Starting point for airline names, then checked and edited by hand (`data/airlines.json`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |

`data/flights.json` is a database derived from adsb.lol's, so it is offered under the ODbL: reuse it
freely, keep the credit, and share changes to it on the same terms. `data/airports.json` is kept
apart because its terms are different.

### Changes to hotel records

The Foursquare and Overture records were changed: filtered to these chains,
renamed, merged and rounded.

`web/e2e/data/` is a small copy of `data/` for the browser tests, on the same terms.

### The map

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [OpenFreeMap](https://openfreemap.org/) | The map's tiles, fonts and Positron style, loaded by the visitor's browser. Free, with no key and no request limit, and no uptime promise. | [Its terms](https://openfreemap.org/tos/) | OpenFreeMap, © OpenMapTiles, data from OpenStreetMap. Shown on the map. |
| [OpenMapTiles](https://openmaptiles.org/) | The layout of the tiles and the style | [BSD 3-Clause and CC BY 4.0](https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md) | © OpenMapTiles |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | The map data | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors |

The six pictures in `web/public/places/` are drawn from the same tiles by
`npm run thumbs`, with the colours changed, and carry the same credits.

### Ratings and photos

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [Google Maps, Places UI Kit](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview) | The star rating and photos on an open hotel. Google's own panel, loaded by the visitor's browser when they open a hotel. Nothing from it is stored. | [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms) and [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms), section 16 | Google Maps, and each photo's author. Shown by the panel. |

### Code and fonts in the site

| Package | License |
|:--|:--|
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | BSD 3-Clause |
| [Preact](https://github.com/preactjs/preact) | MIT |
| [Supercluster](https://github.com/mapbox/supercluster) | ISC |
| [Figtree](https://github.com/erikdkennedy/figtree) and [Gabarito](https://github.com/naipefoundry/gabarito) | SIL Open Font License 1.1 |
