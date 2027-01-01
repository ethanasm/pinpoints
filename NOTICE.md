# Rights and third-party material

## This repository's own code

Copyright © 2026 Ethan Smith. The [PolyForm Shield License 1.0.0](LICENSE)
covers the source code, workflows, tests, documentation and the site icon. You
may read, use, change and share them for any purpose except a product that
competes with Pinpoints or with anything its owner makes from it. The license
itself is what counts. Third-party materials, datasets and trademarks keep their own terms.

## Trademarks

Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood, Auberge
Collection, Wyndham, 1 Hotels and their brand names are trademarks of their owners. They are used here only to say
which hotels are shown. Airline names are used the same way, to say who flies a
route, and railway names to say who runs a train. This project is not affiliated
with, sponsored by or endorsed by any hotel company, airline or railway. No hotel,
airline or railway logos are included.

## Data and map sources

The license above doesn't cover `data/`, apart from `data/travel-regions.json`.
Each other file keeps the terms of the sources it is made from.

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [All The Places](https://www.alltheplaces.xyz/) | Marriott, Hilton, Hyatt, IHG, Accor and Wyndham hotels (`data/hotels.json`, `"src": "atp"`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), places | Marriott brands All The Places skips, and a few missing positions (`data/hotels.json`, `"src": "overture"`, and positions in `data/extra.json`, `data/four-seasons.json`, `data/rosewood.json`, `data/auberge.json` and `data/one-hotels.json`) | [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/); places from Foursquare are [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Overture Maps Foundation, overturemaps.org. Copyright 2024 Foursquare Labs, Inc. All rights reserved. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), divisions | Names of places and which hotels are in each (`data/regions.json`, `data/hotel-regions.json`, `data/region-ids.json`) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors, Overture Maps Foundation. Also geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (each [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and © Microsoft - Maps Entity Variant Names (ODbL). |
| [Wikidata](https://www.wikidata.org/wiki/Q2696772) | The position of one island hotel, Four Seasons Voavah (`data/four-seasons.json`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| The chains' own hotel lists | `data/four-seasons.json`, `data/rosewood.json` and `data/extra.json`, checked by hand | Facts only: names, addresses, positions. No text or pictures copied. | None |
| [Chem Chem Safaris fact sheet](https://wetu.com/Resources//134372/fact_sheet_-_chem_chem_safaris.pdf), [American Express Travel](https://www.americanexpress.com/de-at/travel/discover/brand/auberge-resorts) and [MilePro](https://milepro.com/auberge-resorts-list/) | Which hotels are in Auberge Collection, and the positions of a few safari lodges (`data/auberge.json`), checked by hand | Facts only: names, addresses, positions. No text or pictures copied. | None |
| [Hospitality Net](https://www.hospitalitynet.org/brand/23000260/1-hotels.html) | Which hotels of 1 Hotels are open (`data/one-hotels.json`), checked by hand | Facts only. No text or pictures copied. | None |
| Drawn for this project | `data/travel-regions.json` | The same as the code | None |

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

### Typical weather

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [Meteostat](https://meteostat.net) and its [data providers](https://meteostat.net/docs/providers), such as NOAA, Deutscher Wetterdienst and Environment Canada | Typical highs, rain and rainy days of each month near an airport, 1991 to 2020 (`data/climate.json`) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Meteostat and its data providers. Changed: averages of the nearest weather stations, some worked out from at least 10 years of daily figures (15 for rain), rounded. |

### Trains

Each source has a file of its own in `data/trains/`, on that source's terms. Every one was changed:
only long-distance trains of one week are kept, stations are renamed and rounded, and some mistakes
are fixed.

| File | For | Source | License | Credit |
|:--|:--|:--|:--|:--|
| `de.json` | Germany | [gtfs.de](https://gtfs.de/en/feeds/de_fv/), long-distance rail | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | GTFS for Germany, gtfs.de, from DELFI e.V. |
| `fr.json` | France | [SNCF Voyageurs](https://transport.data.gouv.fr/) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | SNCF Voyageurs, by transport.data.gouv.fr |
| `eurostar.json` | Eurostar | [Eurostar](https://transport.data.gouv.fr/) | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) | Eurostar, by transport.data.gouv.fr |
| `trenitalia-fr.json` | France | [Trenitalia France](https://transport.data.gouv.fr/) | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) | Trenitalia France, by transport.data.gouv.fr |
| `renfe-fr.json` | France | [Renfe](https://transport.data.gouv.fr/) | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) | Renfe, by transport.data.gouv.fr |
| `ch.json` | Switzerland | [Open data platform mobility Switzerland](https://opentransportdata.swiss) | [its terms of use](https://opentransportdata.swiss/en/terms-of-use/) | https://opentransportdata.swiss. Updated regularly and at the same frequency as the underlying raw data. |
| `nl.json` | Netherlands | [OpenOV](https://gtfs.openov.nl) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| `be.json` | Belgium | [SNCB/NMBS](https://data.belgianmobility.io/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | SNCB/NMBS, Belgian Mobility Company |
| `lu.json` | Luxembourg | [Administration des transports publics](https://data.public.lu/en/datasets/horaires-et-arrets-des-transport-publics-gtfs/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Administration des transports publics, data.public.lu |
| `es.json` | Spain | [Renfe](https://data.renfe.com) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Renfe, data.renfe.com |
| `it.json` | Italy | Trenitalia, from the national access point (CCISS), as converted by [deryclem](https://github.com/deryclem/trenitalia-gtfs) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for the conversion. None stated by the access point. Used with credit, and taken down if they ask. | Trenitalia, CCISS and deryclem |
| `italo.json` | Italy | Italo, from the national access point (CCISS), as converted by [deryclem](https://github.com/deryclem/italo-gtfs) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for the conversion. None stated by the access point. Used with credit, and taken down if they ask. | Italo, CCISS and deryclem |
| `dk.json` | Denmark | [Rejseplanen](https://www.rejseplanen.dk) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Rejseplanen |
| `no.json` | Norway | [Entur](https://entur.no) | [NLOD 2.0](https://data.norge.no/nlod/en/2.0) | Contains data under the Norwegian licence for Open Government data (NLOD) distributed by Entur |
| `fi.json` | Finland | [Fintraffic](https://www.digitraffic.fi/en/railway-traffic/) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Fintraffic, digitraffic.fi |
| `ie.json` | Ireland | [National Transport Authority](https://www.transportforireland.ie/transitData/PT_Data.html) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | National Transport Authority |
| `cz.json` | Czechia | Správa železnic's timetable, as converted by [Oběhy](https://obehy.cz) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Oběhy. Station positions © OpenStreetMap contributors |
| `sk.json` | Slovakia | [Železnice Slovenskej republiky](https://data.slovensko.sk) | [CC BY](https://creativecommons.org/licenses/by/4.0/) | Železnice Slovenskej republiky |
| `pl.json` | Poland | PKP Polskie Linie Kolejowe, as converted by [kasznia.net](https://gtfs.kasznia.net) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | PKP Polskie Linie Kolejowe S.A. and kasznia.net |
| `ee.json` | Estonia | [Elron](https://elron.ee) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| `lv.json` | Latvia | [pieturas.lv](https://gsvalbe.id.lv/pieturas/), by Gustavs Svalbe | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| `us.json` | United States | [Amtrak](https://www.amtrak.com) | No license needed to use it to Amtrak's benefit, by [its reply to a records request](https://community.openstreetmap.org/t/gtfs-data-for-amtrak-us/98342) | Amtrak |
| `brightline.json` | Florida | [Brightline](https://www.gobrightline.com) | None stated. Used with credit, and taken down if they ask. | Brightline |
| `ca.json` | Canada | [VIA Rail](https://www.viarail.ca/en/developer-resources) | [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada) | VIA Rail Canada |
| `vic.json` | Victoria, Australia | [Transport Victoria](https://opendata.transport.vic.gov.au) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transport Victoria |
| `overland.json` | Melbourne to Adelaide | [Transport Victoria](https://opendata.transport.vic.gov.au) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transport Victoria |
| `nsw.json` | New South Wales, Australia | [Transport for NSW](https://opendata.transport.nsw.gov.au) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transport for NSW |
| `wa.json` | Western Australia | [Public Transport Authority](https://www.transperth.wa.gov.au/About/Spatial-Data-Access) | [its terms](https://www.transperth.wa.gov.au/About/Spatial-Data-Access) | Public Transport Authority of Western Australia. This data is free from www.transperth.wa.gov.au |
| `kr.json` | South Korea | Korail, as converted by [Mikołaj Kuranowski](https://mkuran.pl/gtfs) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Korail and Mikołaj Kuranowski. Not updated since November 1, 2026, which is shown on every result. |
| `gr.json` | Greece | Hellenic Train, as converted by [jbb.ghsq.de](https://jbb.ghsq.de) | None stated. Used with credit, and taken down if they ask. | Hellenic Train and jbb.ghsq.de |
| `gb.json` | Great Britain | [Network Rail](https://publicdatafeeds.networkrail.co.uk), and station positions from [NaPTAN](https://beta-naptan.dft.gov.uk) | [OGL 3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) | Contains information of Network Rail Infrastructure Limited licensed under the Open Government Licence. Contains public sector information licensed under the Open Government Licence v3.0. |

The site also gets `joined.json`, made when it is built: trains that no single file has whole, put together from
the Swiss, Czech, German, Dutch, French and Slovak files (whichever each train is in). Because `fr.json` is among
them it is offered under the ODbL, with the credits of all of them.

`data/trains/fr.json` is derived from an ODbL database, so it is offered under the ODbL.
`data/stations.json` says what town each station is in. The positions, and the names of towns too small to
be found, come from the files above. The rest comes from the same Overture divisions as
`data/regions.json`, with the same credit, so it is offered under the ODbL too.

`data/tracks.json` is where the railways between stations go, for the lines on the map. It is made from the rail
lines of [Overture Maps](https://docs.overturemaps.org/attribution/), transportation, which come from
[OpenStreetMap](https://www.openstreetmap.org/copyright): only track that a train here uses, simplified and joined up.
The timetables of Amtrak, VIA Rail, OpenOV, Oběhy and PKP, credited above, say which of it their trains take.
It is a database derived from OpenStreetMap, © OpenStreetMap contributors, Overture Maps Foundation, so it is offered
under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) too.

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

The pictures in `web/public/places/` and the globes in `mobile/assets/globes/` are drawn from
the same tiles by `npm run thumbs` and `npm run globes`, with the colours changed, and carry
the same credits.

### Ratings and photos

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [Google Maps, Places UI Kit](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview) | The star rating and photos on an open hotel. Google's own panel, loaded by the visitor's browser when they open a hotel. Nothing from it is stored. | [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms) and [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms), section 16 | Google Maps, and each photo's author. Shown by the panel. |

### Code and fonts in the iPhone app

The app holds a copy of the hotels, places, flights and trains, on the same terms as above. The Italian (Trenitalia and Italo),
Greek and Brightline timetables, which state no license, are left out of it.

| Package | License |
|:--|:--|
| [Expo](https://github.com/expo/expo) and [React Native](https://github.com/facebook/react-native), with the packages they bring | MIT |
| [MapLibre React Native](https://github.com/maplibre/maplibre-react-native) | MIT |
| [MapLibre Native](https://github.com/maplibre/maplibre-native) | BSD 2-Clause |
| [React Native SVG](https://github.com/software-mansion/react-native-svg) | MIT |
| [RevenueCat for React Native](https://github.com/RevenueCat/react-native-purchases) and [for iOS](https://github.com/RevenueCat/purchases-ios) | MIT |
| [Supercluster](https://github.com/mapbox/supercluster) | ISC |
| [Figtree](https://github.com/erikdkennedy/figtree) and [Gabarito](https://github.com/naipefoundry/gabarito) | SIL Open Font License 1.1 |

### Code and fonts in the site

| Package | License |
|:--|:--|
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | BSD 3-Clause |
| [Preact](https://github.com/preactjs/preact) | MIT |
| [Supercluster](https://github.com/mapbox/supercluster) | ISC |
| [Figtree](https://github.com/erikdkennedy/figtree) and [Gabarito](https://github.com/naipefoundry/gabarito) | SIL Open Font License 1.1 |
