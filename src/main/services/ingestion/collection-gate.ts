export type CollectionGate = {
  pause(): void
  resume(): void
  active(): boolean
  stopped(): boolean
  beginFile(): void
  endFile(): void
}

export function createCollectionGate(): CollectionGate {
  let active = true
  let inFile = false

  return {
    pause() {
      active = false
    },
    resume() {
      active = true
    },
    active() {
      return active
    },
    stopped() {
      return !active && !inFile
    },
    beginFile() {
      inFile = true
    },
    endFile() {
      inFile = false
    },
  }
}