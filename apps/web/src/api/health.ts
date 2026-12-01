export type ServerStatus = 'checking' | 'up' | 'down'

interface HealthResponse {
  status: string
}

function isHealthResponse(value: unknown): value is HealthResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).status === 'string'
  )
}

/** Asks the backend whether it is up. Never throws: any failure means 'down'. */
export async function fetchServerStatus(signal?: AbortSignal): Promise<'up' | 'down'> {
  try {
    const response = await fetch('/api/health', { signal })
    if (!response.ok) return 'down'
    const body: unknown = await response.json()
    return isHealthResponse(body) && body.status === 'ok' ? 'up' : 'down'
  } catch {
    return 'down'
  }
}
