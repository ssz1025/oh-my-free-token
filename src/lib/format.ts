export function num(n: number, digits = 0) {
  return n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function money(n: number, digits = 0) {
  return `¥${num(n, digits)}`
}

export function pct(v: number, digits = 1) {
  return `${(v * 100).toFixed(digits)}%`
}

/** 1_240_000_000 -> 12.4 亿 ；8_420_000 -> 842 万 */
export function tokens(n: number) {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)} 亿`
  if (n >= 10_000) return `${num(n / 10_000, 0)} 万`
  return num(n)
}

export function countdown(target: string) {
  const diff = new Date(target).getTime() - Date.now()
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, over: true }
  return {
    days: Math.floor(diff / 86_400_000),
    hours: Math.floor((diff % 86_400_000) / 3_600_000),
    minutes: Math.floor((diff % 3_600_000) / 60_000),
    over: false,
  }
}
