import { z } from 'zod'
import { safeHttpUrl } from '../lib/safe-url'

const responseSchema = z.object({ images: z.array(z.string()) })

/** Pictures already requested, by part, so a list that re-renders never asks twice. */
const requests = new Map<string, Promise<string[]>>()

function cacheKey(brand: string, partNumber: string): string {
  return `${brand.trim().toLowerCase()}|${partNumber.replace(/[^0-9a-z]/gi, '').toLowerCase()}`
}

async function requestImages(brand: string, partNumber: string): Promise<string[]> {
  const query = `brand=${encodeURIComponent(brand.trim())}&number=${encodeURIComponent(partNumber.trim())}`
  const response = await fetch(`/api/part-image?${query}`)
  if (!response.ok) throw new Error(`Part image request failed with status ${response.status}`)

  const parsed = responseSchema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) throw new Error('Part image response has an unknown format')

  return parsed.data.images.flatMap((image) => {
    const url = safeHttpUrl(image)
    return url === undefined ? [] : [url]
  })
}

/**
 * Pictures of a part found on the web. They are only a guide: the search matches the brand
 * and number as text, so a picture may show a similar part. Failures are not kept, so the
 * next call asks again.
 */
export function fetchPartImages(brand: string, partNumber: string): Promise<string[]> {
  const key = cacheKey(brand, partNumber)
  const known = requests.get(key)
  if (known) return known

  const request = requestImages(brand, partNumber).catch((error: unknown) => {
    requests.delete(key)
    throw error
  })
  requests.set(key, request)
  return request
}

/** For tests: forget every remembered request. */
export function clearPartImageCache(): void {
  requests.clear()
}
