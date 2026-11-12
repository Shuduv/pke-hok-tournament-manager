import { afterEach, describe, expect, it } from 'vitest'
import { createTournament } from '../domain/tournament'
import { localData } from './localData'

class MemoryStorage {
  private values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const originalStorage = globalThis.localStorage
function useMemoryStorage() { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() }) }
afterEach(() => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage }))

describe('local tournament deletion adapter', () => {
  it('deletes only the requested tournament and blocks reuse of its ID', async () => {
    useMemoryStorage()
    const first = createTournament({ name: 'Első kupa', scoring: 'winner', visibility: 'private', ownerUid: 'local-organizer' })
    const second = createTournament({ name: 'Második kupa', scoring: 'winner', visibility: 'private', ownerUid: 'local-organizer' })
    await localData.create(first, 'local-organizer')
    await localData.create(second, 'local-organizer')

    await localData.remove(first.id, 'local-organizer')
    let observed: string[] = []
    const stop = localData.subscribe(null, items => { observed = items.map(item => item.id) }, error => { throw error })
    stop()
    expect(observed).toEqual([second.id])
    await expect(localData.create(first, 'local-organizer')).rejects.toThrow('törölve lett')
  })

  it('rejects deletion from an unauthorized local identity', async () => {
    useMemoryStorage()
    const tournament = createTournament({ name: 'Próba kupa', scoring: 'winner', visibility: 'private', ownerUid: 'local-organizer' })
    await localData.create(tournament, 'local-organizer')
    await expect(localData.remove(tournament.id, 'viewer')).rejects.toThrow('Nincs jogosultságod')
  })
})
