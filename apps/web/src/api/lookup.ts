import { z } from 'zod'

const sourceSchema = z.object({
  url: z.string(),
  domain: z.string(),
  vehicleMentioned: z.boolean(),
  engineMatched: z.boolean().nullable(),
  snippet: z.string(),
})

const catalogCheckSchema = z.object({
  status: z.enum(['fits', 'does_not_fit', 'not_in_catalog', 'unchecked']),
  detail: z.string().optional(),
})

/** Found in the TecDoc database, only on the web, or listed by the database and seen on the web. */
const originSchema = z.enum(['catalog', 'web', 'both'])

const catalogSummarySchema = z.object({
  status: z.enum(['matched', 'no_match', 'unavailable']),
  /** The catalog's own names of the kinds of part that were used. */
  products: z.array(z.string()),
})

const candidateSchema = z.object({
  partNumber: z.string(),
  kind: z.enum(['oem', 'analog']),
  brand: z.string().optional(),
  // Optional so an older server that does not say where a number came from still works.
  origin: originSchema.optional(),
  // Optional so an older server that has no catalog check still works.
  catalog: catalogCheckSchema.optional(),
  verification: z.object({
    status: z.enum(['confirmed', 'single_source', 'unverified']),
    sources: z.array(sourceSchema),
    engineSupport: z.number(),
    reason: z.string(),
  }),
})

const outcomeSchema = z.object({
  // Optional: absent when no vehicle was chosen from the catalog, or on an older server.
  catalog: catalogSummarySchema.optional(),
  candidates: z.array(candidateSchema),
  completed: z.boolean(),
  note: z.string().optional(),
  searchesUsed: z.number(),
  stepsUsed: z.number(),
  tokens: z.object({ prompt: z.number(), completion: z.number() }),
})

const catalogOutcomeSchema = z.object({
  catalog: catalogSummarySchema,
  candidates: z.array(candidateSchema),
})

export type Candidate = z.infer<typeof candidateSchema>
export type CandidateOrigin = z.infer<typeof originSchema>
export type VerificationStatus = Candidate['verification']['status']
export type CatalogStatus = z.infer<typeof catalogCheckSchema>['status']
export type CatalogSummary = z.infer<typeof catalogSummarySchema>
export type CatalogOutcome = z.infer<typeof catalogOutcomeSchema>
export type LookupOutcome = z.infer<typeof outcomeSchema>

/** What the quick database step needs: the chosen vehicle and what the seller typed. */
export interface CatalogLookupRequest {
  readonly vehicleId: number
  readonly part: string
}

export interface LookupRequest {
  readonly vehicle: {
    readonly make: string
    readonly model: string
    readonly year?: number
    readonly engine?: string
    readonly fuel?: string
    readonly powerKw?: number
  }
  readonly part: string
  /** The catalog id of the chosen modification; lets the server check candidates in TecDoc. */
  readonly vehicleId?: number
}

/** An error whose message is safe and clear enough to show to the seller. */
export class LookupError extends Error {
  override readonly name = 'LookupError'
}

const HTTP_BAD_REQUEST = 400
const HTTP_BAD_GATEWAY = 502

function messageForStatus(status: number): string {
  if (status === HTTP_BAD_REQUEST) return 'Перевірте введені дані і спробуйте ще раз'
  if (status === HTTP_BAD_GATEWAY) return 'Сервіс ШІ тимчасово недоступний, спробуйте пізніше'
  return 'Не вдалося виконати пошук, спробуйте ще раз'
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function postJson<T>(
  url: string,
  body: unknown,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error: unknown) {
    if (isAbort(error)) throw error
    throw new LookupError('Не вдалося зʼєднатися із сервером')
  }

  if (!response.ok) throw new LookupError(messageForStatus(response.status))

  const parsed = schema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) throw new LookupError('Сервер повернув відповідь у невідомому форматі')
  return parsed.data
}

/** The whole lookup: the database first, then the web, merged by the server. Takes a while. */
export function requestLookup(request: LookupRequest, signal?: AbortSignal): Promise<LookupOutcome> {
  return postJson('/api/lookup', request, outcomeSchema, signal)
}

/** The database step alone: quick, so the page can show it while the web search runs. */
export function requestCatalogLookup(
  request: CatalogLookupRequest,
  signal?: AbortSignal,
): Promise<CatalogOutcome> {
  return postJson('/api/lookup/catalog', request, catalogOutcomeSchema, signal)
}
