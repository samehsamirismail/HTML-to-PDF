import { getRequestConfig } from "next-intl/server";
import messages from "../messages/en.json";

/** D-11: English only at launch. To add Arabic, add ar.json and choose the locale here. */
export const LOCALE = "en";

export default getRequestConfig(async () => ({ locale: LOCALE, messages, timeZone: "UTC" }));
