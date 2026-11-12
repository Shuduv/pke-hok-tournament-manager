import { describe, expect, it } from 'vitest'
import { addTeam, createTournament, editTeam, setMaxTeamSize, startTournament, TournamentSchema, type Tournament } from './tournament'

const create = (maxTeamSize = 2) => createTournament({ name: 'Csapatméret próba', scoring: 'winner', visibility: 'private', ownerUid: 'organizer', maxTeamSize })

describe('configurable team sizes and optional members', () => {
  it.each([1, 2, 3, 4, 9])('creates a tournament with a maximum of %i players', size => {
    expect(create(size).maxTeamSize).toBe(size)
  })

  it('allows an empty roster or fewer players than the configured maximum and trims names', () => {
    let tournament = create(4)
    tournament = addTeam(tournament, { name: 'Üres csapat', players: [' ', ''] })
    tournament = addTeam(tournament, { name: 'MRU', players: [' Patrick ', 'Bacsi', 'Kevin'] })
    expect(tournament.teams[0]?.players).toEqual([])
    expect(tournament.teams[1]?.players).toEqual(['Patrick', 'Bacsi', 'Kevin'])
  })

  it('rejects too many members and invalid maximums without changing the tournament', () => {
    const tournament = create(3)
    expect(() => addTeam(tournament, { name: 'Túl nagy', players: ['A', 'B', 'C', 'D'] })).toThrow('Legfeljebb 3 játékos')
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => setMaxTeamSize(tournament, invalid)).toThrow('pozitív egész')
    }
  })

  it('edits and removes member names at any tournament stage', () => {
    const registered = addTeam(create(4), { name: 'MRU', players: ['Patrick', 'Bacsi', 'Kevin'] })
    const active: Tournament = { ...registered, status: 'active' }
    const edited = editTeam(active, registered.teams[0]!.id, { name: 'MRU', players: [' Új név ', '', 'Kevin'] })
    expect(edited.teams[0]?.players).toEqual(['Új név', 'Kevin'])
    const removed = editTeam(edited, registered.teams[0]!.id, { name: 'MRU', players: [] })
    expect(removed.teams[0]?.players).toEqual([])
  })

  it('allows changing the maximum only when all saved rosters fit and preserves existing members', () => {
    let tournament = create(5)
    tournament = addTeam(tournament, { name: 'MRU', players: ['A', 'B', 'C'] })
    expect(() => setMaxTeamSize(tournament, 2)).toThrow('nem csökkenthető 3 fő alá')
    const reduced = setMaxTeamSize(tournament, 3)
    expect(reduced.maxTeamSize).toBe(3)
    expect(reduced.teams[0]?.players).toEqual(['A', 'B', 'C'])
    expect(() => addTeam(reduced, { name: 'Túl sok', players: ['A', 'B', 'C', 'D'] })).toThrow('Legfeljebb 3 játékos')
  })

  it('defaults legacy tournaments and teams that omit the new fields', () => {
    const current = addTeam(create(), { name: 'Régi csapat', player1: 'Régi tag' })
    const { maxTeamSize: _ignored, ...legacy } = current
    const { players: _players, ...oldTeam } = current.teams[0]!
    const restored = TournamentSchema.parse({ ...legacy, teams: [oldTeam] })
    expect(restored.maxTeamSize).toBe(2)
    expect(restored.teams[0]?.players).toEqual([])
  })

  it('does not alter team size data when starting the tournament', () => {
    let tournament = create(4)
    tournament = addTeam(tournament, { name: 'Első', players: ['A', 'B', 'C'] })
    tournament = addTeam(tournament, { name: 'Második' })
    const started = startTournament(tournament)
    expect(started.maxTeamSize).toBe(4)
    expect(started.teams[0]?.players).toEqual(['A', 'B', 'C'])
  })
})
