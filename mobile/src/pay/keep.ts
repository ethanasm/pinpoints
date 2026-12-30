// The session in the keychain, and what is known about access in a file.
import { File, Paths } from "expo-file-system";
import { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import type { Keep } from "./pay.ts";

const SESSION = "session";
// Never in a backup, so it can't turn up on another phone.
const options = { keychainAccessible: AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const file = () => new File(Paths.document, "access.json");

export const keep: Keep = {
  token: () => getItemAsync(SESSION, options),
  setToken: (token) => (token === null ? deleteItemAsync(SESSION, options) : setItemAsync(SESSION, token, options)),
  memory() {
    try {
      return file().exists ? file().textSync() : null;
    } catch (error) {
      console.warn(error);
      return null;
    }
  },
  setMemory(text) {
    try {
      file().write(text);
    } catch (error) {
      // A full phone. It is only needed for opening without a connection.
      console.warn(error);
    }
  },
};
