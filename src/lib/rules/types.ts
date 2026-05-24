import { z } from 'zod';

export const FormatSchema = z.enum([
  'singles',
  'best_ball',
  'foursomes',
  'scramble_2',
  'scramble_4',
]);
export type Format = z.infer<typeof FormatSchema>;

export const TeamIdSchema = z.enum(['A', 'B']);
export type TeamId = z.infer<typeof TeamIdSchema>;

export const HolesPlayedSchema = z.enum(['front_9', 'back_9']);
export type HolesPlayed = z.infer<typeof HolesPlayedSchema>;

export const CourseSchema = z.object({
  rating: z.number(),
  slope: z.number().int().min(55).max(155),
  par: z.number().int().min(27).max(90),
  stroke_indices: z
    .array(z.number().int().min(1).max(18))
    .length(18)
    .refine(
      (arr) => new Set(arr).size === 18,
      { message: 'stroke_indices must be a permutation of 1..18' },
    ),
});
export type Course = z.infer<typeof CourseSchema>;

export const PlayerSchema = z.object({
  team: TeamIdSchema,
  course_hcp_unrounded: z.number(),
});
export type Player = z.infer<typeof PlayerSchema>;

const MatchInputBase = z.object({
  format: FormatSchema,
  players: z.array(PlayerSchema).min(2).max(8),
  course: CourseSchema,
});

export const MatchInputSchema = z.discriminatedUnion('holes', [
  MatchInputBase.extend({
    holes: z.literal(18),
    holes_played: z.undefined().optional(),
  }),
  MatchInputBase.extend({
    holes: z.literal(9),
    holes_played: HolesPlayedSchema,
  }),
]);
export type MatchInput = z.infer<typeof MatchInputSchema>;

export type PlayerAllocation = {
  team: TeamId;
  course_hcp_unrounded: number;
  playing_hcp: number;
  strokes_per_hole: number[]; // length 18; zeros on non-played holes for 9-hole matches
};

export type TeamAllocation = {
  team_playing_hcp: number;
  strokes_per_hole: number[]; // length 18
};

export type AllocationResult = {
  players: PlayerAllocation[];
  team_a?: TeamAllocation;
  team_b?: TeamAllocation;
};
