export interface CatalogMake {
  readonly id: number;
  readonly name: string;
}

export interface CatalogModel {
  readonly id: number;
  readonly name: string;
  /** Production years as written in the catalog, e.g. "11.1994 - 09.2001". */
  readonly years: string;
}

/** A concrete modification, described the way a registration document describes a car. */
export interface CatalogVehicle {
  readonly id: number;
  readonly name: string;
  readonly years: string;
  readonly powerKw?: number;
  readonly capacityCcm?: number;
  readonly fuel?: string;
  readonly engineCodes: readonly string[];
  readonly body?: string;
  readonly drive?: string;
}

/** An aftermarket article that is cross-referenced to an OE number. */
export interface ArticleMatch {
  readonly supplierId: number;
  readonly supplier: string;
  readonly articleNumber: string;
  /** True/false when a vehicle was given, null when fit was not checked. */
  readonly fitsVehicle: boolean | null;
}

/** A kind of part (e.g. "Масляный фильтр") that has articles for a given vehicle. */
export interface CatalogProduct {
  readonly id: number;
  readonly name: string;
  /** The assembly group the product belongs to (e.g. "Смазывание"). */
  readonly group: string;
  readonly articleCount: number;
}

/** An article linked to a specific vehicle, with some of the OE numbers it replaces. */
export interface VehicleArticle {
  readonly supplierId: number;
  readonly supplier: string;
  readonly articleNumber: string;
  readonly oeNumbers: readonly string[];
}

export interface CatalogSource {
  listMakes(): Promise<readonly CatalogMake[]>;
  listModels(makeId: number): Promise<readonly CatalogModel[]>;
  listVehicles(modelId: number): Promise<readonly CatalogVehicle[]>;
  findArticlesByOe(
    oeNumber: string,
    vehicleId?: number,
  ): Promise<readonly ArticleMatch[]>;
  /** Catalog articles whose own number matches (spaces and dashes ignored). */
  findArticlesByNumber(
    articleNumber: string,
    vehicleId?: number,
  ): Promise<readonly ArticleMatch[]>;
  /** Every kind of part the catalog has for this vehicle, grouped by assembly group. */
  listProducts(vehicleId: number): Promise<readonly CatalogProduct[]>;
  /** The articles of one kind of part that are linked to exactly this vehicle. */
  listVehicleArticles(
    vehicleId: number,
    productId: number,
  ): Promise<readonly VehicleArticle[]>;
}

/** Injection token for the configured CatalogSource. */
export const CATALOG_SOURCE = Symbol('CATALOG_SOURCE');

/** The catalog cannot be used right now (not configured). Maps to HTTP 503. */
export class CatalogUnavailableError extends Error {
  override readonly name = 'CatalogUnavailableError';
}
