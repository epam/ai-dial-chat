import { Module } from '@nestjs/common';
import { AppConfigModule } from '../app-config/app-config.module';
import { ConsentController } from './consent.controller';
import { ConsentService } from './consent.service';

@Module({
  imports: [AppConfigModule],
  controllers: [ConsentController],
  providers: [ConsentService],
})
export class ConsentModule {}
