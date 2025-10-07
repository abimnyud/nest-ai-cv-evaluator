import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class EvaluateRequestDto {
  @IsString()
  @IsNotEmpty()
  jobTitle: string;

  @IsUUID('4')
  @IsNotEmpty()
  cvDocumentId: string;

  @IsUUID('4')
  @IsNotEmpty()
  projectReportDocumentId: string;
}
