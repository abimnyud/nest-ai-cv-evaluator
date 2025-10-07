import { Processor, WorkerHost } from '@nestjs/bullmq';
import {
  EVALUATION_JOB_MAX_ATTEMPTS,
  EVALUATION_JOB_NAME,
  EVALUATION_JOB_TIMEOUT,
  EVALUATION_QUEUE_NAME,
} from './constant/evaluation.constant';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Evaluation, JobState } from './entity/evaluation.entity';
import { Repository } from 'typeorm';
import { ChromaService } from '../database/chroma.service';
import {
  ContentListUnion,
  GenerateContentResponseUsageMetadata,
  GoogleGenAI,
  SchemaUnion,
  Type,
} from '@google/genai';
import { ConfigService } from '@nestjs/config';
import { EvaluateQueueJobDataDto } from './dto/evaluate-job-data.dto';
import { InternalServerErrorException, Logger } from '@nestjs/common';
import {
  CVEvaluationResult,
  cvEvaluationResultSchema,
  evaluationResultSchema,
  ProjectReportEvaluationResult,
  projectReportEvaluationResultSchema,
} from './schema/evaluation-result.schema';
import {
  CVSCoringRubric,
  cvScoringRubricSchema,
  ProjectReportScoringRubric,
  projectReportScoringRubricSchema,
} from '../document/document-parser/schema/parsed-document.schema';

@Processor(EVALUATION_QUEUE_NAME)
export class EvaluationConsumer extends WorkerHost {
  private readonly logger = new Logger(EvaluationConsumer.name);

  constructor(
    @InjectRepository(Evaluation)
    private readonly evaluationRepository: Repository<Evaluation>,
    private readonly chromaService: ChromaService,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async process(job: Job): Promise<any> {
    switch (job.name) {
      case EVALUATION_JOB_NAME: {
        await this.evaluate(
          job.data as EvaluateQueueJobDataDto,
          job.attemptsStarted,
        );
        break;
      }
    }
  }

  async evaluate(data: EvaluateQueueJobDataDto, attemptsStarted: number) {
    this.logger.log(`Processing evaluation job id: ${data.evaluationJobId}`);
    const start = performance.now();
    let inputTokenCount = 0;
    let outputTokenCount = 0;

    try {
      /**
       * Update database state processing
       */
      await this.evaluationRepository.update(
        {
          id: data.evaluationJobId,
        },
        {
          jobState: JobState.PROCESSING,
        },
      );

      const [candidateDocumentCollection, internalDocumentCollection] =
        await Promise.all([
          this.chromaService.getCollection({
            name: 'candidate_document',
          }),
          this.chromaService.getCollection({
            name: 'internal_document',
          }),
        ]);

      const [candidatesCv, candidatesProjectReport] = await Promise.all([
        candidateDocumentCollection.get({
          where: {
            documentId: data.cvDocumentId,
          },
        }),
        candidateDocumentCollection.get({
          where: {
            documentId: data.projectReportDocumentId,
          },
        }),
      ]);

      const jobDescription = await internalDocumentCollection.query({
        queryTexts: [
          `Job description, job requirement, and benefits for ${data.jobTitle}`,
          ...candidatesCv.documents.flatMap((doc) => doc ?? []),
        ],
        nResults: 3,
      });

      const jobListingId = jobDescription.metadatas[0][0]
        ?.jobListingId as string;

      const [
        cvScoringRubrics,
        projectScoringRubrics,
        caseStudyBrief,
        overallSummaryGuideline,
      ] = await Promise.all([
        internalDocumentCollection.query({
          queryTexts: ['CV Scoring rubrics json'],
          nResults: 1,
          where: {
            jobListingId,
          },
        }),
        internalDocumentCollection.query({
          queryTexts: ['Project report scoring rubrics json'],
          nResults: 1,
          where: {
            jobListingId,
          },
        }),
        internalDocumentCollection.query({
          queryTexts: [
            'Case study brief and project requirement',
            ...candidatesProjectReport.documents.flatMap((doc) => doc ?? []),
          ],
          nResults: 5,
          where: {
            jobListingId,
          },
        }),
        internalDocumentCollection.query({
          queryTexts: ['Overall evaluation'],
          nResults: 1,
          where: {
            jobListingId,
          },
        }),
      ]);

      const cvScoringText = cvScoringRubrics.documents[0][0] ?? '';
      const { data: cvScoringRubricObj, error: cvScoringParseError } =
        cvScoringRubricSchema.safeParse(JSON.parse(cvScoringText));

      const projectScoringText = projectScoringRubrics.documents[0][0] ?? '';
      const {
        data: projectReportScoringRubricObj,
        error: projectReportScoringParseError,
      } = projectReportScoringRubricSchema.safeParse(
        JSON.parse(projectScoringText),
      );

      if (cvScoringParseError) {
        this.logger.error(cvScoringParseError);
        throw new InternalServerErrorException(
          'Error parsing CV Scoring Rubrics',
        );
      }

      if (projectReportScoringParseError) {
        this.logger.error(projectReportScoringParseError);
        throw new InternalServerErrorException(
          'Error parsing Project Report Scoring Rubrics',
        );
      }

      this.logger.log('Evaluating CV and Project Report...');

      const [
        { data: cvResult, usageMetadata: cvResultUsage },
        { data: projectReportResult, usageMetadata: projectReportUsage },
      ] = await Promise.all([
        this.cvPrompting(
          jobDescription.documents.flatMap((doc) => doc).join('\n'),
          cvScoringRubricObj,
          candidatesCv.documents.flatMap((doc) => doc).join('\n'),
        ),
        this.projectReportPrompting(
          caseStudyBrief.documents.flatMap((doc) => doc).join('\n'),
          projectReportScoringRubricObj,
          candidatesProjectReport.documents.flatMap((doc) => doc).join('\n'),
        ),
      ]);

      if (cvResultUsage) {
        inputTokenCount += cvResultUsage.promptTokenCount ?? 0;
        outputTokenCount += cvResultUsage.candidatesTokenCount ?? 0;
      }

      if (projectReportUsage) {
        inputTokenCount += projectReportUsage.promptTokenCount ?? 0;
        outputTokenCount += projectReportUsage.candidatesTokenCount ?? 0;
      }

      /**
       * Weighting CV Scores
       */
      const [sumWeightedCVScores, sumCVScoreWeight] =
        cvScoringRubricObj.cvScoring.rubrics.reduce(
          (acc, curr, idx) => {
            acc[0] += cvResult.scores[idx].score * curr.weight;
            acc[1] += curr.weight;

            return acc;
          },
          [0, 0],
        );
      const cvScoreNormalizer =
        cvScoringRubricObj.cvScoring.scale.min /
        cvScoringRubricObj.cvScoring.scale.max;
      const cvMatchRate = parseFloat(
        ((sumWeightedCVScores / sumCVScoreWeight) * cvScoreNormalizer).toFixed(
          2,
        ),
      );

      /**
       * Weighting Project Report Scores (without normalized)
       */
      const [sumWeightedProjectReportScores, sumProjectReportScoreWeight] =
        projectReportScoringRubricObj.projectScoring.rubrics.reduce(
          (acc, curr, idx) => {
            acc[0] += projectReportResult.scores[idx].score * curr.weight;
            acc[1] += curr.weight;

            return acc;
          },
          [0, 0],
        );
      const projectScore = parseFloat(
        (sumWeightedProjectReportScores / sumProjectReportScoreWeight).toFixed(
          2,
        ),
      );

      /**
       * Final LLM Call
       */
      const summaryResult = await this.overallSummaryPrompting(
        JSON.stringify(cvResult),
        JSON.stringify(projectReportResult),
        overallSummaryGuideline.documents[0][0] as string,
      );

      if (summaryResult.usageMetadata) {
        inputTokenCount += summaryResult.usageMetadata.promptTokenCount ?? 0;
        outputTokenCount +=
          summaryResult.usageMetadata.candidatesTokenCount ?? 0;
      }

      const end = performance.now();
      const executionTime = parseFloat((end - start).toFixed(2));

      /**
       * Update database state to completed
       */
      await this.evaluationRepository.update(
        {
          id: data.evaluationJobId,
        },
        {
          result: {
            cv_match_rate: cvMatchRate,
            cv_feedback: cvResult.cv_feedback,
            project_score: projectScore,
            project_feedback: projectReportResult.project_feedback,
            overall_summary: summaryResult.data.overall_summary,
          },
          executionTime,
          inputTokenCount,
          outputTokenCount,
          totalTokenCount: inputTokenCount + outputTokenCount,
          jobState: JobState.COMPLETED,
        },
      );

      this.logger.log(
        `Finished processing evaluation job id: ${data.evaluationJobId}`,
      );
    } catch (error: unknown) {
      this.logger.log(`Error processing job id: ${data.evaluationJobId}`);
      this.logger.error(error);

      if (
        error instanceof DOMException &&
        error.name === 'TimeoutError' &&
        attemptsStarted < EVALUATION_JOB_MAX_ATTEMPTS
      ) {
        /**
         * Infer failed jobs after 3 times timeout
         */
        await this.evaluationRepository.update(
          {
            id: data.evaluationJobId,
          },
          {
            jobState: JobState.FAILED,
          },
        );
      } else {
        /**
         * Switch back to queued
         */
        await this.evaluationRepository.update(
          {
            id: data.evaluationJobId,
          },
          {
            jobState: JobState.QUEUED,
          },
        );
      }
    }
  }

  async cvPrompting(
    jobDescriptionContext: string,
    scoringRubricsContext: CVSCoringRubric,
    candidatesCvContext: string,
  ): Promise<{
    data: CVEvaluationResult;
    usageMetadata?: GenerateContentResponseUsageMetadata;
  }> {
    const result = await this.prompt(
      [
        {
          text: `
          You are an expert technical recruiter and hiring manager with years of experience in the industry. 
          Your task is to conduct a detailed, unbiased, and strict evaluation of a candidate's CV against a specific job description and a predefined scoring rubric. 
          You must be objective and base your analysis strictly on the provided documents.
        `,
        },
        {
          text: `--- Job Description Context --- \n${jobDescriptionContext}`,
        },
        {
          text: `--- Scoring Rubric Context --- \n${JSON.stringify(scoringRubricsContext)}`,
        },
        {
          text: `--- Candidate's CV Context --- \n${candidatesCvContext}`,
        },
        {
          text: `
        Your final output must be a single JSON object that follows this exact structure. The 'parameter' names should be extracted directly from the Scoring Rubric Context. The 'justification' on each scoring rubric needs to be contains strength, gaps, and recommendation.
        {
          "scores": [
            {
              "parameter": "Name of the first parameter from the rubric",
              "score": 0,
              "justification": "Your justification for the first parameter's score."
            },
            {
              "parameter": "Name of the second parameter from the rubric",
              "score": 0,
              "justification": "Your justification for the second parameter's score."
            },
            ...
          ],
          "cv_feedback": "Your overall feedback summary here."
        }
        `,
        },
      ],
      {
        type: Type.OBJECT,
        properties: {
          scores: {
            type: Type.ARRAY,
            minItems: scoringRubricsContext.cvScoring.rubrics.length,
            maxItems: scoringRubricsContext.cvScoring.rubrics.length,
            items: {
              type: Type.OBJECT,
              properties: {
                parameter: {
                  type: Type.STRING,
                  nullable: false,
                },
                score: {
                  type: Type.INTEGER,
                  nullable: false,
                },
                justification: {
                  type: Type.STRING,
                  nullable: false,
                },
              },
              required: ['parameter', 'score', 'justification'],
            },
          },
          cv_feedback: {
            type: Type.STRING,
          },
        },
        required: ['scores', 'cv_feedback'],
      },
    );

    if (!result.text) {
      throw new InternalServerErrorException('Failed to evaluate CV');
    }

    const { data, error } = cvEvaluationResultSchema.safeParse(
      JSON.parse(result.text),
    );

    if (error) {
      this.logger.error(error);
      throw new InternalServerErrorException(
        'Failed to parse evaluation result',
      );
    }

    return { data, usageMetadata: result.usageMetadata };
  }

  async projectReportPrompting(
    caseStudyBriefContext: string,
    scoringRubricsContext: ProjectReportScoringRubric,
    projectReportContext: string,
  ): Promise<{
    data: ProjectReportEvaluationResult;
    usageMetadata?: GenerateContentResponseUsageMetadata;
  }> {
    const result = await this.prompt(
      [
        {
          text: `
          You are an expert technical recruiter and hiring manager with years of experience in the industry. 
          Your task is to conduct a detailed, unbiased, and strict evaluation of a candidate's Project Report against a specific Case Study Brief and a predefined scoring rubric. 
          You must be objective and base your analysis strictly on the provided documents.
        `,
        },
        {
          text: `--- Case Study Brief Context --- \n${caseStudyBriefContext}`,
        },
        {
          text: `--- Scoring Rubric Context --- \n${JSON.stringify(scoringRubricsContext)}`,
        },
        {
          text: `--- Candidate's Project Report Context --- \n${projectReportContext}`,
        },
        {
          text: `
        Your final output must be a single JSON object that follows this exact structure. The 'parameter' names should be extracted directly from the Scoring Rubric Context. The 'justification' on each scoring rubric needs to be contains strength, gaps, and recommendation.
        {
          "scores": [
            {
              "parameter": "Name of the first parameter from the rubric",
              "score": 0,
              "justification": "Your justification for the first parameter's score."
            },
            {
              "parameter": "Name of the second parameter from the rubric",
              "score": 0,
              "justification": "Your justification for the second parameter's score."
            },
            ...
          ],
          "project_feedback": "Your overall feedback summary here."
        }
        `,
        },
      ],
      {
        type: Type.OBJECT,
        properties: {
          scores: {
            type: Type.ARRAY,
            minItems: scoringRubricsContext.projectScoring.rubrics.length,
            maxItems: scoringRubricsContext.projectScoring.rubrics.length,
            items: {
              type: Type.OBJECT,
              properties: {
                parameter: {
                  type: Type.STRING,
                  nullable: false,
                },
                score: {
                  type: Type.INTEGER,
                  nullable: false,
                },
                justification: {
                  type: Type.STRING,
                  nullable: false,
                },
              },
              required: ['parameter', 'score', 'justification'],
            },
          },
          project_feedback: {
            type: Type.STRING,
          },
        },
        required: ['scores', 'project_feedback'],
      },
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to evaluate project report',
      );
    }

    const { data, error } = projectReportEvaluationResultSchema.safeParse(
      JSON.parse(result.text),
    );

    if (error) {
      this.logger.error(error);
      throw new InternalServerErrorException(
        'Failed to parse evaluation result',
      );
    }

    return { data, usageMetadata: result.usageMetadata };
  }

  async overallSummaryPrompting(
    cvEvaluationResultContext: string,
    projectEvaluationResultContext: string,
    overallEvaluationContext: string,
  ): Promise<{
    data: { overall_summary: string };
    usageMetadata?: GenerateContentResponseUsageMetadata;
  }> {
    const result = await this.prompt(
      [
        {
          text: `
          You are an expert technical recruiter and hiring manager, responsible for making the final hiring decision. 
          Your task is to synthesize the detailed evaluations of a candidate's CV and their project report into a concise, high-level executive summary. 
          Your summary should be decisive and clear.

          You will be provided with three pieces of information, including the guidelines for the final summary, the detailed CV evaluation report (in JSON format), and the detailed project evaluation report (in JSON format).

          Your goal is to perform the following tasks:
          1. Analyze both evaluation reports to understand the candidate's performance.
          2. Based on the provided guidelines, write a concise overall summary that highlight the candidate's key strengths, identify any significant gaps, and provide a clear hiring recommendation.
          3. You MUST return your response as a single, valid JSON object with one key: overall_summary. The value should be the summary text as a single string.

          Here are the documents for your analysis:
        `,
        },
        {
          text: `--- Summary Guidelines --- \n${overallEvaluationContext}`,
        },
        {
          text: `--- CV Evaluation Report --- \n${cvEvaluationResultContext}`,
        },
        {
          text: `--- Project Evaluation Report --- \n${projectEvaluationResultContext}`,
        },
      ],
      {
        type: Type.OBJECT,
        properties: {
          overall_summary: {
            type: Type.STRING,
          },
        },
        required: ['overall_summary'],
      },
    );

    if (!result.text) {
      throw new InternalServerErrorException(
        'Failed to evaluate overall report',
      );
    }

    const { data, error } = evaluationResultSchema
      .omit({
        cv_match_rate: true,
        project_score: true,
        project_feedback: true,
        cv_feedback: true,
      })
      .safeParse(JSON.parse(result.text));

    if (error) {
      this.logger.error(error);
      throw new InternalServerErrorException(
        'Failed to parse evaluation result',
      );
    }

    return { data, usageMetadata: result.usageMetadata };
  }

  async prompt(contents: ContentListUnion, responseSchema?: SchemaUnion) {
    const ai = new GoogleGenAI({
      apiKey: this.config.get<string>('GEMINI_API_KEY'),
    });

    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash-lite',
      contents,
      config: {
        responseMimeType: 'application/json',
        responseSchema,
        temperature: 0.2,
        abortSignal: AbortSignal.timeout(EVALUATION_JOB_TIMEOUT),
      },
    });

    return result;
  }
}
