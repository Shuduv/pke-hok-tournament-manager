import { describe, expect, it } from 'vitest'
import { luckyWheelDuration, luckyWheelLabelLayout, luckyWheelReplayRotation, luckyWheelRotation, luckyWheelSegmentAtPointer } from './luckyWheel'
import { addTeam, correctMatchResult, createTournament, drawLuckyLoser, editTeam, generateRound, recordWinner, removeTeam, reopenTeamRegistration, rollbackAndRegenerateRound, rollbackToRound, startTournament, type Tournament } from './tournament'

function withTeams(count: number, scoring: 'winner' | 'score' = 'winner'): Tournament {
  let t = createTournament({ name: 'Próba bajnokság', scoring, visibility: 'private', ownerUid: 'organizer' })
  for (let i = 1; i <= count; i++) t = addTeam(t, { name: `Csapat ${i}`, player1: `Játékos ${i}` })
  return t
}
function finishRound(t: Tournament) {
  const r = t.rounds.at(-1)!
  for (const m of r.matches) if (m.status === 'pending') t = recordWinner(t, r.id, m.id, m.teamAId!, t.scoring === 'score' ? 2 : null, t.scoring === 'score' ? 1 : null)
  return t
}

describe('authoritative rollback and correction', () => {
  it('sizes wheel labels per name while preserving the saved pointer winner', () => {
    for (const count of [2, 3, 5, 8, 12, 20]) {
      for (let index = 0; index < count; index++) {
        const stop = luckyWheelRotation(count, index)
        expect(luckyWheelSegmentAtPointer(count, stop)).toBe(index)
        const selectedCenterAtStop = ((index + .5) * 360 / count + stop) % 360
        expect(selectedCenterAtStop).toBeCloseTo(90, 8)
      }
      const typical = luckyWheelLabelLayout(count, 'Egyetem')
      const long = luckyWheelLabelLayout(count, 'Nagyon hosszú nemzetközi egyetemi csapatnév próbája')
      expect(typical.fontSize).toBeGreaterThan(long.fontSize)
      expect(typical.text).toBe('Egyetem')
      expect(long.text.endsWith('…')).toBe(true)
      expect(long.fontSize).toBeGreaterThanOrEqual(7.5)
    }
  })

  it('reopens registration while keeping tournament/team IDs and clears dependent state', () => {
    let t = finishRound(startTournament(withTeams(5)))
    if (t.rounds[0]!.status === 'lucky-loser-pending') t = drawLuckyLoser(t, t.rounds[0]!.id).tournament
    const id = t.id, teamIds = t.teams.map(team => team.id)
    const reopened = reopenTeamRegistration(t, t.version)
    expect(reopened.id).toBe(id); expect(reopened.teams.map(team => team.id)).toEqual(teamIds)
    expect(reopened.rounds).toHaveLength(0); expect(reopened.championId).toBeNull(); expect(reopened.status).toBe('registration')
    expect(reopened.teams.every(team => team.byeCount === 0 && !team.luckyLoser)).toBe(true)
    expect(() => reopenTeamRegistration(t, t.version - 1)).toThrow('időközben megváltozott')
    const updatedRoster = addTeam(reopened, { name: 'Kimard csapat' })
    expect(updatedRoster.teams).toHaveLength(teamIds.length + 1)
  })

  it('reopens a completed final without leaving the old champion or rounds behind', () => {
    const completed = finishRound(startTournament(withTeams(2)))
    expect(completed.status).toBe('completed')
    const reopened = reopenTeamRegistration(completed)
    expect(reopened.status).toBe('registration')
    expect(reopened.championId).toBeNull()
    expect(reopened.rounds).toHaveLength(0)
  })

  it('edits team names without changing IDs or generated match history', () => {
    const t = startTournament(withTeams(4)), team = t.teams[0]!
    const edited = editTeam(t, team.id, { name: 'Új név', player1: 'Új játékos' })
    expect(edited.teams.find(x => x.id === team.id)?.name).toBe('Új név')
    expect(edited.rounds).toEqual(t.rounds)
    const two = withTeams(2)
    expect(() => removeTeam(two, two.teams[0]!.id)).toThrow('Legalább két')
  })

  it('rolls back an affected round, preserves unaffected history and regenerates atomically', () => {
    let t = finishRound(startTournament(withTeams(7)))
    t = generateRound(t)
    const unaffectedId = t.rounds[0]!.id, replacedId = t.rounds[1]!.id
    const next = rollbackAndRegenerateRound(t, replacedId, t.version)
    expect(next.rounds).toHaveLength(2)
    expect(next.rounds[0]!.id).toBe(unaffectedId)
    expect(next.rounds[0]!.status).toBe('finalized')
    expect(next.rounds[1]!.id).not.toBe(replacedId)
    const rolled = rollbackToRound(next, next.rounds[1]!.id)
    expect(rolled.rounds).toHaveLength(1); expect(rolled.rounds[0]!.status).toBe('ready')
  })

  it('corrects an earlier result, clears Lucky Loser state and removes dependent rounds/champion', () => {
    let t = finishRound(startTournament(withTeams(5)))
    const first = t.rounds[0]!
    if (first.status === 'lucky-loser-pending') t = drawLuckyLoser(t, first.id).tournament
    t = generateRound(t)
    const match = t.rounds[0]!.matches.find(item => item.status === 'completed')!
    const newWinner = match.winnerId === match.teamAId ? match.teamBId! : match.teamAId!
    t = correctMatchResult(t, first.id, match.id, newWinner, null, null, t.version)
    expect(t.rounds).toHaveLength(1)
    expect(t.rounds[0]!.matches.find(item => item.id === match.id)?.winnerId).toBe(newWinner)
    expect(t.rounds[0]!.luckyLoserId).toBeNull()
    expect(t.teams.every(team => !team.luckyLoser)).toBe(true)
    expect(t.championId).toBeNull(); expect(t.status).toBe('active')
  })

  it('commits only one Lucky Loser draw for the round', () => {
    let t = finishRound(startTournament(withTeams(5)))
    const roundId = t.rounds[0]!.id
    const firstCommit = drawLuckyLoser(t, roundId)
    expect(firstCommit.tournament.rounds[0]!.luckyLoserId).toBe(firstCommit.selectedId)
    expect(() => drawLuckyLoser(firstCommit.tournament, roundId)).toThrow('már megtörtént')
    expect(firstCommit.tournament.rounds[0]!.luckyLoserId).toBe(firstCommit.selectedId)
  })

  it('does not reuse a prior Lucky Loser when odd advancement has no eligible loser', () => {
    let t = startTournament(withTeams(6))
    t = { ...t, teams: t.teams.map(team => ({ ...team, luckyLoser: true })) }
    t = finishRound(t)
    expect(t.rounds[0]!.status).toBe('ready')
    expect(t.rounds[0]!.luckyLoserEligible).toEqual([])
    t = generateRound(t)
    expect(t.rounds.at(-1)!.matches.filter(match => match.status === 'bye')).toHaveLength(1)
    expect(t.rounds.at(-1)!.matches.filter(match => match.status === 'pending')).toHaveLength(1)
  })

  it('validates score corrections and rebuilds a champion only from the corrected final', () => {
    let t = startTournament(withTeams(2, 'score'))
    const r = t.rounds[0]!, m = r.matches[0]!
    t = recordWinner(t, r.id, m.id, m.teamAId!, 4, 2)
    expect(t.status).toBe('completed')
    const changedWinner = m.teamBId!
    const corrected = correctMatchResult(t, r.id, m.id, changedWinner, 1, 3, t.version)
    expect(corrected.championId).toBe(changedWinner)
    expect(() => correctMatchResult(t, r.id, m.id, changedWinner, 3, 1)).toThrow('magasabb pontszámú')
  })
})

describe('Lucky Loser wheel alignment', () => {
  it.each([1, 2, 3, 4, 5, 17, 64])('stops under the selected segment for %i equally sized sectors', count => {
    for (let index = 0; index < count; index++) {
      const stop = luckyWheelRotation(count, index)
      expect(luckyWheelSegmentAtPointer(count, stop)).toBe(index)
      const replay = luckyWheelReplayRotation(stop, count, index)
      expect(replay - stop).toBeCloseTo(1800)
      expect(luckyWheelSegmentAtPointer(count, replay)).toBe(index)
    }
  })
  it('uses a visible 5.2 second spin and honors reduced motion', () => {
    expect(luckyWheelDuration(false)).toBe(5200)
    expect(luckyWheelDuration(true)).toBe(0)
  })
  it('rejects invalid sector selections', () => {
    expect(() => luckyWheelRotation(0, 0)).toThrow()
    expect(() => luckyWheelRotation(2, 2)).toThrow()
  })
})
