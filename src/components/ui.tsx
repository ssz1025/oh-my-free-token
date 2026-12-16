import { useEffect, useId, useState, type ReactNode } from 'react'
import { countdown } from '../lib/format'

export function Panel({
  children,
  className = '',
  beam = false,
}: {
  children: ReactNode
  className?: string
  beam?: boolean
}) {
  return (
    <section className={`panel ${className}`}>
      {beam && <i className="beam-ring" aria-hidden="true" />}
      {children}
    </section>
  )
}

export function PanelHead({ title, extra }: { title: ReactNode; extra?: ReactNode }) {
  return (
    <div className="panel-hd">
      <h2 className="panel-title">
        <i className="bar" aria-hidden="true" />
        {title}
      </h2>
      {extra}
    </div>
  )
}

export function Progress({ value, thin = false }: { value: number; thin?: boolean }) {
  return (
    <div className={`progress ${thin ? 'thin' : ''}`}>
      <i style={{ width: `${Math.min(100, Math.max(0, value * 100)).toFixed(2)}%` }} />
    </div>
  )
}

export function Stat({
  label,
  value,
  unit,
  foot,
  tone,
  gem = false,
}: {
  label: string
  value: string
  unit?: string
  foot?: ReactNode
  tone?: 'mint' | 'violet' | 'amber'
  gem?: boolean
}) {
  return (
    <div className={`stat ${gem ? 'gem' : ''}`}>
      <div className="label">
        <span>{label}</span>
        {tone && <i style={{ width: 6, height: 6, borderRadius: 999, background: `var(--${tone})` }} />}
      </div>
      <div className={`value ${tone ?? ''}`}>
        {value}
        {unit && <span className="unit">{unit}</span>}
      </div>
      {foot && <div className="foot">{foot}</div>}
    </div>
  )
}

export function Ring({
  value,
  size = 132,
  stroke = 9,
  label,
  sub,
  color = 'var(--mint)',
}: {
  value: number
  size?: number
  stroke?: number
  label: string
  sub?: string
  color?: string
}) {
  const id = useId().replace(/:/g, '')
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor="var(--violet)" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * Math.min(1, value)} ${c}`}
          style={{ transition: 'stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeContent: 'center',
          textAlign: 'center',
          gap: 2,
        }}
      >
        <div className="num" style={{ fontSize: size > 120 ? 24 : 20, fontWeight: 620 }}>
          {label}
        </div>
        {sub && <div style={{ fontSize: 10.5, color: 'var(--dim)' }}>{sub}</div>}
      </div>
    </div>
  )
}

export function AreaChart({
  data,
  height = 210,
  unit = '亿 tokens',
}: {
  data: { label: string; produced: number; used: number }[]
  height?: number
  unit?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const w = 760
  const h = height
  const padX = 44
  const padTop = 14
  const padBottom = 26
  const values = data.flatMap((d) => [d.produced, d.used])
  const max = Math.max(...values) * 1.12
  const x = (i: number) => padX + (i * (w - padX * 2)) / Math.max(1, data.length - 1)
  const y = (v: number) => h - padBottom - (v / max) * (h - padTop - padBottom)

  const path = (key: 'produced' | 'used') =>
    data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ')
  const area = (key: 'produced' | 'used') =>
    `${path(key)} L${x(data.length - 1).toFixed(1)},${h - padBottom} L${x(0).toFixed(1)},${h - padBottom} Z`

  const gridValues = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id="area-produced" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--mint)" stopOpacity="0.30" />
            <stop offset="100%" stopColor="var(--mint)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="area-used" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--violet)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--violet)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridValues.map((g) => {
          const gy = padTop + g * (h - padTop - padBottom)
          const val = max * (1 - g)
          return (
            <g key={g}>
              <line x1={padX} x2={w - padX} y1={gy} y2={gy} stroke="var(--line)" strokeDasharray="3 5" />
              <text x={padX - 10} y={gy + 3.5} textAnchor="end" fontSize="9.5" fill="var(--dim)" fontFamily="var(--mono)">
                {val.toFixed(0)}
              </text>
            </g>
          )
        })}

        <path d={area('produced')} fill="url(#area-produced)" />
        <path d={area('used')} fill="url(#area-used)" />
        <path d={path('produced')} fill="none" stroke="var(--mint)" strokeWidth="2" strokeLinecap="round" />
        <path d={path('used')} fill="none" stroke="var(--violet)" strokeWidth="2" strokeLinecap="round" />

        {data.map((d, i) => (
          <g key={d.label}>
            <text x={x(i)} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--dim)">
              {d.label}
            </text>
            <circle cx={x(i)} cy={y(d.produced)} r={hover === i ? 4.2 : 2.6} fill="var(--mint)" />
            <circle cx={x(i)} cy={y(d.used)} r={hover === i ? 4.2 : 2.6} fill="var(--violet)" />
            <rect
              x={x(i) - 26}
              y={padTop}
              width={52}
              height={h - padTop - padBottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
          </g>
        ))}
      </svg>

      {hover !== null && (
        <div
          style={{
            position: 'absolute',
            left: `${(x(hover) / w) * 100}%`,
            top: 4,
            transform: 'translateX(-50%)',
            padding: '7px 10px',
            borderRadius: 8,
            border: '1px solid var(--line-strong)',
            background: 'var(--panel-solid)',
            fontSize: 11,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <div style={{ color: 'var(--dim)', marginBottom: 3 }}>{data[hover].label} · {unit}</div>
          <div className="mint num">产出 {data[hover].produced.toFixed(0)}</div>
          <div className="violet num">消耗 {data[hover].used.toFixed(0)}</div>
        </div>
      )}

      <div className="legend" style={{ marginTop: -6 }}>
        <span><i style={{ background: 'var(--mint)' }} />月度 token 产出</span>
        <span><i style={{ background: 'var(--violet)' }} />成员实际消耗</span>
      </div>
    </div>
  )
}

export function Countdown({ deadline }: { deadline: string }) {
  const [left, setLeft] = useState(() => countdown(deadline))
  useEffect(() => {
    const t = setInterval(() => setLeft(countdown(deadline)), 30_000)
    return () => clearInterval(t)
  }, [deadline])

  const cell = (v: number, unit: string) => (
    <div style={{ textAlign: 'center', minWidth: 44 }}>
      <div className="num" style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.3 }}>
        {String(v).padStart(2, '0')}
      </div>
      <div style={{ fontSize: 10, color: 'var(--dim)', letterSpacing: '0.1em' }}>{unit}</div>
    </div>
  )

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {cell(left.days, 'DAYS')}
      <span style={{ color: 'var(--dim)' }}>:</span>
      {cell(left.hours, 'HRS')}
      <span style={{ color: 'var(--dim)' }}>:</span>
      {cell(left.minutes, 'MIN')}
    </div>
  )
}

export function BarRow({ label, value, max, suffix, tone }: { label: string; value: number; max: number; suffix: string; tone?: 'violet' }) {
  return (
    <div className="bar-row">
      <span style={{ color: 'var(--text-soft)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={label}>
        {label}
      </span>
      <div className="bar-track">
        <div className={`bar-fill ${tone ?? ''}`} style={{ width: `${Math.max(4, (value / max) * 100)}%` }} />
      </div>
      <span className="num" style={{ textAlign: 'right', fontSize: 11.5, color: 'var(--muted)' }}>
        {suffix}
      </span>
    </div>
  )
}

export function MiniGauge({ value, label, valueText }: { value: number; label: string; valueText: string }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--dim)', marginBottom: 5 }}>
        <span>{label}</span>
        <span className="num" style={{ color: 'var(--text)' }}>{valueText}</span>
      </div>
      <Progress value={value} thin />
    </div>
  )
}
