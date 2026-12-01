import {
  BadGatewayException,
  BadRequestException,
  Controller,
  Get,
  Inject,
  Logger,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  type ArticleMatch,
  type CatalogMake,
  type CatalogModel,
  type CatalogProduct,
  type CatalogSource,
  type CatalogVehicle,
  type VehicleArticle,
  CATALOG_SOURCE,
  CatalogUnavailableError,
} from './catalog.types.js';

const MAX_OE_LENGTH = 40;

const idSchema = z.coerce.number().int().positive();
const oeSchema = z.string().trim().min(5).max(MAX_OE_LENGTH);

function parseQuery<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException(`Invalid query parameter: ${name}`);
  }
  return parsed.data;
}

@Controller('catalog')
export class CatalogController {
  private readonly logger = new Logger(CatalogController.name);

  constructor(
    @Inject(CATALOG_SOURCE) private readonly catalog: CatalogSource,
  ) {}

  @Get('makes')
  makes(): Promise<readonly CatalogMake[]> {
    return this.guard(() => this.catalog.listMakes());
  }

  @Get('models')
  models(@Query('makeId') makeId: unknown): Promise<readonly CatalogModel[]> {
    const id = parseQuery(idSchema, makeId, 'makeId');
    return this.guard(() => this.catalog.listModels(id));
  }

  @Get('vehicles')
  vehicles(
    @Query('modelId') modelId: unknown,
  ): Promise<readonly CatalogVehicle[]> {
    const id = parseQuery(idSchema, modelId, 'modelId');
    return this.guard(() => this.catalog.listVehicles(id));
  }

  @Get('products')
  products(
    @Query('vehicleId') vehicleId: unknown,
  ): Promise<readonly CatalogProduct[]> {
    const id = parseQuery(idSchema, vehicleId, 'vehicleId');
    return this.guard(() => this.catalog.listProducts(id));
  }

  @Get('parts')
  parts(
    @Query('vehicleId') vehicleId: unknown,
    @Query('productId') productId: unknown,
  ): Promise<readonly VehicleArticle[]> {
    const vehicle = parseQuery(idSchema, vehicleId, 'vehicleId');
    const product = parseQuery(idSchema, productId, 'productId');
    return this.guard(() => this.catalog.listVehicleArticles(vehicle, product));
  }

  @Get('articles')
  articles(
    @Query('oe') oe: unknown,
    @Query('vehicleId') vehicleId: unknown,
  ): Promise<readonly ArticleMatch[]> {
    const number = parseQuery(oeSchema, oe, 'oe');
    const vehicle =
      vehicleId === undefined
        ? undefined
        : parseQuery(idSchema, vehicleId, 'vehicleId');
    return this.guard(() => this.catalog.findArticlesByOe(number, vehicle));
  }

  /** Turns catalog failures into clean HTTP errors; details only go to the server log. */
  private async guard<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error: unknown) {
      if (error instanceof CatalogUnavailableError) {
        throw new ServiceUnavailableException(
          'The parts catalog is not configured',
        );
      }
      this.logger.error(
        `Catalog query failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BadGatewayException(
        'The parts catalog is temporarily unavailable',
      );
    }
  }
}
