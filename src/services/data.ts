import type { Tournament } from '../domain/tournament'

export type User = { uid: string; email: string | null; isAdmin: boolean; isOrganizer: boolean; isGlobalOrganizer: boolean; local: boolean }
export interface TournamentData {
  readonly local: boolean
  subscribe(uid: string | null, listener: (items: Tournament[]) => void, fail: (error: Error) => void): () => void
  create(item: Tournament, uid: string): Promise<void>
  transact(id: string, uid: string, mutate: (current: Tournament) => Tournament): Promise<Tournament>
  remove(id: string, uid: string): Promise<void>
  signIn?(email: string, password: string): Promise<User>
  signOut?(): Promise<void>
  watchUser?(listener: (user: User | null) => void): () => void
  setOrganizer?(uid: string, enabled: boolean): Promise<void>
  assignTournamentOrganizer?(tournamentId: string, uid: string, enabled: boolean): Promise<void>
}
