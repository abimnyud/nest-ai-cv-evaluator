import { BadRequestException, Module } from '@nestjs/common';
import { UploadService } from './upload.service';
import { UploadController } from './upload.controller';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DocumentParserModule } from '../document/document-parser/document-parser.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Evaluation } from '../evaluation/entity/evaluation.entity';
import { MulterModule } from '@nestjs/platform-express';
import { extname } from 'path';
import { diskStorage } from 'multer';
import { Document } from '../document/entity/document.entity';

@Module({
  imports: [
    ConfigModule,
    MulterModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        storage: diskStorage({
          destination: config.get<string>('MULTER_DESTINATION'),
          filename: (_, file, callback) => {
            const uniqueSuffix = Date.now();
            const fileExt = extname(file.originalname);
            const fileName = `${file.fieldname}-${uniqueSuffix}${fileExt}`;

            callback(null, fileName);
          },
        }),
        limits: {
          fileSize: 1024 * 1024 * 5, // 2MB limit
        },
        fileFilter: (_, file, callback) => {
          if (file.mimetype !== 'application/pdf') {
            return callback(
              new BadRequestException(
                `Validation failed (current file type is ${file.mimetype}, expected type is application/pdf)`,
              ),
              false,
            );
          }

          return callback(null, true);
        },
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([Evaluation, Document]),
    DocumentParserModule,
  ],
  providers: [UploadService],
  controllers: [UploadController],
})
export class UploadModule {}
