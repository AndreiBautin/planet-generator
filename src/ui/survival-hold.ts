/** Hold-to-work is only for one aimed tree or boulder, never queued ahead. */
export function createHeldHarvest(): {
  start: (now: number, target: string) => void
  stop: () => void
  next: (now: number, target: string | undefined, ready: boolean, busy?: boolean) => boolean
} {
  let key: string | undefined
  let after = 0
  return {
    start: (now, target) => {
      key = target
      after = now + 650
    },
    stop: () => {
      key = undefined
    },
    next: (now, target, ready, busy = false) => {
      if (key === undefined) return false
      if (target !== key || !ready) {
        key = undefined
        return false
      }
      if (busy || now < after) return false
      after = now + 650
      return true
    },
  }
}
