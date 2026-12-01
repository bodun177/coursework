/** Purely decorative SVGs: hidden from assistive tech. */

export function BrandMark() {
  return (
    <svg className="brand__mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4d8dff" />
          <stop offset="1" stopColor="#7a5cff" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="20" fill="none" stroke="url(#brand-gradient)" strokeWidth="5" strokeDasharray="7 4" />
      <path d="M10 29c1-5 4-8 8-9l4-4h8l4 4c4 1 7 4 8 9v3H10z" fill="url(#brand-gradient)" />
      <circle cx="17" cy="33" r="3" fill="#0b1020" />
      <circle cx="33" cy="33" r="3" fill="#0b1020" />
    </svg>
  )
}

export function SearchIcon() {
  return (
    <svg className="nav__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M16.5 16.5 21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function GearIcon() {
  return (
    <svg className="nav__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function CarSilhouette() {
  return (
    <svg className="hero__car" viewBox="0 0 640 220" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="car-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a3766" />
          <stop offset="1" stopColor="#10162b" />
        </linearGradient>
        <radialGradient id="car-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#4d8dff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#4d8dff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="320" cy="196" rx="290" ry="18" fill="url(#car-glow)" />
      <path
        d="M30 160c4-24 22-34 52-40l78-14c26-26 56-42 98-42h96c34 0 62 14 86 40l64 14c58 8 92 22 100 46l4 24H30z"
        fill="url(#car-body)"
        stroke="#4d8dff"
        strokeOpacity="0.5"
        strokeWidth="2"
      />
      <path d="M178 104c22-20 46-32 84-32h92c26 0 48 10 68 30z" fill="#0b1020" fillOpacity="0.7" />
      <circle cx="150" cy="172" r="30" fill="#0b1020" stroke="#4d8dff" strokeOpacity="0.6" strokeWidth="3" />
      <circle cx="150" cy="172" r="12" fill="#1c2748" />
      <circle cx="490" cy="172" r="30" fill="#0b1020" stroke="#4d8dff" strokeOpacity="0.6" strokeWidth="3" />
      <circle cx="490" cy="172" r="12" fill="#1c2748" />
      <rect x="560" y="140" width="38" height="8" rx="4" fill="#7fb0ff" fillOpacity="0.9" />
    </svg>
  )
}
