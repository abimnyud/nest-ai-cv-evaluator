import { EvaluateRequestDto } from './evaluate-request.dto';

export class EvaluateQueueJobDataDto extends EvaluateRequestDto {
  evaluationJobId: number;
}
