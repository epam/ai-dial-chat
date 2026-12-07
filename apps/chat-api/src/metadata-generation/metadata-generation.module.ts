import { Module } from '@nestjs/common';
import { MetadataGenerationController } from './metadata-generation.controller';
import { MetadataGenerationService } from './metadata-generation.service';

@Module({
  controllers: [MetadataGenerationController],
  providers: [MetadataGenerationService],
})
export class MetadataGenerationModule {}
