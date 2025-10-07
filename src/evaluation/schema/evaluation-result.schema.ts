import z from 'zod';

export const scoringItemSchema = z.object({
  parameter: z.string(),
  score: z.number(),
  justification: z.string(),
});

export const cvEvaluationResultSchema = z.object({
  scores: z.array(scoringItemSchema),
  cv_feedback: z.string(),
});
export type CVEvaluationResult = z.infer<typeof cvEvaluationResultSchema>;

export const projectReportEvaluationResultSchema = z.object({
  scores: z.array(scoringItemSchema),
  project_feedback: z.string(),
});
export type ProjectReportEvaluationResult = z.infer<
  typeof projectReportEvaluationResultSchema
>;

export const evaluationResultSchema = z.object({
  cv_match_rate: z.number(),
  cv_feedback: z.string(),
  project_score: z.number(),
  project_feedback: z.string(),
  overall_summary: z.string(),
});
export type EvaluationResult = z.infer<typeof evaluationResultSchema>;
