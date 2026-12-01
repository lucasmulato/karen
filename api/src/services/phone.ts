/**
 * Brazilian phone normalization shared by the outreach queue and lead updates.
 * Never invent a number: an unparseable value returns null so the UI can fall
 * back to a wa.me chooser link instead of a broken deep link.
 */

/** Brazil phone numbers: keep 55 + 10/11 digits, or omit for a chooser link. */
export function normalizePhone(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (/^55\d{10,11}$/.test(digits)) return digits;
  if (/^[1-9]\d{9,10}$/.test(digits)) return `55${digits}`;
  return null;
}

export function buildWaLink(phone: unknown, text: string): string {
  const normalized = normalizePhone(phone);
  const query = `text=${encodeURIComponent(String(text ?? ""))}`;
  return normalized ? `https://wa.me/${normalized}?${query}` : `https://wa.me/?${query}`;
}
