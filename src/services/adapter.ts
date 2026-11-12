import type { TournamentData } from './data'
import { localData } from './localData'

const useFirebase = import.meta.env.VITE_DATA_ADAPTER === 'firebase'
const selectedAdapter: Promise<TournamentData> = useFirebase
  ? import('./firebaseData').then(module => module.firebaseData)
  : Promise.resolve(localData)

export const dataAdapter: TournamentData = {
  local: !useFirebase,
  subscribe(uid, listener, fail) {
    let stop: (() => void) | undefined
    let cancelled = false
    void selectedAdapter.then(adapter => { if (!cancelled) stop = adapter.subscribe(uid, listener, fail) }).catch(fail)
    return () => { cancelled = true; stop?.() }
  },
  async create(item, uid) { await (await selectedAdapter).create(item, uid) },
  async transact(id, uid, mutate) { return (await selectedAdapter).transact(id, uid, mutate) },
  async remove(id, uid) { await (await selectedAdapter).remove(id, uid) },
  ...(useFirebase ? {
    async signIn(email: string, password: string) {
      const adapter = await selectedAdapter
      if (!adapter.signIn) throw new Error('A Firebase hitelesítés nincs bekapcsolva.')
      return adapter.signIn(email, password)
    },
    async signOut() { const adapter = await selectedAdapter; await adapter.signOut?.() },
    watchUser(listener: Parameters<NonNullable<TournamentData['watchUser']>>[0]) {
      let stop: (() => void) | undefined
      let cancelled = false
      void selectedAdapter.then(adapter => { if (!cancelled) stop = adapter.watchUser?.(listener) }).catch(() => listener(null))
      return () => { cancelled = true; stop?.() }
    },
    async setOrganizer(uid: string, enabled: boolean) {
      const adapter = await selectedAdapter
      if (!adapter.setOrganizer) throw new Error('A szervezői kezelés csak Firebase módban érhető el.')
      await adapter.setOrganizer(uid, enabled)
    },
    async assignTournamentOrganizer(tournamentId: string, uid: string, enabled: boolean) {
      const adapter = await selectedAdapter
      if (!adapter.assignTournamentOrganizer) throw new Error('A társszervező kezelése csak Firebase módban érhető el.')
      await adapter.assignTournamentOrganizer(tournamentId, uid, enabled)
    }
  } : {})
}
