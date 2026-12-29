import { expect, test } from "vitest";
import { fold, searchKey } from "./text.ts";

test("names compare without accents, case or punctuation", () => {
  expect(fold("Côte d'Azur")).toBe("cote dazur");
  expect(fold("Kāʻanapali")).toBe("kaanapali");
  expect(fold("São Tomé & Príncipe")).toBe("sao tome principe");
  expect(fold("Łódź")).toBe("lodz");
  expect(fold("東京都")).toBe("東京都");
});

test("Saint and St. are one word when searching", () => {
  expect(searchKey("St. Louis")).toBe(searchKey("Saint Louis"));
  expect(searchKey("Ko Samui")).toBe(searchKey("Koh Samui"));
});
