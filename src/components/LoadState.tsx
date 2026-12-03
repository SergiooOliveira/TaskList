// Grey placeholder rows while a list loads; one short line for a count or sentence.
export function Skeleton({ rows = 3, line = false }: { rows?: number; line?: boolean }) {
  return (
    <span className={`skeleton${line ? ' line' : ''}`}>
      <span className="sr-only">Loading…</span>
      {Array.from({ length: line ? 1 : rows }, (_, i) => <i key={i} aria-hidden="true" />)}
    </span>
  )
}

// A load failure in plain words, with the reason and a retry.
export function LoadError({ what, error, onRetry }: { what: string; error: string; onRetry: () => void }) {
  return (
    <div className="load-error" role="alert">
      <p>Couldn't load {what}.</p>
      {error && <p className="muted">{error}</p>}
      <button onClick={onRetry}>Try again</button>
    </div>
  )
}
