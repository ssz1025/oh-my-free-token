import type { FreeBridge } from '../lib/freeModel'

declare global {
  interface Window {
    poolToken?: {
      platform: string
      versions: { electron: string; chrome: string; node: string }
      free: FreeBridge
    }
  }
}

export {}
