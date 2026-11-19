import { describe, expect, it } from 'vitest'
import { addTeam, createTournament, TournamentSchema } from './tournament'
import { calculateStandings, correctLeagueFinalGame, correctRoundRobinResult, generateRoundRobinSchedule, getLeaguePlaces, recordLeagueBronzeResult, recordLeagueFinalGame, recordRoundRobinResult, reopenRoundRobin, setLeagueFinalFormat, setRoundRobinBronzeEnabled, setTieBreakOrder, startLeaguePlayoffs, startRoundRobinTournament } from './roundRobin'
import type { Tournament } from './tournament'

function prepared(count: number, scoring: 'winner' | 'score' = 'winner'): Tournament {
  let tournament = createTournament({ name: 'Round robin test', scoring, visibility: 'private', ownerUid: 'organizer', format: 'roundRobin' })
  for (let index = 1; index <= count; index++) tournament = addTeam(tournament, { name: `Team ${index}` })
  return startRoundRobinTournament(tournament)
}

function recordAll(tournament: Tournament): Tournament {
  let next = tournament
  for (const fixture of tournament.roundRobin!.matches) {
    if (fixture.status === 'completed') continue
    next = recordRoundRobinResult(next, fixture.id, { winnerId: fixture.teamAId, scoreA: null, scoreB: null })
  }
  return next
}

function playoffs(count = 4): Tournament {
  const completed = recordAll(prepared(count))
  const table = calculateStandings(completed)
  let next = completed
  for (const tie of table.unresolvedTies) next = setTieBreakOrder(next, tie, tie, 'organizer')
  return startLeaguePlayoffs(next)
}

describe('round-robin format', () => {
  it('generates every pairing exactly once and gives each of five teams four fixtures', () => {
    const tournament = prepared(5)
    const fixtures = tournament.roundRobin!.matches
    expect(fixtures).toHaveLength(10)
    const appearances = new Map(tournament.teams.map(team => [team.id, 0]))
    const pairs = new Set<string>()
    for (const fixture of fixtures) {
      appearances.set(fixture.teamAId, appearances.get(fixture.teamAId)! + 1)
      appearances.set(fixture.teamBId, appearances.get(fixture.teamBId)! + 1)
      const pair = [fixture.teamAId, fixture.teamBId].sort().join(':')
      expect(pairs.has(pair)).toBe(false)
      pairs.add(pair)
    }
    expect([...appearances.values()]).toEqual([4, 4, 4, 4, 4])
    expect(pairs).toHaveProperty('size', 10)
  })

  it('spreads teams across adjacent fixtures when a disjoint match remains', () => {
    const fixtures = generateRoundRobinSchedule(['A', 'B', 'C', 'D', 'E'])
    for (let index = 1; index < fixtures.length; index++) {
      const previous = new Set([fixtures[index - 1]!.teamAId, fixtures[index - 1]!.teamBId])
      const current = [fixtures[index]!.teamAId, fixtures[index]!.teamBId]
      expect(current.every(id => !previous.has(id))).toBe(true)
    }
  })

  it('recalculates standings on correction and archives dependent playoffs with explicit confirmation', () => {
    let tournament = recordAll(prepared(4))
    const original = tournament.roundRobin!.matches[0]!
    expect(() => correctRoundRobinResult(tournament, original.id, { winnerId: original.teamBId, scoreA: null, scoreB: null }, 'organizer')).not.toThrow()
    for (const tie of calculateStandings(tournament).unresolvedTies) tournament = setTieBreakOrder(tournament, tie, tie, 'organizer')
    tournament = startLeaguePlayoffs(tournament)
    expect(() => correctRoundRobinResult(tournament, original.id, { winnerId: original.teamBId, scoreA: null, scoreB: null }, 'organizer')).toThrow('Erősítsd meg')
    const corrected = correctRoundRobinResult(tournament, original.id, { winnerId: original.teamBId, scoreA: null, scoreB: null }, 'organizer', true)
    expect(corrected.roundRobin!.phase).toBe('roundRobin')
    expect(corrected.roundRobin!.playoffArchives).toHaveLength(1)
    expect(corrected.roundRobin!.playoffArchives[0]!.final?.teamAId).toBeTruthy()
    expect(calculateStandings(corrected).rows.reduce((sum, row) => sum + row.wins, 0)).toBe(6)
  })

  it('requires all matches and tie decisions before playoffs and records manual tie-break order', () => {
    let tournament = prepared(3)
    for (const fixture of tournament.roundRobin!.matches.slice(0, 2)) tournament = recordRoundRobinResult(tournament, fixture.id, { winnerId: fixture.teamAId, scoreA: null, scoreB: null })
    expect(() => startLeaguePlayoffs(tournament)).toThrow('összes alapszakasz-mérkőzést')
    tournament = recordAll(tournament)
    let tied = calculateStandings(tournament).unresolvedTies
    if (!tied.length) {
      // All teams play one another once; a cyclic result creates a true mini-table tie.
      tournament = prepared(3)
      const ids = tournament.teams.map(team => team.id)
      for (const fixture of tournament.roundRobin!.matches) {
        const key = [fixture.teamAId, fixture.teamBId].sort().join(':')
        const winnerByPair = new Map([[ [ids[0]!, ids[1]!].sort().join(':'), ids[0]! ], [ [ids[1]!, ids[2]!].sort().join(':'), ids[1]! ], [ [ids[0]!, ids[2]!].sort().join(':'), ids[2]! ]])
        const winnerId = winnerByPair.get(key) === fixture.teamAId ? fixture.teamAId : fixture.teamBId
        tournament = recordRoundRobinResult(tournament, fixture.id, { winnerId, scoreA: null, scoreB: null })
      }
      tied = calculateStandings(tournament).unresolvedTies
    }
    expect(tied.length).toBeGreaterThan(0)
    expect(() => startLeaguePlayoffs(tournament)).toThrow('holtversenyt')
    tournament = setTieBreakOrder(tournament, tied[0]!, [...tied[0]!].reverse(), 'organizer-uid')
    expect(tournament.roundRobin!.tieBreakDecisions[0]!.decidedBy).toBe('organizer-uid')
    expect(calculateStandings(tournament).unresolvedTies).toHaveLength(0)
  })

  it('supports BO1, BO3 2–0 and 2–1, and BO5 finals without requiring extra games', () => {
    let one = playoffs(2)
    one = recordLeagueFinalGame(one, { winnerId: one.roundRobin!.final!.teamAId, scoreA: null, scoreB: null })
    expect(one.roundRobin!.final!.games).toHaveLength(1)
    expect(one.status).toBe('completed')

    let twoZero = playoffs(2)
    twoZero = setLeagueFinalFormat(twoZero, 3, 'organizer')
    const a = twoZero.roundRobin!.final!.teamAId
    twoZero = recordLeagueFinalGame(twoZero, { winnerId: a, scoreA: null, scoreB: null })
    twoZero = recordLeagueFinalGame(twoZero, { winnerId: a, scoreA: null, scoreB: null })
    expect(twoZero.roundRobin!.final!.games).toHaveLength(2)
    expect(twoZero.roundRobin!.final!.status).toBe('completed')

    let twoOne = playoffs(2)
    twoOne = setLeagueFinalFormat(twoOne, 3, 'organizer')
    const finalistA = twoOne.roundRobin!.final!.teamAId, finalistB = twoOne.roundRobin!.final!.teamBId
    twoOne = recordLeagueFinalGame(twoOne, { winnerId: finalistA, scoreA: null, scoreB: null })
    twoOne = recordLeagueFinalGame(twoOne, { winnerId: finalistB, scoreA: null, scoreB: null })
    twoOne = recordLeagueFinalGame(twoOne, { winnerId: finalistA, scoreA: null, scoreB: null })
    expect(twoOne.roundRobin!.final!.games).toHaveLength(3)
    expect(twoOne.roundRobin!.final!.winnerId).toBe(finalistA)

    let five = playoffs(2)
    five = setLeagueFinalFormat(five, 5, 'organizer')
    const winner = five.roundRobin!.final!.teamAId
    for (let i = 0; i < 3; i++) five = recordLeagueFinalGame(five, { winnerId: winner, scoreA: null, scoreB: null })
    expect(five.roundRobin!.final!.games).toHaveLength(3)
    expect(five.status).toBe('completed')
  })

  it('permits confirmed corrections after completion and retains the prior final history', () => {
    let tournament = playoffs(2)
    tournament = setLeagueFinalFormat(tournament, 3, 'organizer')
    const final = tournament.roundRobin!.final!
    tournament = recordLeagueFinalGame(tournament, { winnerId: final.teamAId, scoreA: null, scoreB: null })
    tournament = recordLeagueFinalGame(tournament, { winnerId: final.teamAId, scoreA: null, scoreB: null })
    expect(tournament.status).toBe('completed')
    expect(() => correctLeagueFinalGame(tournament, 0, { winnerId: final.teamBId, scoreA: null, scoreB: null }, 'organizer')).toThrow('Erősítsd meg')
    const corrected = correctLeagueFinalGame(tournament, 0, { winnerId: final.teamBId, scoreA: null, scoreB: null }, 'organizer', true)
    expect(corrected.status).toBe('active')
    expect(corrected.championId).toBeNull()
    expect(corrected.roundRobin!.final!.games).toHaveLength(1)
    expect(corrected.roundRobin!.finalHistory).toHaveLength(1)
  })

  it('allows bronze to be toggled before kickoff and assigns the final podium', () => {
    let setup = createTournament({ name: 'Bronze toggle', scoring: 'winner', visibility: 'private', ownerUid: 'organizer', format: 'roundRobin' })
    setup = setRoundRobinBronzeEnabled(setup, false)
    expect(setup.roundRobin!.bronzeEnabled).toBe(false)
    let tournament = playoffs(4)
    expect(tournament.roundRobin!.bronzeMatch).toBeTruthy()
    tournament = recordLeagueFinalGame(tournament, { winnerId: tournament.roundRobin!.final!.teamAId, scoreA: null, scoreB: null })
    const bronze = tournament.roundRobin!.bronzeMatch!
    tournament = recordLeagueBronzeResult(tournament, { winnerId: bronze.teamAId, scoreA: null, scoreB: null })
    expect(tournament.status).toBe('completed')
    expect(getLeaguePlaces(tournament).first).toBe(tournament.championId)
    expect(getLeaguePlaces(tournament).third).toBe(bronze.teamAId)
  })

  it('runs a complete five-team round-robin through table, bronze and a BO3 final', () => {
    let tournament = recordAll(prepared(5))
    expect(tournament.roundRobin!.matches).toHaveLength(10)
    for (const group of calculateStandings(tournament).unresolvedTies) tournament = setTieBreakOrder(tournament, group, group, 'organizer')
    const tableBeforePlayoffs = calculateStandings(tournament)
    expect(tableBeforePlayoffs.rows).toHaveLength(5)
    expect(tableBeforePlayoffs.unresolvedTies).toHaveLength(0)
    tournament = startLeaguePlayoffs(tournament)
    expect(tournament.roundRobin!.bronzeMatch).not.toBeNull()
    tournament = setLeagueFinalFormat(tournament, 3, 'organizer')
    const final = tournament.roundRobin!.final!
    const bronze = tournament.roundRobin!.bronzeMatch!
    tournament = recordLeagueFinalGame(tournament, { winnerId: final.teamAId, scoreA: null, scoreB: null })
    tournament = recordLeagueFinalGame(tournament, { winnerId: final.teamBId, scoreA: null, scoreB: null })
    tournament = recordLeagueFinalGame(tournament, { winnerId: final.teamAId, scoreA: null, scoreB: null })
    tournament = recordLeagueBronzeResult(tournament, { winnerId: bronze.teamAId, scoreA: null, scoreB: null })
    expect(tournament.status).toBe('completed')
    expect(tournament.roundRobin!.final!.games).toHaveLength(3)
    expect(getLeaguePlaces(tournament)).toEqual({ first: final.teamAId, second: final.teamBId, third: bronze.teamAId, fourth: bronze.teamBId })
  })

  it('requires confirmation to reopen playoffs and preserves them in the archive', () => {
    let tournament = playoffs(2)
    tournament = recordLeagueFinalGame(tournament, { winnerId: tournament.roundRobin!.final!.teamAId, scoreA: null, scoreB: null })
    expect(() => reopenRoundRobin(tournament, 'organizer')).toThrow('Erősítsd meg')
    const reopened = reopenRoundRobin(tournament, 'organizer', true)
    expect(reopened.roundRobin!.phase).toBe('roundRobin')
    expect(reopened.roundRobin!.playoffArchives).toHaveLength(1)
    expect(reopened.status).toBe('active')
  })

  it('keeps legacy knockout records and Firebase-shaped empty arrays compatible', () => {
    const legacy = createTournament({ name: 'Legacy knockout', scoring: 'winner', visibility: 'public', ownerUid: 'old-owner' })
    const { format: _format, roundRobin: _roundRobin, ...oldRecord } = legacy
    const restored = TournamentSchema.parse(oldRecord)
    expect(restored.format).toBe('knockout')
    expect(restored.roundRobin).toBeNull()
    const raw = prepared(2)
    const { rounds: _rounds, teams: _teams, ...firebaseRecord } = raw
    const firebaseShaped = TournamentSchema.parse({ ...firebaseRecord, teams: raw.teams.map(({ players: _players, ...team }) => team) })
    expect(firebaseShaped.teams.map(team => team.players)).toEqual([[], []])
  })
})
