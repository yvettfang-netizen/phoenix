export const AOYU_WORLD_ART = "/images/four-realms-v21/askwise-world.webp";
export const AOYU_WORLD_ART_SHA256 = "86c06e599fe33d934ad777fee92f52f9b92a5d3723661fb71a33f995ba5ae9ad";

/** The Four Realms preview must have the approved derivative before it can show the image. */
export async function approvedAoyuArtEnabled(settings: Record<string, unknown>): Promise<boolean> {
  const assets = settings.ASSETS as { fetch?(request: Request): Promise<Response> } | undefined;
  if (settings.FOUR_REALMS_V21_ENABLED !== "1" || settings.FOUR_REALMS_V21_APPROVED_ART !== "1" ||
    typeof assets?.fetch !== "function") return false;
  try {
    const result = await assets.fetch(new Request(new URL(AOYU_WORLD_ART, "https://phoenixnova.com.cn")));
    if (!result.ok) return false;
    const bytes = await result.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") === AOYU_WORLD_ART_SHA256;
  } catch {
    return false;
  }
}
