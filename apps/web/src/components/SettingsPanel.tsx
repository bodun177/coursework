import { useSettings } from '../settings/use-settings'
import { DENSITIES, SCALES, THEMES, type Density, type Scale, type Theme } from '../settings/settings'

const THEME_LABELS: Record<Theme, string> = {
  system: 'Системна',
  dark: 'Темна',
  light: 'Світла',
}

const DENSITY_LABELS: Record<Density, string> = {
  comfortable: 'Звичайна',
  compact: 'Компактна',
}

type Option<T> = { readonly value: T; readonly label: string }

function ChoiceGroup<T extends string | number>({
  legend,
  hint,
  name,
  value,
  options,
  onChange,
}: {
  legend: string
  hint: string
  name: string
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="settings__group">
      <legend>{legend}</legend>
      <p className="settings__hint">{hint}</p>
      <div className="choices">
        {options.map((option) => (
          <label
            key={option.value}
            className={`choice${option.value === value ? ' choice--active' : ''}`}
          >
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="toggle__text">
        <strong>{label}</strong>
        <span className="settings__hint">{hint}</span>
      </span>
    </label>
  )
}

/** The look of the app and how much it looks up. Changes apply at once and are remembered. */
export function SettingsPanel() {
  const { settings, update, reset } = useSettings()

  return (
    <section className="settings" aria-label="Налаштування">
      <h2>Налаштування</h2>

      <ChoiceGroup<Theme>
        legend="Тема"
        hint="Системна бере тему з вашого пристрою."
        name="theme"
        value={settings.theme}
        options={THEMES.map((value) => ({ value, label: THEME_LABELS[value] }))}
        onChange={(theme) => update({ theme })}
      />

      <ChoiceGroup<Scale>
        legend="Масштаб"
        hint="Розмір тексту та елементів у відсотках."
        name="scale"
        value={settings.scale}
        options={SCALES.map((value) => ({ value, label: `${value}%` }))}
        onChange={(scale) => update({ scale })}
      />

      <ChoiceGroup<Density>
        legend="Щільність"
        hint="Компактна ставить більше на екран: менші відступи між блоками."
        name="density"
        value={settings.density}
        options={DENSITIES.map((value) => ({ value, label: DENSITY_LABELS[value] }))}
        onChange={(density) => update({ density })}
      />

      <Toggle
        label="Показувати фото запчастин"
        hint="Фото шукаються в інтернеті. Кожне нове фото витрачає один пошуковий запит, тому вимкніть, щоб заощадити."
        checked={settings.showPhotos}
        onChange={(showPhotos) => update({ showPhotos })}
      />

      <Toggle
        label="Зменшити анімації"
        hint="Вимикає плавні переходи та підсвічування при наведенні."
        checked={settings.reduceMotion}
        onChange={(reduceMotion) => update({ reduceMotion })}
      />

      <button type="button" className="settings__reset" onClick={reset}>
        Скинути до типових
      </button>
    </section>
  )
}
