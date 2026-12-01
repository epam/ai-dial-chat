import { Module } from '@nestjs/common';
import { ThemeCatalogController } from './theme-catalog.controller';
import { ThemeController } from './theme.controller';
import { ThemeService } from './theme.service';

@Module({
  controllers: [ThemeController, ThemeCatalogController],
  providers: [ThemeService],
})
export class ThemesModule {}
