import { Module } from '@nestjs/common';
import { BucketService } from '../auth/bucket/bucket.service';
import { MetadataGenerationController } from './metadata-generation.controller';
import { MetadataGenerationService } from './metadata-generation.service';

@Module({
  controllers: [MetadataGenerationController],
  providers: [MetadataGenerationService, BucketService],
})
export class MetadataGenerationModule {}
