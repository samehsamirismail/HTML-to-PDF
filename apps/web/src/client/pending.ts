/** What the user typed before signing in. It stays in this tab and never goes into a page address or a log (US-01). */
type Key = "address" | "email" | "phone";

export const pending = {
  get: (key: Key): string => {
    try {
      return sessionStorage.getItem(`pending-${key}`) ?? "";
    } catch {
      return "";
    }
  },
  set: (key: Key, value: string): void => {
    try {
      if (value) sessionStorage.setItem(`pending-${key}`, value);
      else sessionStorage.removeItem(`pending-${key}`);
    } catch {
      // Storage can be switched off. The user then types the value again.
    }
  },
};
