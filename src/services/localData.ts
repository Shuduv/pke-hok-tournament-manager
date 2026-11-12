import { TournamentSchema, type Tournament } from '../domain/tournament'
import type { TournamentData, User } from './data'

const STORE = 'hok-manager.local.v1'
const DELETED_STORE = 'hok-manager.deleted.v1'
function deletedIds(): string[] { try { return JSON.parse(localStorage.getItem(DELETED_STORE) || '[]') as string[] } catch { return [] } }
function read(): Tournament[] {
  try { return JSON.parse(localStorage.getItem(STORE) || '[]').map((item: unknown) => TournamentSchema.parse(item)) }
  catch { return [] }
}
function write(items: Tournament[]) { localStorage.setItem(STORE, JSON.stringify(items)) }
const listeners = new Set<(items: Tournament[]) => void>()
function publish() { const items = read(); listeners.forEach(listener => listener(items)) }

/** Local-only convenience adapter. It has no authentication, security, or cross-device guarantees. */
export const localData: TournamentData = {
  local: true,
  subscribe(_uid, listener, fail) { listeners.add(listener); try { listener(read()) } catch (error) { fail(error as Error) } return () => listeners.delete(listener) },
  async create(item) { if (deletedIds().includes(item.id)) throw new Error('Ez a bajnokság törölve lett, azonosítója nem használható újra.'); if (read().some(existing => existing.id === item.id)) throw new Error('Ez a bajnokság már létezik.'); write([...read(), item]); publish() },
  async transact(id, _uid, mutate) {
    const items = read(); const index = items.findIndex(item => item.id === id)
    if (index < 0) throw new Error('A bajnokság nem található.')
    const changed = TournamentSchema.parse(mutate(items[index]!))
    items[index] = changed; write(items); publish(); return changed
  },
  async remove(id, uid) {
    if (uid !== 'local-organizer') throw new Error('Nincs jogosultságod a bajnokság törléséhez.')
    const items = read(); if (!items.some(item => item.id === id)) throw new Error('A bajnokság már nem található.')
    localStorage.setItem(DELETED_STORE, JSON.stringify([...new Set([...deletedIds(), id])]))
    write(items.filter(item => item.id !== id)); publish()
  },
  async signIn(email) { const user: User = { uid: 'local-organizer', email, isAdmin: true, isOrganizer: true, isGlobalOrganizer: false, local: true }; localStorage.setItem('hok-manager.local-user', JSON.stringify(user)); publishUser(user); return user },
  async signOut() { localStorage.removeItem('hok-manager.local-user'); publishUser(null) },
  watchUser(listener) { const stored = localStorage.getItem('hok-manager.local-user'); listener(stored ? JSON.parse(stored) as User : null); userListeners.add(listener); return () => userListeners.delete(listener) }
}
const userListeners = new Set<(user: User | null) => void>()
function publishUser(user: User | null) { userListeners.forEach(listener => listener(user)) }
