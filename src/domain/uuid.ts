type UuidCrypto = { randomUUID?: () => string; getRandomValues?: (bytes: Uint8Array) => Uint8Array }

/** Generates a standards-compliant UUID v4 using browser cryptography only. */
export function generateUuid(cryptoApi: UuidCrypto | null = globalThis.crypto): string {
  if (!cryptoApi) throw new Error('Biztonságos véletlenszám-generálás nem érhető el. A bajnokság azonosítóját nem lehet létrehozni.')
  if (typeof cryptoApi.randomUUID === 'function') {
    try { return cryptoApi.randomUUID() } catch { /* Fall through to the secure byte API when native UUID generation is unavailable. */ }
  }

  if (typeof cryptoApi.getRandomValues !== 'function') throw new Error('Biztonságos véletlenszám-generálás nem érhető el. A bajnokság azonosítóját nem lehet létrehozni.')

  try {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6]! & 0x0f) | 0x40
    bytes[8] = (bytes[8]! & 0x3f) | 0x80
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  } catch {
    throw new Error('A biztonságos véletlenszám-generálás sikertelen. A bajnokság azonosítóját nem lehet létrehozni.')
  }
}
