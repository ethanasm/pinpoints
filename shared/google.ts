// The key for Google's rating and photos panel. Empty turns the panel off.
//
// It ships in the page, so it is public. What keeps it safe is set in Google Cloud, in the project
// `pinpoints-hotels`: it only works from pinpoints.ethanasm.me, only for the Maps JavaScript API
// and Places UI Kit, and Places UI Kit stops at 300 requests a day, inside the free amount. Opening
// a hotel takes two, so that is about 150 hotels a day.
// Don't make another key, raise that limit or turn on another Google API without the maintainer.
export const GOOGLE_KEY = "AIzaSyBP--iM8cES9ElZzA0p8nTPhlL5ILEPNJA";
