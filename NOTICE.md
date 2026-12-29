# Rights and third-party material

## This repository's own code

Copyright © 2026 Ethan Smith. The [MIT License](LICENSE) covers the source
code, workflows, tests, documentation and the site icon. Third-party
materials, datasets and trademarks keep their own terms.

## Trademarks

Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood and their
brand names are trademarks of their owners. They are used here only to say
which hotels are shown. This project is not affiliated with, sponsored by or
endorsed by any hotel company. No hotel logos are included.

## Data and map sources

The MIT License doesn't cover anything in `data/`. Each file keeps the terms of
the sources it is made from.

| Source | Used for | License | Credit |
|:--|:--|:--|:--|
| [All The Places](https://www.alltheplaces.xyz/) | Marriott, Hilton, Hyatt, IHG and Accor hotels (`data/hotels.json`, `"src": "atp"`) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None required. Credited anyway. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), places | Marriott brands All The Places skips, and a few missing positions (`data/hotels.json`, `"src": "overture"`, and parts of `data/extra.json`) | [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/); places from Foursquare are [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) | Overture Maps Foundation, overturemaps.org. Copyright 2024 Foursquare Labs, Inc. All rights reserved. |
| [Overture Maps](https://docs.overturemaps.org/attribution/), divisions | Names of places and which hotels are in each (`data/regions.json`, `data/hotel-regions.json`, `data/region-ids.json`) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors, Overture Maps Foundation. Also geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (each [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), and © Microsoft - Maps Entity Variant Names (ODbL). |
| The chains' own hotel lists | `data/four-seasons.json`, `data/rosewood.json` and `data/extra.json`, checked by hand | Facts only: names, addresses, positions. No text or pictures copied. | None |
| Drawn for this project | `data/travel-regions.json` | MIT, as the code | None |

`data/regions.json`, `data/hotel-regions.json` and `data/region-ids.json` are databases derived from
OpenStreetMap, so they are offered under the ODbL too: reuse them freely, keep
the credit, and share changes to them on the same terms.

The Foursquare and Overture records were changed: filtered to these chains,
renamed, merged and rounded.

The map's own sources are listed here when the map is added.
