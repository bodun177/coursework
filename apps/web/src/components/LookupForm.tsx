import { useState, type FormEvent } from 'react'
import type { VehicleSelection } from '../api/catalog'
import type { LookupRequest } from '../api/lookup'
import { buildLookupRequest, EMPTY_FORM, type FormValues } from '../lookup/build-request'
import { requestFromVehicle } from '../lookup/from-vehicle'

type Props = {
  isBusy: boolean
  onSubmit: (request: LookupRequest) => void
  /**
   * Catalog mode: the vehicle comes from the catalog (null until one is chosen) and
   * only the part is typed. Leave undefined for manual entry of every field.
   */
  vehicle?: VehicleSelection | null
}

const FUEL_OPTIONS = ['Бензин', 'Дизель', 'Газ/бензин', 'Гібрид', 'Електро']

export function LookupForm({ isBusy, onSubmit, vehicle }: Props) {
  const [values, setValues] = useState<FormValues>(EMPTY_FORM)
  const isCatalogMode = vehicle !== undefined
  const request = isCatalogMode
    ? vehicle === null
      ? null
      : requestFromVehicle(vehicle, values.part)
    : buildLookupRequest(values)

  const bind = (field: keyof FormValues) => ({
    value: values[field],
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [field]: event.target.value })),
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (request && !isBusy) onSubmit(request)
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      {isCatalogMode ? null : (
        <fieldset className="form__group">
          <legend>Авто з техпаспорта</legend>
          <label>
            Марка
            <input type="text" autoComplete="off" placeholder="Audi" required {...bind('make')} />
          </label>
          <label>
            Модель
            <input type="text" autoComplete="off" placeholder="A4" required {...bind('model')} />
          </label>
          <div className="form__row">
            <label>
              Рік випуску
              <input type="number" inputMode="numeric" min={1950} placeholder="1996" {...bind('year')} />
            </label>
            <label>
              Потужність, кВт
              <input type="number" inputMode="decimal" min={1} placeholder="66" {...bind('powerKw')} />
            </label>
          </div>
          <label>
            Двигун
            <input type="text" autoComplete="off" placeholder="1.9 TDI" {...bind('engine')} />
          </label>
          <label>
            Пальне
            <select {...bind('fuel')}>
              <option value="">Не вказано</option>
              {FUEL_OPTIONS.map((fuel) => (
                <option key={fuel} value={fuel}>
                  {fuel}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      )}

      <fieldset className="form__group">
        <legend>Пошук ШІ в інтернеті</legend>
        {isCatalogMode && vehicle === null ? (
          <p className="form__hint">Спершу виберіть авто в каталозі вище.</p>
        ) : null}
        <label>
          Що шукаємо
          <input
            type="text"
            autoComplete="off"
            placeholder="оливний фільтр"
            required
            {...bind('part')}
          />
        </label>
      </fieldset>

      <button type="submit" className="form__submit" disabled={request === null || isBusy}>
        {isBusy ? 'Шукаю…' : 'Знайти'}
      </button>
    </form>
  )
}
