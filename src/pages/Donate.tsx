import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel, PanelHead, Stat } from '../components/ui'
import { DONATION_CHANNELS, DONATION_NOTES, DONATION_USES, type DonationChannel } from '../lib/donation'

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 5h6v6" />
      <path d="M19 5l-7.5 7.5" />
      <path d="M18 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.5" />
    </svg>
  )
}

function QrIcon({ size = 17 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="6" height="6" rx="1.2" />
      <rect x="14.5" y="3.5" width="6" height="6" rx="1.2" />
      <rect x="3.5" y="14.5" width="6" height="6" rx="1.2" />
      <path d="M14.5 14.5h2.5v2.5h-2.5zM19.5 14.5h1M14.5 19.5h1M18.5 18.5h2v2" />
    </svg>
  )
}

function ChannelCard({ channel }: { channel: DonationChannel }) {
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'fail'>('idle')
  const [qrBroken, setQrBroken] = useState(false)
  const configured = channel.value.trim().length > 0

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(channel.value)
      setCopyState('done')
    } catch {
      setCopyState('fail')
    }
    setTimeout(() => setCopyState('idle'), 1800)
  }

  return (
    <article className={`donate-card tone-${channel.tone} ${configured ? '' : 'is-empty'}`}>
      <div className="donate-card-hd">
        <span className="donate-icon">{channel.kind === 'link' ? <LinkIcon /> : <QrIcon />}</span>
        <div className="donate-card-title">
          <b>{channel.name}</b>
          <span>{channel.handle || (configured ? (channel.kind === 'link' ? '外部链接' : '扫码查看') : '渠道信息待补充')}</span>
        </div>
        <span className={`badge ${configured ? 'mint' : 'grey'}`}>{configured ? (channel.kind === 'link' ? '外链' : '扫码') : '待补充'}</span>
      </div>

      <p className="donate-tip">{channel.tip}</p>

      {channel.kind === 'qr' && (
        configured && !qrBroken ? (
          <img
            className="donate-qr"
            src={channel.value}
            alt={`${channel.name}收款码`}
            loading="lazy"
            onError={() => setQrBroken(true)}
          />
        ) : (
          <div className="donate-qr is-placeholder">
            <QrIcon size={30} />
            <span>{qrBroken ? '收款码加载失败' : '收款码暂未上传'}</span>
          </div>
        )
      )}

      <div className="donate-card-foot">
        {channel.kind === 'link' ? (
          configured ? (
            <>
              <a className="btn primary small" href={channel.value} target="_blank" rel="noreferrer">
                前往{channel.name}
              </a>
              <button type="button" className="btn ghost small" onClick={() => void copy()}>
                {copyState === 'done' ? '已复制' : copyState === 'fail' ? '复制失败' : '复制链接'}
              </button>
            </>
          ) : (
            <button type="button" className="btn ghost small" disabled>
              渠道筹备中
            </button>
          )
        ) : configured && !qrBroken ? (
          <span className="donate-hint">扫码或截图保存后手动输入金额</span>
        ) : (
          <span className="donate-hint">渠道补充后会在这里展示收款码</span>
        )}
      </div>
    </article>
  )
}

export default function Donate() {
  const configuredCount = DONATION_CHANNELS.filter((channel) => channel.value.trim().length > 0).length

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="kicker">支持一下</div>
          <h1 className="title" style={{ marginTop: 10 }}>支持一下</h1>
          <p className="desc" style={{ marginTop: 8, maxWidth: 760 }}>
            各家渠道的免费模型额度都汇聚在本机一个入口，打开就能用，额度按月持续补充。
            你的支持会投入自建模型机器与更多免费模型接入，让这份免费额度维持得更久。
          </p>
        </div>
        <div className="donate-head-tags">
          <span className="badge mint">免费额度 · 即开即用</span>
          <span className="badge grey">全渠道汇聚</span>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="调用成本" value="0" unit="元" tone="mint" foot="免费模型额度直接用，无需充值" />
        <Stat label="免费额度" value="全渠道" foot="多家上游额度汇聚成本机统一入口" />
        <Stat label="token 用量" value="大额度" foot="日常问答、写作与代码场景都能覆盖" />
        <Stat label="支持去向" value="自建机器" foot="支持一下，接入更多免费模型" />
      </div>

      <Panel>
        <PanelHead title="支持方式" extra={<span className="badge grey">{configuredCount}/{DONATION_CHANNELS.length} 个可用</span>} />
        <div className="panel-body donate-body">
          <p className="desc" style={{ margin: '0 0 14px', maxWidth: 780 }}>
            任选一个顺手的渠道即可。链接类渠道会在系统浏览器中打开，收款码类渠道可直接扫码。
          </p>
          <div className="donate-grid">
            {DONATION_CHANNELS.map((channel) => (
              <ChannelCard key={channel.key} channel={channel} />
            ))}
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="支持去向" extra={<span className="badge grey">自建机器 · 更多模型</span>} />
        <div className="panel-body" style={{ paddingTop: 14 }}>
          <div className="donate-use-grid">
            {DONATION_USES.map((item, index) => (
              <div key={item.title} className={`donate-use tone-${item.tone}`}>
                <span className="donate-use-idx">0{index + 1}</span>
                <b>{item.title}</b>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="支持说明" extra={<span className="badge grey">先看这里</span>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <ul className="donate-notes">
            {DONATION_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <p className="desc" style={{ margin: '12px 0 0' }}>
            把免费额度用起来就是最好的支持；有余力就支持一下，每一份都会让免费额度维持得更久。
          </p>
          <div style={{ marginTop: 14 }}>
            <Link className="btn ghost small" to="/settings">回到设置</Link>
          </div>
        </div>
      </Panel>
    </div>
  )
}
