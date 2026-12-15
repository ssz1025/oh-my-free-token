import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { plan, shares as seed } from '../mock/data'

type StoreValue = {
  extraShares: number
  heldShares: number
  monthlyQuota: number
  fundedShares: number
  remainingShares: number
  raisedAmount: number
  addShares: (n: number) => void
  reset: () => void
}

const KEY = 'pooltoken.extraShares'

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [extraShares, setExtraShares] = useState<number>(() => {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? Number(raw) : 0
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  })

  useEffect(() => {
    localStorage.setItem(KEY, String(extraShares))
  }, [extraShares])

  const addShares = useCallback((n: number) => {
    setExtraShares((prev) => Math.min(prev + n, plan.totalShares - plan.fundedShares + prev))
  }, [])

  const reset = useCallback(() => setExtraShares(0), [])

  const value = useMemo<StoreValue>(() => {
    const heldShares = seed.held + extraShares
    return {
      extraShares,
      heldShares,
      monthlyQuota: heldShares * plan.tokenPerShare,
      fundedShares: plan.fundedShares + extraShares,
      remainingShares: plan.totalShares - plan.fundedShares - extraShares,
      raisedAmount: (plan.fundedShares + extraShares) * plan.pricePerShare,
      addShares,
      reset,
    }
  }, [extraShares, addShares, reset])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore 必须在 StoreProvider 内使用')
  return ctx
}
