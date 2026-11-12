import type { Round } from './tournament'

export type PairingScore = { immediateRematches: number; repeatedMeetings: number }

/** Find a complete pairing. Small draws are optimized exactly; larger draws use bounded randomized local search. */
export function optimizePairings(ids: readonly string[], rounds: readonly Round[]): [string, string][] {
  if (ids.length % 2) throw new Error('A párosításhoz páros számú csapat szükséges.')
  if (new Set(ids).size !== ids.length) throw new Error('Egy csapat csak egyszer szerepelhet a fordulóban.')
  const history = new Map<string, number>()
  const immediate = new Set<string>()
  const immediatePairs: [string, string][] = []
  const key = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`
  const addImmediate = (a: string, b: string) => { const pair = key(a, b); if (!immediate.has(pair)) { immediate.add(pair); immediatePairs.push([a, b]) } }
  for (const round of rounds) for (const match of round.matches) {
    if (match.teamAId && match.teamBId && match.status !== 'bye') {
      const pair = key(match.teamAId, match.teamBId)
      history.set(pair, (history.get(pair) ?? 0) + 1)
    }
  }
  const previous = rounds.at(-1)
  if (previous) {
    for (const match of previous.matches) if (match.teamAId && match.teamBId && match.status !== 'bye') addImmediate(match.teamAId, match.teamBId)
    // A returning Lucky Loser just lost to the team that advanced from that match.
    if (previous.luckyLoserId) {
      const loss = previous.matches.find(match => match.status === 'completed' && match.teamAId && match.teamBId && match.winnerId !== previous.luckyLoserId && (match.teamAId === previous.luckyLoserId || match.teamBId === previous.luckyLoserId))
      if (loss?.teamAId && loss.teamBId) addImmediate(loss.teamAId, loss.teamBId)
    }
  }
  const cost = (a: string, b: string): PairingScore => ({ immediateRematches: immediate.has(key(a, b)) ? 1 : 0, repeatedMeetings: history.get(key(a, b)) ?? 0 })
  if (ids.length <= 18) return exactPairings(ids, cost)
  return heuristicPairings(ids, cost, immediatePairs)
}

function exactPairings(ids: readonly string[], cost: (a: string, b: string) => PairingScore): [string, string][] {
  const n = ids.length, full = (1 << n) - 1
  const scores = new Map<number, PairingScore>(), choices = new Map<number, number[]>()
  const solve = (mask: number): PairingScore => {
    if (!mask) return { immediateRematches: 0, repeatedMeetings: 0 }
    const cached = scores.get(mask); if (cached) return cached
    const firstBit = mask & -mask, first = 31 - Math.clz32(firstBit), rest = mask ^ firstBit
    let best: PairingScore | undefined, bestPartners: number[] = []
    for (let remaining = rest; remaining; remaining &= remaining - 1) {
      const otherBit = remaining & -remaining, other = 31 - Math.clz32(otherBit)
      const tail = solve(rest ^ otherBit), edge = cost(ids[first]!, ids[other]!)
      const candidate = { immediateRematches: tail.immediateRematches + edge.immediateRematches, repeatedMeetings: tail.repeatedMeetings + edge.repeatedMeetings }
      const order = compare(candidate, best)
      if (order < 0) { best = candidate; bestPartners = [other] }
      else if (order === 0) bestPartners.push(other)
    }
    scores.set(mask, best!); choices.set(mask, bestPartners); return best!
  }
  solve(full)
  let mask = full; const result: [string, string][] = []
  while (mask) {
    const firstBit = mask & -mask, first = 31 - Math.clz32(firstBit)
    const options = choices.get(mask) ?? []
    const other = options[secureIndex(options.length)]!
    result.push([ids[first]!, ids[other]!]); mask ^= firstBit | (1 << other)
  }
  return result
}

function heuristicPairings(ids: readonly string[], cost: (a: string, b: string) => PairingScore, immediatePairs: [string, string][]): [string, string][] {
  let champion: [string, string][] | null = null, championScore: PairingScore | undefined
  const guaranteedStart = pairAvoidingImmediate(immediatePairs, ids)
  if (guaranteedStart) {
    improveBySwaps(guaranteedStart, cost)
    champion = guaranteedStart
    championScore = totalScore(guaranteedStart, cost)
  }
  // Randomized starts retain variety; bounded attempts keep work polynomial and predictable up to 64 teams.
  for (let attempt = 0; attempt < 72; attempt++) {
    const remaining = shuffle(ids), pairs: [string, string][] = []
    while (remaining.length) {
      const a = remaining.shift()!
      let best = 0
      for (let i = 1; i < remaining.length; i++) if (compare(cost(a, remaining[i]!), cost(a, remaining[best]!)) < 0) best = i
      pairs.push([a, remaining.splice(best, 1)[0]!])
    }
    improveBySwaps(pairs, cost)
    const score = totalScore(pairs, cost), order = compare(score, championScore)
    if (order < 0) { champion = pairs; championScore = score }
    else if (order === 0 && secureIndex(2) === 0) champion = pairs
    if (championScore?.immediateRematches === 0 && championScore.repeatedMeetings === 0) break
  }
  return champion ?? []
}

/** Immediate opponents form disjoint pairs from the prior round. Re-pair across those pairs first. */
function pairAvoidingImmediate(immediatePairs: [string, string][], ids: readonly string[]): [string, string][] | null {
  const inPool = new Set(ids), groups = immediatePairs.filter(([a, b]) => inPool.has(a) && inPool.has(b)).map(([a, b]) => secureIndex(2) ? [a, b] as [string, string] : [b, a] as [string, string])
  const paired = new Set(groups.flat()), singles = shuffle(ids.filter(id => !paired.has(id)))
  if (groups.some(([a, b]) => a === b) || paired.size !== groups.length * 2) return null
  const result: [string, string][] = []
  if (groups.length >= 2) {
    const order = shuffle(groups)
    for (let index = 0; index < order.length; index++) result.push([order[index]![0], order[(index + 1) % order.length]![1]])
    while (singles.length) result.push([singles.shift()!, singles.shift()!])
    return result
  }
  if (groups.length === 1 && singles.length >= 2) {
    const [a, b] = groups[0]!
    result.push([a, singles.shift()!], [b, singles.shift()!])
    while (singles.length) result.push([singles.shift()!, singles.shift()!])
    return result
  }
  if (groups.length === 0) {
    while (singles.length) result.push([singles.shift()!, singles.shift()!])
    return result
  }
  return null
}

function improveBySwaps(pairs: [string, string][], cost: (a: string, b: string) => PairingScore) {
  for (let pass = 0; pass < 24; pass++) {
    const options: { i: number; j: number; pairs: [[string, string], [string, string]]; score: PairingScore }[] = []
    const current = totalScore(pairs, cost)
    for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
      const [a, b] = pairs[i]!, [c, d] = pairs[j]!
      for (const changed of [[[a, c], [b, d]], [[a, d], [b, c]]] as [[string, string], [string, string]][]) {
        const edge1 = cost(...changed[0]), edge2 = cost(...changed[1])
        const score = { immediateRematches: current.immediateRematches - cost(a, b).immediateRematches - cost(c, d).immediateRematches + edge1.immediateRematches + edge2.immediateRematches, repeatedMeetings: current.repeatedMeetings - cost(a, b).repeatedMeetings - cost(c, d).repeatedMeetings + edge1.repeatedMeetings + edge2.repeatedMeetings }
        if (compare(score, current) < 0) options.push({ i, j, pairs: changed, score })
      }
    }
    if (!options.length) return
    let bestScore = options[0]!.score
    for (const option of options) if (compare(option.score, bestScore) < 0) bestScore = option.score
    const best = options.filter(option => compare(option.score, bestScore) === 0)[secureIndex(options.filter(option => compare(option.score, bestScore) === 0).length)]!
    pairs[best.i] = best.pairs[0]; pairs[best.j] = best.pairs[1]
  }
}

function totalScore(pairs: readonly [string, string][], cost: (a: string, b: string) => PairingScore): PairingScore {
  return pairs.reduce((sum, [a, b]) => { const c = cost(a, b); return { immediateRematches: sum.immediateRematches + c.immediateRematches, repeatedMeetings: sum.repeatedMeetings + c.repeatedMeetings } }, { immediateRematches: 0, repeatedMeetings: 0 })
}
function compare(a: PairingScore, b?: PairingScore): number { return !b ? -1 : a.immediateRematches - b.immediateRematches || a.repeatedMeetings - b.repeatedMeetings }
function secureIndex(length: number): number {
  if (length < 1) throw new Error('Nincs választható párosítás.')
  const limit = Math.floor(0x1_0000_0000 / length) * length, word = new Uint32Array(1)
  do crypto.getRandomValues(word); while (word[0]! >= limit)
  return word[0]! % length
}
function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) { const j = secureIndex(i + 1); [result[i], result[j]] = [result[j]!, result[i]!] }
  return result
}
