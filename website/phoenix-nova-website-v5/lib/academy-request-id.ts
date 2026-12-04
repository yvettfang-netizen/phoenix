export function academyRequestId() {
  const time = Date.now().toString(16).padStart(12, "0");
  const salt = crypto.randomUUID();
  return `${time.slice(0,8)}-${time.slice(8)}-7${salt.slice(15,18)}-${salt.slice(19)}`;
}
