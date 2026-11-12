import { initializeApp, getApps } from '@firebase/app'
import { getAuth, onAuthStateChanged, signOut as firebaseSignOut, type User as FirebaseUser } from '@firebase/auth'
import { getDatabase, get, onValue, ref, runTransaction, set, update, type DataSnapshot } from '@firebase/database'
import { TournamentSchema, type Tournament } from '../domain/tournament'
import { createTournamentRecord, persistTournamentMutation } from './firebaseTransactions'
import { signInWithLogin } from './firebaseLogin'
import type { TournamentData, User } from './data'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
}
const hokLoginEmail = import.meta.env.VITE_HOK_LOGIN_EMAIL
let services: { auth: ReturnType<typeof getAuth>; db: ReturnType<typeof getDatabase> } | undefined
function getServices() {
  if (services) return services
  const missing = Object.entries(config).filter(([, value]) => !value || value.startsWith('PASTE_')).map(([key]) => key)
  if (missing.length) throw new Error(`Hiányzó vagy még kitöltendő Firebase beállítások: ${missing.join(', ')}. Töltsd ki a .env.local fájlt, vagy használd a helyi módot.`)
  const app = getApps()[0] ?? initializeApp(config)
  services = { auth: getAuth(app), db: getDatabase(app) }
  return services
}
if (import.meta.env.VITE_DATA_ADAPTER === 'firebase') getServices()
const refFor = (id: string) => ref(getServices().db, `tournaments/${id}`)

function mapUser(user: FirebaseUser | null): User | null { return user ? { uid: user.uid, email: user.email, isAdmin: false, isOrganizer: false, isGlobalOrganizer: false, local: false } : null }
function parseList(snapshot: DataSnapshot): Tournament[] { const data = snapshot.val() as Record<string, unknown> | null; return data ? Object.values(data).map(value => TournamentSchema.parse(value)).filter(item => !item.closed) : [] }
function publicProjection(tournament: Tournament): Tournament { return TournamentSchema.parse({ ...tournament, ownerUids: { public: false } }) }

/** Every critical state mutation is a transaction on one tournament ancestor. Rules still enforce membership. */
export const firebaseData: TournamentData = {
  local: false,
  subscribe(_uid, listener, fail) {
    const { auth, db } = getServices()
    let publicItems: Tournament[] = [], privateItems: Tournament[] = [], adminItems: Tournament[] = [], globalItems: Tournament[] = []
    const publish = () => { const map = new Map([...publicItems, ...privateItems, ...adminItems, ...globalItems].map(item => [item.id, item])); listener([...map.values()]) }
    const stops: (() => void)[] = [onValue(ref(db, 'publicTournaments'), snapshot => { try { publicItems = parseList(snapshot); publish() } catch (error) { fail(error as Error) } }, error => fail(error))]
    let itemStops: (() => void)[] = []
    let membershipStop: (() => void) | undefined
    let adminRoleStop: (() => void) | undefined
    let adminItemsStop: (() => void) | undefined
    let globalRoleStop: (() => void) | undefined
    let globalItemsStop: (() => void) | undefined
    const authStop = onAuthStateChanged(auth, user => {
      itemStops.forEach(stop => stop()); itemStops = []; membershipStop?.(); membershipStop = undefined
      adminRoleStop?.(); adminRoleStop = undefined; adminItemsStop?.(); adminItemsStop = undefined
      globalRoleStop?.(); globalRoleStop = undefined; globalItemsStop?.(); globalItemsStop = undefined
      privateItems = []; adminItems = []; globalItems = []; publish()
      if (!user) return
      membershipStop = onValue(ref(db, `organizerTournaments/${user.uid}`), snapshot => {
        itemStops.forEach(stop => stop()); itemStops = []
        const ids = Object.keys(snapshot.val() ?? {})
        for (const id of ids) itemStops.push(onValue(refFor(id), item => { try { const value = item.exists() ? TournamentSchema.parse(item.val()) : null; privateItems = [...privateItems.filter(t => t.id !== id), ...(value && !value.closed ? [value] : [])]; publish() } catch (error) { fail(error as Error) } }, error => fail(error)))
      }, error => fail(error))
      adminRoleStop = onValue(ref(db, `admins/${user.uid}`), snapshot => {
        adminItemsStop?.(); adminItemsStop = undefined; adminItems = []
        if (snapshot.val() === true) adminItemsStop = onValue(ref(db, 'tournaments'), all => {
          try { adminItems = parseList(all); publish() } catch (error) { fail(error as Error) }
        }, error => fail(error))
        publish()
      }, error => fail(error))
      globalRoleStop = onValue(ref(db, `globalOrganizers/${user.uid}`), snapshot => {
        globalItemsStop?.(); globalItemsStop = undefined; globalItems = []
        if (snapshot.val() === true) globalItemsStop = onValue(ref(db, 'tournaments'), all => {
          try { globalItems = parseList(all); publish() } catch (error) { fail(error as Error) }
        }, error => fail(error))
        publish()
      }, error => fail(error))
    })
    stops.push(authStop)
    return () => { stops.forEach(stop => stop()); membershipStop?.(); adminRoleStop?.(); adminItemsStop?.(); itemStops.forEach(stop => stop()) }
  },
  async create(item, uid) { await createTournamentRecord(getServices().db, item, uid) },
  async transact(id, _uid, mutate) {
    const db = getServices().db
    return persistTournamentMutation(db, id, mutate)
  },
  async remove(id, uid) {
    const { db } = getServices()
    const snapshot = await get(refFor(id))
    if (!snapshot.exists()) throw new Error('A bajnokság már nem található.')
    const tournament = TournamentSchema.parse(snapshot.val())
    const [admin, organizer, globalOrganizer] = await Promise.all([get(ref(db, `admins/${uid}`)), get(ref(db, `organizers/${uid}`)), get(ref(db, `globalOrganizers/${uid}`))])
    if (admin.val() !== true && globalOrganizer.val() !== true && (organizer.val() !== true || tournament.ownerUids[uid] !== true)) throw new Error('Nincs jogosultságod a bajnokság törléséhez.')
    const paths: Record<string, unknown> = {
      [`tournaments/${id}`]: null,
      [`publicTournaments/${id}`]: null,
      [`deletedTournaments/${id}`]: { deletedBy: uid, deletedAt: Date.now() }
    }
    Object.keys(tournament.ownerUids).forEach(ownerUid => { paths[`organizerTournaments/${ownerUid}/${id}`] = null })
    try { await update(ref(db), paths) }
    catch { throw new Error('A törlés nem sikerült. Ellenőrizd a kapcsolatot és a jogosultságot, majd frissítsd az oldalt.') }
  },
  async signIn(identifier, password) { const result = await signInWithLogin(getServices().auth, identifier, password, hokLoginEmail); return mapUser(result.user)! },
  async signOut() { await firebaseSignOut(getServices().auth) },
  watchUser(listener) {
    const { auth, db } = getServices()
    let roleStops: (() => void)[] = []
    const authStop = onAuthStateChanged(auth, user => {
      roleStops.forEach(stop => stop()); roleStops = []
      if (!user) { listener(null); return }
      let isAdmin = false, isOrganizer = false, isGlobalOrganizer = false
      const publish = () => listener({ ...mapUser(user)!, isAdmin, isOrganizer, isGlobalOrganizer })
      roleStops.push(onValue(ref(db, `admins/${user.uid}`), snapshot => { isAdmin = snapshot.val() === true; publish() }))
      roleStops.push(onValue(ref(db, `organizers/${user.uid}`), snapshot => { isOrganizer = snapshot.val() === true; publish() }))
      roleStops.push(onValue(ref(db, `globalOrganizers/${user.uid}`), snapshot => { isGlobalOrganizer = snapshot.val() === true; publish() }))
    })
    return () => { authStop(); roleStops.forEach(stop => stop()) }
  },
  async setOrganizer(uid, enabled) { await set(ref(getServices().db, `organizers/${uid}`), enabled ? true : null) },
  async assignTournamentOrganizer(tournamentId, uid, enabled) {
    const { db } = getServices()
    const account = await get(ref(db, `organizers/${uid}`)), adminAccount = await get(ref(db, `admins/${uid}`)), globalAccount = await get(ref(db, `globalOrganizers/${uid}`))
    if (!(account.val() === true || adminAccount.val() === true || globalAccount.val() === true)) throw new Error('Előbb adj szervezői hozzáférést ennek a Firebase UID-nak.')
    const result = await runTransaction(refFor(tournamentId), current => {
      if (!current) return
      const t = TournamentSchema.parse(current), owners = { ...t.ownerUids }
      if (enabled) owners[uid] = true
      else {
        if (!owners[uid]) return
        if (Object.keys(owners).length <= 1) return
        delete owners[uid]
      }
      return TournamentSchema.parse({ ...t, ownerUids: owners, version: t.version + 1, updatedAt: Date.now() })
    })
    if (!result.committed) throw new Error('A társszervező módosítása nem sikerült.')
    await set(ref(db, `organizerTournaments/${uid}/${tournamentId}`), enabled ? true : null)
    const saved = TournamentSchema.parse(result.snapshot.val())
    await update(ref(db), { ...(saved.visibility === 'public' ? { [`publicTournaments/${tournamentId}`]: publicProjection(saved) } : {}) })
  }
}
