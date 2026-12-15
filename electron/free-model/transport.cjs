'use strict'

/**
 * HTTP 传输层：一次 JSON 往返，以及「按行读 SSE」的流式读取。
 *
 * 设计取舍：
 * - 只用全局 fetch，不引第三方依赖；
 * - 所有失败都收敛成 UpstreamError，带上可归类的原因，页面据此给出可读的解释；
 * - 流式读取带空闲超时（每来一块就重置），避免上游挂住时进程被拖死。
 */

const CODE = {
  config: 'CONFIG',
  auth: 'AUTH',
  quota: 'QUOTA',
  model: 'MODEL',
  timeout: 'TIMEOUT',
  network: 'NETWORK',
  upstream: 'UPSTREAM',
  aborted: 'ABORTED',
}

class UpstreamError extends Error {
  constructor(message, code, extra = {}) {
    super(message)
    this.name = 'UpstreamError'
    this.code = code
    Object.assign(this, extra)
  }
}

function retryAfterMs(headers) {
  const raw = headers?.get?.('retry-after')
  if (!raw) return undefined
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds > 0) return Math.trunc(seconds * 1000)
  const at = Date.parse(raw)
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined
}

function reasonOf(status) {
  if (status === 401 || status === 403) return CODE.auth
  if (status === 429) return CODE.quota
  if (status === 404) return CODE.model
  if (status >= 500) return CODE.upstream
  return CODE.upstream
}

function failureOf(status, payload, text, headers) {
  const detail =
    payload?.error?.message
    || (typeof payload?.error === 'string' ? payload.error : '')
    || payload?.message
    || String(text || '').slice(0, 240)
    || `HTTP ${status}`
  const kind = payload?.error?.type || payload?.error?.code || payload?.type || ''
  return new UpstreamError(detail, reasonOf(status), {
    status,
    type: typeof kind === 'string' ? kind : '',
    retryAfterMs: retryAfterMs(headers),
    headers,
  })
}

function toNetworkError(error, signal) {
  if (error instanceof UpstreamError) return error
  if (signal?.aborted || error?.name === 'AbortError') {
    return new UpstreamError('请求已取消', CODE.aborted)
  }
  return new UpstreamError(`无法连接上游：${error?.message || error}`, CODE.network)
}

function parseJson(text) {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function httpJson(url, options = {}) {
  const { method = 'GET', headers = {}, body, timeoutMs = 20000, signal } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  const relay = () => controller.abort()
  signal?.addEventListener?.('abort', relay, { once: true })
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    })
    const text = await response.text()
    const payload = parseJson(text)
    if (!response.ok) throw failureOf(response.status, payload, text, response.headers)
    return { status: response.status, payload, text, headers: response.headers }
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new UpstreamError(`上游在 ${timeoutMs}ms 内没有响应`, CODE.timeout)
    }
    throw toNetworkError(error, signal)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', relay)
  }
}

/**
 * 打开一条流式响应。返回前就把非 2xx 收敛成 UpstreamError，
 * 因此调用方拿到 response 时只需处理正常数据。
 */
async function openStream(url, options = {}) {
  const { method = 'POST', headers = {}, body, timeoutMs = 180000, signal } = options
  const controller = new AbortController()
  const relay = () => controller.abort()
  signal?.addEventListener?.('abort', relay, { once: true })
  let timer = setTimeout(() => controller.abort(), timeoutMs)
  timer.unref?.()
  const keepAlive = () => {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), timeoutMs)
    timer.unref?.()
  }
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw failureOf(response.status, parseJson(text), text, response.headers)
    }
    if (!response.body) throw new UpstreamError('上游返回了空响应体', CODE.upstream)
    return {
      status: response.status,
      headers: response.headers,
      body: response.body,
      /** 每读到一块就续命，主循环里调用。 */
      keepAlive,
      close() {
        clearTimeout(timer)
        signal?.removeEventListener?.('abort', relay)
        controller.abort()
      },
      get timedOut() {
        return controller.signal.aborted && !signal?.aborted
      },
    }
  } catch (error) {
    clearTimeout(timer)
    signal?.removeEventListener?.('abort', relay)
    throw toNetworkError(error, signal)
  }
}

/**
 * 把一条 SSE 流拆成 data 行。忽略注释行（`: keepalive`）与空帧，
 * 同时兼容 \n\n 与 \r\n\r\n 两种分隔。
 */
async function* sseData(stream, { signal } = {}) {
  const reader = stream.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      if (signal?.aborted) throw new UpstreamError('请求已取消', CODE.aborted)
      const { value, done } = await reader.read()
      if (done) break
      stream.keepAlive?.()
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let cut = buffer.indexOf('\n\n')
      while (cut !== -1) {
        const frame = buffer.slice(0, cut)
        buffer = buffer.slice(cut + 2)
        const data = frame
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n')
        if (data) yield data
        cut = buffer.indexOf('\n\n')
      }
    }
    buffer += decoder.decode()
    const tail = buffer
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
    if (tail) yield tail
  } catch (error) {
    if (stream.timedOut) throw new UpstreamError('上游流式响应中途停住，已断开', CODE.timeout)
    throw toNetworkError(error, signal)
  } finally {
    reader.cancel?.().catch?.(() => {})
    stream.close?.()
  }
}

module.exports = { CODE, UpstreamError, httpJson, openStream, sseData, retryAfterMs }
