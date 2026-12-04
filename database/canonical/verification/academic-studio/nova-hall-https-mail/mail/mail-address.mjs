const mailbox = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeMailAddress(address) {
  if (typeof address !== 'string' || address.length > 254 || /[^\x21-\x7e]/.test(address)) return null;
  const normalized = address.toLowerCase();
  return mailbox.test(normalized) && normalized.indexOf('@') <= 64 ? normalized : null;
}
