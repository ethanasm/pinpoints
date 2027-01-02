// Which copy of the hotels to keep. Pure, so it can be tested without a phone.
interface Copy {
  version: string;
  built: string;
}

/**
 * An update of the app can bring newer hotels than the last download. On the same day the download wins, unless the
 * update brought a file that it is without, such as the weather for Explore.
 */
export const shouldUse = (downloaded: Copy & { names: string[] }, inside: Copy & { names: string[] }) => downloaded.built > inside.built || (downloaded.built === inside.built && inside.names.every((name) => downloaded.names.includes(name)));

/** The site can be behind the app too, when the app was built from data that isn't live yet. */
export const shouldFetch = (site: Copy, phone: Copy) => site.version !== phone.version && site.built >= phone.built;
