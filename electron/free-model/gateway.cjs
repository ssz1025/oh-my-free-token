'use strict'

/**
 * 本地转发网关：把免费渠道包装成 OpenAI 兼容接口，只绑回环地址。
 *
 * 支持：
 *   GET  /healthz
 *   GET  /v1/models
 *   POST /v1/chat/completions   （流式与非流式）
 *
 * 鉴权用配置文件里的本机密钥，无密钥请求一律 401——否则任何本机进程
 * 都能白嫖这台机器汇总出来的免费额度。
 */

const http = require('node:http')
const crypto = require('node:crypto')

const HOST = '127.0.0.1'

function json(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function fail(res, status, message, code = 'invalid_request_error') {
  json(res, status, { error: { message, type: code } })
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function createGateway({ service }) {
  let server = null
  let boundPort = 0
  let lastError = ''
  let requests = 0

  /** 请求头里的密钥对上哪一把就返回哪一把——一把密钥对应一个调用方标识。 */
  function matchKey(req) {
    const header = req.headers.authorization ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : String(req.headers['x-api-key'] ?? '')
    if (!token) return null
    const given = Buffer.from(token)
    for (const entry of service.gatewayKeys()) {
      const expected = Buffer.from(entry.key)
      if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) {
        const expired = Number(entry.expiresAt) > 0 && Number(entry.expiresAt) <= Date.now()
        return { entry, expired }
      }
    }
    return null
  }

  async function handleModels(res) {
    const { models, warnings } = await service.catalog()
    json(res, 200, {
      object: 'list',
      data: models.map((m) => ({
        id: m.key,
        object: 'model',
        created: Math.floor(Date.now() / 1000),
        owned_by: m.channel,
        pooltoken: {
          channel: m.channel,
          upstream: m.model,
          context: m.context,
          ...(m.auto ? { auto: true, candidates: m.candidates } : {}),
        },
      })),
      warnings,
    })
  }

  async function handleChat(req, res, actor) {
    let payload
    try {
      payload = JSON.parse(await readBody(req))
    } catch (error) {
      fail(res, 400, error.message)
      return
    }
    const stream = payload?.stream === true
    const includeUsage = payload?.stream_options?.include_usage === true
    const id = `chatcmpl-${crypto.randomBytes(8).toString('hex')}`
    const created = Math.floor(Date.now() / 1000)

    try {
      if (!stream) {
        const result = await service.chat({
          model: payload.model,
          messages: payload.messages,
          temperature: payload.temperature,
          maxTokens: payload.max_tokens ?? payload.max_completion_tokens,
          stream: false,
          source: 'gateway',
          keyId: actor.id,
          keyLabel: actor.label,
        })
        json(res, 200, {
          id,
          object: 'chat.completion',
          created,
          model: result.model,
          choices: [{ index: 0, message: { role: 'assistant', content: result.text }, finish_reason: 'stop' }],
          pooltoken: {
            channel: result.channel,
            channelLabel: result.channelLabel,
            model: result.model,
            ...(result.alias ? { alias: result.alias } : {}),
          },
          usage: {
            prompt_tokens: result.usage.input,
            completion_tokens: result.usage.output,
            total_tokens: result.usage.input + result.usage.output,
            estimated: result.estimated,
          },
        })
        return
      }

      const send = (chunk) => {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`)
      }
      // 延迟到首个 delta 或请求完成后再写响应头：通用模型名切换候选失败时还能返回正确的 HTTP 错误
      let started = false
      let routed = null
      const startStream = () => {
        if (started) return
        started = true
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
          ...(routed ? { 'x-pooltoken-channel': routed.channel, 'x-pooltoken-model': routed.model } : {}),
        })
        send({
          id,
          object: 'chat.completion.chunk',
          created,
          model: routed?.model ?? payload.model,
          choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
        })
      }
      const result = await service.chat({
        model: payload.model,
        messages: payload.messages,
        temperature: payload.temperature,
        maxTokens: payload.max_tokens ?? payload.max_completion_tokens,
        stream: true,
        source: 'gateway',
        keyId: actor.id,
        keyLabel: actor.label,
        signal: undefined,
        onRoute: (route) => {
          routed = route
          startStream()
        },
        onReasoning: () => {
          startStream()
        },
        onDelta: (text) => {
          startStream()
          send({ id, object: 'chat.completion.chunk', created, model: routed?.model ?? payload.model, choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })
        },
      })
      startStream()
      send({ id, object: 'chat.completion.chunk', created, model: payload.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
      if (includeUsage) {
        send({
          id,
          object: 'chat.completion.chunk',
          created,
          model: payload.model,
          choices: [],
          usage: {
            prompt_tokens: result.usage.input,
            completion_tokens: result.usage.output,
            total_tokens: result.usage.input + result.usage.output,
          },
        })
      }
      res.write('data: [DONE]\n\n')
      res.end()
    } catch (error) {
      const status = error?.status && Number.isInteger(error.status) ? error.status : 502
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: { message: error.message, type: error.code ?? 'upstream_error' } })}\n\n`)
        res.end()
        return
      }
      fail(res, status === 401 ? 502 : status, error?.message ?? '上游请求失败', error?.code ?? 'upstream_error')
    }
  }

  async function route(req, res) {
    requests += 1
    const url = new URL(req.url ?? '/', `http://${HOST}:${boundPort}`)
    if (url.pathname === '/healthz') {
      json(res, 200, { ok: true, requests })
      return
    }
    const matched = matchKey(req)
    if (!matched) {
      fail(res, 401, '缺少或使用了错误的网关密钥', 'authentication_error')
      return
    }
    if (matched.expired) {
      const until = new Date(matched.entry.expiresAt).toLocaleString('zh-CN', { hour12: false })
      fail(res, 401, `密钥「${matched.entry.label}」已于 ${until} 过期，请到设置页更换`, 'authentication_error')
      return
    }
    const actor = matched.entry
    if (req.method === 'GET' && url.pathname === '/v1/models') {
      await handleModels(res)
      return
    }
    if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
      await handleChat(req, res, actor)
      return
    }
    fail(res, 404, '只有 /v1/models 与 /v1/chat/completions', 'not_found_error')
  }

  function status() {
    return {
      running: Boolean(server?.listening),
      host: HOST,
      port: boundPort,
      url: boundPort ? `http://${HOST}:${boundPort}/v1` : '',
      requests,
      lastError,
    }
  }

  function start(port = service.gatewaySettings().port) {
    if (server?.listening) return Promise.resolve(status())
    service.ensureGatewayKey()
    return new Promise((resolve) => {
      const attempt = (candidate) => {
        const next = http.createServer((req, res) => {
          route(req, res).catch((error) => {
            if (!res.headersSent) fail(res, 500, error.message ?? '网关内部错误', 'server_error')
            else res.end()
          })
        })
        next.on('error', (error) => {
          if (error.code === 'EADDRINUSE' && candidate < port + 20) {
            next.close()
            attempt(candidate + 1)
            return
          }
          lastError = error.message
          server = null
          resolve(status())
        })
        next.listen(candidate, HOST, () => {
          server = next
          boundPort = candidate
          lastError = ''
          service.patchGateway({ enabled: true, port: candidate })
          resolve(status())
        })
      }
      attempt(port)
    })
  }

  /**
   * persist=false 用于退出应用：只关监听，不把用户的“默认开启”改写成关闭。
   * 界面上的手动关闭仍走默认的 persist=true。
   */
  function stop({ persist = true } = {}) {
    if (server) {
      server.close()
      server = null
      boundPort = 0
    }
    if (persist) service.patchGateway({ enabled: false })
    return status()
  }

  return { start, stop, status }
}

module.exports = { createGateway }
