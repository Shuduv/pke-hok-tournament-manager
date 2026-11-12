import { describe, expect, it } from 'vitest'
import { completedRoundCount, mapBracket, playedMatchCount } from './bracket'
import { addTeam, createTournament, drawLuckyLoser, generateRound, importArchive, recordWinner, startTournament, type Tournament } from './tournament'

function tournamentWithTeams(count: number, visibility: 'public' | 'private' = 'private'): Tournament {
  let tournament = createTournament({ name: `${count} csapatos próba`, scoring: 'winner', visibility, ownerUid: 'test-organizer' })
  for (let index = 1; index <= count; index++) tournament = addTeam(tournament, { name: `Csapat ${index}` })
  return tournament
}

function completeCurrentRound(tournament: Tournament): Tournament {
  const round = tournament.rounds.at(-1)!
  let result = tournament
  for (const match of round.matches) if (match.status === 'pending') result = recordWinner(result, round.id, match.id, match.teamAId!, null, null)
  return result
}

describe('bracket mapping and tournament counts', () => {
  it('maps a two-team final to the champion and counts the finished final once', () => {
    let tournament = startTournament(tournamentWithTeams(2))
    tournament = completeCurrentRound(tournament)
    const graph = mapBracket(tournament)
    expect(tournament.status).toBe('completed')
    expect(graph.championId).toBe(tournament.championId)
    expect(graph.edges.at(-1)?.kind).toBe('champion')
    expect(completedRoundCount(tournament)).toBe(1)
    expect(playedMatchCount(tournament)).toBe(1)
  })

  it('shows generated and completed round counts separately through a seven-team event', () => {
    let tournament = startTournament(tournamentWithTeams(7))
    expect(tournament.rounds[0]!.matches.filter(match => match.status === 'bye')).toHaveLength(1)
    tournament = completeCurrentRound(tournament)
    expect(completedRoundCount(tournament)).toBe(1)
    expect(playedMatchCount(tournament)).toBe(3)
    tournament = generateRound(tournament)
    expect(tournament.rounds).toHaveLength(2)
    expect(completedRoundCount(tournament)).toBe(1)
    expect(playedMatchCount(tournament)).toBe(3)
    tournament = completeCurrentRound(tournament)
    expect(completedRoundCount(tournament)).toBe(2)
    tournament = generateRound(tournament)
    tournament = completeCurrentRound(tournament)
    expect(tournament.status).toBe('completed')
    expect(tournament.championId).not.toBeNull()
    expect(completedRoundCount(tournament)).toBe(3)
    expect(mapBracket(tournament).edges.some(edge => edge.kind === 'champion')).toBe(true)
  })

  it('connects winners, a BYE, and the Lucky Loser to the actual next-round matches in a five-team draw', () => {
    let tournament = startTournament(tournamentWithTeams(5))
    const firstRound = tournament.rounds[0]!
    expect(firstRound.matches.filter(match => match.status === 'bye')).toHaveLength(1)
    tournament = completeCurrentRound(tournament)
    expect(tournament.rounds[0]!.status).toBe('lucky-loser-pending')
    const luckyResult = drawLuckyLoser(tournament, tournament.rounds[0]!.id)
    tournament = generateRound(luckyResult.tournament)

    const graph = mapBracket(tournament)
    const transitions = graph.edges.filter(edge => edge.toMatchId)
    expect(transitions).toHaveLength(4)
    expect(transitions.filter(edge => edge.kind === 'bye')).toHaveLength(1)
    expect(transitions.filter(edge => edge.kind === 'lucky-loser')).toHaveLength(1)
    expect(transitions.find(edge => edge.kind === 'lucky-loser')?.teamId).toBe(luckyResult.selectedId)
    for (const edge of transitions) {
      const target = tournament.rounds[1]!.matches.find(match => match.id === edge.toMatchId)!
      expect([target.teamAId, target.teamBId]).toContain(edge.teamId)
    }
    expect(new Set(transitions.map(edge => edge.teamId)).size).toBe(4)
    expect(tournament.rounds[1]!.matches).toHaveLength(2)
  })

  it('handles 16 teams without a BYE and validates legacy archives and new creation defaults', () => {
    const tournament = tournamentWithTeams(16)
    expect(tournament.scoring).toBe('winner')
    expect(tournament.visibility).toBe('private')
    expect(tournament.description).toBe('')
    expect(tournament.location).toBe('')
    expect(tournament.date).toBe('')
    const firstRound = startTournament(tournament)
    expect(firstRound.rounds[0]!.matches).toHaveLength(8)
    expect(firstRound.rounds[0]!.matches.every(match => match.status === 'pending')).toBe(true)
    expect(importArchive(tournament).description).toBe('')
    const legacy = { ...tournament, description: 'Régi leírás', location: 'Régi helyszín', date: '2024-06-01' }
    expect(importArchive(legacy).description).toBe('Régi leírás')
    const legacyWithoutOptionalFields = { ...tournament, description: undefined, location: undefined, date: undefined }
    expect(importArchive(legacyWithoutOptionalFields).description).toBe('')
  })

  it('does not generate a duplicate round while the current round is unresolved', () => {
    const tournament = startTournament(tournamentWithTeams(7))
    expect(() => generateRound(tournament)).toThrow('Az előző forduló még nincs lezárva.')
  })
})
