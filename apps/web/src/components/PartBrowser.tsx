import { useEffect, useMemo, useState } from 'react'
import {
  CatalogError,
  fetchParts,
  fetchProducts,
  type CatalogPart,
  type CatalogProduct,
  type VehicleSelection,
} from '../api/catalog'
import { matchesStems, toSearchStems } from '../lookup/search-text'
import { PartPhoto } from './PartPhoto'

type Props = {
  selection: VehicleSelection | null
}

type PartsState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'loading'; readonly product: CatalogProduct }
  | { readonly phase: 'done'; readonly product: CatalogProduct; readonly parts: readonly CatalogPart[] }
  | { readonly phase: 'error'; readonly message: string }

const UNKNOWN_ERROR = 'Не вдалося завантажити каталог'
const MAX_OE_SHOWN = 5

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function messageOf(error: unknown): string {
  return error instanceof CatalogError ? error.message : UNKNOWN_ERROR
}

function groupProducts(products: readonly CatalogProduct[]): [string, CatalogProduct[]][] {
  const groups = new Map<string, CatalogProduct[]>()
  for (const product of products) {
    const list = groups.get(product.group) ?? []
    list.push(product)
    groups.set(product.group, list)
  }
  return [...groups.entries()]
}

function PartRow({ part }: { part: CatalogPart }) {
  return (
    <li className="part">
      <PartPhoto brand={part.supplier} partNumber={part.articleNumber} />
      <strong>{part.supplier}</strong>
      <span className="part__number">{part.articleNumber}</span>
      {part.oeNumbers.length > 0 ? (
        <span className="part__oe">OE: {part.oeNumbers.slice(0, MAX_OE_SHOWN).join(', ')}</span>
      ) : null}
    </li>
  )
}

export function PartBrowser({ selection }: Props) {
  const vehicleId = selection?.vehicle.id ?? null
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [loadedFor, setLoadedFor] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [partsState, setPartsState] = useState<PartsState>({ phase: 'idle' })

  useEffect(() => {
    if (vehicleId === null) return
    const controller = new AbortController()
    fetchProducts(vehicleId, controller.signal)
      .then((list) => {
        setProducts(list)
        setLoadedFor(vehicleId)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (!isAbort(reason)) setError(messageOf(reason))
      })
    return () => controller.abort()
  }, [vehicleId])

  // A different vehicle means everything shown so far belongs to the old one.
  const [seenVehicle, setSeenVehicle] = useState(vehicleId)
  if (seenVehicle !== vehicleId) {
    setSeenVehicle(vehicleId)
    setProducts([])
    setLoadedFor(null)
    setError(null)
    setQuery('')
    setOpenGroup(null)
    setPartsState({ phase: 'idle' })
  }

  const stems = useMemo(() => toSearchStems(query), [query])
  const isSearching = stems.length > 0
  const visibleGroups = useMemo(() => {
    const matching = isSearching
      ? products.filter((product) => matchesStems(`${product.name} ${product.group}`, stems))
      : products
    return groupProducts(matching)
  }, [products, stems, isSearching])

  const handleProduct = async (product: CatalogProduct) => {
    if (vehicleId === null) return
    setPartsState({ phase: 'loading', product })
    try {
      const parts = await fetchParts(vehicleId, product.id)
      setPartsState({ phase: 'done', product, parts })
    } catch (reason: unknown) {
      if (!isAbort(reason)) setPartsState({ phase: 'error', message: messageOf(reason) })
    }
  }

  if (selection === null) {
    return (
      <section className="parts" aria-label="Запчастини з каталогу">
        <h2>Запчастини з каталогу</h2>
        <p className="parts__hint">Виберіть авто зліва, щоб переглянути запчастини з каталогу.</p>
      </section>
    )
  }

  const isLoading = loadedFor !== vehicleId && error === null

  return (
    <section className="parts" aria-label="Запчастини з каталогу">
      <h2>Запчастини з каталогу</h2>

      <label className="parts__search">
        Пошук запчастини
        <input
          type="search"
          autoComplete="off"
          placeholder="оливний фільтр, гальмівні колодки…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {isLoading ? <p className="parts__hint">Завантаження каталогу…</p> : null}
      {error ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}

      {loadedFor === vehicleId && visibleGroups.length === 0 ? (
        <p className="parts__hint">Нічого не знайдено в каталозі для цього авто.</p>
      ) : null}

      <div className="parts__groups">
        {visibleGroups.map(([group, items]) => {
          const isOpen = isSearching || openGroup === group
          return (
            <div key={group} className="group-box">
              <button
                type="button"
                className="group-box__head"
                aria-expanded={isOpen}
                onClick={() => setOpenGroup(isOpen && !isSearching ? null : group)}
              >
                <span>{group}</span>
                <span className="group-box__count">{items.length}</span>
              </button>
              {isOpen ? (
                <ul className="group-box__items">
                  {items.map((product) => (
                    <li key={product.id}>
                      <button
                        type="button"
                        className="product"
                        onClick={() => handleProduct(product)}
                      >
                        <span>{product.name}</span>
                        <span className="product__count">{product.articleCount}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        })}
      </div>

      {partsState.phase === 'loading' ? <p className="parts__hint">Завантаження артикулів…</p> : null}
      {partsState.phase === 'error' ? (
        <p className="notice notice--error" role="alert">
          {partsState.message}
        </p>
      ) : null}
      {partsState.phase === 'done' ? (
        <div className="parts__result">
          <h3>{partsState.product.name}</h3>
          {partsState.parts.length === 0 ? (
            <p className="notice">Для цього авто в каталозі немає артикулів.</p>
          ) : (
            <ul className="parts__list">
              {partsState.parts.map((part) => (
                <PartRow key={`${part.supplierId}|${part.articleNumber}`} part={part} />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  )
}
