import { Injectable, NotFoundException } from '@nestjs/common';
import { EvaluateRequestDto } from './dto/evaluate-request.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Evaluation, JobState } from './entity/evaluation.entity';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import {
  EVALUATION_JOB_MAX_ATTEMPTS,
  EVALUATION_JOB_NAME,
  EVALUATION_QUEUE_NAME,
} from './constant/evaluation.constant';
import { Queue } from 'bullmq';
import { EvaluationResult } from './schema/evaluation-result.schema';

@Injectable()
export class EvaluationService {
  constructor(
    @InjectRepository(Evaluation)
    private readonly evaluationRepository: Repository<Evaluation>,
    @InjectQueue(EVALUATION_QUEUE_NAME)
    private readonly evaluationQueue: Queue,
  ) {}

  async getResult(
    id: number,
  ): Promise<{ id: number; status: JobState; result: EvaluationResult }> {
    const data = await this.evaluationRepository
      .createQueryBuilder('evaluation')
      .select(['evaluation.id', 'evaluation.jobState', 'evaluation.result'])
      .where('evaluation.id = :id', { id })
      .getOne();

    if (!data) {
      throw new NotFoundException('Result not found');
    }

    return {
      id: data.id,
      status: data.jobState,
      result: data.result ?? undefined,
    };
  }

  async evaluate(body: EvaluateRequestDto) {
    const existingData = await this.evaluationRepository
      .createQueryBuilder('e')
      .select(['e.id', 'e.jobState'])
      .where('e.jobTitle = :jobTitle')
      .andWhere('e.cvDocumentId = :cvDocumentId')
      .andWhere('e.projectReportDocumentId = :projectReportDocumentId')
      .setParameters({
        jobTitle: body.jobTitle,
        cvDocumentId: body.cvDocumentId,
        projectReportDocumentId: body.projectReportDocumentId,
      })
      .getOne();

    /**
     * Early return if exactly the same evaluation request exists
     */
    if (existingData) {
      return {
        id: existingData.id,
        status: existingData.jobState,
      };
    }

    const data = await this.evaluationRepository.save({
      cvDocumentId: body.cvDocumentId,
      projectReportDocumentId: body.projectReportDocumentId,
      jobState: JobState.QUEUED,
      jobTitle: body.jobTitle,
    });

    /**
     * Add to queue
     */
    await this.evaluationQueue.add(
      EVALUATION_JOB_NAME,
      {
        evaluationJobId: data.id,
        jobTitle: body.jobTitle,
        cvDocumentId: body.cvDocumentId,
        projectReportDocumentId: body.projectReportDocumentId,
      },
      {
        attempts: EVALUATION_JOB_MAX_ATTEMPTS,
        backoff: {
          type: 'exponential',
          delay: 1000, // 1 seconds
        },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );

    return {
      id: data.id,
      status: data.jobState,
    };
  }
}
