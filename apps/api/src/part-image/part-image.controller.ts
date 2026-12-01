import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Get,
  Inject,
  Logger,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  PART_IMAGE_SERVICE,
  type PartImageService,
} from './part-image.service.js';

const MAX_BRAND_LENGTH = 60;
const MIN_NUMBER_LENGTH = 3;
const MAX_NUMBER_LENGTH = 40;

const brandSchema = z.string().trim().min(1).max(MAX_BRAND_LENGTH);
const numberSchema = z
  .string()
  .trim()
  .min(MIN_NUMBER_LENGTH)
  .max(MAX_NUMBER_LENGTH);

export interface PartImageResponse {
  /** Unverified pictures from the web: they may not show exactly this part. */
  readonly images: readonly string[];
}

function parseQuery<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException(`Invalid query parameter: ${name}`);
  }
  return parsed.data;
}

@Controller('part-image')
export class PartImageController {
  private readonly logger = new Logger(PartImageController.name);

  constructor(
    @Inject(PART_IMAGE_SERVICE) private readonly service: PartImageService,
  ) {}

  @Get()
  async partImage(
    @Query('brand') brand: unknown,
    @Query('number') number: unknown,
  ): Promise<PartImageResponse> {
    const parsedBrand = parseQuery(brandSchema, brand, 'brand');
    const parsedNumber = parseQuery(numberSchema, number, 'number');

    try {
      return { images: await this.service.find(parsedBrand, parsedNumber) };
    } catch (error: unknown) {
      // Details (which may name the provider or its key status) stay in the server log.
      this.logger.warn(
        `Image search failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BadGatewayException(
        'Part pictures are temporarily unavailable',
      );
    }
  }
}
