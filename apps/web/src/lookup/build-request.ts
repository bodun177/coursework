import type { LookupRequest } from '../api/lookup'

/** Raw text of every form field, exactly as typed. */
export interface FormValues {
  readonly make: string
  readonly model: string
  readonly year: string
  readonly engine: string
  readonly fuel: string
  readonly powerKw: string
  readonly part: string
}

export const EMPTY_FORM: FormValues = {
  make: '',
  model: '',
  year: '',
  engine: '',
  fuel: '',
  powerKw: '',
  part: '',
}

const MIN_PART_LENGTH = 2

function optionalText(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function optionalNumber(value: string, { integer }: { integer: boolean }): number | undefined {
  const parsed = Number(value.trim())
  if (value.trim() === '' || !Number.isFinite(parsed) || parsed <= 0) return undefined
  return integer && !Number.isInteger(parsed) ? undefined : parsed
}

/** Turns form text into an API request, or null while required fields are missing. */
export function buildLookupRequest(values: FormValues): LookupRequest | null {
  const make = values.make.trim()
  const model = values.model.trim()
  const part = values.part.trim()
  if (make === '' || model === '' || part.length < MIN_PART_LENGTH) return null

  const year = optionalNumber(values.year, { integer: true })
  const engine = optionalText(values.engine)
  const fuel = optionalText(values.fuel)
  const powerKw = optionalNumber(values.powerKw, { integer: false })

  return {
    vehicle: {
      make,
      model,
      ...(year === undefined ? {} : { year }),
      ...(engine === undefined ? {} : { engine }),
      ...(fuel === undefined ? {} : { fuel }),
      ...(powerKw === undefined ? {} : { powerKw }),
    },
    part,
  }
}
