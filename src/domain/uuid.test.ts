import { describe, expect, it, vi } from 'vitest'
import { generateUuid } from './uuid'

describe('secure UUID generation', () => {
  it('uses native randomUUID when the browser provides it', () => {
    const randomUUID = vi.fn(() => 'f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0')
    const getRandomValues = vi.fn((bytes: Uint8Array) => bytes)
    expect(generateUuid({ randomUUID, getRandomValues })).toBe('f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0')
    expect(randomUUID).toHaveBeenCalledOnce()
    expect(getRandomValues).not.toHaveBeenCalled()
  })

  it('creates a valid version 4 UUID with getRandomValues when randomUUID is missing', () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => { bytes.fill(0); return bytes })
    const id = generateUuid({ getRandomValues })
    expect(id).toBe('00000000-0000-4000-8000-000000000000')
    expect(getRandomValues).toHaveBeenCalledOnce()
  })

  it('fails clearly instead of using predictable randomness', () => {
    expect(() => generateUuid(null)).toThrow('Biztonságos véletlenszám-generálás nem érhető el')
    expect(() => generateUuid({ getRandomValues: () => { throw new Error('unavailable') } })).toThrow('A biztonságos véletlenszám-generálás sikertelen')
  })
})
