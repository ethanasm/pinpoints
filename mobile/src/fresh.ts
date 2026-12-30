// Which copy of the hotels to keep. Pure, so it can be tested without a phone.
interface Copy {
  version: string;
  built: string;
}

/** An update of the app can bring newer hotels than the last download. On the same day, the download wins. */
export const shouldUse = (downloaded: Copy, inside: Copy) => downloaded.built >= inside.built;

/** The site can be behind the app too, when the app was built from data that isn't live yet. */
export const shouldFetch = (site: Copy, phone: Copy) => site.version !== phone.version && site.built >= phone.built;
