import { Test, TestingModule } from '@nestjs/testing';
import { EvaluationService } from './evaluation.service';
import { createMock } from '@golevelup/ts-jest';
import { Evaluation, JobState } from './entity/evaluation.entity';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import {
  EVALUATION_JOB_MAX_ATTEMPTS,
  EVALUATION_JOB_NAME,
  EVALUATION_QUEUE_NAME,
} from './constant/evaluation.constant';
import { Queue } from 'bullmq';
import { mockRepositoryFactory } from '../../test/helper/mock-repository-factory';
import { NotFoundException } from '@nestjs/common';

describe(EvaluationService.name, () => {
  let service: EvaluationService;
  let evaluationRepository: jest.Mocked<Repository<Evaluation>>;
  let evaluationQueue: jest.Mocked<Queue>;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EvaluationService,
        {
          provide: getRepositoryToken(Evaluation),
          useFactory: mockRepositoryFactory,
        },
        {
          provide: getQueueToken(EVALUATION_QUEUE_NAME),
          useValue: createMock<Queue>(),
        },
      ],
    }).compile();

    service = module.get<EvaluationService>(EvaluationService);
    evaluationRepository = module.get(getRepositoryToken(Evaluation));
    evaluationQueue = module.get(getQueueToken(EVALUATION_QUEUE_NAME));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe(EvaluationService.prototype.getResult.name, () => {
    it('should return evaluation job state data with queued status', async () => {
      const data = { id: 1, jobState: JobState.QUEUED };
      const createQueryBuilder = {
        select: () => createQueryBuilder,
        where: () => createQueryBuilder,
        getOne: () => data,
      };
      jest
        .spyOn(evaluationRepository, 'createQueryBuilder')
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        .mockImplementation(() => createQueryBuilder as any);

      const result = await service.getResult(1);

      expect(result).toStrictEqual({
        id: data.id,
        status: data.jobState,
        result: undefined,
      });
    });

    it('should return evaluation job state data with processing status', async () => {
      const data = { id: 1, jobState: JobState.PROCESSING };
      const createQueryBuilder = {
        select: () => createQueryBuilder,
        where: () => createQueryBuilder,
        getOne: () => data,
      };
      jest
        .spyOn(evaluationRepository, 'createQueryBuilder')
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        .mockImplementation(() => createQueryBuilder as any);

      const result = await service.getResult(1);

      expect(result).toStrictEqual({
        id: data.id,
        status: data.jobState,
        result: undefined,
      });
    });

    it('should not return evaluation job state data', async () => {
      const createQueryBuilder = {
        select: () => createQueryBuilder,
        where: () => createQueryBuilder,
        getOne: () => null,
      };
      try {
        jest
          .spyOn(evaluationRepository, 'createQueryBuilder')
          // eslint-disable-next-line @typescript-eslint/no-unsafe-return
          .mockImplementation(() => createQueryBuilder as any);

        await service.getResult(1);
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
      }
    });
  });

  describe(EvaluationService.prototype.evaluate.name, () => {
    const requestData = {
      cvDocumentId: 'cv_document',
      jobTitle: 'job_title',
      projectReportDocumentId: 'project_document',
    };
    const addQueueOptions = {
      attempts: EVALUATION_JOB_MAX_ATTEMPTS,
      backoff: {
        type: 'exponential',
        delay: 1000, // 1 seconds
      },
      removeOnComplete: true,
      removeOnFail: true,
    };

    it('should return evaluation job state data with queued status', async () => {
      const savedData = new Evaluation();
      savedData.id = 1;
      savedData.jobState = JobState.QUEUED;
      const createQueryBuilder = {
        select: () => createQueryBuilder,
        where: () => createQueryBuilder,
        andWhere: () => createQueryBuilder,
        setParameters: () => createQueryBuilder,
        getOne: () => null,
      };

      jest
        .spyOn(evaluationRepository, 'createQueryBuilder')
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        .mockImplementation(() => createQueryBuilder as any);

      evaluationRepository.save.mockImplementation(() =>
        Promise.resolve(savedData),
      );

      const result = await service.evaluate(requestData);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(evaluationQueue.add).toHaveBeenCalledWith(
        EVALUATION_JOB_NAME,
        {
          evaluationJobId: savedData.id,
          jobTitle: requestData.jobTitle,
          cvDocumentId: requestData.cvDocumentId,
          projectReportDocumentId: requestData.projectReportDocumentId,
        },
        addQueueOptions,
      );
      expect(result).toEqual({ id: savedData.id, status: savedData.jobState });
    });

    it('should early return existing evaluation job state data', async () => {
      const savedData = new Evaluation();
      savedData.id = 1;
      savedData.jobState = JobState.QUEUED;
      const createQueryBuilder = {
        select: () => createQueryBuilder,
        where: () => createQueryBuilder,
        andWhere: () => createQueryBuilder,
        setParameters: () => createQueryBuilder,
        getOne: () => savedData,
      };

      jest
        .spyOn(evaluationRepository, 'createQueryBuilder')
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        .mockImplementation(() => createQueryBuilder as any);

      const result = await service.evaluate(requestData);

      expect(result).toEqual({ id: savedData.id, status: savedData.jobState });
    });
  });
});
