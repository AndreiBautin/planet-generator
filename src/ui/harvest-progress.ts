/** Work is saved by the server; the hint never invents local mining progress. */
export function harvestProgress(work: number, needed: number, perHit: number): string {
  const total = Math.max(0.1, needed)
  const done = Math.max(0, Math.min(total, work))
  const percent = Math.round((done / total) * 100)
  const hits = Math.max(1, Math.ceil((total - done) / Math.max(0.1, perHit)))
  return `${String(percent)}% · ${String(hits)} ${hits === 1 ? 'hit' : 'hits'} left`
}

/** Target ids contain colons; the fraction is always the final field. */
export function hitPercent(event: string): number {
  const fraction = Number(event.split(':').at(-1))
  return Number.isFinite(fraction) ? Math.round(Math.max(0, Math.min(1, fraction)) * 100) : 0
}
