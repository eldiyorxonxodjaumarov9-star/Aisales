/** Digits-only phone for tel: dialer (matches API normalizePhone). */
export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '')
}

/**
 * Build a tel: URI for the device dialer.
 * Opening this does NOT mean a call started, connected, or ended.
 */
export function telHref(raw: string): string | null {
  const digits = normalizePhoneDigits(raw)
  if (digits.length < 9 || digits.length > 15) return null
  // Prefer international form when a country code is present (e.g. 998…).
  if (digits.startsWith('998') || digits.length >= 11) return `tel:+${digits}`
  return `tel:${digits}`
}

/** Opens the native dialer. Returns false if the number is invalid. */
export function openDeviceDialer(phone: string): boolean {
  const href = telHref(phone)
  if (!href) return false
  window.location.assign(href)
  return true
}
