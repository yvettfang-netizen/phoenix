function verifiedHttpsOrigin(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value;
  } catch {
    return false;
  }
}

/** Only expose the existing #122 route after its private runtime is deployed and enabled. */
export function studentApplicationHubEntryReady(values) {
  const privateGateway = values.STUDENT_HUB_PRIVATE_WEB;
  return values.STUDENT_APPLICATION_HUB_ENTRY_ENABLED === "true" &&
    values.STUDENT_APPLICATION_HUB_ENABLED === "true" &&
    values.STUDENT_HUB_PRIVATE_WEB_ENABLED === "true" &&
    values.CUSTOMER_CANONICAL_BRIDGE_ENABLED === "true" &&
    values.CANONICAL_CUSTOMER_AUTH_ENABLED === "1" &&
    values.FAMILY_CENTER_MAINTENANCE_ENABLED !== "true" &&
    values.FAMILY_P1_UI_REVIEW !== "1" &&
    verifiedHttpsOrigin(values.STUDENT_HUB_PRIVATE_WEB_ORIGIN) &&
    typeof privateGateway?.fetch === "function";
}
