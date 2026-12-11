import { Module } from '@nestjs/common';
import { ThemeAssetController } from './theme-asset.controller';
import { ThemeAssetService } from './theme-asset.service';
import { ThemeCatalogController } from './theme-catalog.controller';
import { ThemeController } from './theme.controller';
import { ThemeService } from './theme.service';

@Module({
  controllers: [ThemeController, ThemeCatalogController, ThemeAssetController],
  providers: [ThemeService, ThemeAssetService],
})
export class ThemesModule {}
