import type { Candidate, CandidateOrigin, CatalogStatus, VerificationStatus } from '../api/lookup'
import { safeHttpUrl } from '../lib/safe-url'
import { PartPhoto } from './PartPhoto'

type Props = {
  candidate: Candidate
}

const STATUS_LABELS: Record<VerificationStatus, string> = {
  confirmed: 'Підтверджено',
  single_source: 'Одне джерело: перевірте',
  unverified: 'Не підтверджено',
}

const STATUS_ICONS: Record<VerificationStatus, string> = {
  confirmed: '✓',
  single_source: '!',
  unverified: '✕',
}

const ORIGIN_LABELS: Record<CandidateOrigin, string> = {
  catalog: 'З каталогу TecDoc',
  web: 'З інтернету',
  both: 'Каталог і інтернет',
}

const KIND_LABELS: Record<Candidate['kind'], string> = {
  oem: 'Оригінальний номер',
  analog: 'Аналог',
}

function engineNote({ verification }: Candidate): string | null {
  if (verification.engineSupport > 0) return `Двигун збігається: ${verification.engineSupport}`
  const engineWasChecked = verification.sources.some((source) => source.engineMatched !== null)
  return engineWasChecked ? 'Двигун не підтверджено' : null
}

const CATALOG_LABELS: Record<Exclude<CatalogStatus, 'unchecked'>, string> = {
  fits: 'Є в каталозі для цього авто',
  does_not_fit: 'У каталозі, але не для цього авто',
  not_in_catalog: 'Немає в каталозі',
}

const CATALOG_CLASSES: Record<Exclude<CatalogStatus, 'unchecked'>, string> = {
  fits: 'confirmed',
  does_not_fit: 'unverified',
  not_in_catalog: 'single_source',
}

/** What the TecDoc catalog says about this number, when the vehicle was chosen from it. */
function CatalogNote({ check }: { check: Candidate['catalog'] }) {
  if (check === undefined || check.status === 'unchecked') return null
  return (
    <p className="card__catalog">
      <span className={`badge badge--${CATALOG_CLASSES[check.status]}`}>
        {CATALOG_LABELS[check.status]}
      </span>
      {check.detail ? <span className="card__catalog-detail">{check.detail}</span> : null}
    </p>
  )
}

export function CandidateCard({ candidate }: Props) {
  const { partNumber, kind, brand, verification } = candidate
  // An older server does not say where a number came from: it can only have been the web.
  const origin = candidate.origin ?? 'web'
  const engine = engineNote(candidate)

  return (
    <article className={`card card--${verification.status}`}>
      <header className="card__head">
        <span className="card__id">
          {brand ? <PartPhoto brand={brand} partNumber={partNumber} /> : null}
          <span className="card__number">{partNumber}</span>
        </span>
        <span className={`badge badge--${verification.status}`}>
          <span aria-hidden="true">{STATUS_ICONS[verification.status]}</span>
          <span>{STATUS_LABELS[verification.status]}</span>
        </span>
      </header>

      <p className="card__meta">
        <span className={`card__origin card__origin--${origin}`}>{ORIGIN_LABELS[origin]}</span>
        <span>{KIND_LABELS[kind]}</span>
        {brand ? <span>{brand}</span> : null}
        {engine ? <span className="card__engine">{engine}</span> : null}
      </p>

      <CatalogNote check={candidate.catalog} />

      <p className="card__reason">{verification.reason}</p>

      {verification.sources.length > 0 ? (
        <ul className="sources">
          {verification.sources.map((source) => {
            const href = safeHttpUrl(source.url)
            return (
              <li key={source.domain} className="source">
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {source.domain}
                  </a>
                ) : (
                  <span>{source.domain}</span>
                )}
                {source.vehicleMentioned ? null : (
                  <span className="source__warn">авто поруч не названо</span>
                )}
                <q className="source__quote">{source.snippet}</q>
              </li>
            )
          })}
        </ul>
      ) : null}
    </article>
  )
}
