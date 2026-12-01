import { z } from 'zod'

const makeSchema = z.object({ id: z.number(), name: z.string() })

const modelSchema = z.object({ id: z.number(), name: z.string(), years: z.string() })

const vehicleSchema = z.object({
  id: z.number(),
  name: z.string(),
  years: z.string(),
  powerKw: z.number().optional(),
  capacityCcm: z.number().optional(),
  fuel: z.string().optional(),
  engineCodes: z.array(z.string()),
  body: z.string().optional(),
  drive: z.string().optional(),
})

const articleSchema = z.object({
  supplierId: z.number(),
  supplier: z.string(),
  articleNumber: z.string(),
  fitsVehicle: z.boolean().nullable(),
})

const productSchema = z.object({
  id: z.number(),
  name: z.string(),
  group: z.string(),
  articleCount: z.number(),
})

const partSchema = z.object({
  supplierId: z.number(),
  supplier: z.string(),
  articleNumber: z.string(),
  oeNumbers: z.array(z.string()),
})

export type CatalogProduct = z.infer<typeof productSchema>
export type CatalogPart = z.infer<typeof partSchema>
export type CatalogMake = z.infer<typeof makeSchema>
export type CatalogModel = z.infer<typeof modelSchema>
export type CatalogVehicle = z.infer<typeof vehicleSchema>
export type CatalogArticle = z.infer<typeof articleSchema>

/** What the seller chose in the catalog: a concrete modification and where it came from. */
export interface VehicleSelection {
  readonly make: CatalogMake
  readonly model: CatalogModel
  readonly vehicle: CatalogVehicle
}

/** An error whose message is safe and clear enough to show to the seller. */
export class CatalogError extends Error {
  override readonly name = 'CatalogError'
}

const STATUS_MESSAGES: Readonly<Record<number, string>> = {
  400: 'Перевірте введені дані і спробуйте ще раз',
  502: 'Каталог тимчасово недоступний, спробуйте пізніше',
  503: 'Каталог не налаштовано на сервері',
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function getList<T>(
  url: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T[]> {
  let response: Response
  try {
    response = await fetch(url, { signal })
  } catch (error: unknown) {
    if (isAbort(error)) throw error
    throw new CatalogError('Не вдалося зʼєднатися із сервером')
  }

  if (!response.ok) {
    throw new CatalogError(STATUS_MESSAGES[response.status] ?? 'Не вдалося отримати дані каталогу')
  }

  const parsed = z.array(schema).safeParse(await response.json().catch(() => null))
  if (!parsed.success) throw new CatalogError('Каталог повернув відповідь у невідомому форматі')
  return parsed.data
}

export function fetchMakes(signal?: AbortSignal): Promise<CatalogMake[]> {
  return getList('/api/catalog/makes', makeSchema, signal)
}

export function fetchModels(makeId: number, signal?: AbortSignal): Promise<CatalogModel[]> {
  return getList(`/api/catalog/models?makeId=${makeId}`, modelSchema, signal)
}

export function fetchVehicles(modelId: number, signal?: AbortSignal): Promise<CatalogVehicle[]> {
  return getList(`/api/catalog/vehicles?modelId=${modelId}`, vehicleSchema, signal)
}

export function fetchProducts(vehicleId: number, signal?: AbortSignal): Promise<CatalogProduct[]> {
  return getList(`/api/catalog/products?vehicleId=${vehicleId}`, productSchema, signal)
}

export function fetchParts(
  vehicleId: number,
  productId: number,
  signal?: AbortSignal,
): Promise<CatalogPart[]> {
  return getList(
    `/api/catalog/parts?vehicleId=${vehicleId}&productId=${productId}`,
    partSchema,
    signal,
  )
}

export function fetchArticles(
  oe: string,
  vehicleId?: number,
  signal?: AbortSignal,
): Promise<CatalogArticle[]> {
  const vehicle = vehicleId === undefined ? '' : `&vehicleId=${vehicleId}`
  return getList(`/api/catalog/articles?oe=${encodeURIComponent(oe)}${vehicle}`, articleSchema, signal)
}
