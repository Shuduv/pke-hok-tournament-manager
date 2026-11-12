import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import 'firebase/compat/database'
import { get, ref, runTransaction, set, update } from 'firebase/database'
import { readFile } from 'node:fs/promises'
import { addTeam, createTournament, editTeam, generateRound, recordWinner, startTournament, TournamentSchema } from '../src/domain/tournament'
import { createTournamentRecord, persistTournamentMutation } from '../src/services/firebaseTransactions'

const projectId = 'demo-pke-hok'
let environment: RulesTestEnvironment

function tournament(id: string, ownerUid: string, visibility: 'private' | 'public' = 'private') {
  return {
    schemaVersion: 1, id, name: `Test ${id}`, description: '', location: '', date: '', scoring: 'winner', visibility,
    status: 'registration', createdAt: 1, updatedAt: 1, version: 0, ownerUids: { [ownerUid]: true },
    teams: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Fixture team', players: [], registeredAt: 1, byeCount: 0, luckyLoser: false }],
    rounds: [{ id: '22222222-2222-4222-8222-222222222222', number: 1, status: 'active', matches: [], byeEligible: [], luckyLoserEligible: [], luckyLoserId: null, luckyLoserDrawnAt: null }],
    championId: null, closed: false
  }
}

beforeAll(async () => {
  const rules = await readFile('firebase/database.rules.json', 'utf8')
  environment = await initializeTestEnvironment({ projectId, database: { rules } })
})

beforeEach(async () => {
  await environment.clearDatabase()
  await environment.withSecurityRulesDisabled(async context => {
    await set(ref(context.database()), {
      admins: { admin: true },
      organizers: { organizer: true, other: true },
      tournaments: { owned: tournament('owned', 'organizer'), unrelated: tournament('unrelated', 'organizer') },
      organizerTournaments: { organizer: { owned: true, unrelated: true } },
      publicTournaments: { 'public-event': { ...tournament('public-event', 'organizer', 'public'), ownerUids: { public: false } } }
    })
  })
})

afterAll(async () => { if (environment) await environment.cleanup() })

describe('Realtime Database authorization rules', () => {
  it('creates a tournament as an admin using the application schema and denies an unauthorized creator', async () => {
    const admin = environment.authenticatedContext('admin').database()
    const tournament = createTournament({ name: 'Admin creation', scoring: 'winner', visibility: 'public', ownerUid: 'admin' })
    await assertSucceeds(createTournamentRecord(admin, tournament, 'admin'))
    const stored = (await get(ref(admin, `tournaments/${tournament.id}`))).val()
    expect(stored).not.toHaveProperty('teams')
    expect(stored).not.toHaveProperty('rounds')
    expect(TournamentSchema.parse(stored).teams).toEqual([])
    expect(TournamentSchema.parse(stored).rounds).toEqual([])
    expect((await get(ref(admin, `organizerTournaments/admin/${tournament.id}`))).val()).toBe(true)
    expect((await get(ref(admin, `publicTournaments/${tournament.id}`))).val()).toMatchObject({ visibility: 'public', ownerUids: { public: false } })

    const viewer = environment.authenticatedContext('viewer').database()
    const unauthorizedTournament = createTournament({ name: 'Unauthorized', scoring: 'winner', visibility: 'private', ownerUid: 'viewer' })
    await assertFails(createTournamentRecord(viewer, unauthorizedTournament, 'viewer'))
  })

  it('persists first and later teams, restores omitted nested arrays, and advances tournament results', async () => {
    const organizer = environment.authenticatedContext('organizer').database()
    const tournament = createTournament({ name: 'Lifecycle test', scoring: 'winner', visibility: 'private', ownerUid: 'organizer' })
    await assertSucceeds(createTournamentRecord(organizer, tournament, 'organizer'))
    await assertSucceeds(get(ref(organizer, `tournaments/${tournament.id}`)))

    let saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => addTeam(current, { name: 'First team' })))
    expect(saved.teams).toHaveLength(1)
    const firstStored = (await get(ref(organizer, `tournaments/${tournament.id}`))).val()
    const firstRawTeam = Object.values(firstStored.teams)[0] as Record<string, unknown>
    expect(firstRawTeam).not.toHaveProperty('players')
    expect(TournamentSchema.parse(firstStored).teams[0]?.players).toEqual([])

    for (const input of [
      { name: 'Second team', player1: 'Player one' },
      { name: 'Third team', player1: 'Player two', player2: 'Player three' },
      { name: 'Fourth team' }
    ]) {
      saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => addTeam(current, input)))
    }
    saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => editTeam(current, saved.teams[1]!.id, { name: 'Edited second', player1: 'Updated player' })))
    saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => startTournament(current)))
    expect(saved.rounds).toHaveLength(1)
    expect(saved.rounds[0]!.matches.length).toBeGreaterThan(0)

    const firstRound = saved.rounds[0]!
    for (const match of firstRound.matches.filter(match => match.status === 'pending')) {
      saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => recordWinner(current, firstRound.id, match.id, match.teamAId!, null, null)))
    }
    expect(saved.rounds.at(-1)?.status).toBe('ready')
    saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => generateRound(current)))
    expect(saved.rounds).toHaveLength(2)
    const final = saved.rounds.at(-1)!.matches.find(match => match.status === 'pending')!
    saved = await assertSucceeds(persistTournamentMutation(organizer, tournament.id, current => recordWinner(current, saved.rounds.at(-1)!.id, final.id, final.teamAId!, null, null)))

    const refreshed = TournamentSchema.parse((await get(ref(organizer, `tournaments/${tournament.id}`))).val())
    expect(refreshed.status).toBe('completed')
    expect(refreshed.teams).toHaveLength(4)
    expect(refreshed.teams.map(team => team.players)).toEqual([[], ['Updated player'], ['Player two', 'Player three'], []])
    expect(refreshed.rounds).toHaveLength(2)
    expect(refreshed.championId).toBeTruthy()
  })

  it('serializes concurrent organizer updates without losing either team', async () => {
    const tournament = createTournament({ name: 'Concurrent test', scoring: 'winner', visibility: 'private', ownerUid: 'organizer' })
    const seeded = TournamentSchema.parse({ ...tournament, ownerUids: { organizer: true, other: true } })
    await environment.withSecurityRulesDisabled(async context => {
      await set(ref(context.database(), `tournaments/${seeded.id}`), seeded)
    })
    const organizer = environment.authenticatedContext('organizer').database()
    const other = environment.authenticatedContext('other').database()
    await Promise.all([
      assertSucceeds(persistTournamentMutation(organizer, seeded.id, current => addTeam(current, { name: 'Organizer entry' }))),
      assertSucceeds(persistTournamentMutation(other, seeded.id, current => addTeam(current, { name: 'Other entry', player1: 'Guest' })))
    ])
    const final = TournamentSchema.parse((await get(ref(organizer, `tournaments/${seeded.id}`))).val())
    expect(final.version).toBe(2)
    expect(final.teams.map(team => team.name).sort()).toEqual(['Organizer entry', 'Other entry'])
  })

  it('allows public projections but denies anonymous and unassigned reads of private tournaments', async () => {
    const anonymous = environment.unauthenticatedContext().database()
    const viewer = environment.authenticatedContext('viewer').database()
    await assertSucceeds(get(ref(anonymous, 'publicTournaments/public-event')))
    await assertFails(get(ref(anonymous, 'tournaments/owned')))
    await assertFails(get(ref(viewer, 'tournaments/owned')))
  })

  it('denies unassigned writes and permits an owner organizer to update their tournament', async () => {
    const viewer = environment.authenticatedContext('viewer').database()
    const organizer = environment.authenticatedContext('organizer').database()
    await assertFails(set(ref(viewer, 'tournaments/owned'), tournament('owned', 'viewer')))
    await assertFails(set(ref(viewer, 'tournaments/new-event'), tournament('new-event', 'viewer')))
    const otherOrganizer = environment.authenticatedContext('other').database()
    await assertFails(get(ref(otherOrganizer, 'tournaments/owned')))
    await assertFails(set(ref(otherOrganizer, 'tournaments/owned'), tournament('owned', 'other')))

    const snapshot = await assertSucceeds(get(ref(organizer, 'tournaments/owned')))
    await assertSucceeds(set(ref(organizer, 'tournaments/owned'), { ...snapshot.val(), name: 'Updated by owner' }))
    await assertSucceeds(runTransaction(ref(organizer, 'tournaments/owned'), current => current ? { ...current, version: current.version + 1 } : undefined))
    await assertSucceeds(runTransaction(ref(organizer, 'tournaments/owned'), current => current ? addTeam(TournamentSchema.parse(current), { name: 'Transaction team' }) : undefined))
    await assertFails(set(ref(organizer, 'tournaments/owned'), {
      ...snapshot.val(), ownerUids: { organizer: true, other: true }
    }))
  })

  it('allows admins to list private tournaments', async () => {
    const admin = environment.authenticatedContext('admin').database()
    const snapshot = await assertSucceeds(get(ref(admin, 'tournaments')))
    expect(snapshot.child('owned').exists()).toBe(true)
    expect(snapshot.child('unrelated').exists()).toBe(true)
  })

  it('allows authorized deletion with a tombstone and blocks stale recreation', async () => {
    const organizer = environment.authenticatedContext('organizer').database()
    await assertSucceeds(update(ref(organizer), {
      'tournaments/owned': null,
      'publicTournaments/owned': null,
      'organizerTournaments/organizer/owned': null,
      'deletedTournaments/owned': { deletedBy: 'organizer', deletedAt: 10 }
    }))
    await assertFails(set(ref(organizer, 'tournaments/owned'), tournament('owned', 'organizer')))
    const admin = environment.authenticatedContext('admin').database()
    expect((await get(ref(admin, 'tournaments/unrelated'))).exists()).toBe(true)
  })
})
