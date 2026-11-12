import { z } from 'zod'
import { optimizePairings } from './matchmaking'
import { generateUuid } from './uuid'

export const TeamSchema = z.object({ id: z.string().uuid(), name: z.string().min(1).max(60), players: z.array(z.string().max(60)).default([]), registeredAt: z.number(), byeCount: z.number().int().nonnegative(), luckyLoser: z.boolean() })
export const MatchSchema = z.object({ id: z.string().uuid(), teamAId: z.string().uuid().nullable(), teamBId: z.string().uuid().nullable().default(null), status: z.enum(['pending', 'completed', 'bye']), winnerId: z.string().uuid().nullable().default(null), scoreA: z.number().int().nonnegative().nullable().default(null), scoreB: z.number().int().nonnegative().nullable().default(null), completedAt: z.number().nullable().default(null), version: z.number().int().nonnegative() })
export const RoundSchema = z.object({ id: z.string().uuid(), number: z.number().int().positive(), status: z.enum(['active', 'lucky-loser-pending', 'ready', 'finalized']), matches: z.array(MatchSchema).default([]), byeEligible: z.array(z.string().uuid()).default([]), luckyLoserEligible: z.array(z.string().uuid()).default([]), luckyLoserId: z.string().uuid().nullable().default(null), luckyLoserDrawnAt: z.number().nullable().default(null), })
export const TournamentSchema = z.object({
  schemaVersion: z.literal(1), id: z.string().uuid(), name: z.string().min(2).max(80), description: z.string().max(500).default(''), location: z.string().max(120).default(''), date: z.string().default(''), scoring: z.enum(['winner', 'score']), visibility: z.enum(['public', 'private']), status: z.enum(['registration', 'active', 'completed']), createdAt: z.number(), updatedAt: z.number(), version: z.number().int().nonnegative(), ownerUids: z.record(z.string(), z.boolean()), maxTeamSize: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).default(2), teams: z.array(TeamSchema).max(64).default([]), rounds: z.array(RoundSchema).default([]), championId: z.string().uuid().nullable().default(null), closed: z.boolean()
}).superRefine((tournament, context) => {
  tournament.teams.forEach((team, index) => {
    if (team.players.length > tournament.maxTeamSize) context.addIssue({ code: 'custom', path: ['teams', index, 'players'], message: `A(z) ${team.name} csapatban több játékos van a megengedettnél (${tournament.maxTeamSize}).` })
  })
})

export type Team = z.infer<typeof TeamSchema>
export type Match = z.infer<typeof MatchSchema>
export type Round = z.infer<typeof RoundSchema>
export type Tournament = z.infer<typeof TournamentSchema>
export type ScoringMode = Tournament['scoring']

const uuid = generateUuid

/** Cryptographically secure, unbiased Fisher–Yates shuffle. */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const max = i + 1
    const ceiling = Math.floor(0x1_0000_0000 / max) * max
    const word = new Uint32Array(1)
    do crypto.getRandomValues(word); while (word[0]! >= ceiling)
    const j = word[0]! % max
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

export function chooseSecure<T>(items: readonly T[]): T {
  if (!items.length) throw new Error('Nincs választható csapat.')
  return secureShuffle(items)[0]!
}

export function createTournament(input: { name: string; description?: string; location?: string; date?: string; scoring: ScoringMode; visibility: 'public' | 'private'; ownerUid: string; maxTeamSize?: number }): Tournament {
  const now = Date.now()
  return TournamentSchema.parse({ schemaVersion: 1, id: uuid(), name: input.name.trim(), description: input.description?.trim() ?? '', location: input.location?.trim() ?? '', date: input.date ?? '', scoring: input.scoring, visibility: input.visibility, status: 'registration', createdAt: now, updatedAt: now, version: 0, ownerUids: { [input.ownerUid]: true }, maxTeamSize: input.maxTeamSize ?? 2, teams: [], rounds: [], championId: null, closed: false })
}

export function addTeam(t: Tournament, input: { name: string; players?: string[]; player1?: string; player2?: string }): Tournament {
  assert(t.status === 'registration' && !t.closed, 'A nevezés már lezárult.')
  assert(t.teams.length < 64, 'Legfeljebb 64 csapat nevezhet.')
  const name = input.name.trim()
  assert(name.length >= 2 && name.length <= 60, 'A csapatnév 2–60 karakter legyen.')
  const players = cleanPlayers(input.players ?? [input.player1, input.player2])
  assert(players.length <= t.maxTeamSize, `Legfeljebb ${t.maxTeamSize} játékos adható meg csapatonként.`)
  const team: Team = { id: uuid(), name, players, registeredAt: Date.now(), byeCount: 0, luckyLoser: false }
  return updated(t, { teams: [...t.teams, team] })
}

/** Keeps the team/tournament IDs but invalidates every round that depends on the roster. */
export function reopenTeamRegistration(t: Tournament, expectedVersion?: number): Tournament {
  assert(!t.closed, 'A lezárt bajnokság nem szerkeszthető.')
  if (expectedVersion !== undefined) assert(t.version === expectedVersion, 'A bajnokság időközben megváltozott. Frissítsd az oldalt, majd próbáld újra.')
  const teams = t.teams.map(team => ({ ...team, byeCount: 0, luckyLoser: false }))
  return updated(t, { status: 'registration', teams, rounds: [], championId: null })
}

export function editTeam(t: Tournament, teamId: string, input: { name: string; players?: string[]; player1?: string; player2?: string }): Tournament {
  assert(!t.closed, 'A lezárt bajnokság nem szerkeszthető.')
  const name = input.name.trim()
  assert(name.length >= 2 && name.length <= 60, 'A csapatnév 2–60 karakter legyen.')
  assert(t.teams.some(team => team.id === teamId), 'A csapat nem található.')
  const players = cleanPlayers(input.players ?? [input.player1, input.player2])
  assert(players.length <= t.maxTeamSize, `Legfeljebb ${t.maxTeamSize} játékos adható meg csapatonként.`)
  return updated(t, { teams: t.teams.map(team => team.id === teamId ? { ...team, name, players } : team) })
}

export function setMaxTeamSize(t: Tournament, maxTeamSize: number): Tournament {
  assert(!t.closed, 'A lezárt bajnokság nem szerkeszthető.')
  assert(Number.isSafeInteger(maxTeamSize) && maxTeamSize > 0, 'A csapatlétszám pozitív egész szám legyen.')
  const largestRoster = Math.max(0, ...t.teams.map(team => team.players.length))
  assert(maxTeamSize >= largestRoster, `A maximum nem csökkenthető ${largestRoster} fő alá, mert egy csapatnak már ennyi rögzített tagja van.`)
  return updated(t, { maxTeamSize })
}

export function removeTeam(t: Tournament, teamId: string): Tournament {
  assert(t.status === 'registration' && !t.closed, 'Csapat eltávolításához előbb lépj vissza a nevezési szakaszba.')
  assert(t.teams.length > 2, 'Legalább két csapatnak kell maradnia.')
  assert(t.teams.some(team => team.id === teamId), 'A csapat nem található.')
  return updated(t, { teams: t.teams.filter(team => team.id !== teamId) })
}

export function startTournament(t: Tournament): Tournament {
  assert(t.status === 'registration' && t.teams.length >= 2, 'Legalább két nevezett csapat szükséges.')
  const next = updated(t, { status: 'active' })
  return generateRound(next)
}

export function generateRound(t: Tournament): Tournament {
  assert(t.status === 'active' && !t.closed, 'A bajnokság nem aktív.')
  assert(!t.rounds.length || t.rounds.at(-1)?.status === 'ready', 'Az előző forduló még nincs lezárva.')
  const advanced = advancingIds(t)
  assert(advanced.length >= 2, 'Nincs elegendő továbbjutó csapat.')
  const teams = advanced.map(id => getTeam(t, id))
  const shuffled = secureShuffle(teams)
  let bye: Team | undefined
  let byeEligible: Team[] = []
  if (shuffled.length % 2) {
    const fewestByes = Math.min(...shuffled.map(team => team.byeCount))
    byeEligible = shuffled.filter(team => team.byeCount === fewestByes)
    bye = chooseSecure(byeEligible)
  }
  const pool = shuffled.filter(team => team.id !== bye?.id)
  const matches: Match[] = []
  if (bye) matches.push({ id: uuid(), teamAId: bye.id, teamBId: null, status: 'bye', winnerId: null, scoreA: null, scoreB: null, completedAt: Date.now(), version: 1 })
  for (const [teamAId, teamBId] of optimizePairings(pool.map(team => team.id), t.rounds)) matches.push({ id: uuid(), teamAId, teamBId, status: 'pending', winnerId: null, scoreA: null, scoreB: null, completedAt: null, version: 0 })
  const number = t.rounds.length + 1
  const eligible = t.rounds.length === 0 ? [] : t.rounds.at(-1)!.matches.filter(m => m.status === 'completed' && m.winnerId).map(m => m.teamAId === m.winnerId ? m.teamBId! : m.teamAId!).filter(id => !getTeam(t, id).luckyLoser)
  const round: Round = { id: uuid(), number, status: 'active', matches, byeEligible: byeEligible.map(team => team.id), luckyLoserEligible: eligible, luckyLoserId: null, luckyLoserDrawnAt: null }
  const updatedTeams = bye ? t.teams.map(team => team.id === bye!.id ? { ...team, byeCount: team.byeCount + 1 } : team) : t.teams
  const finalizedRounds = t.rounds.map((previous, index) => index === t.rounds.length - 1 ? { ...previous, status: 'finalized' as const } : previous)
  return updated(t, { teams: updatedTeams, rounds: [...finalizedRounds, round] })
}

/** Removes this round and all dependent rounds, preserving earlier completed history. */
export function rollbackToRound(t: Tournament, roundId: string, expectedVersion?: number): Tournament {
  assert(!t.closed && (t.status === 'active' || t.status === 'completed'), 'A bajnokság nem léphet vissza.')
  if (expectedVersion !== undefined) assert(t.version === expectedVersion, 'A bajnokság időközben megváltozott. Frissítsd az oldalt, majd próbáld újra.')
  const index = t.rounds.findIndex(round => round.id === roundId)
  assert(index >= 0, 'A visszaállítandó forduló nem található.')
  const rounds = t.rounds.slice(0, index)
  if (rounds.length) rounds[rounds.length - 1] = { ...rounds.at(-1)!, status: 'ready' }
  return updated(t, { status: 'active', rounds, teams: recalculateTeamHistory(t.teams, rounds), championId: null })
}

/** Atomic domain operation used by the explicit round-regeneration action. */
export function rollbackAndRegenerateRound(t: Tournament, roundId: string, expectedVersion?: number): Tournament {
  return generateRound(rollbackToRound(t, roundId, expectedVersion))
}

export function recordWinner(t: Tournament, roundId: string, matchId: string, winnerId: string, scoreA: number | null, scoreB: number | null): Tournament {
  assert(t.status === 'active' && !t.closed, 'A bajnokság nem aktív.')
  const round = t.rounds.find(r => r.id === roundId)
  assert(round?.status === 'active', 'Ez a forduló már nem módosítható.')
  const match = round.matches.find(m => m.id === matchId)
  assert(match?.status === 'pending' && match.teamAId && match.teamBId, 'A mérkőzés már rögzítve van vagy nem érvényes.')
  assert(winnerId === match.teamAId || winnerId === match.teamBId, 'A győztes nem résztvevője ennek a mérkőzésnek.')
  ;[scoreA, scoreB] = validateScores(t.scoring, match.teamAId, match.teamBId, winnerId, scoreA, scoreB)
  const matches = round.matches.map(m => m.id === matchId ? { ...m, status: 'completed' as const, winnerId, scoreA, scoreB, completedAt: Date.now(), version: m.version + 1 } : m)
  const allDone = matches.every(m => m.status !== 'pending')
  const provisional = t.rounds.map(r => r.id === roundId ? { ...r, matches, status: allDone ? 'ready' as const : 'active' as const } : r)
  const next = updated(t, { rounds: provisional })
  return allDone ? settleRound(next, roundId) : next
}

/** Corrects a result in-place and discards every later round that depended on it. */
export function correctMatchResult(t: Tournament, roundId: string, matchId: string, winnerId: string, scoreA: number | null, scoreB: number | null, expectedVersion?: number): Tournament {
  assert(!t.closed && (t.status === 'active' || t.status === 'completed'), 'A lezárt vagy regisztrációs bajnokságban nem javítható eredmény.')
  if (expectedVersion !== undefined) assert(t.version === expectedVersion, 'A bajnokság időközben megváltozott. Frissítsd az oldalt, majd próbáld újra.')
  const roundIndex = t.rounds.findIndex(round => round.id === roundId)
  assert(roundIndex >= 0, 'A forduló nem található.')
  const round = t.rounds[roundIndex]!
  const match = round.matches.find(item => item.id === matchId)
  assert(match?.status === 'completed' && match.teamAId && match.teamBId, 'Csak rögzített, lejátszott mérkőzés eredménye javítható.')
  assert(winnerId === match.teamAId || winnerId === match.teamBId, 'A győztes nem résztvevője ennek a mérkőzésnek.')
  ;[scoreA, scoreB] = validateScores(t.scoring, match.teamAId, match.teamBId, winnerId, scoreA, scoreB)
  const correctedMatches = round.matches.map(item => item.id === matchId ? { ...item, winnerId, scoreA, scoreB, completedAt: Date.now(), version: item.version + 1 } : item)
  const allDone = correctedMatches.every(item => item.status !== 'pending')
  const correctedRound: Round = { ...round, matches: correctedMatches, status: allDone ? 'ready' : 'active', luckyLoserEligible: [], luckyLoserId: null, luckyLoserDrawnAt: null }
  const rounds = [...t.rounds.slice(0, roundIndex), correctedRound]
  const provisional = updated(t, { status: 'active', championId: null, rounds, teams: recalculateTeamHistory(t.teams, rounds) })
  return allDone ? settleRound(provisional, roundId) : provisional
}

export function settleRound(t: Tournament, roundId: string): Tournament {
  const round = t.rounds.find(r => r.id === roundId)
  assert(round && round.matches.every(m => m.status !== 'pending'), 'A fordulóban még van befejezetlen mérkőzés.')
  const winners = round.matches.flatMap(m => m.status === 'bye' && m.teamAId ? [m.teamAId] : m.status === 'completed' && m.winnerId ? [m.winnerId] : [])
  if (winners.length === 1) {
    const finished = updated(t, { status: 'completed', championId: winners[0]! , rounds: t.rounds.map(r => r.id === roundId ? { ...r, status: 'finalized' } : r) })
    return finished
  }
  const losers = round.matches.filter(m => m.status === 'completed' && m.winnerId).map(m => m.teamAId === m.winnerId ? m.teamBId! : m.teamAId!).filter(id => !getTeam(t, id).luckyLoser)
  const requiresLuckyLoser = winners.length > 1 && winners.length % 2 === 1 && losers.length > 0
  return updated(t, { rounds: t.rounds.map(r => r.id === roundId ? { ...r, status: requiresLuckyLoser ? 'lucky-loser-pending' : 'ready', luckyLoserEligible: losers } : r) })
}

export function drawLuckyLoser(t: Tournament, roundId: string): { tournament: Tournament; selectedId: string } {
  const round = t.rounds.find(r => r.id === roundId)
  assert(t.status === 'active' && round?.status === 'lucky-loser-pending' && !round.luckyLoserId, 'A sorsolás már megtörtént vagy nem szükséges.')
  const winners = new Set(round.matches.flatMap(match => match.winnerId ? [match.winnerId] : []))
  const eligible = round.luckyLoserEligible.filter(id => !winners.has(id) && !getTeam(t, id).luckyLoser)
  assert(eligible.length > 0, 'Nincs választható szerencsés vesztes.')
  const selectedId = chooseSecure(eligible)
  const tournament = updated(t, { teams: t.teams.map(team => team.id === selectedId ? { ...team, luckyLoser: true } : team), rounds: t.rounds.map(r => r.id === roundId ? { ...r, luckyLoserId: selectedId, luckyLoserDrawnAt: Date.now(), status: 'ready' } : r) })
  return { tournament, selectedId }
}

export function advancingIds(t: Tournament): string[] {
  if (!t.rounds.length) return t.teams.map(team => team.id)
  const last = t.rounds.at(-1)!
  const winners = last.matches.flatMap(match => match.status === 'bye' && match.teamAId ? [match.teamAId] : match.status === 'completed' && match.winnerId ? [match.winnerId] : [])
  if (last.luckyLoserId) winners.push(last.luckyLoserId)
  return [...new Set(winners)]
}

function validateScores(scoring: ScoringMode, teamAId: string, teamBId: string | null, winnerId: string, scoreA: number | null, scoreB: number | null): [number | null, number | null] {
  assert(teamBId && (winnerId === teamAId || winnerId === teamBId), 'A győztes nem résztvevője ennek a mérkőzésnek.')
  if (scoring === 'score') {
    assert(Number.isInteger(scoreA) && scoreA! >= 0 && Number.isInteger(scoreB) && scoreB! >= 0 && scoreA !== scoreB, 'Adj meg két különböző, nemnegatív egész pontszámot.')
    assert(winnerId === (scoreA! > scoreB! ? teamAId : teamBId), 'A győztesnek a magasabb pontszámú csapatnak kell lennie.')
    return [scoreA, scoreB]
  }
  return [null, null]
}

function recalculateTeamHistory(teams: Team[], rounds: Round[]): Team[] {
  const byeCounts = new Map<string, number>(), luckyLosers = new Set<string>()
  for (const round of rounds) {
    for (const match of round.matches) if (match.status === 'bye' && match.teamAId) byeCounts.set(match.teamAId, (byeCounts.get(match.teamAId) ?? 0) + 1)
    if (round.luckyLoserId) luckyLosers.add(round.luckyLoserId)
  }
  return teams.map(team => ({ ...team, byeCount: byeCounts.get(team.id) ?? 0, luckyLoser: luckyLosers.has(team.id) }))
}

export function importArchive(value: unknown): Tournament {
  const tournament = TournamentSchema.parse(value)
  const teams = new Set(tournament.teams.map(team => team.id))
  assert(teams.size === tournament.teams.length, 'Az archívumban ismétlődő csapatazonosító szerepel.')
  const matchIds = new Set<string>()
  const previouslyLucky = new Set<string>()
  for (const [roundIndex, round] of tournament.rounds.entries()) {
    assert(round.number === roundIndex + 1, 'Az archívum fordulószámozása hibás.')
    const participants = new Set<string>()
    for (const match of round.matches) {
      assert(!matchIds.has(match.id), 'Az archívumban ismétlődő mérkőzésazonosító szerepel.')
      matchIds.add(match.id)
      assert(match.teamAId && teams.has(match.teamAId), 'A mérkőzés egyik csapata hiányzik az archívumból.')
      assert(!participants.has(match.teamAId), 'Egy csapat ugyanabban a fordulóban többször szerepel.')
      participants.add(match.teamAId)
      if (match.teamBId) {
        assert(teams.has(match.teamBId) && match.teamBId !== match.teamAId, 'A mérkőzés ellenfele érvénytelen.')
        assert(!participants.has(match.teamBId), 'Egy csapat ugyanabban a fordulóban többször szerepel.')
        participants.add(match.teamBId)
      }
      if (match.status === 'completed') assert(match.winnerId === match.teamAId || match.winnerId === match.teamBId, 'A rögzített győztes nem résztvevő.')
      if (match.status === 'bye') assert(!match.teamBId && (match.winnerId === null || match.winnerId === match.teamAId) && match.scoreA === null && match.scoreB === null, 'Az erőnyerő adatai érvénytelenek.')
      if (tournament.scoring === 'winner') assert(match.scoreA === null && match.scoreB === null, 'A Csak győztes módban az archívum nem tartalmazhat pontszámot.')
      if (tournament.scoring === 'score' && match.status === 'completed') assert(match.scoreA !== null && match.scoreB !== null && match.scoreA !== match.scoreB, 'A pontszámos mérkőzés eredménye hibás.')
    }
    assert(new Set(round.luckyLoserEligible).size === round.luckyLoserEligible.length && round.luckyLoserEligible.every(id => teams.has(id)), 'A szerencsés vesztes jelöltlistája hibás.')
    if (round.luckyLoserId) {
      assert(teams.has(round.luckyLoserId) && round.luckyLoserEligible.includes(round.luckyLoserId), 'A kisorsolt szerencsés vesztes nem jogosult.')
      assert(!previouslyLucky.has(round.luckyLoserId), 'Egy csapat nem lehet többször szerencsés vesztes.')
      assert(!round.matches.some(match => match.winnerId === round.luckyLoserId), 'Egy csapat nem lehet egyszerre győztes és szerencsés vesztes.')
      assert(round.matches.some(match => match.status === 'completed' && (match.teamAId === round.luckyLoserId || match.teamBId === round.luckyLoserId) && match.winnerId !== round.luckyLoserId), 'A szerencsés vesztes nem esett ki ebben a fordulóban.')
      assert(roundIndex !== tournament.rounds.length - 1 || tournament.status !== 'completed', 'A döntőben nem sorsolható szerencsés vesztes.')
      previouslyLucky.add(round.luckyLoserId)
    }
    const byeMatches = round.matches.filter(match => match.status === 'bye')
    assert(byeMatches.length <= 1, 'Egy fordulóban nem lehet több erőnyerő.')
    if (round.byeEligible.length) {
      assert(new Set(round.byeEligible).size === round.byeEligible.length && round.byeEligible.every(id => teams.has(id) && participants.has(id)), 'Az erőnyerő jelöltlistája hibás.')
      assert(byeMatches.length === 1, 'Erőnyerő-jelöltek csak erőnyerős fordulóhoz tartozhatnak.')
      const priorByeCount = (id: string) => tournament.rounds.slice(0, roundIndex).flatMap(prior => prior.matches).filter(match => match.status === 'bye' && match.teamAId === id).length
      const minPriorByes = Math.min(...[...participants].map(priorByeCount))
      assert(round.byeEligible.every(id => priorByeCount(id) === minPriorByes) && [...participants].every(id => round.byeEligible.includes(id) === (priorByeCount(id) === minPriorByes)), 'Az erőnyerő kiosztása nem a legkevesebb korábbi erőnyerő alapján történt.')
      assert(round.byeEligible.includes(byeMatches[0]!.teamAId!), 'A kisorsolt erőnyerő nem volt jogosult.')
    }
    if (participants.size % 2 === 1) assert(byeMatches.length === 1, 'Páratlan létszámú fordulóhoz erőnyerő szükséges.')
    else assert(byeMatches.length === 0, 'Páros létszámú fordulóban nem lehet erőnyerő.')
  }
  if (tournament.championId) assert(teams.has(tournament.championId) && tournament.status === 'completed' && tournament.rounds.at(-1)?.matches.some(match => match.status === 'completed' && match.winnerId === tournament.championId), 'A bajnok adatai hibásak.')
  if (tournament.status === 'completed') assert(tournament.championId !== null, 'A befejezett bajnokságból hiányzik a bajnok.')
  const historicalByes = new Map<string, number>()
  const historicalLucky = new Set<string>()
  for (const round of tournament.rounds) {
    for (const match of round.matches) if (match.status === 'bye' && match.teamAId) historicalByes.set(match.teamAId, (historicalByes.get(match.teamAId) ?? 0) + 1)
    if (round.luckyLoserId) historicalLucky.add(round.luckyLoserId)
  }
  assert(tournament.teams.every(team => team.byeCount === (historicalByes.get(team.id) ?? 0) && team.luckyLoser === historicalLucky.has(team.id)), 'A csapatok erőnyerő vagy szerencsés vesztes statisztikája eltér a fordulók történetétől.')
  return tournament
}

export function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }
export function getTeam(t: Tournament, id: string): Team { const team = t.teams.find(item => item.id === id); if (!team) throw new Error('A csapat nem található.'); return team }
function updated(t: Tournament, patch: Partial<Tournament>): Tournament { return TournamentSchema.parse({ ...t, ...patch, version: t.version + 1, updatedAt: Date.now() }) }
function cleanPlayers(values: Array<string | undefined>): string[] {
  return values.map(value => value?.trim() ?? '').filter(Boolean)
}
