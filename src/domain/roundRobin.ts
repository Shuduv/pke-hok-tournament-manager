import { generateUuid } from './uuid'
import { TournamentSchema, type Tournament } from './tournament'
import type { FinalSeries, League, LeagueMatch, TieBreakDecision } from './leagueSchema'

export type Standing = { teamId: string; rank: number; played: number; wins: number; losses: number; points: number; headToHeadPoints: number | null; tied: boolean; tieGroupId: string | null }
export type Standings = { rows: Standing[]; unresolvedTies: string[][] }
export type MatchScore = { winnerId: string; scoreA: number | null; scoreB: number | null }

const makeId = generateUuid

/** Round-robin circle pairing followed by a greedy ordering that avoids adjacent repeat participants. */
export function generateRoundRobinSchedule(teamIds: string[]): LeagueMatch[] {
  if (teamIds.length < 2) throw new Error('A körmérkőzéshez legalább két csapat szükséges.')
  const rotation: Array<string | null> = [...teamIds]
  if (rotation.length % 2) rotation.push(null)
  const raw: Array<[string, string]> = []
  const rounds = rotation.length - 1
  for (let round = 0; round < rounds; round++) {
    for (let index = 0; index < rotation.length / 2; index++) {
      const a = rotation[index]!, b = rotation[rotation.length - 1 - index]!
      if (a && b) raw.push([a, b])
    }
    rotation.splice(1, 0, rotation.pop()!)
  }
  const remaining = [...raw]
  const ordered: Array<[string, string]> = []
  while (remaining.length) {
    let chosenIndex = 0
    if (ordered.length) {
      const previous = new Set(ordered.at(-1)!)
      const disjoint = remaining.findIndex(pair => !previous.has(pair[0]) && !previous.has(pair[1]))
      if (disjoint >= 0) chosenIndex = disjoint
      else {
        let leastOverlap = Infinity
        for (let index = 0; index < remaining.length; index++) {
          const pair = remaining[index]!
          const overlap = Number(previous.has(pair[0])) + Number(previous.has(pair[1]))
          if (overlap < leastOverlap) { leastOverlap = overlap; chosenIndex = index }
        }
      }
    }
    ordered.push(remaining.splice(chosenIndex, 1)[0]!)
  }
  return ordered.map(([teamAId, teamBId], index) => ({ id: makeId(), teamAId, teamBId, sequence: index + 1, status: 'pending', winnerId: null, scoreA: null, scoreB: null, completedAt: null, version: 0 }))
}

export function startRoundRobinTournament(tournament: Tournament): Tournament {
  assert(tournament.format === 'roundRobin' && tournament.roundRobin, 'Ez nem körmérkőzéses bajnokság.')
  assert(tournament.status === 'registration' && !tournament.closed, 'A bajnokság már elindult vagy le van zárva.')
  assert(tournament.teams.length >= 2, 'Legalább két nevezett csapat szükséges.')
  const matches = generateRoundRobinSchedule(tournament.teams.map(team => team.id))
  return update(tournament, { status: 'active', roundRobin: { ...tournament.roundRobin, phase: 'roundRobin', matches } })
}

export function setRoundRobinBronzeEnabled(tournament: Tournament, enabled: boolean): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && (league.phase === 'setup' || league.phase === 'roundRobin'), 'A bronzmérkőzés beállítása csak a helyosztók előtt módosítható.')
  return update(tournament, { roundRobin: { ...league, bronzeEnabled: enabled } })
}

export function recordRoundRobinResult(tournament: Tournament, matchId: string, score: MatchScore): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && tournament.status === 'active' && league.phase === 'roundRobin', 'Az alapszakasz most nem módosítható.')
  const match = league.matches.find(item => item.id === matchId)
  assert(match?.status === 'pending', 'Ez a mérkőzés már rögzítve van.')
  validateMatchScore(tournament, match, score)
  const matches = league.matches.map(item => item.id === matchId ? { ...item, status: 'completed' as const, winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now(), version: item.version + 1 } : item)
  return update(tournament, { roundRobin: { ...league, matches } })
}

/** When fixtures already exist, changing a result requires explicit confirmation and archives any dependent playoffs. */
export function correctRoundRobinResult(tournament: Tournament, matchId: string, score: MatchScore, decidedBy: string, confirmPlayoffReset = false): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && (tournament.status === 'active' || tournament.status === 'completed') && league.phase !== 'setup', 'Az alapszakasz eredménye nem javítható.')
  const match = league.matches.find(item => item.id === matchId)
  assert(match?.status === 'completed', 'Csak lejátszott alapszakasz-mérkőzés javítható.')
  validateMatchScore(tournament, match, score)
  const hasPlayoffs = league.phase === 'playoffs' || league.phase === 'completed'
  if (hasPlayoffs) assert(confirmPlayoffReset, 'Az alapszakasz eredményének módosítása érintheti a helyosztókat. Erősítsd meg a helyosztók archiválását és újragenerálását.')
  const nextLeague = hasPlayoffs ? archivePlayoffs(league, decidedBy, 'regular-season-result-corrected') : league
  const matches = nextLeague.matches.map(item => item.id === matchId ? { ...item, status: 'completed' as const, winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now(), version: item.version + 1 } : item)
  return update(tournament, { status: 'active', championId: null, roundRobin: { ...nextLeague, phase: 'roundRobin', matches } })
}

export function calculateStandings(tournament: Tournament): Standings {
  const league = requireLeague(tournament)
  const records = new Map(tournament.teams.map(team => [team.id, { played: 0, wins: 0, losses: 0 }]))
  const pairMatch = new Map<string, LeagueMatch>()
  for (const match of league.matches) {
    pairMatch.set(pairKey(match.teamAId, match.teamBId), match)
    if (match.status !== 'completed' || !match.winnerId) continue
    const a = records.get(match.teamAId), b = records.get(match.teamBId)
    if (!a || !b) continue
    a.played++; b.played++
    if (match.winnerId === match.teamAId) { a.wins++; b.losses++ } else { b.wins++; a.losses++ }
  }
  const idsByPoints = new Map<number, string[]>()
  for (const team of tournament.teams) {
    const points = records.get(team.id)!.wins
    idsByPoints.set(points, [...(idsByPoints.get(points) ?? []), team.id])
  }
  const unresolvedTies: string[][] = []
  const groups = [...idsByPoints.entries()].sort((a, b) => b[0] - a[0]).flatMap(([points, ids]) => resolveHeadToHead(ids, points, records, pairMatch, league, unresolvedTies))
  const rows: Standing[] = []
  let startIndex = 0
  for (const group of groups) {
    const tied = group.length > 1 && unresolvedTies.some(candidate => sameMembers(candidate, group))
    const id = tied ? tieKey(group) : null
    group.forEach((teamId, index) => {
      const record = records.get(teamId)!
      rows.push({ teamId, rank: tied ? startIndex + 1 : startIndex + index + 1, played: record.played, wins: record.wins, losses: record.losses, points: record.wins, headToHeadPoints: group.length > 1 ? miniPoints(teamId, group, pairMatch) : null, tied, tieGroupId: id })
    })
    startIndex += group.length
  }
  return { rows, unresolvedTies }
}

export function setTieBreakOrder(tournament: Tournament, teamIds: string[], orderedTeamIds: string[], decidedBy: string): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && league.phase === 'roundRobin', 'A holtverseny csak az alapszakaszban oldható fel.')
  const standings = calculateStandings(tournament)
  assert(standings.unresolvedTies.some(group => sameMembers(group, teamIds)), 'Ez a csapatcsoport már nem áll holtversenyben.')
  assert(sameMembers(teamIds, orderedTeamIds), 'A sorrendben pontosan egyszer minden érintett csapatnak szerepelnie kell.')
  const decision: TieBreakDecision = { id: makeId(), teamIds: [...teamIds].sort(), orderedTeamIds: [...orderedTeamIds], decidedBy: decidedBy.trim(), decidedAt: Date.now() }
  return update(tournament, { roundRobin: { ...league, tieBreakDecisions: [...league.tieBreakDecisions, decision] } })
}

export function startLeaguePlayoffs(tournament: Tournament): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && tournament.status === 'active' && league.phase === 'roundRobin', 'A helyosztók most nem indíthatók.')
  assert(league.matches.length > 0 && league.matches.every(match => match.status === 'completed'), 'Az összes alapszakasz-mérkőzést le kell zárni.')
  const standings = calculateStandings(tournament)
  assert(!standings.unresolvedTies.length, 'Előbb fel kell oldani az összes tabella-holtversenyt.')
  assert(standings.rows.length >= 2, 'Legalább két csapat szükséges a döntőhöz.')
  const top = standings.rows
  const final: FinalSeries = { id: makeId(), teamAId: top[0]!.teamId, teamBId: top[1]!.teamId, bestOf: 1, status: 'pending', games: [], winnerId: null, completedAt: null, version: 0 }
  const bronzeMatch: LeagueMatch | null = league.bronzeEnabled && top.length >= 4 ? { id: makeId(), teamAId: top[2]!.teamId, teamBId: top[3]!.teamId, sequence: 1, status: 'pending', winnerId: null, scoreA: null, scoreB: null, completedAt: null, version: 0 } : null
  return update(tournament, { roundRobin: { ...league, phase: 'playoffs', final, bronzeMatch }, championId: null })
}

export function setLeagueFinalFormat(tournament: Tournament, bestOf: 1 | 3 | 5, changedBy: string, confirmReset = false): Tournament {
  const league = requireLeague(tournament), final = league.final
  assert(!tournament.closed && league.phase === 'playoffs' && final?.status === 'pending', 'A döntő formátuma csak a megkezdett, de még le nem zárt döntőnél módosítható.')
  if (bestOf === final.bestOf) return tournament
  if (final.games.length) assert(confirmReset, 'A döntő már elkezdődött. A formátum módosítása törölné az aktuális menetállást; erősítsd meg a módosítást.')
  const finalHistory = final.games.length ? [...league.finalHistory, { id: makeId(), final, changedAt: Date.now(), changedBy: changedBy.trim(), reason: 'format-change' as const }] : league.finalHistory
  const updatedFinal: FinalSeries = { ...final, bestOf, status: 'pending', games: [], winnerId: null, completedAt: null, version: final.version + 1 }
  return update(tournament, { roundRobin: { ...league, final: updatedFinal, finalHistory } })
}

export function recordLeagueFinalGame(tournament: Tournament, score: MatchScore): Tournament {
  const league = requireLeague(tournament), final = league.final
  assert(!tournament.closed && league.phase === 'playoffs' && final?.status === 'pending', 'A döntő nem fogad új menetet.')
  const match = { teamAId: final.teamAId, teamBId: final.teamBId }
  validateMatchScore(tournament, match, score)
  const games = [...final.games, { winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now() }]
  const target = Math.ceil(final.bestOf / 2)
  const winsA = games.filter(game => game.winnerId === final.teamAId).length
  const winsB = games.filter(game => game.winnerId === final.teamBId).length
  assert(winsA <= target && winsB <= target, 'A sorozat már korábban eldőlt.')
  const winnerId = winsA === target ? final.teamAId : winsB === target ? final.teamBId : null
  const updatedFinal: FinalSeries = { ...final, games, winnerId, status: winnerId ? 'completed' : 'pending', completedAt: winnerId ? Date.now() : null, version: final.version + 1 }
  return finishPlayoffsIfReady(update(tournament, { roundRobin: { ...league, final: updatedFinal } }), updatedFinal)
}

export function correctLeagueFinalGame(tournament: Tournament, gameIndex: number, score: MatchScore, decidedBy: string, confirmReset = false): Tournament {
  const league = requireLeague(tournament), final = league.final
  assert(!tournament.closed && (league.phase === 'playoffs' || league.phase === 'completed') && final, 'A döntő eredménye nem javítható.')
  assert(Number.isInteger(gameIndex) && gameIndex >= 0 && gameIndex < final.games.length, 'A javítandó menet nem található.')
  assert(confirmReset, 'A menet javítása az utána következő meneteket is visszavonja. Erősítsd meg a javítást.')
  validateMatchScore(tournament, { teamAId: final.teamAId, teamBId: final.teamBId }, score)
  const oldFinal = final
  const games = [...final.games.slice(0, gameIndex), { winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now() }]
  const target = Math.ceil(final.bestOf / 2)
  const winsA = games.filter(game => game.winnerId === final.teamAId).length
  const winsB = games.filter(game => game.winnerId === final.teamBId).length
  const winnerId = winsA >= target ? final.teamAId : winsB >= target ? final.teamBId : null
  const updatedFinal: FinalSeries = { ...final, games, winnerId, status: winnerId ? 'completed' : 'pending', completedAt: winnerId ? Date.now() : null, version: final.version + 1 }
  const nextLeague = { ...league, final: updatedFinal, finalHistory: [...league.finalHistory, { id: makeId(), final: oldFinal, changedAt: Date.now(), changedBy: decidedBy.trim(), reason: 'game-result-corrected' as const }] }
  return finishPlayoffsIfReady(update(tournament, { roundRobin: nextLeague }), updatedFinal)
}

export function recordLeagueBronzeResult(tournament: Tournament, score: MatchScore): Tournament {
  const league = requireLeague(tournament), match = league.bronzeMatch
  assert(!tournament.closed && league.phase === 'playoffs' && match?.status === 'pending', 'Nincs lejátszható bronzmérkőzés.')
  validateMatchScore(tournament, match, score)
  const bronzeMatch = { ...match, status: 'completed' as const, winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now(), version: match.version + 1 }
  return finishPlayoffsIfReady(update(tournament, { roundRobin: { ...league, bronzeMatch } }), league.final)
}

export function correctLeagueBronzeResult(tournament: Tournament, score: MatchScore, confirmReset = false): Tournament {
  const league = requireLeague(tournament), match = league.bronzeMatch
  assert(!tournament.closed && (league.phase === 'playoffs' || league.phase === 'completed') && match?.status === 'completed', 'Nincs javítható bronzeredmény.')
  if (league.phase === 'completed') assert(confirmReset, 'A már lezárt helyezés módosul. Erősítsd meg a bronzeredmény javítását.')
  validateMatchScore(tournament, match, score)
  const bronzeMatch = { ...match, winnerId: score.winnerId, scoreA: score.scoreA, scoreB: score.scoreB, completedAt: Date.now(), version: match.version + 1 }
  return finishPlayoffsIfReady(update(tournament, { roundRobin: { ...league, bronzeMatch } }), league.final)
}

export function reopenRoundRobin(tournament: Tournament, actorUid: string, confirmArchive = false): Tournament {
  const league = requireLeague(tournament)
  assert(!tournament.closed && league.phase !== 'setup', 'Az alapszakasz még nem indult el.')
  const hasPlayoffs = league.phase === 'playoffs' || league.phase === 'completed'
  if (hasPlayoffs) assert(confirmArchive, 'A helyosztók eredményeit archiváljuk, majd újra megnyitjuk az alapszakaszt. Erősítsd meg a műveletet.')
  const nextLeague = hasPlayoffs ? archivePlayoffs(league, actorUid, 'regular-season-reopened') : league
  return update(tournament, { status: 'active', championId: null, roundRobin: { ...nextLeague, phase: 'roundRobin' } })
}

export function getLeaguePlaces(tournament: Tournament): { first: string | null; second: string | null; third: string | null; fourth: string | null } {
  const league = requireLeague(tournament), standings = calculateStandings(tournament)
  if (!league.final || league.final.status !== 'completed' || !league.final.winnerId) return { first: null, second: null, third: null, fourth: null }
  const first = league.final.winnerId
  const second = first === league.final.teamAId ? league.final.teamBId : league.final.teamAId
  const third = league.bronzeMatch?.status === 'completed' && league.bronzeMatch.winnerId ? league.bronzeMatch.winnerId : standings.rows[2]?.teamId ?? null
  const fourth = league.bronzeMatch?.status === 'completed' && league.bronzeMatch.winnerId ? (league.bronzeMatch.winnerId === league.bronzeMatch.teamAId ? league.bronzeMatch.teamBId : league.bronzeMatch.teamAId) : standings.rows[3]?.teamId ?? null
  return { first, second, third, fourth }
}

function resolveHeadToHead(ids: string[], points: number, records: Map<string, { played: number; wins: number; losses: number }>, pairMatch: Map<string, LeagueMatch>, league: League, unresolved: string[][]): string[][] {
  if (ids.length < 2) return [ids]
  const decision = [...league.tieBreakDecisions].reverse().find(item => sameMembers(item.teamIds, ids))
  if (decision) return [decision.orderedTeamIds]
  const values = ids.map(teamId => ({ teamId, mini: miniPoints(teamId, ids, pairMatch) })).sort((a, b) => b.mini - a.mini)
  const groups = new Map<number, string[]>()
  for (const item of values) groups.set(item.mini, [...(groups.get(item.mini) ?? []), item.teamId])
  if (groups.size === 1) { unresolved.push([...ids]); return [[...ids]] }
  return [...groups.entries()].sort((a, b) => b[0] - a[0]).flatMap(([, group]) => group.length > 1 ? resolveHeadToHead(group, points, records, pairMatch, league, unresolved) : [group])
}

function miniPoints(teamId: string, ids: string[], fixtures: Map<string, LeagueMatch>): number {
  const set = new Set(ids)
  let wins = 0
  for (const opponent of ids) {
    if (opponent === teamId) continue
    const match = fixtures.get(pairKey(teamId, opponent))
    if (match?.status === 'completed' && match.winnerId === teamId && set.has(opponent)) wins++
  }
  return wins
}

function validateMatchScore(tournament: Tournament, match: { teamAId: string; teamBId: string }, score: MatchScore): void {
  assert(score.winnerId === match.teamAId || score.winnerId === match.teamBId, 'A győztes nem vesz részt ezen a mérkőzésen.')
  if (tournament.scoring === 'score') {
    assert(Number.isInteger(score.scoreA) && score.scoreA! >= 0 && Number.isInteger(score.scoreB) && score.scoreB! >= 0 && score.scoreA !== score.scoreB, 'Adj meg két különböző, nemnegatív egész pontszámot.')
    assert(score.winnerId === (score.scoreA! > score.scoreB! ? match.teamAId : match.teamBId), 'A győztesnek a magasabb pontszámú csapatnak kell lennie.')
  } else assert(score.scoreA === null && score.scoreB === null, 'A csak győztes pontozás nem tartalmaz pontszámot.')
}

function finishPlayoffsIfReady(tournament: Tournament, final: FinalSeries | null): Tournament {
  const league = requireLeague(tournament)
  const complete = Boolean(final?.status === 'completed' && (!league.bronzeMatch || league.bronzeMatch.status === 'completed'))
  return update(tournament, { status: complete ? 'completed' : 'active', championId: complete ? final!.winnerId : null, roundRobin: { ...league, phase: complete ? 'completed' : 'playoffs' } })
}

function archivePlayoffs(league: League, actorUid: string, reason: 'regular-season-result-corrected' | 'regular-season-reopened'): League {
  const archive = { id: makeId(), final: league.final, bronzeMatch: league.bronzeMatch, archivedAt: Date.now(), archivedBy: actorUid.trim(), reason }
  return { ...league, final: null, bronzeMatch: null, phase: 'roundRobin', playoffArchives: [...league.playoffArchives, archive] }
}

function requireLeague(tournament: Tournament): League {
  assert(tournament.format === 'roundRobin' && tournament.roundRobin, 'Ez nem körmérkőzéses bajnokság.')
  return tournament.roundRobin
}

function update(tournament: Tournament, patch: Partial<Tournament>): Tournament {
  return TournamentSchema.parse({ ...tournament, ...patch, version: tournament.version + 1, updatedAt: Date.now() })
}

function pairKey(teamAId: string, teamBId: string): string { return [teamAId, teamBId].sort().join(':') }
function tieKey(ids: string[]): string { return [...ids].sort().join(':') }
function sameMembers(a: string[], b: string[]): boolean { return a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]) }
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }
