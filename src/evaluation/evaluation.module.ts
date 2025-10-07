import { Module } from '@nestjs/common';
import { EvaluationService } from './evaluation.service';
import { EvaluationController } from './evaluation.controller';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Evaluation } from './entity/evaluation.entity';
import { BullModule } from '@nestjs/bullmq';
import { EVALUATION_QUEUE_NAME } from './constant/evaluation.constant';
import { EvaluationConsumer } from './evaluation.consumer';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Evaluation]),
    BullModule.registerQueue({
      name: EVALUATION_QUEUE_NAME,
    }),
  ],
  providers: [EvaluationService, EvaluationConsumer],
  controllers: [EvaluationController],
})
export class EvaluationModule {}
