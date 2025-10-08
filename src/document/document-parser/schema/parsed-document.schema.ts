import z from 'zod';

export const jobDescriptionSchema = z.object({
  jobTitle: z.string(),
  company: z.string(),
  description: z.object({
    descriptionDetail: z.string(),
    descriptionItems: z.array(z.string()),
  }),
  requirement: z.object({
    requirementDetail: z.string(),
    requirementItems: z.array(z.string()),
  }),
  benefits: z.array(z.string()).nullable(),
  additionalInformation: z.string().nullable(),
});
export type JobDescription = z.infer<typeof jobDescriptionSchema>;

export const rubricsSchema = z.object({
  description: z.string(),
  parameter: z.string(),
  scoringGuide: z.string(),
  weight: z.number(),
});

export const scoringSchema = z.object({
  rubrics: z.array(rubricsSchema),
  scale: z.object({
    min: z.number(),
    max: z.number(),
  }),
});

export const cvScoringRubricSchema = z.object({
  cvScoring: scoringSchema,
});
export type CVSCoringRubric = z.infer<typeof cvScoringRubricSchema>;

export const projectReportScoringRubricSchema = z.object({
  projectScoring: scoringSchema,
});
export type ProjectReportScoringRubric = z.infer<
  typeof projectReportScoringRubricSchema
>;

export const scoringRubricSchema = z.object({
  cvScoring: scoringSchema,
  projectScoring: scoringSchema,
  overallEvaluation: z.object({
    cvMatchRate: z.object({
      criteria: z.string(),
    }),
    overallSummary: z.object({
      criteria: z.string(),
    }),
    projectScore: z.object({
      criteria: z.string(),
    }),
  }),
});

const sectionChunkSchema = z.object({
  content: z.string(),
  topic: z.string(),
});

export const caseStudySchema = z.array(sectionChunkSchema);

export const cvSchema = z.array(sectionChunkSchema);
export const projectReportSchema = z.array(sectionChunkSchema);
