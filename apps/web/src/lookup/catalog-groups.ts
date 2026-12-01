import type { CatalogMake, CatalogModel } from '../api/catalog'

/**
 * The TecDoc catalog lists regional variants of a brand as separate makes ("TOYOTA",
 * "TOYOTA (FAW)") and every body of every generation as a separate model ("GOLF IV (1J1)",
 * "GOLF IV Variant (1J5)"). These helpers turn that into what a seller expects to pick:
 * one brand, one model, then a generation.
 */

export interface Brand {
  readonly key: string
  readonly name: string
  /** The real catalog makes behind the brand, the plain-named one first. */
  readonly makes: CatalogMake[]
}

export interface ParsedModel {
  readonly family: string
  readonly roman?: string
  readonly body?: string
  readonly code?: string
}

export interface ModelEntry {
  readonly make: CatalogMake
  readonly model: CatalogModel
}

export interface Generation extends ModelEntry {
  readonly key: string
  readonly label: string
  readonly startYear: number
}

export interface ModelFamily {
  readonly key: string
  readonly name: string
  readonly generations: Generation[]
}

const REGION_SUFFIX = /\s*\([^)]*\)\s*$/
const ROMAN_NUMERAL = /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/
const NO_LABEL = 'Без позначення'

const BODY_WORDS = new Set([
  'avant',
  'combi',
  'variant',
  'touring',
  'estate',
  'turnier',
  'cabriolet',
  'cabrio',
  'кабриолет',
  'универсал',
  'седан',
  'купе',
  'хэтчбек',
  'hatchback',
  'sedan',
  'coupe',
  'wagon',
  'station',
  'liftback',
  'sportback',
  'van',
  'compact',
  'fastback',
  'roadster',
  'spider',
  'convertible',
  'pickup',
  'bus',
  'box',
  'kombi',
])

/** One entry per brand: regional variants such as "TOYOTA (FAW)" are folded into "TOYOTA". */
export function mergeMakes(makes: readonly CatalogMake[]): Brand[] {
  const byKey = new Map<string, Brand>()
  for (const make of makes) {
    const name = make.name.replace(REGION_SUFFIX, '').trim() || make.name
    const key = name.toUpperCase()
    const brand = byKey.get(key) ?? { key, name, makes: [] }
    if (make.name === name) brand.makes.unshift(make)
    else brand.makes.push(make)
    byKey.set(key, brand)
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** TecDoc abbreviates some brands; sellers type, or look for, the full name. Keyed by brand key. */
const BRAND_ALIASES: Readonly<Record<string, readonly string[]>> = {
  VW: ['Volkswagen', 'Фольксваген'],
}

/** Other names a seller may know the brand by, shown next to the catalog name. */
export function aliasesOf(brand: Brand): readonly string[] {
  return BRAND_ALIASES[brand.key] ?? []
}

/** Upper-case letters and digits only, so "Land-Rover", "land rover" and "LANDROVER" agree. */
function compact(text: string): string {
  return text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '')
}

/** The brand whose whole name (or alias) was typed. A half-typed name matches nothing. */
export function matchBrand(brands: readonly Brand[], text: string): Brand | undefined {
  const typed = compact(text)
  if (typed === '') return undefined
  return brands.find(
    (brand) =>
      compact(brand.name) === typed || aliasesOf(brand).some((alias) => compact(alias) === typed),
  )
}

/** The model family whose whole name was typed, ignoring case, spaces and punctuation. */
export function matchFamily(families: readonly ModelFamily[], text: string): ModelFamily | undefined {
  const typed = compact(text)
  if (typed === '') return undefined
  return families.find((family) => compact(family.name) === typed)
}

function cleanCode(raw: string): string {
  return raw
    .split(',')
    .map((part) => part.trim().replace(/^_+|_+$/g, ''))
    .filter(Boolean)
    .join(', ')
}

/** Splits "GOLF IV Variant (1J5)" into family GOLF, generation IV (1J5) and body Variant. */
export function parseModelName(name: string): ParsedModel {
  const parentheses = [...name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1])
  const lastCode = parentheses.at(-1)
  const code = lastCode === undefined ? '' : cleanCode(lastCode)

  const rest = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  let roman: string | undefined
  const bodyWords: string[] = []
  const familyWords: string[] = []
  for (const word of rest.split(' ').filter(Boolean)) {
    if (roman === undefined && ROMAN_NUMERAL.test(word)) roman = word
    else if (BODY_WORDS.has(word.toLowerCase())) bodyWords.push(word)
    else familyWords.push(word)
  }

  // A name made only of such words ("X", "Avant") is the family itself.
  if (familyWords.length === 0) {
    return { family: rest || name, ...(code ? { code } : {}) }
  }
  return {
    family: familyWords.join(' '),
    ...(roman ? { roman } : {}),
    ...(bodyWords.length > 0 ? { body: bodyWords.join(' ') } : {}),
    ...(code ? { code } : {}),
  }
}

function formatYears(years: string): string {
  const match = /^\s*(\d{2}\.\d{4})?\s*-\s*(\d{2}\.\d{4})?\s*$/.exec(years)
  if (!match) return years.trim()
  const [, from, to] = match
  if (from && to) return `${from} – ${to}`
  if (from) return `з ${from}`
  return to ? `до ${to}` : ''
}

function generationName({ roman, code }: ParsedModel): string {
  if (roman && code) return `${roman} (${code})`
  return roman ?? code ?? ''
}

function startYearOf(years: string): number {
  const match = /\d{4}/.exec(years)
  return match ? Number(match[0]) : 0
}

function baseLabel(parsed: ParsedModel, years: string): string {
  return [generationName(parsed), parsed.body, formatYears(years)].filter(Boolean).join(' · ') || NO_LABEL
}

/** Makes every label in a family unique: first by region, then by catalog number if still equal. */
function disambiguate(generations: readonly Generation[]): Generation[] {
  const count = (list: readonly Generation[]) => {
    const counts = new Map<string, number>()
    for (const generation of list) counts.set(generation.label, (counts.get(generation.label) ?? 0) + 1)
    return counts
  }

  const firstCounts = count(generations)
  const withRegion = generations.map((generation) =>
    (firstCounts.get(generation.label) ?? 0) > 1
      ? { ...generation, label: `${generation.label} · ${generation.make.name}` }
      : generation,
  )

  const secondCounts = count(withRegion)
  return withRegion.map((generation) =>
    (secondCounts.get(generation.label) ?? 0) > 1
      ? { ...generation, label: `${generation.label} · №${generation.model.id}` }
      : generation,
  )
}

/** Groups catalog models into families, each with its generations, newest first. */
export function groupModels(entries: readonly ModelEntry[]): ModelFamily[] {
  const families = new Map<string, { name: string; generations: Generation[] }>()

  for (const { make, model } of entries) {
    const parsed = parseModelName(model.name)
    const key = parsed.family.toUpperCase()
    const family = families.get(key) ?? { name: parsed.family, generations: [] }
    family.generations.push({
      make,
      model,
      key: String(model.id),
      label: baseLabel(parsed, model.years),
      startYear: startYearOf(model.years),
    })
    families.set(key, family)
  }

  return [...families.entries()]
    .map(([key, family]) => ({
      key,
      name: family.name,
      generations: disambiguate(family.generations).sort(
        (a, b) => b.startYear - a.startYear || a.label.localeCompare(b.label),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
}
