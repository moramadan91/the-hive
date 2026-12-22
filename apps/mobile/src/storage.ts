import * as SecureStore from "expo-secure-store";
import type { Store } from "./cloud.ts";

// Never in a backup, and only readable while the phone is unlocked.
const options = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
export const storage: Store = {
  get: (key) => SecureStore.getItemAsync(key, options),
  set: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: (key) => SecureStore.deleteItemAsync(key, options),
};
