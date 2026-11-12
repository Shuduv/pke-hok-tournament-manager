import type { Match, Tournament } from './tournament'

export type BracketEdgeKind = 'advance' | 'bye' | 'lucky-loser' | 'champion'
export type BracketEdge = { id: string; fromMatchId: string; toMatchId: string | null; teamId: string; kind: BracketEdgeKind }
export type BracketGraph = { rounds: Tournament['rounds']; edges: BracketEdge[]; championId: string | null; championFromMatchId: string | null }

/** A round is completed when every generated slot has a result; BYEs count as resolved slots, not played matches. */
export function completedRoundCount(tournament: Pick<Tournament, 'rounds'>): number {
  return tournament.rounds.filter(round => round.matches.length > 0 && round.matches.every(match => match.status !== 'pending')).length
}

export function playedMatchCount(tournament: Pick<Tournament, 'rounds' | 'thirdPlaceMatch'>): number {
  return tournament.rounds.reduce((total, round) => total + round.matches.filter(match => match.status === 'completed').length, 0) + (tournament.thirdPlaceMatch?.status === 'completed' ? 1 : 0)
}

/** Link only persisted team movement from a match to the match that team actually entered next. */
export function mapBracket(tournament: Pick<Tournament, 'rounds' | 'championId'>): BracketGraph {
  const edges: BracketEdge[] = []
  for (let roundIndex = 0; roundIndex < tournament.rounds.length - 1; roundIndex++) {
    const round = tournament.rounds[roundIndex]!
    const nextRound = tournament.rounds[roundIndex + 1]!
    for (const match of round.matches) {
      const advances: { teamId: string; kind: Exclude<BracketEdgeKind, 'champion'> }[] = []
      if (match.status === 'bye' && match.teamAId) advances.push({ teamId: match.teamAId, kind: 'bye' })
      else if (match.status === 'completed' && match.winnerId) advances.push({ teamId: match.winnerId, kind: 'advance' })
      const loserId = getLoserId(match)
      if (round.luckyLoserId && round.luckyLoserId === loserId) advances.push({ teamId: round.luckyLoserId, kind: 'lucky-loser' })
      for (const entrant of advances) {
        const destination = nextRound.matches.find(next => next.teamAId === entrant.teamId || next.teamBId === entrant.teamId)
        if (!destination) continue
        edges.push({ id: `${match.id}:${destination.id}:${entrant.teamId}`, fromMatchId: match.id, toMatchId: destination.id, teamId: entrant.teamId, kind: entrant.kind })
      }
    }
  }
  const championMatch = tournament.championId ? tournament.rounds.at(-1)?.matches.find(match => match.winnerId === tournament.championId) : undefined
  if (championMatch && tournament.championId) edges.push({ id: `${championMatch.id}:champion:${tournament.championId}`, fromMatchId: championMatch.id, toMatchId: null, teamId: tournament.championId, kind: 'champion' })
  return { rounds: tournament.rounds, edges, championId: tournament.championId, championFromMatchId: championMatch?.id ?? null }
}

function getLoserId(match: Match): string | null {
  if (match.status !== 'completed' || !match.winnerId) return null
  return match.teamAId === match.winnerId ? match.teamBId : match.teamAId
}
