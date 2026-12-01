import { Module } from '@nestjs/common';
import {
  IMAGE_SEARCH_PROVIDER,
  type ImageSearchProvider,
} from '../search/search.types.js';
import { SearchModule } from '../search/search.module.js';
import { PartImageController } from './part-image.controller.js';
import { PART_IMAGE_SERVICE, PartImageService } from './part-image.service.js';

@Module({
  imports: [SearchModule],
  providers: [
    {
      provide: PART_IMAGE_SERVICE,
      inject: [IMAGE_SEARCH_PROVIDER],
      useFactory: (images: ImageSearchProvider) => new PartImageService(images),
    },
  ],
  controllers: [PartImageController],
})
export class PartImageModule {}
