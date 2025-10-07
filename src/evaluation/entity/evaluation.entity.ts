import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { type EvaluationResult } from '../schema/evaluation-result.schema';
import { Document } from '../../document/entity/document.entity';

export enum JobState {
  QUEUED = 'queued',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

@Entity()
export class Evaluation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'simple-enum', enum: JobState })
  jobState: JobState;

  @ManyToOne(() => Document)
  @JoinColumn({ name: 'cv_document_id' })
  cvDocumentId: string;

  @ManyToOne(() => Document)
  @JoinColumn({ name: 'project_report_document_id' })
  projectReportDocumentId: string;

  @Column({ type: 'json', nullable: true })
  result: EvaluationResult;

  @Column({ type: 'varchar' })
  jobTitle: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  executionTime: number;

  @Column({ type: 'int', nullable: true })
  inputTokenCount: number;

  @Column({ type: 'int', nullable: true })
  outputTokenCount: number;

  @Column({ type: 'int', nullable: true })
  totalTokenCount: number;

  @CreateDateColumn()
  createdDate: Date;

  @UpdateDateColumn()
  updatedDate: Date;
}
