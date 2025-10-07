import { BadRequestException, Injectable } from '@nestjs/common';
import { DocumentParserService } from '../document/document-parser/document-parser.service';
import crypto, { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { readFile } from 'fs';
import { Document } from '../document/entity/document.entity';
import PDFParse from 'pdf-parse';

@Injectable()
export class UploadService {
  constructor(
    private readonly documentParser: DocumentParserService,
    @InjectRepository(Document)
    private readonly documentRepository: Repository<Document>,
  ) {}

  generateHash(content: string | NodeJS.ArrayBufferView): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  async saveDocument(...document: Array<Pick<Document, 'filename' | 'path'>>) {
    const data = await this.documentRepository
      .createQueryBuilder()
      .insert()
      .into(Document)
      .values(
        document.flatMap((doc) =>
          doc ? { filename: doc.filename, path: doc.path } : [],
        ),
      )
      .execute();

    return data.identifiers.map((val: Pick<Document, 'id'>) => val.id);
  }

  async processCandidateDocuments(
    cvFile: Express.Multer.File,
    projectReportFile: Express.Multer.File,
  ) {
    const data = await this.saveDocument(
      { filename: cvFile.filename, path: cvFile.path },
      { filename: projectReportFile.filename, path: projectReportFile.path },
    );

    const [cvResult, projectReportResult] = await Promise.all([
      this.processCandidateCVDocument(cvFile),
      this.processCandidateProjectReportDocument(projectReportFile),
    ]);

    return {
      cv: {
        id: data[0],
        chunks: cvResult,
      },
      projectReport: {
        id: data[1],
        chunks: projectReportResult,
      },
    };
  }

  async processCandidateCVDocument(file: Express.Multer.File) {
    if (!file) return null;

    file.buffer = await new Promise((resolve, reject) =>
      readFile(file.path, (err, data) => {
        if (err) reject(err);

        resolve(data);
      }),
    );

    const pdfParse = await PDFParse(file.buffer);
    if (pdfParse.total === 0) {
      throw new BadRequestException(
        'PDF file has no pages and is considered empty.',
      );
    }

    const data = await this.documentParser.parseCVDocument(file);

    return data.map((chunk) => ({
      id: randomUUID() as string,
      content: chunk.content,
      metadata: {
        topic: chunk.topic,
      },
    }));
  }

  async processCandidateProjectReportDocument(file: Express.Multer.File) {
    if (!file) return null;

    file.buffer = await new Promise((resolve, reject) =>
      readFile(file.path, (err, data) => {
        if (err) reject(err);

        resolve(data);
      }),
    );

    const pdfParse = await PDFParse(file.buffer);
    if (pdfParse.total === 0) {
      throw new BadRequestException(
        'PDF file has no pages and is considered empty.',
      );
    }

    const data = await this.documentParser.parseProjectReportDocument(file);

    return data.map((chunk) => ({
      id: randomUUID() as string,
      content: chunk.content,
      metadata: {
        topic: chunk.topic,
      },
    }));
  }

  async processJobDescriptionDocument(
    file: Express.Multer.File,
  ): Promise<
    Array<{ id: string; content: string; metadata: Record<string, any> }>
  > {
    file.buffer = await new Promise((resolve, reject) =>
      readFile(file.path, (err, data) => {
        if (err) reject(err);

        resolve(data);
      }),
    );

    const pdfParse = await PDFParse(file.buffer);
    if (pdfParse.total === 0) {
      throw new BadRequestException(
        'PDF file has no pages and is considered empty.',
      );
    }

    const data = await this.documentParser.parseJobDescriptionDocument(file);

    const jobHeadline = [data.jobTitle, data.company].join('\n');
    const jobDescription = [
      data.description.descriptionDetail,
      data.description.descriptionItems.join('\n'),
      data.additionalInformation,
    ].join('\n');
    const jobRequirement = [
      data.requirement.requirementDetail,
      data.requirement.requirementItems.join('\n'),
    ].join('\n');
    const jobBenefit = data.benefits.join('\n');

    return [
      {
        id: randomUUID() as string,
        content: jobHeadline,
        metadata: {
          topic: 'job_headline',
        },
      },
      {
        id: randomUUID() as string,
        content: jobDescription,
        metadata: {
          topic: 'job_description',
        },
      },
      {
        id: randomUUID() as string,
        content: jobRequirement,
        metadata: {
          topic: 'job_requirement',
        },
      },
      {
        id: randomUUID() as string,
        content: jobBenefit,
        metadata: {
          topic: 'job_benefit',
        },
      },
    ];
  }

  async processScoringRubricDocument(
    file: Express.Multer.File,
  ): Promise<
    Array<{ id: string; content: string; metadata: Record<string, any> }>
  > {
    if (!file) return [];
    file.buffer = await new Promise((resolve, reject) =>
      readFile(file.path, (err, data) => {
        if (err) reject(err);

        resolve(data);
      }),
    );

    const pdfParse = await PDFParse(file.buffer);
    if (pdfParse.total === 0) {
      throw new BadRequestException(
        'PDF file has no pages and is considered empty.',
      );
    }

    const data = await this.documentParser.parseScoringRubricDocument(file);

    const cvScoring = JSON.stringify({ cvScoring: data.cvScoring });
    const projectScoring = JSON.stringify({
      projectScoring: data.projectScoring,
    });
    const overallSummary = JSON.stringify({
      overallEvaluation: data.overallEvaluation,
    });

    return [
      {
        id: randomUUID() as string,
        content: cvScoring,
        metadata: {
          topic: 'cv_scoring_rubric',
        },
      },
      {
        id: randomUUID() as string,
        content: projectScoring,
        metadata: {
          topic: 'project_scoring_rubric',
        },
      },
      {
        id: randomUUID() as string,
        content: overallSummary,
        metadata: {
          topic: 'summary_scoring_rubric',
        },
      },
    ];
  }

  async processCaseStudyDocument(file: Express.Multer.File) {
    if (!file) return [];

    file.buffer = await new Promise((resolve, reject) =>
      readFile(file.path, (err, data) => {
        if (err) reject(err);

        resolve(data);
      }),
    );

    const pdfParse = await PDFParse(file.buffer);
    if (pdfParse.total === 0) {
      throw new BadRequestException(
        'PDF file has no pages and is considered empty.',
      );
    }

    const data = await this.documentParser.parseCaseStudyDocument(file);

    return data.map((chunk) => ({
      id: randomUUID() as string,
      content: chunk.content,
      metadata: {
        topic: chunk.topic,
      },
    }));
  }
}
