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

export interface CatalogSource {
  listMakes(): Promise<readonly CatalogMake[]>;
  listModels(makeId: number): Promise<readonly CatalogModel[]>;
  listVehicles(modelId: number): Promise<readonly CatalogVehicle[]>;
  findArticlesByOe(
    oeNumber: string,
    vehicleId?: number,
  ): Promise<readonly ArticleMatch[]>;
}

/** Injection token for the configured CatalogSource. */
export const CATALOG_SOURCE = Symbol('CATALOG_SOURCE');

/** The catalog cannot be used right now (not configured). Maps to HTTP 503. */
export class CatalogUnavailableError extends Error {
  override readonly name = 'CatalogUnavailableError';
}
