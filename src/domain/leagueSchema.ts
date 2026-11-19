import { z } from 'zod'

export const LeagueMatchSchema = z.object({
  id: z.string().uuid(),
  teamAId: z.string().uuid(),
  teamBId: z.string().uuid(),
  sequence: z.number().int().positive(),
  status: z.enum(['pending', 'completed']),
  winnerId: z.string().uuid().nullable().default(null),
  scoreA: z.number().int().nonnegative().nullable().default(null),
  scoreB: z.number().int().nonnegative().nullable().default(null),
  completedAt: z.number().nullable().default(null),
  version: z.number().int().nonnegative().default(0)
})

export const SeriesGameSchema = z.object({
  winnerId: z.string().uuid(),
  scoreA: z.number().int().nonnegative().nullable().default(null),
  scoreB: z.number().int().nonnegative().nullable().default(null),
  completedAt: z.number()
})

export const FinalSeriesSchema = z.object({
  id: z.string().uuid(),
  teamAId: z.string().uuid(),
  teamBId: z.string().uuid(),
  bestOf: z.union([z.literal(1), z.literal(3), z.literal(5)]).default(1),
  status: z.enum(['pending', 'completed']),
  games: z.array(SeriesGameSchema).default([]),
  winnerId: z.string().uuid().nullable().default(null),
  completedAt: z.number().nullable().default(null),
  version: z.number().int().nonnegative().default(0)
})

export const TieBreakDecisionSchema = z.object({
  id: z.string().uuid(),
  teamIds: z.array(z.string().uuid()).min(2),
  orderedTeamIds: z.array(z.string().uuid()).min(2),
  decidedBy: z.string().min(1),
  decidedAt: z.number()
})

export const PlayoffArchiveSchema = z.object({
  id: z.string().uuid(),
  final: FinalSeriesSchema.nullable(),
  bronzeMatch: LeagueMatchSchema.nullable(),
  archivedAt: z.number(),
  archivedBy: z.string().min(1),
  reason: z.enum(['regular-season-result-corrected', 'regular-season-reopened'])
})

export const FinalSeriesHistorySchema = z.object({
  id: z.string().uuid(),
  final: FinalSeriesSchema,
  changedAt: z.number(),
  changedBy: z.string().min(1),
  reason: z.enum(['format-change', 'game-result-corrected'])
})

export const LeagueSchema = z.object({
  phase: z.enum(['setup', 'roundRobin', 'playoffs', 'completed']).default('setup'),
  matches: z.array(LeagueMatchSchema).default([]),
  bronzeEnabled: z.boolean().default(true),
  final: FinalSeriesSchema.nullable().default(null),
  bronzeMatch: LeagueMatchSchema.nullable().default(null),
  tieBreakDecisions: z.array(TieBreakDecisionSchema).default([]),
  playoffArchives: z.array(PlayoffArchiveSchema).default([]),
  finalHistory: z.array(FinalSeriesHistorySchema).default([])
})

export type LeagueMatch = z.infer<typeof LeagueMatchSchema>
export type SeriesGame = z.infer<typeof SeriesGameSchema>
export type FinalSeries = z.infer<typeof FinalSeriesSchema>
export type TieBreakDecision = z.infer<typeof TieBreakDecisionSchema>
export type PlayoffArchive = z.infer<typeof PlayoffArchiveSchema>
export type FinalSeriesHistory = z.infer<typeof FinalSeriesHistorySchema>
export type League = z.infer<typeof LeagueSchema>
