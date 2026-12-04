export const AOYU_WORLD_ART = "/images/four-realms-v21/askwise-world.webp";

/** Keep the approved artwork behind the same explicit private-preview flags as Four Realms V2.1. */
export function approvedAoyuArtEnabled(settings: Record<string, unknown>): boolean {
  return settings.FOUR_REALMS_V21_ENABLED === "1" && settings.FOUR_REALMS_V21_APPROVED_ART === "1";
}
