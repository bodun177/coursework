import { useEffect, useRef, useState } from 'react'
import {
  CatalogError,
  fetchMakes,
  fetchModels,
  fetchVehicles,
  type CatalogMake,
  type CatalogModel,
  type CatalogVehicle,
  type VehicleSelection,
} from '../api/catalog'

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
  const [models, setModels] = useState<CatalogModel[]>([])
  const [vehicles, setVehicles] = useState<CatalogVehicle[]>([])
  const [makeId, setMakeId] = useState('')
  const [modelId, setModelId] = useState('')
  const [vehicleId, setVehicleId] = useState<number | null>(null)
  const [filter, setFilter] = useState('')
  // The makes load on mount, so the picker starts out loading.
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const onUnavailableRef = useRef(onUnavailable)
  useEffect(() => {
    onUnavailableRef.current = onUnavailable
  })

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
    if (makeId === '') return
    const controller = new AbortController()
    fetchModels(Number(makeId), controller.signal)
      .then(setModels)
      .catch((reason: unknown) => {
        if (!isAbort(reason)) setError(messageOf(reason))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [makeId])

  useEffect(() => {
    if (modelId === '') return
    const controller = new AbortController()
    fetchVehicles(Number(modelId), controller.signal)
      .then(setVehicles)
      .catch((reason: unknown) => {
        if (!isAbort(reason)) setError(messageOf(reason))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [modelId])

  const handleMake = (value: string) => {
    setMakeId(value)
    setModelId('')
    setModels([])
    setVehicles([])
    setVehicleId(null)
    setFilter('')
    setError(null)
    setLoading(value !== '')
    onSelect(null)
  }

  const handleModel = (value: string) => {
    setModelId(value)
    setVehicles([])
    setVehicleId(null)
    setFilter('')
    setError(null)
    setLoading(value !== '')
    onSelect(null)
  }

  const handleVehicle = (vehicle: CatalogVehicle) => {
    const make = makes.find((item) => String(item.id) === makeId)
    const model = models.find((item) => String(item.id) === modelId)
    if (!make || !model) return
    setVehicleId(vehicle.id)
    onSelect({ make, model, vehicle })
  }

  const needle = filter.trim().toLowerCase()
  const visible = needle === '' ? vehicles : vehicles.filter((item) => searchText(item).includes(needle))

  return (
    <section className="picker" aria-label="Вибір авто з каталогу">
      <h2>Авто з каталогу</h2>

      <label className="picker__field">
        Марка авто
        <select value={makeId} onChange={(event) => handleMake(event.target.value)}>
          <option value="">Оберіть марку</option>
          {makes.map((make) => (
            <option key={make.id} value={make.id}>
              {make.name}
            </option>
          ))}
        </select>
      </label>

      {models.length > 0 ? (
        <label className="picker__field">
          Модель авто
          <select value={modelId} onChange={(event) => handleModel(event.target.value)}>
            <option value="">Оберіть модель</option>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name} ({model.years})
              </option>
            ))}
          </select>
        </label>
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
