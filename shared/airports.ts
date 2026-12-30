// What airports are called on the site, kept by hand. The source gives the town an airport stands
// in ("Sepang", "Spata-Artemida"), which isn't what people call it.

/** Cities with several airports, and what tells those apart. The code is the city's own, which no airport uses. */
export const CITIES: [code: string, name: string, airports: Record<string, string>][] = [
  ["TYO", "Tokyo", { HND: "Haneda", NRT: "Narita" }],
  ["LON", "London", { LHR: "Heathrow", LGW: "Gatwick", STN: "Stansted", LTN: "Luton", LCY: "City", SEN: "Southend" }],
  ["NYC", "New York", { JFK: "JFK", LGA: "LaGuardia", EWR: "Newark" }],
  ["PAR", "Paris", { CDG: "Charles de Gaulle", ORY: "Orly", BVA: "Beauvais" }],
  ["CHI", "Chicago", { ORD: "O'Hare", MDW: "Midway" }],
  ["WAS", "Washington", { IAD: "Dulles", DCA: "National", BWI: "Baltimore" }],
  ["QDF", "Dallas", { DFW: "Dallas", DAL: "Love Field" }],
  ["QHO", "Houston", { IAH: "Houston", HOU: "Hobby" }],
  ["QMI", "Miami", { MIA: "Miami", FLL: "Fort Lauderdale" }],
  ["QLA", "Los Angeles", { LAX: "Los Angeles", BUR: "Burbank", SNA: "Santa Ana", ONT: "Ontario", LGB: "Long Beach" }],
  ["QBA", "San Francisco Bay Area", { SFO: "San Francisco", OAK: "Oakland", SJC: "San Jose" }],
  ["YTO", "Toronto", { YYZ: "Toronto", YTZ: "Billy Bishop" }],
  ["YMQ", "Montréal", { YUL: "Montréal", YHU: "Saint-Hubert" }],
  ["MIL", "Milan", { MXP: "Malpensa", LIN: "Linate", BGY: "Bergamo" }],
  ["ROM", "Rome", { FCO: "Fiumicino", CIA: "Ciampino" }],
  ["STO", "Stockholm", { ARN: "Arlanda", BMA: "Bromma", NYO: "Skavsta", VST: "Västerås" }],
  ["MOW", "Moscow", { SVO: "Sheremetyevo", DME: "Domodedovo", VKO: "Vnukovo", ZIA: "Zhukovsky" }],
  ["QIS", "Istanbul", { IST: "Istanbul", SAW: "Sabiha Gökçen" }],
  ["QWA", "Warsaw", { WAW: "Chopin", WMI: "Modlin" }],
  ["QOS", "Oslo", { OSL: "Oslo", TRF: "Torp" }],
  ["QFR", "Frankfurt", { FRA: "Frankfurt", HHN: "Hahn" }],
  ["QBE", "Belfast", { BFS: "International", BHD: "City" }],
  ["QTF", "Tenerife", { TFS: "South", TFN: "North" }],
  ["REK", "Reykjavík", { KEF: "Keflavík", RKV: "city airport" }],
  ["SEL", "Seoul", { ICN: "Incheon", GMP: "Gimpo" }],
  ["OSA", "Osaka", { KIX: "Kansai", ITM: "Itami", UKB: "Kobe" }],
  ["SPK", "Sapporo", { CTS: "New Chitose", OKD: "Okadama" }],
  ["BJS", "Beijing", { PEK: "Capital", PKX: "Daxing" }],
  ["QSH", "Shanghai", { PVG: "Pudong", SHA: "Hongqiao" }],
  ["QCT", "Chengdu", { TFU: "Tianfu", CTU: "Shuangliu" }],
  ["QTP", "Taipei", { TPE: "Taoyuan", TSA: "Songshan" }],
  ["QBK", "Bangkok", { BKK: "Suvarnabhumi", DMK: "Don Mueang" }],
  ["QKL", "Kuala Lumpur", { KUL: "Kuala Lumpur", SZB: "Subang" }],
  ["JKT", "Jakarta", { CGK: "Jakarta", HLP: "Halim" }],
  ["QMN", "Manila", { MNL: "Manila", CRK: "Clark" }],
  ["QDB", "Dubai", { DXB: "Dubai", DWC: "Al Maktoum" }],
  ["QGO", "Goa", { GOI: "Dabolim", GOX: "Mopa" }],
  ["QDL", "Delhi", { DEL: "Delhi", DXN: "Noida" }],
  ["QMB", "Mumbai", { BOM: "Mumbai", NMI: "Navi Mumbai" }],
  ["QML", "Melbourne", { MEL: "Melbourne", AVV: "Avalon" }],
  ["QSY", "Sydney", { SYD: "Sydney", WSI: "Western Sydney" }],
  ["QJN", "Johannesburg", { JNB: "Johannesburg", HLA: "Lanseria" }],
  ["QNB", "Nairobi", { NBO: "Nairobi", WIL: "Wilson" }],
  ["SAO", "São Paulo", { GRU: "Guarulhos", CGH: "Congonhas", VCP: "Campinas" }],
  ["RIO", "Rio de Janeiro", { GIG: "Galeão", SDU: "Santos Dumont" }],
  ["BUE", "Buenos Aires", { EZE: "Ezeiza", AEP: "Aeroparque" }],
  ["QMX", "Mexico City", { MEX: "Mexico City", NLU: "Felipe Ángeles", TLC: "Toluca" }],
  ["QMD", "Medellín", { MDE: "Medellín", EOH: "Olaya Herrera" }],
];

/** Airports known by their own town: "Newark" and not "New York Newark". So is any whose name here is the city's. */
export const ALONE = new Set(["EWR", "BWI", "FLL", "BUR", "SNA", "ONT", "LGB", "SFO", "OAK", "SJC", "BGY", "UKB", "VCP", "TLC", "CRK", "NMI", "WSI"]);

/** What to call an airport's town where the source's name would puzzle people. */
export const TOWNS: Record<string, string> = {
  DEL: "Delhi", BOG: "Bogotá", ATH: "Athens", DPS: "Bali", CJU: "Jeju", BRU: "Brussels", LPA: "Gran Canaria", EDI: "Edinburgh", OTP: "Bucharest", CEB: "Cebu", NGO: "Nagoya", DMM: "Dammam", KRK: "Kraków", BAH: "Bahrain", TIA: "Tirana", NAP: "Naples", LYS: "Lyon", ADB: "İzmir", VCE: "Venice", MRS: "Marseille", ACE: "Lanzarote", PTY: "Panama City", PQC: "Phú Quốc", SJD: "Los Cabos", KNO: "Medan", MLA: "Malta", BSL: "Basel", FUE: "Fuerteventura", MFM: "Macau", TRN: "Turin", CGN: "Cologne", ISB: "Islamabad", SDJ: "Sendai", ZAG: "Zagreb", ECN: "North Cyprus (Ercan)", AUA: "Aruba", KOA: "Kona", LOP: "Lombok", FNC: "Madeira", COV: "Adana", LIR: "Liberia, Costa Rica", MPH: "Boracay (Caticlan)", CUR: "Curaçao", FLR: "Florence", NCL: "Newcastle", USM: "Koh Samui", BJX: "Guanajuato", ILO: "Iloilo", SPC: "La Palma", MZG: "Penghu", MRU: "Mauritius", SKP: "Skopje", VRN: "Verona", CLJ: "Cluj", DJJ: "Jayapura", EIS: "Tortola", KNH: "Kinmen", PIE: "St. Petersburg-Clearwater", MVD: "Montevideo", VPS: "Destin", KCZ: "Kochi, Japan", RUN: "Réunion", GCI: "Guernsey", ANU: "Antigua", FDF: "Martinique", PTP: "Guadeloupe", OVD: "Asturias", AXA: "Anguilla", GUM: "Guam", MCY: "Sunshine Coast", FKB: "Karlsruhe", LJU: "Ljubljana", MAH: "Menorca", RTB: "Roatán", TRS: "Trieste", STX: "St. Croix", STT: "St. Thomas", CCP: "Concepción", MRV: "Mineralnye Vody", NTL: "Newcastle, Australia", BWN: "Brunei", USU: "Coron (Busuanga)", JER: "Jersey", EBL: "Erbil", MKK: "Molokai", LNY: "Lanai", FCA: "Kalispell", LCG: "A Coruña", IAO: "Siargao", TRI: "Tri-Cities, Tennessee", PSC: "Pasco", GOA: "Genoa", BOB: "Bora Bora", RFP: "Raiatea", CLD: "Carlsbad", SKB: "St. Kitts", VVO: "Vladivostok", BXU: "Butuan", JRO: "Kilimanjaro", KUT: "Kutaisi", DJE: "Djerba", LIL: "Lille", GND: "Grenada", UVF: "St. Lucia (Hewanorra)", SLU: "St. Lucia (Castries)", IOM: "Isle of Man", CHQ: "Chania", OUD: "Oujda", SEZ: "Seychelles", MQP: "Kruger Mpumalanga", SXM: "St. Maarten", SBH: "St. Barts", GCM: "Grand Cayman", PLS: "Turks and Caicos", BDA: "Bermuda", NRR: "Ceiba, Puerto Rico", XNA: "Northwest Arkansas", OKA: "Okinawa", MMB: "Memanbetsu", AKJ: "Asahikawa", IBR: "Ibaraki", EVE: "Harstad/Narvik", PAE: "Everett (Paine Field)", SID: "Sal", MED: "Medina", JED: "Jeddah", PMI: "Mallorca", IBZ: "Ibiza", HER: "Crete (Heraklion)", RHO: "Rhodes", CFU: "Corfu", JTR: "Santorini", JMK: "Mykonos", KGS: "Kos", PFO: "Paphos", NCE: "Nice", GVA: "Geneva", BGI: "Barbados", NAS: "Nassau", OGG: "Maui", LIH: "Kauai", ITO: "Hilo", JAC: "Jackson Hole", ASE: "Aspen", EGE: "Vail (Eagle)", HDN: "Steamboat Springs", SUN: "Sun Valley", MSY: "New Orleans", RSW: "Fort Myers", SRQ: "Sarasota", CVG: "Cincinnati", MSP: "Minneapolis", RDU: "Raleigh-Durham", GSO: "Greensboro", GSP: "Greenville-Spartanburg", DFW: "Dallas", SGN: "Ho Chi Minh City", MLE: "Maldives (Malé)", NAN: "Fiji (Nadi)", RAR: "Rarotonga", PPT: "Tahiti (Papeete)", ZNZ: "Zanzibar", HKT: "Phuket", CEI: "Chiang Rai", LGK: "Langkawi", PEN: "Penang", SFB: "Orlando Sanford", EMA: "East Midlands", ALY: "Alexandria", CXR: "Nha Trang", LAP: "La Paz, Mexico", STI: "Santiago, Dominican Republic", YXU: "London, Ontario", PWM: "Portland, Maine", MHT: "Manchester, New Hampshire", YHM: "Hamilton, Ontario", HLZ: "Hamilton, New Zealand", BHX: "Birmingham, England", BHM: "Birmingham, Alabama", MLB: "Melbourne, Florida", YQY: "Sydney, Nova Scotia", VLN: "Valencia, Venezuela", YYJ: "Victoria",
  // Towns that share a name. The one most people mean keeps it plain.
  ABR: "Aberdeen, South Dakota", ABY: "Albany, Georgia", ALH: "Albany, Australia", ADJ: "Amman Marka", AEX: "Alexandria, Louisiana", HBE: "Alexandria Borg El Arab", AUG: "Augusta, Maine", APA: "Denver Centennial", APF: "Naples, Florida", ART: "Watertown, New York", ATY: "Watertown, South Dakota", BBU: "Bucharest Băneasa", BFI: "Seattle Boeing Field", BRL: "Burlington, Iowa", TCZ: "Tengchong", CAE: "Columbia, South Carolina", COU: "Columbia, Missouri", CCR: "Concord, California", USA: "Concord, North Carolina", CRW: "Charleston, West Virginia", CNM: "Carlsbad, New Mexico", CSG: "Columbus, Georgia", GTR: "Columbus, Mississippi", LCK: "Columbus Rickenbacker", DTX: "McKinney", DGO: "Durango, Mexico", DRO: "Durango, Colorado", FXE: "Fort Lauderdale Executive", FLO: "Florence, South Carolina", GLH: "Greenville, Mississippi", PGV: "Greenville, North Carolina", ILG: "Wilmington, Delaware", ILM: "Wilmington, North Carolina", JAN: "Jackson, Mississippi", MKL: "Jackson, Tennessee", JOG: "Yogyakarta Adisucipto", JRJ: "Ruijin", LZG: "Langzhong", LZN: "Matsu Nangan", MFK: "Matsu Beigan", OPF: "Miami Opa-locka", SHI: "Miyakojima Shimojishima", NKM: "Nagoya Komaki", RST: "Rochester, Minnesota", SCU: "Santiago de Cuba", SGF: "Springfield, Missouri", SPI: "Springfield, Illinois", SIG: "San Juan Isla Grande", UAQ: "San Juan, Argentina", YLX: "Yulin, Guangxi", VCT: "Victoria, Texas", WMT: "Zunyi Maotai", ZNA: "Nanaimo Harbour",
};

/** Other names people type. */
export const ALSO: Record<string, string[]> = {
  DPS: ["Denpasar"], KOA: ["Kailua-Kona", "Big Island"], OGG: ["Kahului"], LIH: ["Lihue"], SJD: ["San José del Cabo", "Cabo San Lucas"], SGN: ["Saigon"], KTI: ["Phnom Penh"], MLE: ["Malé"], NAN: ["Nadi"], PMI: ["Palma"], AUA: ["Oranjestad"], FNC: ["Funchal"], CUR: ["Willemstad"], GVA: ["Genève"], CGN: ["Köln"], MUC: ["München"], OKA: ["Naha"], ZRH: ["Zürich"], PTY: ["Tocumen"], BAH: ["Manama"], ADB: ["Izmir"], CPH: ["København"], STT: ["Charlotte Amalie"], EIS: ["British Virgin Islands"], MRU: ["Port Louis"], RUN: ["Saint-Denis"], SEZ: ["Mahé"], BLR: ["Bangalore"], CCU: ["Calcutta"], MAA: ["Madras"], RGN: ["Rangoon"], NQZ: ["Nur-Sultan"], DFW: ["Fort Worth"], MSP: ["St. Paul"], SRQ: ["Bradenton"], EGE: ["Eagle"], BDL: ["Bradley"], SNA: ["Orange County", "John Wayne"], RSW: ["Naples, Florida"], VPS: ["Fort Walton Beach"], GCM: ["Cayman Islands"], PLS: ["Providenciales"], SBH: ["Saint Barthélemy"], SXM: ["Saint Martin"], POS: ["Trinidad"], BGI: ["Bridgetown"], ANU: ["St. John's"], HER: ["Iraklio"], JTR: ["Thira"], NAP: ["Napoli", "Amalfi Coast"], VCE: ["Venezia"], FLR: ["Firenze", "Tuscany"], BSL: ["Mulhouse"], KEF: ["Iceland"], CUN: ["Playa del Carmen", "Tulum"], LIR: ["Guanacaste"], PPT: ["French Polynesia"], TLV: ["Tel Aviv-Yafo"], FKB: ["Baden-Baden"], GSO: ["Winston-Salem"], USM: ["Ko Samui"],
};

const CITY = new Map(CITIES.flatMap(([, name, airports]) => Object.entries(airports).map(([code, tag]) => [code, { name, tag }] as const)));

/** The city an airport shares with others. */
export const cityOf = (code: string): string | undefined => CITY.get(code)?.name;

/** What the site calls an airport: its city, and a longer name where the city has more than one. */
export function named(code: string, town: string): { city: string; label: string } {
  const city = CITY.get(code);
  if (!city) return { city: TOWNS[code] ?? town, label: TOWNS[code] ?? town };
  return ALONE.has(code) ? { city: city.tag, label: city.tag } : { city: city.name, label: city.tag === city.name ? city.name : `${city.name} ${city.tag}` };
}
