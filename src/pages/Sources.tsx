import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel, PanelHead } from '../components/ui'
import { bridge, unavailable, type ChannelView, type Snapshot } from '../lib/freeModel'

const routes = [
  {
    title: '公开免密网关',
    body: '上游把免费模型池挂在公开网关上，请求里不带账号、不带 Key。Kilo 免费池走这条路，是这里唯一"开箱即用"的渠道。',
  },
  {
    title: '自备 Key 的免费档',
    body: 'OpenRouter、Groq、Google AI Studio 这类平台给自建 Key 一个免费额度。Key 由你自己去开通，应用只负责保存和转发。',
  },
  {
    title: '匿名客户端额度',
    body: 'OpenCode 的匿名额度本意只服务它自己的客户端。这里按上游实测到的线缆形状重建请求，属于绕过客户端限制的做法，默认关闭。',
  },
]

const CONTRACT_TEMPLATE = `{
  "version": "2.2.3",
  "systemPrompt": "……官方 CLI 的系统提示原文；可用 {{cwd}} / {{platform}} 占位……",
  "tools": [
    {
      "name": "read",
      "description": "……官方原文，必须逐字一致……",
      "parameters": {
        "type": "object",
        "properties": {
          "path": { "type": "string", "description": "……" }
        },
        "required": ["path"]
      }
    }
  ]
}`

const boundaries = [
  '免费额度由上游单方面提供，可以随时限流、改规则或下线，应用端不会替上游做任何承诺。',
  '免费不等于无限：按出口 IP、按 Key、按天都有配额，撞到上限就是 429，应用不重试、不换出口、不伪造来源。',
  '免费也不等于私有：免费池通常会记录 prompt 用于改进服务。不要通过免费渠道发送密码、密钥、身份信息或商业机密。',
  '本应用不是模型提供方，也不托管任何模型响应；回答由对应上游生成并直接回到本机。',
]

export default function Sources() {
  const [snapshot, setSnapshot] = useState<Snapshot>(unavailable)
  const [note, setNote] = useState('')
  const [copied, setCopied] = useState(false)
  const api = useMemo(() => bridge(), [])

  useEffect(() => {
    if (!api) return
    void api.snapshot().then(setSnapshot)
  }, [api])

  const importContract = async () => {
    if (!api) return
    const result = await api.importContract()
    if (result.canceled) return
    if (result.error) {
      setNote(`导入失败：${result.error}`)
      return
    }
    const warnings = result.warnings?.length ? `；${result.warnings.join('；')}` : ''
    setNote(`已导入 ${result.contract?.toolCount ?? 0} 个工具${warnings}`)
    setSnapshot(await api.snapshot())
  }

  const clearContract = async () => {
    if (!api) return
    await api.clearContract()
    setNote('契约已清除，匿名车道回到「只列模型」状态')
    setSnapshot(await api.snapshot())
  }

  const copyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(CONTRACT_TEMPLATE)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setNote('剪贴板不可用，请手动选中下面的模板复制')
    }
  }

  const channels: ChannelView[] = snapshot.channels

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="kicker">渠道说明</div>
        <h1 className="title" style={{ marginTop: 10 }}>每个 token 是谁给的，写在这里</h1>
        <p className="desc" style={{ marginTop: 8, maxWidth: 780 }}>
          拼Token 本身不生产模型。免费额度全部来自下面这些上游，应用只做三件事：把请求按上游要求的形状发出去、
          把回来的 token 记在本机账本里、把结果转发给调用方。任何一条渠道的免费政策变化，都会原样反映到这一页和用量曲线里。
        </p>
        </div>
      </div>

      <Panel>
        <PanelHead title="总览" extra={<span className="badge grey">{channels.length || 7} 条渠道</span>} />
        <div className="panel-body" style={{ paddingTop: 4 }}>
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th style={{ paddingLeft: 0 }}>渠道</th>
                  <th>运营方</th>
                  <th>免费从哪来</th>
                  <th>需要什么</th>
                  <th style={{ paddingRight: 0 }}>状态</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((channel) => (
                  <tr key={channel.id}>
                    <td style={{ paddingLeft: 0 }}>
                      <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>{channel.label}</div>
                      <div className="mono" style={{ fontSize: 10.5, color: 'var(--dim)' }}>{channel.id}</div>
                    </td>
                    <td style={{ fontSize: 12 }}>{channel.vendor}</td>
                    <td style={{ fontSize: 11.5, color: 'var(--muted)', maxWidth: 260 }}>{channel.freeMode}</td>
                    <td style={{ fontSize: 11.5 }}>
                      {channel.kind === 'keyless' ? '无（免密）' : channel.kind === 'local' ? '本机服务' : '自备 API Key'}
                    </td>
                    <td style={{ paddingRight: 0 }}>
                      <span className={`badge ${channel.enabled ? 'mint' : 'grey'}`}>{channel.enabled ? '已启用' : '未启用'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {channels.length === 0 && (
            <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--dim)' }}>
              当前不在桌面应用中，读不到渠道明细；下面的说明仍然适用。
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHead title="三条接入路径" />
        <div className="panel-body">
          <div className="grid-3">
            {routes.map((route) => (
              <div className="channel-card" key={route.title} style={{ marginTop: 0 }}>
                <div style={{ fontSize: 13, color: 'var(--text-soft)', marginBottom: 6 }}>{route.title}</div>
                <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85 }}>{route.body}</div>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead
          title="通用模型名与自动切换"
          extra={<span className="badge mint">{snapshot.router.alias}</span>}
        />
        <div className="panel-body">
          <p className="desc" style={{ marginTop: 0, maxWidth: 900 }}>
            除了逐个指定 <span className="mono">渠道/模型</span>，还可以只写一个通用模型名（默认
            <span className="mono" style={{ color: 'var(--mint)' }}> {snapshot.router.alias} </span>，可在「免费模型」页改名）。
            本机收到这个名字后，会从可用免费模型里自动挑选并依次尝试，调用方不需要关心上游额度与模型增删。
          </p>
          <div className="grid-3" style={{ marginTop: 12 }}>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>怎么排序</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                优先选你在模型清单里标为「好评」的模型；未评价时按模型族与参数规模的能力预设排序，并参考上下文长度。
                标「差评」的模型会被排到后面。
              </div>
            </div>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>怎么切换</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                某个模型额度用光（429）、鉴权失败或上游异常时，本机自动试下一个候选；失败的模型进入冷却期
                （额度类错误按上游 Retry-After，默认 5 分钟），后续请求会先跳过它。
              </div>
            </div>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>怎么限制范围</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                默认全部免费模型参与切换；可在「免费模型」页只勾选几个高质量模型作为候选子集，
                防止自动切到低智模型拖累输出质量。流式回答一旦已输出部分内容，不会中途拼接另一个模型的回答。
              </div>
            </div>
          </div>
          <div className="code" style={{ marginTop: 14 }}>{`// 调用方只需要写通用模型名
{"model": "${snapshot.router.alias}", "messages": [{"role": "user", "content": "你好"}]}
// 返回里的 model 字段是本次实际命中的模型`}</div>
        </div>
      </Panel>

      <div className="grid-2">
        {channels.map((channel) => (
          <Panel key={channel.id}>
            <PanelHead
              title={channel.label}
              extra={
                <div style={{ display: 'flex', gap: 6 }}>
                  {channel.experimental && <span className="badge amber">实验</span>}
                  <span className={`badge ${channel.enabled ? 'mint' : 'grey'}`}>{channel.enabled ? '已启用' : '未启用'}</span>
                </div>
              }
            />
            <div className="panel-body" style={{ paddingTop: 12 }}>
              <div className="kv">
                <dt>免费方式</dt>
                <dd style={{ fontFamily: 'var(--sans)', fontSize: 11.5, textAlign: 'right', maxWidth: 300 }}>{channel.freeMode}</dd>
              </div>
              <div className="kv">
                <dt>额度与限流</dt>
                <dd style={{ fontFamily: 'var(--sans)', fontSize: 11.5, textAlign: 'right', maxWidth: 300 }}>{channel.limits}</dd>
              </div>
              <div className="kv">
                <dt>需要放弃的隐私</dt>
                <dd style={{ fontFamily: 'var(--sans)', fontSize: 11.5, textAlign: 'right', maxWidth: 300 }}>{channel.caveat}</dd>
              </div>
              {channel.baseUrl && (
                <div className="kv">
                  <dt>端点</dt>
                  <dd style={{ fontSize: 10.5, wordBreak: 'break-all', textAlign: 'right', maxWidth: 320 }}>{channel.baseUrl}</dd>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                {channel.homepage && (
                  <a className="btn ghost small" href={channel.homepage} target="_blank" rel="noreferrer">官网</a>
                )}
                {channel.docs && (
                  <a className="btn ghost small" href={channel.docs} target="_blank" rel="noreferrer">官方文档</a>
                )}
                <Link className="btn ghost small" to="/free">去配置</Link>
              </div>
            </div>
          </Panel>
        ))}
      </div>

      <Panel>
        <PanelHead title="这条链路怎么实现的" extra={<span className="badge mint">全部在本机</span>} />
        <div className="panel-body">
          <div className="grid-2">
            <div>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 6 }}>请求路径</div>
              <div className="code">
{`调用方（页面 / 你自己的脚本）
  → 127.0.0.1 本地网关（带本机密钥）
  → 渠道适配层（头集、模型 id、会话号）
  → 上游端点（不经任何中转）
  → 流式回包 / 用量记账`}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 6 }}>落盘位置</div>
              <div className="code">
{`渠道配置与密钥：${snapshot.settingsFile || 'userData/free-model/free-model.json'}
用量账本：${snapshot.usageFile || 'userData/free-model/free-usage.json'}
官方工具契约：${snapshot.contract.ready ? `已导入 · ${snapshot.contract.toolCount} 个工具` : '未导入'}`}
              </div>
            </div>
          </div>

          <div className="grid-3" style={{ marginTop: 14 }}>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>记账口径</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                上游回了 usage 就照抄；只回一部分就补零；完全没回才按字符估算，并在记录里标「估」。地图上不猜测。
              </div>
            </div>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>不重试、不轮换</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                429 就如实告诉调用方，并带上上游给的 Retry-After。不做出口轮换，也不伪装客户端版本去绕限流。
              </div>
            </div>
            <div className="channel-card" style={{ marginTop: 0 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>只绑回环</div>
              <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85, marginTop: 6 }}>
                网关只监听 127.0.0.1，且除健康检查外都要密钥。想给局域网用，请自己套一层带鉴权的反代。
              </div>
            </div>
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead
          title="匿名车道的契约导入"
          extra={<span className={`badge ${snapshot.contract.ready ? 'mint' : 'amber'}`}>{snapshot.contract.ready ? `已导入 · ${snapshot.contract.toolCount} 个工具` : '未导入'}</span>}
        />
        <div className="panel-body">
          <div className="grid-2">
            <div>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 6 }}>为什么需要这份文件</div>
              <div style={{ fontSize: 11.8, color: 'var(--muted)', lineHeight: 1.9 }}>
                上游把匿名额度限定为「只能由官方客户端使用」，并按客户端指纹校验：头集、会话号，以及逐个逐字的官方工具定义与系统提示。
                前两项由本应用按公开实测的线缆形状自行生成；工具与提示的原文属于上游客户端资产，本实现不内置，改为由你导入一份契约文件。
                没有契约时，匿名车道只提供模型清单，对话会在本地被拦下并说明原因。
              </div>
              <div className="kv" style={{ marginTop: 10 }}>
                <dt>文件位置</dt>
                <dd style={{ fontSize: 10.5, wordBreak: 'break-all', textAlign: 'right', maxWidth: 260 }}>
                  {snapshot.contract.path || 'userData/free-model/opencode-contract.json'}
                </dd>
              </div>
              <div className="kv">
                <dt>版本 / 系统提示</dt>
                <dd style={{ fontSize: 10.5 }}>
                  {snapshot.contract.version || '—'} · {snapshot.contract.hasSystemPrompt ? '已带' : '未带'}
                </dd>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button type="button" className="btn primary small" onClick={() => void importContract()}>导入契约 JSON</button>
                <button type="button" className="btn ghost small" onClick={() => void copyTemplate()}>{copied ? '已复制模板' : '复制模板'}</button>
                {snapshot.contract.ready && (
                  <button className="btn ghost small" onClick={() => void clearContract()}>清除</button>
                )}
              </div>
              {note && (
                <div
                  style={{ marginTop: 10, fontSize: 11.5, lineHeight: 1.8, color: note.startsWith('导入失败') ? 'var(--amber)' : 'var(--mint)' }}
                  role="status"
                  aria-live="polite"
                >
                  {note}
                </div>
              )}
              <span className="sr-only" role="status" aria-live="polite">{copied ? '契约模板已复制到剪贴板' : ''}</span>
            </div>
            <div>
              <div style={{ fontSize: 12.5, color: 'var(--text-soft)', marginBottom: 6 }}>契约文件格式</div>
              <div className="code" style={{ maxHeight: 300, overflowY: 'auto' }}>{CONTRACT_TEMPLATE}</div>
              <div style={{ marginTop: 8, fontSize: 11, color: 'var(--dim)', lineHeight: 1.8 }}>
                导入后：调用方工具改名为 <span className="mono">mcp_&lt;hash&gt;</span> 避让官方名，官方定义逐字追加，系统提示拼在你原有的 system 之后，
                响应里的工具名再还原。重复整形是幂等的。
              </div>
            </div>
          </div>
          {snapshot.contract.ready && snapshot.contract.toolNames.length > 0 && (
            <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {snapshot.contract.toolNames.map((name) => (
                <span className="tag" key={name}>{name}</span>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHead title="边界与风险" extra={<span className="badge amber">请读完再开</span>} />
        <div className="panel-body">
          {boundaries.map((text, index) => (
            <div key={text} style={{ display: 'flex', gap: 10, padding: '7px 0', fontSize: 12.3, color: 'var(--text-soft)', lineHeight: 1.85 }}>
              <span className="num" style={{ color: 'var(--amber)', fontSize: 11, flex: 'none', paddingTop: 2 }}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{text}</span>
            </div>
          ))}
          <div className="risk-note">
            匿名车道需要说明白：上游把该额度限定为「只能由它自己的客户端使用」。本应用按公开实测的线缆形状重建请求，
            与上游条款存在冲突，且上游一次改动就会整条车道失效。因此该渠道默认关闭；本实现也<b>不内置</b>上游客户端的工具描述与系统提示等资产——
            没有导入契约时，它只能列出模型，对话会被上游拒绝，页面会把上游的原话展示出来。
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="常见问题" extra={<span className="badge grey">7 个问题</span>} />
        <div className="panel-body" style={{ paddingTop: 4, paddingBottom: 8 }}>
          <details className="faq">
            <summary>免费模型用掉的 token 会被算成付费额度吗？</summary>
            <p>不会。免费渠道的用量只进本机账本，用于观察实际消耗；它不是账户余额，也不代表上游剩余额度。</p>
          </details>
          <details className="faq">
            <summary>为什么不能把所有渠道的剩余 token 加在一起？</summary>
            <p>Kilo、OpenRouter 主要按请求数和 IP/Key/天限流，Groq、Google 还分每分钟 token 与每日 token，本机 Ollama 则没有上游总量。不同渠道、不同窗口、不同单位不能直接相加；上下文长度是单次对话的输入窗口，也不是剩余额度。</p>
          </details>
          <details className="faq">
            <summary>为什么 Kilo 不用填 Key，OpenRouter 却要？</summary>
            <p>Kilo 把免费模型池挂在公开网关上，请求本身不带身份；OpenRouter 需要账号身份来计限额，所以必须有一把 Key。两种都是上游的免费策略，只是形态不同。</p>
          </details>
          <details className="faq">
            <summary>Kilo 免费池能发敏感内容吗？</summary>
            <p>不建议。上游在模型卡里声明免费池的 prompt 可能被记录并用于改进服务。客户资料、密钥、合同之类的输入请走你自己的付费端点。</p>
          </details>
          <details className="faq">
            <summary>本地网关的地址能给别人用吗？</summary>
            <p>默认只绑 127.0.0.1，别人连不上。要共享请自建反向代理并在那一层做鉴权与限速——本应用不会替你开放可路由地址。</p>
          </details>
          <details className="faq">
            <summary>上游改了接口会导致什么？</summary>
            <p>对应渠道的模型清单会变空或返回 4xx/429，页面显示上游原文，其余渠道不受影响。这类失败不会被伪装成"模型质量差"。</p>
          </details>
          <details className="faq">
            <summary>通用模型名 {snapshot.router.alias} 是怎么切换模型的？</summary>
            <p>它不是一个真实的上游模型，而是本机的自动路由入口：优先选你标为好评的模型，其次按能力预设排序；某个模型额度用光（429）或上游失败时自动切到下一个并冷却一段时间。可以在「免费模型」页勾选参与切换的模型子集，默认全部参与。</p>
          </details>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="参考与致谢" />
        <div className="panel-body">
          <p className="desc" style={{ margin: 0, maxWidth: 900 }}>
            免费渠道的接入方式参考了开源项目 <span className="mono">Ebony-Vinyl/dsh-our-free-model</span>（OFM）公开记录的线上实测结论：
            哪些上游有免密池、匿名车道的闸门由什么组成、上游改动会以什么形式失效。本仓库的实现是按这些结论重新写的——
            渠道注册表、传输层、会话铸造、用量账本与网关均为独立代码，没有复制该项目的源码或资产。
            渠道本身的商标与条款归各自运营方所有，本应用与其没有隶属或背书关系。
          </p>
        </div>
      </Panel>
    </div>
  )
}
