import type { SiteLocale } from "./locale-navigation";

const officialOrigin = "https://phoenixnova.com.cn";
const uatOrigin = "https://uat.phoenixnova.com.cn";

export function novaHallLoginHref(locale: SiteLocale, origin: unknown, websiteOrigin: string | null): string | undefined {
  // The Worker derives websiteOrigin from the request URL. An accidental UAT
  // binding on the official website must not advertise the isolated login.
  if (origin !== officialOrigin && (origin !== uatOrigin || websiteOrigin !== uatOrigin)) return undefined;
  return `${origin}/__pilot/${locale}/login`;
}
