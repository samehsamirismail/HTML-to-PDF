/** Carries the place to return to from one sign-in screen to the next. */
export const withNext = (path: string, next?: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);
