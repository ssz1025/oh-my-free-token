import { Link } from 'react-router-dom'
import { BarRow, Panel, PanelHead } from '../components/ui'
import { hostSpecs, models, plan, timeline } from '../mock/data'
import { money, pct } from '../lib/format'

const budget = [
  { label: 'GPU × 8', amount: 156000, note: 'RTX 4090 24GB · ¥19,500 / 卡' },
  { label: '主机平台', amount: 60000, note: 'EPYC 7443P + 512GB ECC + 8TB NVMe' },
  { label: '托管预付', amount: 52000, note: 'IDC 12 个月 · 含电费与带宽' },
]

export default function Host() {
  const budgetMax = Math.max(...budget.map((b) => b.amount))
  const speedMax = Math.max(...models.map((m) => m.tps))

  return (
    <div className="page">
      <div>
        <div className="kicker">硬件清单</div>
        <h1 className="title" style={{ marginTop: 10 }}>{plan.hostModel}</h1>
        <p className="desc" style={{ marginTop: 8, maxWidth: 720 }}>
          一台可以对公采购、可以上门验机的标准 8 卡推理主机。所有采购凭证、验机直播与压测报告在募集完成后公开，
          成员可以随时核对硬件与公示配置是否一致。
        </p>
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) 380px' }}>
        <Panel>
          <PanelHead title="整机配置" extra={<span className="badge mint">已锁定渠道价</span>} />
          <div className="panel-body" style={{ paddingTop: 8 }}>
            <table className="data">
              <tbody>
                {hostSpecs.map((s) => (
                  <tr key={s.k}>
                    <td style={{ width: 160, color: 'var(--dim)', fontSize: 12.5 }}>{s.k}</td>
                    <td className="num" style={{ fontSize: 12.5 }}>{s.v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="预算构成" extra={<span className="num mint">{money(plan.totalBudget)}</span>} />
          <div className="panel-body">
            <div style={{ display: 'grid', gap: 4 }}>
              {budget.map((b) => (
                <BarRow key={b.label} label={b.label} value={b.amount} max={budgetMax} suffix={money(b.amount).replace('¥', '')} />
              ))}
            </div>
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed rgba(255,255,255,0.08)' }}>
              {budget.map((b) => (
                <div key={b.note} style={{ fontSize: 11, color: 'var(--dim)', lineHeight: 1.9 }}>
                  · {b.note}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: 'rgba(70,224,176,0.06)', border: '1px solid rgba(70,224,176,0.16)', fontSize: 11.5, color: '#bfe9dd', lineHeight: 1.8 }}>
              预算已包含 12 个月托管与运维，期间电费上涨风险由发起人承担，不从收益池扣除。
            </div>
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHead
          title="预装模型矩阵"
          extra={<span className="badge grey">{plan.onlineModels} / {plan.totalModels} 在线</span>}
        />
        <div className="panel-body">
          <div className="grid-2">
            {models.map((m) => (
              <div
                key={m.name}
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 12,
                  padding: '14px 15px 12px',
                  background: 'linear-gradient(180deg, rgba(255,255,255,0.025), rgba(255,255,255,0))',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, letterSpacing: '-0.1px' }}>{m.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 3 }}>{m.size}</div>
                  </div>
                  <span className={`badge ${m.online ? 'mint' : 'grey'}`}>{m.online ? '在线' : '待部署'}</span>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                  <span className="tag">{m.quant}</span>
                  <span className="tag">{m.gpus} 卡</span>
                  <span className="tag">占用 {m.vram}</span>
                </div>

                <div style={{ marginTop: 12 }}>
                  <BarRow label="实测吞吐" value={m.tps} max={speedMax} suffix={m.throughput} tone={m.online ? undefined : 'violet'} />
                </div>

                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>适用 · {m.scene}</div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 14, fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.9 }}>
            吞吐数据来自 2026-12-02 同型号机器实测（输入 512 / 输出 256，batch 32 平均），按标准 token 折算；
            上架后每周复测并公开，连续两周低于承诺值 85% 自动延长分红期。
          </div>
        </div>
      </Panel>

      <div className="grid-3">
        <Panel>
          <PanelHead title="验机与压测标准" />
          <div className="panel-body" style={{ paddingTop: 10 }}>
            <dl style={{ margin: 0 }}>
              <div className="kv"><dt>满载时长</dt><dd>连续 72 小时</dd></div>
              <div className="kv"><dt>显存带宽检测</dt><dd>≥ 92% 理论值</dd></div>
              <div className="kv"><dt>GPU 温度上限</dt><dd>≤ 78 °C</dd></div>
              <div className="kv"><dt>网络回程</dt><dd>≥ 8 Gbps</dd></div>
              <div className="kv"><dt>不合格处理</dt><dd>整机退换</dd></div>
            </dl>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="交付节点" />
          <div className="panel-body" style={{ paddingTop: 14 }}>
            <div className="timeline">
              {timeline.map((t) => (
                <div key={t.date} className={`timeline-item ${t.done ? 'done' : ''}`}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                    <span className="num" style={{ fontSize: 11, color: t.current ? 'var(--mint)' : 'var(--dim)' }}>{t.date}</span>
                    <span style={{ fontSize: 12.5, color: t.current ? '#eaf6f2' : '#c4ccd9' }}>{t.title}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="运行状态" extra={<span className="badge mint">99.93% 在线</span>} />
          <div className="panel-body" style={{ paddingTop: 10 }}>
            <dl style={{ margin: 0 }}>
              <div className="kv"><dt>GPU 利用率</dt><dd className="mint">{pct(plan.gpuUtil)}</dd></div>
              <div className="kv"><dt>整机功率</dt><dd>{plan.powerDraw} kW</dd></div>
              <div className="kv"><dt>GPU 温度</dt><dd>{plan.gpuTemp} °C</dd></div>
              <div className="kv"><dt>排队请求</dt><dd>{plan.queue}</dd></div>
              <div className="kv"><dt>累计异常重启</dt><dd>0 次</dd></div>
            </dl>
            <Link className="btn ghost small" to="/plan" style={{ marginTop: 14, width: '100%' }}>查看拼车方案 →</Link>
          </div>
        </Panel>
      </div>
    </div>
  )
}
