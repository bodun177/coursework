import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  CatalogError,
  fetchMakes,
  fetchModels,
  fetchVehicles,
  type CatalogMake,
  type CatalogVehicle,
  type VehicleSelection,
} from '../api/catalog'
import {
  aliasesOf,
  groupModels,
  matchBrand,
  matchFamily,
  mergeMakes,
  type Generation,
  type ModelEntry,
} from '../lookup/catalog-groups'

type Props = {
  onSelect: (selection: VehicleSelection | null) => void
  /** Called when the makes cannot be loaded, so the parent can offer manual entry. */
  onUnavailable: () => void
}

const UNKNOWN_ERROR = 'Не вдалося завантажити каталог'

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function messageOf(error: unknown): string {
  return error instanceof CatalogError ? error.message : UNKNOWN_ERROR
}

/** All attribute text of a modification, lower-cased, for the filter box. */
function searchText(vehicle: CatalogVehicle): string {
  return [
    vehicle.name,
    vehicle.years,
    vehicle.powerKw === undefined ? '' : `${vehicle.powerKw} кВт`,
    vehicle.capacityCcm === undefined ? '' : `${vehicle.capacityCcm} см³`,
    vehicle.fuel ?? '',
    vehicle.engineCodes.join(' '),
    vehicle.body ?? '',
  ]
    .join(' ')
    .toLowerCase()
}

function VehicleOption({
  vehicle,
  checked,
  onChoose,
}: {
  vehicle: CatalogVehicle
  checked: boolean
  onChoose: () => void
}) {
  return (
    <label className={`vehicle${checked ? ' vehicle--checked' : ''}`}>
      <input type="radio" name="vehicle" checked={checked} onChange={onChoose} />
      <span className="vehicle__body">
        <strong>{vehicle.name}</strong>
        <span className="vehicle__attrs">
          <span>{vehicle.years}</span>
          {vehicle.powerKw === undefined ? null : <span>{vehicle.powerKw} кВт</span>}
          {vehicle.capacityCcm === undefined ? null : <span>{vehicle.capacityCcm} см³</span>}
          {vehicle.fuel === undefined ? null : <span>{vehicle.fuel}</span>}
          {vehicle.engineCodes.length === 0 ? null : (
            <span>Двигун: {vehicle.engineCodes.join(', ')}</span>
          )}
        </span>
      </span>
    </label>
  )
}

export function VehiclePicker({ onSelect, onUnavailable }: Props) {
  const [makes, setMakes] = useState<CatalogMake[]>([])
  const [entries, setEntries] = useState<ModelEntry[]>([])
  const [vehicles, setVehicles] = useState<CatalogVehicle[]>([])
  const [brandKey, setBrandKey] = useState('')
  const [brandText, setBrandText] = useState('')
  const [familyKey, setFamilyKey] = useState('')
  const [familyText, setFamilyText] = useState('')
  const brandListId = useId()
  const modelListId = useId()
  const [generationKey, setGenerationKey] = useState('')
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [filter, setFilter] = useState('')
  // The makes load on mount, so the picker starts out loading.
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const onUnavailableRef = useRef(onUnavailable)
  useEffect(() => {
    onUnavailableRef.current = onUnavailable
  })

  const brands = useMemo(() => mergeMakes(makes), [makes])
  const families = useMemo(() => groupModels(entries), [entries])
  const family = families.find((item) => item.key === familyKey)
  const generation = family?.generations.find((item) => item.key === generationKey)

  useEffect(() => {
    const controller = new AbortController()
    fetchMakes(controller.signal)
      .then(setMakes)
      .catch((reason: unknown) => {
        if (isAbort(reason)) return
        setError(messageOf(reason))
        onUnavailableRef.current()
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (brandKey === '') return
    const brand = brands.find((item) => item.key === brandKey)
    if (!brand) return
    const controller = new AbortController()
    Promise.all(
      brand.makes.map(async (make) =>
        (await fetchModels(make.id, controller.signal)).map((model) => ({ make, model })),
      ),
    )
      .then((lists) => setEntries(lists.flat()))
      .catch((reason: unknown) => {
        if (!isAbort(reason)) setError(messageOf(reason))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [brandKey, brands])

  useEffect(() => {
    if (generationKey === '') return
    const controller = new AbortController()
    fetchVehicles(Number(generationKey), controller.signal)
      .then(setVehicles)
      .catch((reason: unknown) => {
        if (!isAbort(reason)) setError(messageOf(reason))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [generationKey])

  const clearBelow = (level: 'brand' | 'family' | 'generation') => {
    if (level === 'brand') {
      setEntries([])
      setFamilyKey('')
    }
    if (level !== 'generation') setGenerationKey('')
    setVehicles([])
    setVehicleId(null)
    setFilter('')
    setError(null)
    onSelect(null)
  }

  const handleBrand = (value: string) => {
    clearBelow('brand')
    setBrandKey(value)
    setLoading(value !== '')
  }

  const handleFamily = (value: string) => {
    clearBelow('family')
    setFamilyKey(value)
    setLoading(false)
  }

  // The fields are free text with suggestions: a brand or model is chosen only when the
  // typed text is a whole name (any letter case), so half-typed words never trigger loads.
  const handleBrandText = (text: string) => {
    setBrandText(text)
    const nextKey = matchBrand(brands, text)?.key ?? ''
    if (nextKey === brandKey) return
    setFamilyText('')
    handleBrand(nextKey)
  }

  const handleFamilyText = (text: string) => {
    setFamilyText(text)
    const nextKey = matchFamily(families, text)?.key ?? ''
    if (nextKey !== familyKey) handleFamily(nextKey)
  }

  const handleGeneration = (item: Generation) => {
    clearBelow('generation')
    setGenerationKey(item.key)
    setLoading(true)
  }

  const handleVehicle = (vehicle: CatalogVehicle) => {
    if (!generation) return
    setVehicleId(vehicle.id)
    onSelect({ make: generation.make, model: generation.model, vehicle })
  }

  const needle = filter.trim().toLowerCase()
  const visible = needle === '' ? vehicles : vehicles.filter((item) => searchText(item).includes(needle))

  return (
    <section className="picker" aria-label="Вибір авто з каталогу">
      <h2>Авто з каталогу</h2>

      <label className="picker__field">
        Марка авто
        <input
          type="text"
          list={brandListId}
          autoComplete="off"
          placeholder="Введіть або оберіть марку"
          value={brandText}
          onChange={(event) => handleBrandText(event.target.value)}
        />
      </label>
      <datalist id={brandListId}>
        {brands.map((brand) => (
          <option key={brand.key} value={brand.name} label={aliasesOf(brand)[0]} />
        ))}
      </datalist>
      {brandText.trim() !== '' && brandKey === '' && brands.length > 0 ? (
        <p className="picker__hint">Такої марки немає в каталозі. Оберіть одну з підказок.</p>
      ) : null}

      {families.length > 0 ? (
        <>
          <label className="picker__field">
            Модель авто
            <input
              type="text"
              list={modelListId}
              autoComplete="off"
              placeholder="Введіть або оберіть модель"
              value={familyText}
              onChange={(event) => handleFamilyText(event.target.value)}
            />
          </label>
          <datalist id={modelListId}>
            {families.map((item) => (
              <option key={item.key} value={item.name} />
            ))}
          </datalist>
          {familyText.trim() !== '' && familyKey === '' ? (
            <p className="picker__hint">Такої моделі немає. Оберіть одну з підказок.</p>
          ) : null}
        </>
      ) : null}

      {family ? (
        <fieldset className="picker__generations">
          <legend>Покоління</legend>
          <div className="generations">
            {family.generations.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`generation${item.key === generationKey ? ' generation--active' : ''}`}
                aria-pressed={item.key === generationKey}
                onClick={() => handleGeneration(item)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}

      {vehicles.length > 0 ? (
        <fieldset className="picker__vehicles">
          <legend>Модифікація</legend>
          <label className="picker__field">
            Фільтр модифікацій
            <input
              type="search"
              placeholder="кВт, об'єм, код двигуна, пальне…"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </label>
          {visible.length === 0 ? (
            <p className="picker__empty">Нічого не підійшло під фільтр</p>
          ) : (
            visible.map((vehicle) => (
              <VehicleOption
                key={vehicle.id}
                vehicle={vehicle}
                checked={vehicle.id === vehicleId}
                onChoose={() => handleVehicle(vehicle)}
              />
            ))
          )}
        </fieldset>
      ) : null}

      {loading ? <p className="picker__hint">Завантаження…</p> : null}
      {error ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
