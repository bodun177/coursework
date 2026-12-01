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

const candidateSchema = z.object({
  partNumber: z.string(),
  kind: z.enum(['oem', 'analog']),
  brand: z.string().optional(),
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
  candidates: z.array(candidateSchema),
  completed: z.boolean(),
  note: z.string().optional(),
  searchesUsed: z.number(),
  stepsUsed: z.number(),
  tokens: z.object({ prompt: z.number(), completion: z.number() }),
})

export type Candidate = z.infer<typeof candidateSchema>
export type VerificationStatus = Candidate['verification']['status']
export type CatalogStatus = z.infer<typeof catalogCheckSchema>['status']
export type LookupOutcome = z.infer<typeof outcomeSchema>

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

export async function requestLookup(
  request: LookupRequest,
  signal?: AbortSignal,
): Promise<LookupOutcome> {
  let response: Response
  try {
    response = await fetch('/api/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    })
  } catch (error: unknown) {
    if (isAbort(error)) throw error
    throw new LookupError('Не вдалося зʼєднатися із сервером')
  }

  if (!response.ok) throw new LookupError(messageForStatus(response.status))

  const parsed = outcomeSchema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) throw new LookupError('Сервер повернув відповідь у невідомому форматі')
  return parsed.data
}
