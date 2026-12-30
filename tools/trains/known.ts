// Routes to check each new timetable against. The numbers are from the week of January 11, 2027, with
// room for the seasons. Kept by hand: when one fails because the trains really changed, change it here.
import type { Known } from "./gates.ts";

const LIST: [from: string, to: string, least: number, most: number, fastest: number, slowest: number, feeds: string][] = [
  ["Berlin, DE", "Munich, DE", 170, 340, 215, 270, "de"],
  ["Hamburg, DE", "Berlin, DE", 170, 370, 85, 140, "de"],
  ["Frankfurt, DE", "Cologne, DE", 280, 570, 45, 85, "de"],
  ["Frankfurt, DE", "Paris, FR", 28, 80, 215, 270, "fr de"],
  ["Frankfurt, DE", "Berlin, DE", 130, 340, 205, 300, "de"],
  ["Paris, FR", "Lyon, FR", 170, 360, 105, 130, "fr trenitalia-fr"],
  ["Paris, FR", "Marseille, FR", 90, 210, 175, 215, "fr"],
  ["Paris, FR", "Bordeaux, FR", 110, 250, 118, 150, "fr"],
  ["Paris, FR", "London, GB", 55, 160, 130, 155, "eurostar"],
  ["Paris, FR", "Milan, IT", 10, 50, 380, 480, "fr trenitalia-fr"],
  ["Paris, FR", "Barcelona, ES", 7, 50, 375, 440, "fr"],
  ["Zurich, CH", "Geneva, CH", 70, 270, 155, 190, "ch"],
  ["Zurich, CH", "Bern, CH", 330, 680, 50, 70, "ch"],
  ["Zurich, CH", "Munich, DE", 30, 80, 200, 250, "ch de"],
  ["Amsterdam, NL", "Rotterdam, NL", 750, 1700, 24, 50, "nl"],
  ["Amsterdam, NL", "Brussels, BE", 70, 330, 95, 140, "eurostar"],
  ["Brussels, BE", "Antwerp, BE", 350, 900, 25, 45, "be"],
  ["Luxembourg, LU", "Brussels, BE", 40, 140, 155, 215, "be"],
  ["Madrid, ES", "Barcelona, ES", 95, 220, 145, 195, "es"],
  ["Milan, IT", "Rome, IT", 420, 860, 170, 215, "it italo"],
  ["Rome, IT", "Naples, IT", 420, 880, 62, 85, "it italo"],
  ["Copenhagen, DK", "Aarhus, DK", 70, 260, 140, 200, "dk"],
  ["Hamburg, DE", "Copenhagen, DK", 28, 80, 240, 330, "de dk"],
  ["Oslo, NO", "Bergen, NO", 25, 60, 380, 450, "no"],
  ["Oslo, NO", "Trondheim, NO", 24, 60, 380, 460, "no"],
  ["Helsinki, FI", "Tampere, FI", 160, 330, 85, 125, "fi"],
  ["Dublin, IE", "Cork, IE", 65, 150, 125, 175, "ie"],
  ["Dublin, IE", "Belfast, GB", 60, 140, 115, 145, "ie"],
  ["Prague, CZ", "Brno, CZ", 210, 440, 140, 180, "cz"],
  ["Berlin, DE", "Prague, CZ", 38, 90, 200, 280, "de cz"],
  ["Bratislava, SK", "Košice, SK", 70, 160, 260, 350, "sk"],
  ["Berlin, DE", "Warsaw, PL", 30, 90, 270, 350, "pl"],
  ["Tallinn, EE", "Tartu, EE", 45, 120, 105, 165, "ee"],
  ["Riga, LV", "Daugavpils, LV", 25, 80, 130, 220, "lv"],
  ["New York, US", "Washington, US", 200, 400, 160, 200, "us"],
  ["New York, US", "Boston, US", 80, 180, 200, 250, "us"],
  ["New York, US", "Albany, US", 60, 150, 130, 175, "us"],
  ["Seattle, US", "Portland, US", 30, 80, 190, 240, "us"],
  ["Miami, US", "Orlando, US", 80, 180, 190, 235, "brightline"],
  ["Toronto, CA", "Montreal, CA", 25, 70, 280, 360, "ca"],
  ["Sydney, AU", "Melbourne, AU", 10, 20, 620, 740, "nsw"],
  ["Melbourne, AU", "Bendigo, AU", 100, 230, 70, 125, "vic"],
  ["Perth, AU", "Bunbury, AU", 8, 24, 130, 175, "wa"],
  ["Seoul, KR", "Busan, KR", 550, 1200, 125, 170, "kr"],
  ["Athens, GR", "Thessaloniki, GR", 8, 50, 230, 340, "gr"],
  ["London, GB", "Edinburgh, GB", 110, 330, 235, 300, "gb"],
  ["London, GB", "Manchester, GB", 180, 400, 115, 150, "gb"],
];

export const KNOWN: Known[] = LIST.flatMap(([a, b, least, most, fastest, slowest, feeds]) => {
  const rest = { week: [least, most] as [number, number], minutes: [fastest, slowest] as [number, number], feeds: feeds.split(" ") };
  return [{ from: a, to: b, ...rest }, { from: b, to: a, ...rest }];
});
