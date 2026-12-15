export const plan = {
  code: 'PT-01',
  round: '第 01 期',
  title: '8× RTX 4090 · 192GB 显存推理主机',
  hostModel: 'Lambda Vector 8-GPU',
  location: '上海 · 松江 IDC B4 机柜',
  deadline: '2026-12-27T20:00:00+08:00',
  totalShares: 200,
  fundedShares: 147,
  pricePerShare: 1340,
  totalBudget: 268000,
  tokenPerShare: 6_200_000,
  monthlyTokenPool: 1_240_000_000,
  monthlyRentGross: 2678,
  commissionRate: 0.15,
  monthlyOpex: 2800,
  paybackMonths: 22.0,
  annualized: 0.546,
  onlineModels: 5,
  totalModels: 7,
  gpuUtil: 0.87,
  gpuTemp: 68,
  queue: 12,
  powerDraw: 2.86,
  uptime: 0.9993,
}

export const rentPlan = {
  window: '每日 00:00 – 08:00（北京时间）',
  pricePerHour: 18,
  pricePerCard: 2.4,
  fillRate: 0.62,
  commission: 0.15,
  settleDay: '每月 5 日',
  split: '出租净收入 100% 进入公共收益池，按持有份额等比分配',
  opex: '电费、机柜、带宽等运维成本由发起人承担，前 12 个月不从收益池扣除',
}

export type GpuModel = {
  name: string
  size: string
  quant: string
  gpus: number
  vram: string
  throughput: string
  tps: number
  scene: string
  online: boolean
}

export const models: GpuModel[] = [
  {
    name: 'Qwen3-235B-A22B',
    size: '235B MoE · 22B 激活',
    quant: 'FP8',
    gpus: 8,
    vram: '178 GB',
    throughput: '1,860 tok/s',
    tps: 1860,
    scene: '通用推理 / 长文写作 / 复杂 Agent',
    online: true,
  },
  {
    name: 'DeepSeek-V3.1',
    size: '671B MoE · 37B 激活',
    quant: 'W4A8',
    gpus: 8,
    vram: '186 GB',
    throughput: '460 tok/s',
    tps: 460,
    scene: '代码生成 / 数学推理 / 深度检索',
    online: true,
  },
  {
    name: 'Qwen3-32B',
    size: '32B Dense',
    quant: 'AWQ-Int4',
    gpus: 1,
    vram: '20 GB',
    throughput: '3,200 tok/s',
    tps: 3200,
    scene: '高频短请求 / 客服 / 批量任务',
    online: true,
  },
  {
    name: 'Llama-3.3-70B-Instruct',
    size: '70B Dense',
    quant: 'AWQ-Int4',
    gpus: 2,
    vram: '42 GB',
    throughput: '1,120 tok/s',
    tps: 1120,
    scene: '英文写作 / 多语种翻译',
    online: true,
  },
  {
    name: 'GLM-4.5-Air',
    size: '106B MoE · 12B 激活',
    quant: 'FP8',
    gpus: 4,
    vram: '96 GB',
    throughput: '1,420 tok/s',
    tps: 1420,
    scene: '中文理解 / 表格抽取 / 工具调用',
    online: true,
  },
  {
    name: 'FLUX.1-dev',
    size: '12B 扩散模型',
    quant: 'FP8',
    gpus: 1,
    vram: '16 GB',
    throughput: '6.4 张/分钟',
    tps: 640,
    scene: '文生图 / 图生图',
    online: false,
  },
  {
    name: 'Whisper-large-v3',
    size: '1.55B 语音',
    quant: 'FP16',
    gpus: 1,
    vram: '6 GB',
    throughput: '42× 实时',
    tps: 420,
    scene: '语音转写 / 字幕生成',
    online: false,
  },
]

export const hostSpecs = [
  { k: '主机型号', v: 'Lambda Vector 8-GPU (2026 款)' },
  { k: 'GPU', v: '8 × NVIDIA RTX 4090 24GB GDDR6X' },
  { k: '显存合计', v: '192 GB' },
  { k: 'CPU', v: 'AMD EPYC 7443P · 24C / 48T' },
  { k: '内存', v: '512 GB DDR4-3200 ECC' },
  { k: '本地存储', v: '8 TB NVMe Gen4（模型盘 4TB + 数据盘 4TB）' },
  { k: '网络', v: '10 Gbps 上行 / 独立公网 IP' },
  { k: '整机功耗', v: '峰值 3.6 kW · 闲时 1.2 kW' },
  { k: '机柜与托管', v: '上海松江 IDC B4 · 2U 机位 · 双路市电' },
  { k: '整机采购价', v: '¥ 216,000' },
  { k: '托管与运维预付', v: '¥ 52,000（12 个月）' },
  { k: '众筹总预算', v: '¥ 268,000' },
]

export const timeline = [
  { date: '12-27', title: '募集截止', desc: '满额或到期即锁定份额，未达 80% 全额原路退回', done: false, current: true },
  { date: '12-28', title: '锁定资金与采购', desc: '资金进入托管账户，向渠道下单 8 卡整机', done: false },
  { date: '01-09', title: '到场验机与压测', desc: '公开直播 72 小时压测，出具跑分报告', done: false },
  { date: '01-12', title: '上架与模型部署', desc: '入驻机柜，部署 7 个预装模型并开放 API', done: false },
  { date: '02-05', title: '首次结算', desc: '1 月 token 额度与出租收益按份额发放', done: false },
]

export const shares = {
  held: 6,
  joinedAt: '2026-05-18',
  daysHeld: 211,
  monthlyQuota: 37_200_000,
  usedThisMonth: 18_420_000,
  cumulativeIncome: 364.4,
  tokenBalance: 41_600_000,
}

export type MonthPoint = { label: string; produced: number; used: number }

export const monthly: MonthPoint[] = [
  { label: '7月', produced: 1080, used: 640 },
  { label: '8月', produced: 1120, used: 780 },
  { label: '9月', produced: 1180, used: 910 },
  { label: '10月', produced: 1210, used: 1020 },
  { label: '11月', produced: 1240, used: 1130 },
  { label: '12月', produced: 1240, used: 780 },
]

export const settlements = [
  { month: '2026-11', used: 34_100_000, rentShare: 68.4 },
  { month: '2026-10', used: 30_800_000, rentShare: 65.1 },
  { month: '2026-09', used: 27_500_000, rentShare: 62.4 },
  { month: '2026-08', used: 23_400_000, rentShare: 59.8 },
  { month: '2026-07', used: 19_200_000, rentShare: 56.6 },
  { month: '2026-06', used: 12_600_000, rentShare: 52.1 },
]

export const usageLog = [
  { time: '今天 14:22', model: 'Qwen3-235B-A22B', tokens: '286,400', task: '合同条款比对 · 127 页' },
  { time: '今天 11:08', model: 'DeepSeek-V3.1', tokens: '194,200', task: '代码仓库重构建议' },
  { time: '昨天 22:41', model: 'GLM-4.5-Air', tokens: '1,120,000', task: '发票批量结构化抽取' },
  { time: '昨天 09:15', model: 'Qwen3-32B', tokens: '2,480,000', task: '客服工单自动分类' },
  { time: '12-13 18:03', model: 'Llama-3.3-70B', tokens: '462,000', task: '英文技术文档翻译' },
]

export const bidFeed = [
  { user: 'K***n', shares: 8, time: '3 分钟前', tone: 'mint' },
  { user: '阿**树', shares: 2, time: '17 分钟前', tone: 'grey' },
  { user: 'L***y', shares: 20, time: '42 分钟前', tone: 'violet' },
  { user: '陈**', shares: 5, time: '1 小时前', tone: 'grey' },
  { user: 'm***o', shares: 10, time: '2 小时前', tone: 'mint' },
]

export const benefits = [
  { title: 'token 自用额度', detail: '每份每月 620 万 tokens，全模型通用，按 1:1 折算标准 token', tone: 'mint' },
  { title: '闲时出租分成', detail: '00:00–08:00 出租算力，净收入 100% 按份额等比分配', tone: 'violet' },
  { title: '优先队列', detail: '成员请求优先于外部租户，高峰期不排队', tone: 'mint' },
  { title: '额度滚存', detail: '当月未用完的 token 额度可滚存 1 个月，不回收', tone: 'grey' },
  { title: '硬件知情权', detail: '采购单据、验机直播、月度电费与出租流水全部公开', tone: 'grey' },
  { title: '份额转让', detail: '持有满 6 个月后可转让，平台收取 2% 手续费', tone: 'amber' },
]

export const faqs = [
  {
    q: '众筹的钱去哪儿了？会不会被挪用？',
    a: '款项进入第三方托管账户，仅能在募集达成后定向支付给硬件渠道商与 IDC，付款凭证与发票在「主机与模型」页公示。若募集未达 80%，48 小时内原路全额退款。',
  },
  {
    q: 'token 额度怎么算出来的？会不会虚标？',
    a: '以 8 卡 4090 运行 Qwen3-235B-A22B（FP8）的实测吞吐 1,860 tok/s 为基准，扣除 45% 的调度冗余与出租时段，得月度可分配池 12.4 亿 tokens。上架后每周公布实测跑分，连续两周低于承诺吞吐的 85%，自动延长分红期。',
  },
  {
    q: '闲时出租没人租怎么办？',
    a: '出租收益按 62% 历史成交率保守测算，即使零出租，token 自用额度仍然照常发放，仅影响约 27% 的月度收益。出租成交数据每月公开。',
  },
  {
    q: '什么时候能开始用？',
    a: '募集截止后 12 天左右完成采购与验机，上架后成员即可获得 API Key。首个结算日为次月 5 日。',
  },
  {
    q: '可以退出吗？',
    a: '持有满 6 个月可申请转让份额，平台撮合并收取 2% 手续费；亦可申请按当期净值由发起人回购，回购价格按硬件残值 + 未分配收益计算。',
  },
  {
    q: '电费涨价 / 显卡贬值谁承担？',
    a: '前 12 个月运维成本由发起人承担。硬件按 36 个月直线折旧计入净值，退出时按账面残值结算，额度与分成不受折旧影响。',
  },
]

export const rules = [
  {
    title: '募集与资金规则',
    items: [
      '每份 ¥1,340，共 200 份，单人单期上限 40 份',
      '募集达 80%（160 份）即视为成团，未达则全额退款',
      '资金由第三方托管，仅用于硬件采购、IDC 托管与验机物流',
      '采购单据、发票、验机录像在应用内公开可查',
    ],
  },
  {
    title: 'token 额度规则',
    items: [
      '每份每月 620 万 tokens，每月 1 日 00:00 重置',
      '未使用额度可滚存 1 个月，上限为单月额度的 100%',
      '全部预装模型通用，按标准 token 1:1 折算（图像按张数折算 4 万 token）',
      '成员请求优先于外部租户，高峰期不进入排队',
    ],
  },
  {
    title: '收益分配与结算',
    items: [
      '月度总收益 = 出租净收入 + 超额 token 对外销售收入',
      '出租净收入 = 出租流水 × (1 − 平台佣金 15%)',
      '收益 100% 按持有份额等比分配，每月 5 日结算至账户余额',
      '单份月度收益低于 ¥10 时并入下月发放，避免碎额转账',
    ],
  },
  {
    title: '退出与转让',
    items: [
      '持有满 6 个月可发起转让，平台撮合，手续费 2%',
      '发起人回购价 = 硬件账面残值 + 未分配收益 − 待摊费用',
      '硬件按 36 个月直线折旧，残值每月公示',
      '转让不影响受让方当期额度，额度随份额同步转移',
    ],
  },
]

export const risks = [
  { title: '硬件贬值', level: '中', text: 'GPU 迭代速度快，36 个月后残值可能低于账面净值。' },
  { title: '出租成交率不足', level: '中', text: '闲时算力市场价格波动，成交率低于 40% 将影响约 20% 月度收益。' },
  { title: '电价与托管涨价', level: '低', text: '前 12 个月由发起人承担，之后超出部分从公共收益扣除。' },
  { title: '合规与内容风险', level: '低', text: '外部出租仅接入实名认证的企业客户，内容经审计网关过滤。' },
]
