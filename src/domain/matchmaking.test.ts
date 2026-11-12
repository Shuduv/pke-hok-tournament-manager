import { describe, expect, it } from 'vitest'
import { optimizePairings } from './matchmaking'
import { mapBracket, playedMatchCount } from './bracket'
import { addTeam, advancingIds, createTournament, drawLuckyLoser, generateRound, importArchive, recordWinner, startTournament, type Round, type Tournament } from './tournament'
import { generateUuid } from './uuid'

const completedRound = (pairs: [string, string][], winnerIds = pairs.map(([a]) => a), luckyLoserId: string | null = null): Round => ({
  id: generateUuid(), number: 1, status: 'finalized',
  matches: pairs.map(([teamAId, teamBId], index) => ({ id: generateUuid(), teamAId, teamBId, status: 'completed', winnerId: winnerIds[index]!, scoreA: null, scoreB: null, completedAt: 1, version: 1 })),
  byeEligible: [], luckyLoserEligible: luckyLoserId ? [luckyLoserId] : [], luckyLoserId, luckyLoserDrawnAt: luckyLoserId ? 2 : null
})

describe('history-aware matchmaking', () => {
  it('avoids an immediate Lucky Loser rematch against the team that eliminated them', () => {
    const last = completedRound([['A', 'B'], ['C', 'D']], ['A', 'C'], 'B')
    const pairs = optimizePairings(['A', 'B', 'C', 'E'], [last])
    expect(pairs.some(pair => pair.includes('A') && pair.includes('B'))).toBe(false)
    expect(pairs.flat().sort()).toEqual(['A', 'B', 'C', 'E'])
  })

  it('minimizes prior meetings once immediate rematches are avoided', () => {
    const history = [
      completedRound([['A', 'B'], ['C', 'D']], ['A', 'C']),
      completedRound([['A', 'B'], ['C', 'D']], ['A', 'C'])
    ]
    const pairs = optimizePairings(['A', 'B', 'C', 'D'], history)
    expect(pairs.some(pair => pair.includes('A') && pair.includes('B'))).toBe(false)
    expect(pairs.some(pair => pair.includes('C') && pair.includes('D'))).toBe(false)
    expect(pairs.reduce((sum, [a, b]) => sum + history.flatMap(round => round.matches).filter(match => [match.teamAId, match.teamBId].includes(a) && [match.teamAId, match.teamBId].includes(b)).length, 0)).toBe(0)
  })

  it('allows a rematch when it is the only possible complete pairing', () => {
    const history = [completedRound([['A', 'B']])]
    expect(optimizePairings(['A', 'B'], history)).toEqual([['A', 'B']])
  })

  it('returns a complete, valid pairing efficiently for 64 teams', () => {
    const ids = Array.from({ length: 64 }, (_, index) => `Team ${index}`)
    const pairs = optimizePairings(ids, [])
    expect(pairs).toHaveLength(32)
    expect(pairs.flat().sort()).toEqual([...ids].sort())
    expect(pairs.every(([a, b]) => a !== b)).toBe(true)
  })

  it('avoids every feasible immediate rematch in a large draw', () => {
    const ids = Array.from({ length: 64 }, (_, index) => `Team ${index}`)
    const previous = completedRound(Array.from({ length: 32 }, (_, index) => [ids[index * 2]!, ids[index * 2 + 1]!] as [string, string]))
    const pairs = optimizePairings(ids, [previous])
    expect(pairs.some(([a, b]) => previous.matches.some(match => match.teamAId === a && match.teamBId === b || match.teamAId === b && match.teamBId === a))).toBe(false)
  })
})

function simulateTournament(teamCount: number): Tournament {
  let t = createTournament({ name: `Szimuláció ${teamCount}`, scoring: 'winner', visibility: 'private', ownerUid: 'simulator' })
  for (let i = 0; i < teamCount; i++) t = addTeam(t, { name: `Csapat ${i + 1}` })
  const teamIds = t.teams.map(team => team.id)
  t = startTournament(t)
  let expected = teamIds
  let completedSlots = 0
  for (let step = 0; step < 64 && t.status !== 'completed'; step++) {
    const round = t.rounds.at(-1)!
    const appearances = round.matches.flatMap(match => [match.teamAId, match.teamBId].filter((id): id is string => Boolean(id)))
    expect(appearances.sort()).toEqual([...expected].sort())
    expect(new Set(appearances).size).toBe(expected.length)
    const byeMatches = round.matches.filter(match => match.status === 'bye')
    expect(byeMatches.length).toBeLessThanOrEqual(1)
    if (byeMatches.length) {
      expect(byeMatches[0]!.winnerId).toBeNull()
      const previousByeCounts = new Map(t.teams.map(team => [team.id, t.rounds.slice(0, -1).flatMap(item => item.matches).filter(match => match.status === 'bye' && match.teamAId === team.id).length]))
      const lowest = Math.min(...expected.map(id => previousByeCounts.get(id) ?? 0))
      expect(round.byeEligible.sort()).toEqual(expected.filter(id => (previousByeCounts.get(id) ?? 0) === lowest).sort())
      expect(round.byeEligible).toContain(byeMatches[0]!.teamAId)
      expect(byeMatches[0]!.teamBId).toBeNull()
    } else expect(expected.length % 2).toBe(0)
    for (const match of round.matches) if (match.status === 'pending') t = recordWinner(t, round.id, match.id, match.teamAId!, null, null)
    if (t.rounds.at(-1)!.status === 'lucky-loser-pending') {
      const current = t.rounds.at(-1)!
      const actualLosers = current.matches.filter(match => match.status === 'completed').map(match => match.winnerId === match.teamAId ? match.teamBId! : match.teamAId!)
      expect(current.luckyLoserEligible.every(id => actualLosers.includes(id) && !current.matches.some(match => match.winnerId === id))).toBe(true)
      t = drawLuckyLoser(t, current.id).tournament
    }
    completedSlots += t.rounds.at(-1)!.matches.filter(match => match.status === 'completed').length
    expect(playedMatchCount(t)).toBe(completedSlots)
    if (t.status === 'completed') break
    expected = advancingIds(t)
    if (expected.length < 2) throw new Error('A verseny bajnok nélkül megállt.')
    t = generateRound(t)
  }
  expect(t.status).toBe('completed')
  expect(t.championId).not.toBeNull()
  expect(t.rounds.length).toBeLessThan(64)
  expect(importArchive(withoutNullProperties(t)).championId).toBe(t.championId)
  const bracket = mapBracket(t)
  expect(bracket.championId).toBe(t.championId)
  return t
}

function withoutNullProperties(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNullProperties)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== null).map(([key, child]) => [key, withoutNullProperties(child)]))
  return value
}

describe('tournament engine simulation from 2 to 64 teams', () => {
  it('always progresses to one champion without dropping, duplicating, or double-bye teams', () => {
    for (let count = 2; count <= 64; count++) simulateTournament(count)
  }, 20000)
})
