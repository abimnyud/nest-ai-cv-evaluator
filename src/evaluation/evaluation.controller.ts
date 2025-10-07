import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ChromaService } from '../database/chroma.service';
import { EvaluateRequestDto } from './dto/evaluate-request.dto';
import { EvaluationService } from './evaluation.service';

@Controller()
export class EvaluationController {
  constructor(
    private readonly chromaService: ChromaService,
    private readonly evaluationService: EvaluationService,
  ) {}

  @Get('/result/:id')
  async getResult(@Param('id', ParseIntPipe) id: number) {
    return this.evaluationService.getResult(id);
  }

  @Post('/evaluate')
  async evaluate(@Body() body: EvaluateRequestDto) {
    return this.evaluationService.evaluate(body);
  }
}
