/**
 * 支持渠道配置。
 * - kind 为 link 时，value 填完整链接（https:// 开头）；
 * - kind 为 qr 时，value 填收款码图片路径，例如 ./donate/wechat.png
 *   （把图片放到 public/donate/ 目录，构建后会自动复制到应用根目录）。
 * 留空时页面展示「待补充」状态，不会出现不可点击的死链。
 */
export type DonationKind = 'link' | 'qr'
export type DonationTone = 'mint' | 'violet' | 'amber'

export interface DonationChannel {
  key: string
  name: string
  kind: DonationKind
  value: string
  /** 卡片副标题：账号、主页或收款码说明，留空时显示「渠道信息待补充」 */
  handle: string
  tip: string
  tone: DonationTone
}

export const DONATION_CHANNELS: DonationChannel[] = [
  {
    key: 'afdian',
    name: '爱发电',
    kind: 'link',
    value: '',
    handle: '',
    tip: '按月或一次性赞助，适合长期支持额度与测试成本。',
    tone: 'amber',
  },
  {
    key: 'github',
    name: 'GitHub Sponsors',
    kind: 'link',
    value: '',
    handle: '',
    tip: '面向开发者的公开赞助入口，支持按月或单次。',
    tone: 'violet',
  },
  {
    key: 'wechat',
    name: '微信赞赏码',
    kind: 'qr',
    value: '',
    handle: '',
    tip: '扫码后手动输入金额，小额随缘即可。',
    tone: 'mint',
  },
  {
    key: 'alipay',
    name: '支付宝收款码',
    kind: 'qr',
    value: '',
    handle: '',
    tip: '扫码后手动输入金额，可在备注里留下昵称。',
    tone: 'violet',
  },
]

export const DONATION_USES: { title: string; text: string; tone: DonationTone }[] = [
  {
    title: '自建模型机器',
    text: '把支持投入自有推理机器，减少对上游免费额度的依赖，让可用额度更稳定。',
    tone: 'mint',
  },
  {
    title: '支持一下',
    text: '项目由兴趣和维护者时间驱动，每一份支持都是自愿的燃料，免费模型照常开放。',
    tone: 'amber',
  },
  {
    title: '更多免费模型',
    text: '持续测试并接入新的免费渠道，让可用模型与 token 额度继续增长。',
    tone: 'violet',
  },
]

export const DONATION_NOTES = [
  '支持完全自愿，金额不限；无论是否支持，免费模型额度都会照常提供。',
  '款项优先用于自建模型机器、上游额度与网络测试，持续接入更多免费模型，让免费额度维持更长时间。',
  '应用不记录支持状态，用量账本与支持信息都只留在本机。',
  '如果想指定用途，可以在支持留言中说明。',
]
