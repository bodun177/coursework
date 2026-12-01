import type { Candidate, VerificationStatus } from '../api/lookup'
import { safeHttpUrl } from '../lib/safe-url'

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

const KIND_LABELS: Record<Candidate['kind'], string> = {
  oem: 'Оригінальний номер',
  analog: 'Аналог',
}

function engineNote({ verification }: Candidate): string | null {
  if (verification.engineSupport > 0) return `Двигун збігається: ${verification.engineSupport}`
  const engineWasChecked = verification.sources.some((source) => source.engineMatched !== null)
  return engineWasChecked ? 'Двигун не підтверджено' : null
}

export function CandidateCard({ candidate }: Props) {
  const { partNumber, kind, brand, verification } = candidate
  const engine = engineNote(candidate)

  return (
    <article className={`card card--${verification.status}`}>
      <header className="card__head">
        <span className="card__number">{partNumber}</span>
        <span className={`badge badge--${verification.status}`}>
          <span aria-hidden="true">{STATUS_ICONS[verification.status]}</span>
          <span>{STATUS_LABELS[verification.status]}</span>
        </span>
      </header>

      <p className="card__meta">
        <span>{KIND_LABELS[kind]}</span>
        {brand ? <span>{brand}</span> : null}
        {engine ? <span className="card__engine">{engine}</span> : null}
      </p>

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
