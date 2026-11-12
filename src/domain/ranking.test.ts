import { describe, expect, it } from 'vitest'
import { addTeam, correctMatchResult, correctThirdPlaceResult, createTournament, drawLuckyLoser, generateRound, getTournamentPlaces, recordThirdPlaceWinner, recordWinner, rollbackToRound, setRankingMode, startTournament, TournamentSchema, type Tournament } from './tournament'

function withTeams(count: number, rankingMode: 'top1' | 'top3' = 'top3'): Tournament {
  let tournament = createTournament({ name: 'TOP próba', scoring: 'winner', visibility: 'private', ownerUid: 'organizer', rankingMode })
  for (let index = 1; index <= count; index++) tournament = addTeam(tournament, { name: `Csapat ${index}` })
  return tournament
}

function finishCurrentRound(tournament: Tournament): Tournament {
  const round = tournament.rounds.at(-1)!
  for (const match of round.matches.filter(item => item.status === 'pending')) tournament = recordWinner(tournament, round.id, match.id, match.teamAId!, null, null)
  return tournament
}

function readyFourTeamFinal() {
  let tournament = startTournament(withTeams(4))
  const semifinalId = tournament.rounds[0]!.id
  tournament = finishCurrentRound(tournament)
  tournament = generateRound(tournament)
  return { tournament, semifinalId }
}

describe('TOP 1 and TOP 3 rankings', () => {
  it('defaults new and legacy tournaments to TOP 1', () => {
    const fresh = createTournament({ name: 'TOP 1', scoring: 'winner', visibility: 'private', ownerUid: 'organizer' })
    expect(fresh.rankingMode).toBe('top1')
    const { rankingMode: _mode, thirdPlaceMatch: _bronze, ...legacy } = fresh
    expect(TournamentSchema.parse(legacy)).toMatchObject({ rankingMode: 'top1', thirdPlaceMatch: null })
  })

  it('plays TOP 1 final without creating a bronze match', () => {
    let tournament = startTournament(withTeams(4, 'top1'))
    tournament = finishCurrentRound(tournament)
    tournament = generateRound(tournament)
    expect(tournament.thirdPlaceMatch).toBeNull()
    tournament = finishCurrentRound(tournament)
    expect(tournament.status).toBe('completed')
    expect(tournament.championId).toBe(getTournamentPlaces(tournament).first)
    expect(getTournamentPlaces(tournament).second).toBeTruthy()
  })

  it('switches an existing completed TOP 1 tournament to TOP 3 without discarding its results', () => {
    let tournament = startTournament(withTeams(4, 'top1'))
    tournament = finishCurrentRound(tournament)
    tournament = generateRound(tournament)
    tournament = finishCurrentRound(tournament)
    const champion = tournament.championId
    expect(tournament.status).toBe('completed')
    expect(tournament.thirdPlaceMatch).toBeNull()
    tournament = setRankingMode(tournament, 'top3')
    expect(tournament.status).toBe('active')
    expect(tournament.championId).toBeNull()
    expect(tournament.rounds.at(-1)!.matches[0]!.winnerId).toBe(champion)
    expect(tournament.thirdPlaceMatch?.status).toBe('pending')
    tournament = recordThirdPlaceWinner(tournament, tournament.thirdPlaceMatch!.teamAId!, null, null)
    expect(tournament.status).toBe('completed')
    expect(tournament.championId).toBe(champion)
  })

  it('creates a real bronze match only from two semifinal losers and finishes the podium', () => {
    let { tournament } = readyFourTeamFinal()
    const bronze = tournament.thirdPlaceMatch!
    const semifinals = tournament.rounds[0]!.matches
    const semifinalLosers = semifinals.map(match => match.winnerId === match.teamAId ? match.teamBId : match.teamAId)
    expect([bronze.teamAId, bronze.teamBId]).toEqual(semifinalLosers)
    const finalRound = tournament.rounds.at(-1)!
    tournament = recordWinner(tournament, finalRound.id, finalRound.matches[0]!.id, finalRound.matches[0]!.teamAId!, null, null)
    expect(tournament.status).toBe('active')
    expect(tournament.championId).toBeNull()
    tournament = recordThirdPlaceWinner(tournament, bronze.teamAId!, null, null)
    expect(tournament.status).toBe('completed')
    expect(getTournamentPlaces(tournament)).toEqual({
      first: tournament.rounds.at(-1)!.matches[0]!.winnerId,
      second: tournament.rounds.at(-1)!.matches[0]!.winnerId === tournament.rounds.at(-1)!.matches[0]!.teamAId ? tournament.rounds.at(-1)!.matches[0]!.teamBId : tournament.rounds.at(-1)!.matches[0]!.teamAId,
      third: bronze.teamAId,
      thirdPlaceUndetermined: false
    })
  })

  it('edits semifinal results by invalidating the final and stale bronze match', () => {
    let { tournament, semifinalId } = readyFourTeamFinal()
    const semifinal = tournament.rounds[0]!.matches[0]!
    const changedWinner = semifinal.winnerId === semifinal.teamAId ? semifinal.teamBId! : semifinal.teamAId!
    tournament = correctMatchResult(tournament, semifinalId, semifinal.id, changedWinner, null, null)
    expect(tournament.rounds).toHaveLength(1)
    expect(tournament.thirdPlaceMatch).toBeNull()
    expect(tournament.championId).toBeNull()
    expect(tournament.status).toBe('active')
  })

  it('updates first and second place when the final winner changes', () => {
    let { tournament } = readyFourTeamFinal()
    const finalRound = tournament.rounds.at(-1)!, final = finalRound.matches[0]!
    tournament = recordWinner(tournament, finalRound.id, final.id, final.teamAId!, null, null)
    tournament = recordThirdPlaceWinner(tournament, tournament.thirdPlaceMatch!.teamAId!, null, null)
    const oldPlaces = getTournamentPlaces(tournament)
    tournament = correctMatchResult(tournament, finalRound.id, final.id, final.teamBId!, null, null)
    expect(tournament.status).toBe('completed')
    expect(getTournamentPlaces(tournament).first).toBe(oldPlaces.second)
    expect(getTournamentPlaces(tournament).second).toBe(oldPlaces.first)
    expect(getTournamentPlaces(tournament).third).toBe(oldPlaces.third)
  })

  it('allows correcting the bronze winner without affecting the championship final', () => {
    let { tournament } = readyFourTeamFinal()
    const final = tournament.rounds.at(-1)!.matches[0]!
    tournament = recordWinner(tournament, tournament.rounds.at(-1)!.id, final.id, final.teamAId!, null, null)
    const bronze = tournament.thirdPlaceMatch!
    tournament = recordThirdPlaceWinner(tournament, bronze.teamAId!, null, null)
    tournament = correctThirdPlaceResult(tournament, bronze.teamBId!, null, null)
    expect(tournament.status).toBe('completed')
    expect(getTournamentPlaces(tournament).first).toBe(final.teamAId)
    expect(getTournamentPlaces(tournament).third).toBe(bronze.teamBId)
    expect(tournament.rounds.at(-1)!.matches[0]!.winnerId).toBe(final.teamAId)
  })

  it('preserves a pending bronze record when switching TOP 1 and TOP 3 on a completed final', () => {
    let { tournament } = readyFourTeamFinal()
    const final = tournament.rounds.at(-1)!.matches[0]!
    tournament = recordWinner(tournament, tournament.rounds.at(-1)!.id, final.id, final.teamAId!, null, null)
    const savedBronze = tournament.thirdPlaceMatch
    expect(tournament.status).toBe('active')
    tournament = setRankingMode(tournament, 'top1')
    expect(tournament.status).toBe('completed')
    expect(tournament.championId).toBe(final.teamAId)
    expect(tournament.thirdPlaceMatch).toEqual(savedBronze)
    tournament = setRankingMode(tournament, 'top3')
    expect(tournament.status).toBe('active')
    expect(tournament.championId).toBeNull()
    expect(tournament.thirdPlaceMatch).toEqual(savedBronze)
  })

  it('keeps a completed bronze record on final rollback and keeps bronze history when switching to TOP 1', () => {
    let { tournament } = readyFourTeamFinal()
    const finalRound = tournament.rounds.at(-1)!, final = finalRound.matches[0]!
    tournament = recordWinner(tournament, finalRound.id, final.id, final.teamAId!, null, null)
    tournament = recordThirdPlaceWinner(tournament, tournament.thirdPlaceMatch!.teamAId!, null, null)
    const bronze = tournament.thirdPlaceMatch
    tournament = rollbackToRound(tournament, finalRound.id)
    expect(tournament.thirdPlaceMatch).toEqual(bronze)
    expect(getTournamentPlaces(tournament).first).toBeNull()
    tournament = setRankingMode(tournament, 'top1')
    expect(tournament.thirdPlaceMatch).toEqual(bronze)
    expect(tournament.rankingMode).toBe('top1')
  })

  it('requires three entrants and explicitly leaves third place undetermined without two genuine semis', () => {
    const two = withTeams(2)
    expect(() => startTournament(two)).toThrow('legalább 3 csapat')
    expect(() => setRankingMode(createTournament({ name: 'TOP 1', scoring: 'winner', visibility: 'private', ownerUid: 'organizer' }), 'top3')).toThrow('legalább 3 nevezett csapat')
    let tournament = startTournament(withTeams(3))
    tournament = finishCurrentRound(tournament)
    tournament = generateRound(tournament)
    expect(tournament.thirdPlaceMatch).toBeNull()
    tournament = finishCurrentRound(tournament)
    expect(tournament.status).toBe('completed')
    expect(getTournamentPlaces(tournament).thirdPlaceUndetermined).toBe(true)
    expect(getTournamentPlaces(tournament).third).toBeNull()
  })

  it('supports Lucky Loser rounds and only recognizes the actual two final feeders as semifinalists', () => {
    let tournament = startTournament(withTeams(5))
    tournament = finishCurrentRound(tournament)
    const round = tournament.rounds.at(-1)!
    expect(round.status).toBe('lucky-loser-pending')
    tournament = drawLuckyLoser(tournament, round.id).tournament
    tournament = generateRound(tournament)
    expect(tournament.thirdPlaceMatch).toBeNull()
    tournament = finishCurrentRound(tournament)
    tournament = generateRound(tournament)
    expect(tournament.thirdPlaceMatch).toBeTruthy()
    const semifinalWinners = new Set(tournament.rounds.at(-2)!.matches.map(match => match.winnerId))
    expect(new Set([tournament.rounds.at(-1)!.matches[0]!.teamAId, tournament.rounds.at(-1)!.matches[0]!.teamBId])).toEqual(semifinalWinners)
  })
})
