import { ref, runTransaction, update, type Database } from '@firebase/database'
import { TournamentSchema, type Tournament } from '../domain/tournament'

/** Create the primary record, then publish its secondary index/projection exactly like the app adapter. */
export async function createTournamentRecord(db: Database, item: Tournament, uid: string): Promise<void> {
  const owned = TournamentSchema.parse({ ...item, ownerUids: { [uid]: true } })
  const result = await runTransaction(ref(db, `tournaments/${item.id}`), current => current === null ? owned : undefined)
  if (!result.committed) throw new Error('A bajnokság létrehozása nem sikerült; az azonosító már foglalt.')
  try {
    const updates: Record<string, unknown> = { [`organizerTournaments/${uid}/${item.id}`]: true }
    if (owned.visibility === 'public') updates[`publicTournaments/${item.id}`] = TournamentSchema.parse({ ...owned, ownerUids: { public: false } })
    await update(ref(db), updates)
  } catch (error) {
    await runTransaction(ref(db, `tournaments/${item.id}`), () => null)
    throw error
  }
}

/** Apply an application mutation through RTDB's optimistic transaction and preserve validation errors. */
export async function transactTournament(
  db: Database,
  id: string,
  mutate: (current: Tournament) => Tournament
): Promise<Tournament> {
  let mutationError: unknown
  const result = await runTransaction(ref(db, `tournaments/${id}`), current => {
    // A transaction can start with an empty local cache before the server value arrives.
    // Returning null asks RTDB to reconcile against the server; it never creates a record.
    if (current === null) return null
    try {
      return TournamentSchema.parse(mutate(TournamentSchema.parse(current)))
    } catch (error) {
      mutationError = error
      return
    }
  })

  if (!result.committed || !result.snapshot.exists()) {
    if (mutationError) throw mutationError
    throw new Error('Az adat nem menthető. Lehet, hogy egy másik szervező már módosította, vagy nincs jogosultságod.')
  }
  return TournamentSchema.parse(result.snapshot.val())
}

/** Save the public mirror after the protected tournament transaction, matching the production adapter flow. */
export async function persistTournamentMutation(
  db: Database,
  id: string,
  mutate: (current: Tournament) => Tournament
): Promise<Tournament> {
  const saved = await transactTournament(db, id, mutate)
  const publicProjection = saved.visibility === 'public' && !saved.closed
    ? TournamentSchema.parse({ ...saved, ownerUids: { public: false } })
    : null
  await update(ref(db), { [`publicTournaments/${id}`]: publicProjection })
  return saved
}
