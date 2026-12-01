import {
  MIN_PART_NUMBER_LENGTH,
  normalizePartNumber,
} from '../verification/part-number.js';
import {
  type ArticleMatch,
  type CatalogMake,
  type CatalogModel,
  type CatalogSource,
  type CatalogVehicle,
  CatalogUnavailableError,
} from './catalog.types.js';
import type { SqlExecutor, SqlRow } from './sql-executor.js';

const MAX_VEHICLES = 500;
const MAX_ARTICLES = 300;

const ATTRIBUTE_TYPES = [
  'Power',
  'Capacity_Technical',
  'Capacity_Tax',
  'FuelType',
  'EngineCode',
  'BodyType',
  'DriveType',
] as const;

const KILOWATTS = /^(\d+(?:[.,]\d+)?)\s*kW$/i;
const CUBIC_CENTIMETRES = /^(\d+)\s*ccm$/i;

function toNumber(value: unknown): number {
  return Number(value);
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint')
    return String(value);
  return '';
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

type Attributes = Map<number, { type: string; value: string }[]>;

function groupAttributes(rows: readonly SqlRow[]): Attributes {
  const grouped: Attributes = new Map();
  for (const row of rows) {
    const id = toNumber(row.passangercarid);
    const list = grouped.get(id) ?? [];
    list.push({
      type: toText(row.attributetype),
      value: toText(row.displayvalue),
    });
    grouped.set(id, list);
  }
  return grouped;
}

function firstMatch<T>(
  attributes: readonly { type: string; value: string }[],
  types: readonly string[],
  parse: (value: string) => T | undefined,
): T | undefined {
  for (const type of types) {
    for (const attribute of attributes) {
      if (attribute.type !== type) continue;
      const parsed = parse(attribute.value);
      if (parsed !== undefined) return parsed;
    }
  }
  return undefined;
}

function buildVehicle(row: SqlRow, attributes: Attributes): CatalogVehicle {
  const id = toNumber(row.id);
  const list = attributes.get(id) ?? [];

  const powerKw = firstMatch(list, ['Power'], (value) => {
    const match = KILOWATTS.exec(value);
    return match ? Number(match[1].replace(',', '.')) : undefined;
  });
  const capacityCcm = firstMatch(
    list,
    ['Capacity_Technical', 'Capacity_Tax'],
    (value) => {
      const match = CUBIC_CENTIMETRES.exec(value);
      return match ? Number(match[1]) : undefined;
    },
  );
  const fuel = firstMatch(list, ['FuelType'], (value) => value);
  const body = firstMatch(list, ['BodyType'], (value) => value);
  const drive = firstMatch(list, ['DriveType'], (value) => value);
  const engineCodes = [
    ...new Set(
      list
        .filter((attribute) => attribute.type === 'EngineCode')
        .map((attribute) => attribute.value),
    ),
  ];

  return {
    id,
    name: toText(row.fulldescription),
    years: toText(row.constructioninterval),
    ...(powerKw === undefined ? {} : { powerKw }),
    ...(capacityCcm === undefined ? {} : { capacityCcm }),
    ...(fuel === undefined ? {} : { fuel }),
    engineCodes,
    ...(body === undefined ? {} : { body }),
    ...(drive === undefined ? {} : { drive }),
  };
}

function dedupeArticles(rows: readonly SqlRow[]): ArticleMatch[] {
  const seen = new Map<string, ArticleMatch>();
  for (const row of rows) {
    const supplierId = toNumber(row.supplierid);
    const articleNumber = toText(row.article);
    const key = `${supplierId}|${articleNumber}`;
    if (!seen.has(key)) {
      seen.set(key, {
        supplierId,
        supplier: toText(row.supplier),
        articleNumber,
        fitsVehicle: null,
      });
    }
  }
  return [...seen.values()];
}

/** Reads the TecDoc catalog from the MySQL database sold by auto-db.pro. Read-only. */
export class TecDocSqlSource implements CatalogSource {
  private makes: Promise<readonly CatalogMake[]> | null = null;

  constructor(private readonly executor: SqlExecutor) {}

  listMakes(): Promise<readonly CatalogMake[]> {
    // Makes rarely change: load once, but retry after a failure.
    this.makes ??= this.loadMakes().catch((error: unknown) => {
      this.makes = null;
      throw error;
    });
    return this.makes;
  }

  async listModels(makeId: number): Promise<readonly CatalogModel[]> {
    const rows = await this.executor.query(
      `SELECT id, description, constructioninterval FROM models
       WHERE manufacturerid = ? AND ispassengercar = 1
       ORDER BY description`,
      [makeId],
    );
    return rows.map((row) => ({
      id: toNumber(row.id),
      name: toText(row.description),
      years: toText(row.constructioninterval),
    }));
  }

  async listVehicles(modelId: number): Promise<readonly CatalogVehicle[]> {
    const cars = await this.executor.query(
      `SELECT id, fulldescription, constructioninterval FROM passanger_cars
       WHERE modelid = ? AND ispassengercar = 1
       ORDER BY fulldescription LIMIT ${MAX_VEHICLES}`,
      [modelId],
    );
    if (cars.length === 0) return [];

    const ids = cars.map((car) => toNumber(car.id));
    const types = ATTRIBUTE_TYPES.map((type) => `'${type}'`).join(', ');
    const attributeRows = await this.executor.query(
      `SELECT passangercarid, attributetype, displayvalue FROM passanger_car_attributes
       WHERE passangercarid IN (${placeholders(ids.length)}) AND attributetype IN (${types})`,
      ids,
    );

    const attributes = groupAttributes(attributeRows);
    return cars.map((car) => buildVehicle(car, attributes));
  }

  async findArticlesByOe(
    oeNumber: string,
    vehicleId?: number,
  ): Promise<readonly ArticleMatch[]> {
    const normalized = normalizePartNumber(oeNumber);
    if (normalized.length < MIN_PART_NUMBER_LENGTH) return [];

    const rows = await this.executor.query(
      `SELECT DISTINCT o.supplierid, s.description AS supplier, o.datasupplierarticlenumber AS article
       FROM article_oe o JOIN suppliers s ON s.id = o.supplierid
       WHERE o.OENbr_clr = ?
       ORDER BY s.description, o.datasupplierarticlenumber LIMIT ${MAX_ARTICLES}`,
      [normalized],
    );
    const articles = dedupeArticles(rows);
    if (vehicleId === undefined || articles.length === 0) return articles;

    const fitting = await this.fittingArticleKeys(articles, vehicleId);
    return articles.map((article) => ({
      ...article,
      fitsVehicle: fitting.has(
        `${article.supplierId}|${article.articleNumber}`,
      ),
    }));
  }

  private async loadMakes(): Promise<readonly CatalogMake[]> {
    const rows = await this.executor.query(
      `SELECT id, description FROM manufacturers
       WHERE ispassengercar = 1 ORDER BY description`,
    );
    return rows.map((row) => ({
      id: toNumber(row.id),
      name: toText(row.description),
    }));
  }

  /** Keys "supplierId|articleNumber" of the articles linked to this exact vehicle. */
  private async fittingArticleKeys(
    articles: readonly ArticleMatch[],
    vehicleId: number,
  ): Promise<Set<string>> {
    const pairs = articles.map(() => '(?, ?)').join(', ');
    const params = [
      vehicleId,
      ...articles.flatMap((article) => [
        article.supplierId,
        article.articleNumber,
      ]),
    ];
    const rows = await this.executor.query(
      `SELECT DISTINCT supplierId, DataSupplierArticleNumber FROM article_li
       WHERE linkageTypeId = 'PassengerCar' AND linkageId = ?
         AND (supplierId, DataSupplierArticleNumber) IN (${pairs})`,
      params,
    );
    return new Set(
      rows.map(
        (row) =>
          `${toNumber(row.supplierId)}|${toText(row.DataSupplierArticleNumber)}`,
      ),
    );
  }
}

/** Used when the catalog database is not configured: the app starts, catalog calls explain why. */
export class UnconfiguredCatalogSource implements CatalogSource {
  listMakes(): Promise<readonly CatalogMake[]> {
    return Promise.reject(this.unavailable());
  }

  listModels(_makeId: number): Promise<readonly CatalogModel[]> {
    return Promise.reject(this.unavailable());
  }

  listVehicles(_modelId: number): Promise<readonly CatalogVehicle[]> {
    return Promise.reject(this.unavailable());
  }

  findArticlesByOe(
    _oeNumber: string,
    _vehicleId?: number,
  ): Promise<readonly ArticleMatch[]> {
    return Promise.reject(this.unavailable());
  }

  private unavailable(): CatalogUnavailableError {
    return new CatalogUnavailableError(
      'Catalog database is not configured: set AUTODB_SQL_* in .env',
    );
  }
}
