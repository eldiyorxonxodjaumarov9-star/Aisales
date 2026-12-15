/** Digits-only normalization for comparison; display phone kept separately. */
export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '')
}

export function isValidPhoneDisplay(raw: string): boolean {
  const digits = normalizePhone(raw)
  // Uzbekistan mobile often 12 digits with country code 998…
  return digits.length >= 9 && digits.length <= 15
}
