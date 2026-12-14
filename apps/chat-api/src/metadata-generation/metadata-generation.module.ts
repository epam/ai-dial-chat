import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MetadataGenerationController } from './metadata-generation.controller';
import { MetadataGenerationService } from './metadata-generation.service';

@Module({
  imports: [AuthModule],
  controllers: [MetadataGenerationController],
  providers: [MetadataGenerationService],
})
export class MetadataGenerationModule {}
