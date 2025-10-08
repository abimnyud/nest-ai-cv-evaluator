import {
  BadRequestException,
  Controller,
  InternalServerErrorException,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ChromaService } from '../database/chroma.service';
import { UploadService } from './upload.service';
import { randomUUID } from 'crypto';

@Controller('upload')
export class UploadController {
  constructor(
    private readonly chromaService: ChromaService,
    private readonly uploadService: UploadService,
  ) {}

  @Post()
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'cv', maxCount: 1 },
      { name: 'project_report', maxCount: 1 },
    ]),
  )
  async uploadCandidatesDocument(
    @UploadedFiles()
    files: {
      cv: Express.Multer.File[];
      project_report: Express.Multer.File[];
    },
  ): Promise<{ cvDocumentId: string; projectReportDocumentId: string }> {
    if (!files || (!files.cv && !files.project_report)) {
      throw new BadRequestException(
        'CV and Project Report document is required',
      );
    }

    const result = await this.uploadService.processCandidateDocuments(
      files.cv?.[0],
      files.project_report?.[0],
    );

    const collection = await this.chromaService.getOrCreateCollection({
      name: 'candidate_document',
    });

    const cvData = result.cv.chunks?.reduce(
      (acc, curr) => {
        acc['ids'].push(curr.id);
        acc['documents'].push(curr.content);
        acc['metadatas'].push({
          ...curr.metadata,
          documentId: result.cv.id,
        });

        return acc;
      },
      {
        ids: [] as Array<string>,
        documents: [] as Array<string>,
        metadatas: [] as Array<Record<string, any>>,
      },
    );

    const projectReportData = result.projectReport.chunks?.reduce(
      (acc, curr) => {
        acc['ids'].push(curr.id);
        acc['documents'].push(curr.content);
        acc['metadatas'].push({
          ...curr.metadata,
          documentId: result.projectReport.id,
        });

        return acc;
      },
      {
        ids: [] as Array<string>,
        documents: [] as Array<string>,
        metadatas: [] as Array<Record<string, any>>,
      },
    );

    if (cvData && projectReportData) {
      await collection.add({
        ids: [...cvData.ids, ...projectReportData.ids],
        documents: [...cvData.documents, ...projectReportData.documents],
        metadatas: [...cvData.metadatas, ...projectReportData.metadatas],
      });
    }

    return {
      cvDocumentId: result.cv.id,
      projectReportDocumentId: result.projectReport.id,
    };
  }

  @Post('/internal-documents')
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'job_description', maxCount: 1 },
      { name: 'case_study', maxCount: 1 },
      { name: 'scoring_rubric', maxCount: 1 },
    ]),
  )
  async uploadInternalDocument(
    @UploadedFiles()
    files: {
      job_description: Express.Multer.File[];
      case_study: Express.Multer.File[];
      scoring_rubric: Express.Multer.File[];
    },
  ) {
    let documentId: string = '';
    try {
      const uuid = randomUUID();

      const documentToSave = [
        {
          filename: files.job_description[0].filename,
          path: files.job_description[0].path,
        },
        files.case_study && {
          filename: files.case_study[0].filename,
          path: files.case_study[0].path,
        },
        files.scoring_rubric && {
          filename: files.scoring_rubric[0].filename,
          path: files.scoring_rubric[0].path,
        },
      ].flatMap((file) => (file ? [file] : []));

      const documents = await this.uploadService.saveDocument(
        ...documentToSave,
      );

      documentId = documents[0];

      const jobDescriptionResult =
        await this.uploadService.processJobDescriptionDocument(
          files.job_description[0],
        );

      const jobDescriptionDocuments = jobDescriptionResult.reduce(
        (acc, curr) => {
          acc['ids'].push(curr.id);
          acc['documents'].push(curr.content);
          acc['metadatas'].push({
            ...curr.metadata,
            jobListingId: uuid,
            documentId: documents[0],
          });

          return acc;
        },
        {
          ids: [] as Array<string>,
          documents: [] as Array<string>,
          metadatas: [] as Array<Record<string, any>>,
        },
      );

      const collection = await this.chromaService.getOrCreateCollection({
        name: 'internal_document',
      });

      const [scoringRubricResult, caseStudyResult] = await Promise.allSettled([
        this.uploadService.processScoringRubricDocument(
          files.scoring_rubric?.[0],
        ),
        this.uploadService.processCaseStudyDocument(files.case_study?.[0]),
      ]);

      let scoringRubricData: {
        ids: Array<string>;
        documents: Array<string>;
        metadatas: Array<Record<string, any>>;
      } = { ids: [], documents: [], metadatas: [] };
      if (scoringRubricResult.status === 'fulfilled') {
        scoringRubricData = scoringRubricResult.value.reduce((acc, curr) => {
          acc['ids'].push(curr.id);
          acc['documents'].push(curr.content);
          acc['metadatas'].push({
            ...curr.metadata,
            jobListingId: uuid,
            documentId: documents[1],
          });

          return acc;
        }, scoringRubricData);
      }

      let caseStudyData: {
        ids: Array<string>;
        documents: Array<string>;
        metadatas: Array<Record<string, any>>;
      } = { ids: [], documents: [], metadatas: [] };
      if (caseStudyResult.status === 'fulfilled') {
        caseStudyData = caseStudyResult.value.reduce((acc, curr) => {
          acc['ids'].push(curr.id);
          acc['documents'].push(curr.content);
          acc['metadatas'].push({
            ...curr.metadata,
            jobListingId: uuid,
            documentId: documents[2],
          });

          return acc;
        }, caseStudyData);
      }

      await collection.add({
        ids: [
          ...jobDescriptionDocuments.ids,
          ...scoringRubricData.ids,
          ...caseStudyData.ids,
        ],
        documents: [
          ...jobDescriptionDocuments.documents,
          ...scoringRubricData.documents,
          ...caseStudyData.documents,
        ],
        metadatas: [
          ...jobDescriptionDocuments.metadatas,
          ...scoringRubricData.metadatas,
          ...caseStudyData.metadatas,
        ],
      });

      return true;
    } catch (error) {
      console.error(error);

      await this.uploadService.cleanupSavedDocumentById(documentId);

      throw new InternalServerErrorException(
        'Failed to process internal documents',
      );
    }
  }
}
