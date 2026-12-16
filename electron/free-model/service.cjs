'use strict'

/**
 * 免费模型服务：把「渠道 → 模型清单 → 一次对话 → 用量记账」串起来。
 *
 * 它不关心 UI，也不开端口；本地网关（gateway.cjs）只是它的另一个调用方。
 */

const fs = require('node:fs')
const path = require('node:path')
const { CHANNELS, byId, describe, pickers, speakText } = require('./providers.cjs')
const { CODE, UpstreamError, httpJson, openStream, sseData } = require('./transport.cjs')
const wire = require('./wire.cjs')
const { createSettings } = require('./settings.cjs')
const { createUsageLedger, estimateTokens } = require('./usage.cjs')
const { createHealthLedger, failureState } = require('./health.cjs')
const { parseRateLimits, normalizeModelMeta, assessQuality, modelQuota, quotaForChannel, summarizeFreeTokens, estimateFreeTokens } = require('./insights.cjs')
const autoRoute = require('./router.cjs')

const LISTING_TTL_MS = 10 * 60 * 1000
const CONTRACT_FILE = 'opencode-contract.json'
const CONTRACT_MAX_BYTES = 2 * 1024 * 1024

function joinUrl(base, suffix) {
  const head = String(base || '').replace(/\/+$/, '')
  const tail = String(suffix || '').startsWith('/') ? suffix : `/${suffix}`
  return `${head}${tail}`
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function createFreeModelService({ dataDir }) {
  const settings = createSettings(dataDir)
  const usage = createUsageLedger(dataDir)
  const health = createHealthLedger(dataDir)
  const contractPath = path.join(dataDir, CONTRACT_FILE)
  const cache = new Map()
  const cooldown = autoRoute.createCooldown()

  function loadContract() {
    try {
      const raw = JSON.parse(fs.readFileSync(contractPath, 'utf8'))
      if (!raw || !Array.isArray(raw.tools)) return null
      return raw
    } catch {
      return null
    }
  }
  let contract = loadContract()

  function channelConfig(channel) {
    const state = settings.channel(channel.id) ?? {}
    return { ...channel, ...state, baseUrl: state.baseUrl || channel.baseUrl }
  }

  function headersFor(channel, { stream, session }) {
    if (channel.wire === 'anon') return wire.anonymousHeaders({ session, stream })
    const headers = { 'content-type': 'application/json', ...(channel.headers ?? {}) }
    if (!channel.noAuth) {
      const key = settings.channel(channel.id)?.apiKey ?? ''
      if (key) headers.authorization = `Bearer ${key}`
    }
    return headers
  }

  function missingKey(channel) {
    return channel.kind === 'apikey' && !settings.channel(channel.id)?.apiKey
  }

  function missingBase(channel) {
    return !channel.baseUrl
  }

  async function listModels(channel, { force = false } = {}) {
    const cached = cache.get(channel.id)
    if (!force && cached && Date.now() - cached.at < LISTING_TTL_MS) return cached

    const result = { at: Date.now(), models: [], error: null, status: 'ok' }
    if (missingBase(channel)) {
      return { at: Date.now(), models: [], status: 'unconfigured', error: '还没有填写 Base URL' }
    }
    if (missingKey(channel)) {
      return { at: Date.now(), models: [], status: 'unconfigured', error: '还没有填写 API Key' }
    }

    const picker = pickers[channel.modelPicker] ?? pickers.any
    const session = channel.wire === 'anon' ? wire.mintSession(`${settings.sessionSeed()}:list`) : undefined
    const pingStarted = Date.now()
    try {
      const { payload, headers } = await httpJson(joinUrl(channel.baseUrl, channel.modelsPath), {
        headers: headersFor(channel, { stream: false, session }),
        timeoutMs: 15000,
      })
      health.recordPing(channel.id, Date.now() - pingStarted)
      const quotaObservation = parseRateLimits(headers)
      if (quotaObservation) health.recordQuota(channel.id, quotaObservation)
      const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []
      const models = rows
        .filter((row) => row && typeof row.id === 'string' && picker(row) && speakText(row))
        .map((row) => {
          const meta = normalizeModelMeta(row)
          return {
            id: row.id,
            label: typeof row.name === 'string' && row.name ? row.name : row.id,
            context: meta.context,
            ...meta,
          }
        })
        .sort((a, b) => a.id.localeCompare(b.id))
      result.models = models
      result.status = models.length > 0 ? 'ok' : 'empty'
      if (models.length === 0) result.error = '清单里没有可用的免费模型'
    } catch (error) {
      result.status = error?.code === CODE.quota ? 'throttled' : 'error'
      result.error = error?.message ?? String(error)
    }
    cache.set(channel.id, result)
    settings.markChannel(channel.id, {
      status: result.status,
      lastError: result.error ?? '',
      modelCount: result.models.length,
      checkedAt: result.at,
    })
    return result
  }

  /** 自动切换的候选模型：来自已启用且可用的渠道，按用户勾选的子集过滤。 */
  function autoCandidatesFrom(rows) {
    const routerState = settings.router()
    const allowed = routerState.models
    const real = rows.filter((row) => !row.auto)
    const picked = allowed.length ? real.filter((row) => allowed.includes(row.key)) : real
    const usable = picked.filter((row) => {
      const channel = byId.get(row.channel)
      if (!channel) return false
      const state = settings.channel(channel.id)
      if (!state?.enabled) return false
      if (channel.requiresContract && !contract) return false
      return true
    })
    return autoRoute.rankModels(usable, { ratings: routerState.ratings, cooldown })
  }

  async function catalog({ force = false } = {}) {
    const rows = []
    const channels = []
    const warnings = []
    const todayModels = usage.windowStats().byModel
    for (const channel of CHANNELS) {
      const state = settings.channel(channel.id)
      const live = channelConfig(channel)
      const ready = !missingBase(live) && !missingKey(live)
      // 每个渠道都带回状态，界面才能把 7 个渠道完整列出来（包括尚未配置的）。
      const info = {
        id: channel.id,
        label: channel.label,
        kind: channel.kind,
        enabled: Boolean(state?.enabled),
        ready,
        status: ready ? 'unknown' : 'unconfigured',
        error: ready ? '' : missingBase(live) ? '还没有填写 Base URL' : '还没有填写 API Key',
        modelCount: 0,
      }
      channels.push(info)
      // 已启用的渠道必须列出；未启用的渠道只要免密/本机/已填 Key，也列出来供体检和启用前评估。
      if (!state?.enabled && !ready) continue
      if (!ready) {
        warnings.push({ channel: channel.id, message: `${channel.label}：${info.error}` })
        continue
      }
      const listed = await listModels(live, { force })
      info.status = listed.status
      info.error = listed.error ?? ''
      info.modelCount = listed.models.length
      // 未启用渠道的失败只挂在渠道分组上，不打扰全局告警。
      if (listed.error && state?.enabled) warnings.push({ channel: channel.id, message: `${channel.label}：${listed.error}` })
      const pingMs = health.ping(channel.id)?.latencyMs ?? null
      for (const model of listed.models) {
        rows.push({
          key: `${channel.id}/${model.id}`,
          channel: channel.id,
          channelLabel: channel.label,
          model: model.id,
          label: model.label,
          context: model.context,
          maxOutput: model.maxOutput,
          tools: model.tools,
          reasoning: model.reasoning,
          vision: model.vision,
          description: model.description,
          releaseDate: model.releaseDate,
          knowledge: model.knowledge,
          quality: assessQuality({ id: model.id, ...model }),
          health: health.model(`${channel.id}/${model.id}`),
          quota: modelQuota(channel.id, model.id, todayModels[`${channel.id}/${model.id}`]),
          pingMs,
          enabled: Boolean(state?.enabled),
          free: true,
        })
      }
    }
    const routerState = settings.router()
    const candidates = autoCandidatesFrom(rows)
    rows.unshift({
      key: routerState.alias,
      channel: 'auto',
      channelLabel: '自动切换',
      model: routerState.alias,
      label: '通用模型名（自动切换）',
      context: null,
      free: true,
      auto: true,
      candidates: candidates.length,
    })
    return { models: rows, channels, warnings, at: Date.now() }
  }

  async function resolve(modelKey) {
    const text = String(modelKey ?? '')
    const slash = text.indexOf('/')
    if (slash > 0) {
      const id = text.slice(0, slash)
      const channel = byId.get(id)
      if (channel) return { channel: channelConfig(channel), modelId: text.slice(slash + 1) }
    }
    for (const channel of CHANNELS) {
      const state = settings.channel(channel.id)
      if (!state?.enabled) continue
      const listed = await listModels(channelConfig(channel))
      if (listed.models.some((m) => m.id === text)) {
        return { channel: channelConfig(channel), modelId: text }
      }
    }
    throw new UpstreamError(`没有找到模型 "${text}"，请先确认对应渠道已启用`, CODE.model)
  }

  function assertUsable(channel, { allowDisabled = false } = {}) {
    const state = settings.channel(channel.id)
    if (!state?.enabled && !allowDisabled) throw new UpstreamError(`渠道 ${channel.label} 未启用`, CODE.config)
    if (missingBase(channel)) throw new UpstreamError(`渠道 ${channel.label} 还没有填写 Base URL`, CODE.config)
    if (missingKey(channel)) throw new UpstreamError(`渠道 ${channel.label} 需要 API Key`, CODE.config)
    if (channel.wire === 'anon' && channel.requiresContract && !contract) {
      throw new UpstreamError(
        '匿名车道需要官方工具契约才能整形请求；当前未导入契约资产，请到「渠道说明」查看原因',
        CODE.config,
      )
    }
  }

  function normalizeMessages(messages) {
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new UpstreamError('messages 不能为空', CODE.config)
    }
    return messages
      .filter((m) => m && typeof m.role === 'string')
      .map((m) => ({
        role: ['system', 'user', 'assistant', 'tool'].includes(m.role) ? m.role : 'user',
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
      }))
  }

  function pickUsage(payload) {
    const raw = payload?.usage ?? payload?.x_groq?.usage ?? null
    if (!raw) return null
    const input = Number(raw.prompt_tokens ?? raw.input_tokens ?? 0)
    const output = Number(raw.completion_tokens ?? raw.output_tokens ?? 0)
    const cached = Number(raw.prompt_tokens_details?.cached_tokens ?? raw.cached_tokens ?? 0)
    if (!Number.isFinite(input) && !Number.isFinite(output)) return null
    return { input: input || 0, output: output || 0, cached: cached || 0 }
  }

  /** 单次对话：发给指定渠道的指定模型，成功或失败都记一笔账。 */
  async function attemptChat({ channel, modelId, allowDisabled = false }, request, messages) {
    const started = Date.now()
    assertUsable(channel, { allowDisabled })
    const stream = request.stream !== false
    const session = channel.wire === 'anon'
      ? wire.mintSession(`${settings.sessionSeed()}:${request.sessionId ?? 'global'}`)
      : undefined

    const body = {
      model: modelId,
      messages,
      stream,
      ...(Number.isFinite(request.temperature) ? { temperature: request.temperature } : {}),
      ...(Number.isFinite(request.maxTokens) ? { max_tokens: request.maxTokens } : {}),
      ...(Array.isArray(request.tools) && request.tools.length > 0 ? { tools: request.tools } : {}),
      ...(request.toolChoice ? { tool_choice: request.toolChoice } : {}),
    }

    let rename = new Map()
    if (channel.wire === 'anon') {
      if (channel.requiresContract && contract) {
        const shaped = wire.shapeAnonymousBody(body, contract, { cwd: process.cwd() })
        rename = shaped.rename
      }
      body.stream_options = { include_usage: true }
    }

    const url = channel.wire === 'anon'
      ? joinUrl(channel.baseUrl, wire.anonChatPath())
      : joinUrl(channel.baseUrl, channel.chatPath)
    const headers = headersFor(channel, { stream, session })
    // 让调用方在流开始前就知道真正要打的是哪个渠道/模型（通用模型名会切换）
    request.onRoute?.({ channel: channel.id, channelLabel: channel.label, model: modelId })

    let text = ''
    let reasoning = ''
    let toolCalls = 0
    let usageRow = null
    try {
      if (!stream) {
        const { payload, headers: responseHeaders } = await httpJson(url, { method: 'POST', headers, body, timeoutMs: request.timeoutMs ?? 180000, signal: request.signal })
        const quotaObservation = parseRateLimits(responseHeaders)
        if (quotaObservation) health.recordQuota(channel.id, quotaObservation)
        const message = payload?.choices?.[0]?.message
        text = message?.content ?? ''
        reasoning = message?.reasoning_content ?? message?.reasoning ?? ''
        toolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls.length : 0
        usageRow = pickUsage(payload)
        if (reasoning) request.onReasoning?.(reasoning)
        if (text) request.onDelta?.(text)
      } else {
        const response = await openStream(url, { headers, body, timeoutMs: request.timeoutMs ?? 180000, signal: request.signal })
        const quotaObservation = parseRateLimits(response.headers)
        if (quotaObservation) health.recordQuota(channel.id, quotaObservation)
        for await (const data of sseData(response, { signal: request.signal })) {
          if (data === '[DONE]') break
          let frame
          try {
            frame = JSON.parse(data)
          } catch {
            continue
          }
          if (frame?.error) throw new UpstreamError(frame.error.message ?? '上游返回错误帧', CODE.upstream)
          const delta = frame?.choices?.[0]?.delta
          const think = delta?.reasoning_content ?? delta?.reasoning
          if (typeof think === 'string' && think) {
            reasoning += think
            request.onReasoning?.(think)
          }
          if (typeof delta?.content === 'string' && delta.content) {
            text += delta.content
            request.onDelta?.(delta.content)
          }
          const calls = delta?.tool_calls
          if (Array.isArray(calls)) {
            toolCalls += calls.length
            for (const call of calls) {
              if (call?.function?.name) call.function.name = wire.restoreToolName(call.function.name, rename)
            }
          }
          if (frame?.usage) usageRow = pickUsage(frame)
        }
      }

      const estimated = usageRow === null
      const usageFinal = usageRow ?? {
        input: estimateTokens(messages.map((m) => m.content).join('\n')),
        output: estimateTokens(text),
        cached: 0,
      }
      usage.record({
        channel: channel.id,
        model: modelId,
        input: usageFinal.input,
        output: usageFinal.output,
        cached: usageFinal.cached,
        latencyMs: Date.now() - started,
        estimated,
        ok: true,
        source: request.source ?? 'app',
        keyId: request.keyId ?? '',
        keyLabel: request.keyLabel ?? '',
      })
      health.record({
        channel: channel.id,
        model: modelId,
        state: text.trim() || toolCalls > 0 ? 'ok' : reasoning.trim() ? 'reasoning-only' : 'empty',
        ok: true,
        latencyMs: Date.now() - started,
        source: request.source ?? 'app',
        status: 200,
        error: text.trim() || reasoning.trim() || toolCalls > 0 ? '' : '请求成功，但没有返回可见文本、推理或工具调用',
      })
      return {
        text,
        reasoning,
        channel: channel.id,
        channelLabel: channel.label,
        model: modelId,
        requested: request.model,
        usage: usageFinal,
        estimated,
        latencyMs: Date.now() - started,
        shaped: channel.wire === 'anon' && rename.size >= 0 && Boolean(contract),
      }
    } catch (error) {
      const quotaObservation = parseRateLimits(error?.headers)
      if (quotaObservation) health.recordQuota(channel.id, quotaObservation)
      const state = failureState(error)
      usage.record({
        channel: channel.id,
        model: modelId,
        input: 0,
        output: 0,
        cached: 0,
        latencyMs: Date.now() - started,
        ok: false,
        source: request.source ?? 'app',
        keyId: request.keyId ?? '',
        keyLabel: request.keyLabel ?? '',
        error: error?.message ?? String(error),
      })
      health.record({
        channel: channel.id,
        model: modelId,
        state,
        ok: false,
        latencyMs: Date.now() - started,
        source: request.source ?? 'app',
        status: error?.status ?? null,
        error: error?.message ?? String(error),
      })
      throw error
    }
  }

  async function chat(request = {}) {
    const messages = normalizeMessages(request.messages)
    const routerState = settings.router()
    const requested = String(request.model ?? '').trim()

    if (requested.toLowerCase() !== routerState.alias.toLowerCase()) {
      const target = await resolve(request.model)
      return attemptChat(target, request, messages)
    }

    // 通用模型名：按好评与能力排序，额度用光/上游失败时自动切换下一个。
    const { models } = await catalog()
    const ranked = autoCandidatesFrom(models)
    if (ranked.length === 0) {
      throw new UpstreamError(
        routerState.models.length
          ? `通用模型名 ${routerState.alias} 没有可用候选：勾选的模型当前都不在启用渠道中，请调整勾选或启用对应渠道`
          : `通用模型名 ${routerState.alias} 没有可用候选：请先启用至少一个免费渠道`,
        CODE.model,
      )
    }

    const attempts = []
    let lastError = null
    for (const candidate of ranked) {
      let target
      try {
        target = await resolve(candidate.key)
      } catch (error) {
        attempts.push({ key: candidate.key, ok: false, code: error?.code ?? '', error: error?.message ?? String(error) })
        lastError = error
        continue
      }
      let emitted = false
      const wrapped = {
        ...request,
        onDelta: (text) => {
          if (text) emitted = true
          request.onDelta?.(text)
        },
      }
      try {
        const result = await attemptChat(target, wrapped, messages)
        cooldown.clear(candidate.key)
        attempts.push({ key: candidate.key, ok: true })
        return { ...result, alias: routerState.alias, attempts }
      } catch (error) {
        attempts.push({ key: candidate.key, ok: false, code: error?.code ?? '', error: error?.message ?? String(error) })
        lastError = error
        // 已经吐出部分内容的流不能无缝换模型，否则回答会拼接错乱
        if (error?.code === CODE.aborted || emitted) throw error
        if (error?.code !== CODE.config) cooldown.set(candidate.key, autoRoute.cooldownFor(error))
      }
    }

    const detail = lastError?.message ?? '所有候选模型都不可用'
    throw new UpstreamError(
      `通用模型名 ${routerState.alias} 自动切换失败（尝试 ${attempts.length} 个模型）：${detail}`,
      lastError?.code ?? CODE.upstream,
      { status: lastError?.status ?? null, attempts },
    )
  }

  async function probe(id) {
    const channel = byId.get(id)
    if (!channel) throw new UpstreamError(`未知渠道 ${id}`, CODE.config)
    const started = Date.now()
    const listed = await listModels(channelConfig(channel), { force: true })
    return {
      id,
      ok: listed.status === 'ok',
      status: listed.status,
      latencyMs: Date.now() - started,
      modelCount: listed.models.length,
      error: listed.error ?? '',
    }
  }

  /** 对一个真实模型发最小非流式请求；清单探测不能证明它能生成内容。 */
  async function probeModel(key) {
    // 体检只看上游能否生成，不受渠道开关影响；开关只决定网关是否走它。
    const target = { ...(await resolve(key)), allowDisabled: true }
    const started = Date.now()
    try {
      const toolProbe = /scaledown\/toolcall/i.test(key)
      const probeRequest = {
        model: key,
        stream: false,
        maxTokens: 128,
        timeoutMs: 90000,
        source: 'probe',
        messages: [{ role: 'user', content: toolProbe ? 'Get the current time.' : 'Reply with exactly: OK' }],
        ...(toolProbe ? {
          tools: [{
            type: 'function',
            function: {
              name: 'get_current_time',
              description: 'Get the current time',
              parameters: { type: 'object', properties: {}, additionalProperties: false },
            },
          }],
          toolChoice: 'auto',
        } : {}),
      }
      const result = await attemptChat(target, probeRequest, probeRequest.messages)
      const row = health.model(key)
      return {
        key,
        ok: row?.lastState === 'ok',
        state: row?.lastState ?? 'ok',
        latencyMs: result.latencyMs,
        usage: result.usage,
        reply: result.text.slice(0, 120),
        error: row?.lastError ?? '',
        health: row,
      }
    } catch (error) {
      const row = health.model(key)
      return {
        key,
        ok: false,
        state: row?.lastState ?? 'error',
        latencyMs: Date.now() - started,
        error: error?.message ?? String(error),
        code: error?.code ?? CODE.upstream,
        retryAfterMs: error?.retryAfterMs ?? null,
        health: row,
      }
    }
  }

  async function probeModels(keys, { concurrency = 2 } = {}) {
    const catalogRows = (await catalog({ force: true })).models.filter((row) => !row.auto)
    const wanted = Array.isArray(keys) && keys.length > 0 ? new Set(keys) : null
    const targets = catalogRows.filter((row) => !wanted || wanted.has(row.key))
    const results = []
    let index = 0
    const workers = Array.from({ length: Math.max(1, Math.min(3, concurrency)) }, async () => {
      while (index < targets.length) {
        const row = targets[index]
        index += 1
        results.push(await probeModel(row.key))
        await sleep(150)
      }
    })
    await Promise.all(workers)
    return { results, at: Date.now() }
  }

  function insights() {
    const windows = usage.windowStats()
    const enabledIds = new Set(
      CHANNELS.filter((channel) => settings.channel(channel.id)?.enabled).map((channel) => channel.id),
    )
    const quotas = CHANNELS
      .filter((channel) => enabledIds.has(channel.id))
      .map((channel) => {
        const channelWindows = windows.byChannel[channel.id] ?? {}
        return quotaForChannel(channel.id, {
          hourUsed: channelWindows.hourRequests ?? 0,
          todayUsed: channelWindows.todayRequests ?? 0,
          observed: health.quota(channel.id),
        })
      })
    return {
      quotas,
      estimate: estimateFreeTokens({ enabledIds }),
      summary: summarizeFreeTokens(quotas),
      windows,
      health: health.snapshot(),
      generatedAt: Date.now(),
    }
  }

  function snapshot() {
    const gateway = settings.gateway()
    return {
      channels: CHANNELS.map((channel) => describe(channelConfig(channel), {
        ...(settings.channel(channel.id) ?? {}),
        enabled: settings.channel(channel.id)?.enabled,
      })),
      gateway: {
        enabled: Boolean(gateway.enabled),
        port: gateway.port,
        url: `http://127.0.0.1:${gateway.port}/v1`,
        keys: (gateway.keys ?? []).map((entry) => ({
          id: entry.id,
          label: entry.label,
          key: entry.key,
          createdAt: entry.createdAt,
          expiresAt: entry.expiresAt ?? 0,
        })),
      },
      contract: {
        ready: Boolean(contract),
        version: settings.contractMeta().version || contract?.version || '',
        toolCount: Array.isArray(contract?.tools) ? contract.tools.length : 0,
        importedAt: settings.contractMeta().importedAt || 0,
        path: contractPath,
        hasSystemPrompt: Boolean(contract?.systemPrompt),
        toolNames: Array.isArray(contract?.tools) ? contract.tools.map((tool) => tool.name).slice(0, 40) : [],
      },
      router: {
        alias: settings.router().alias,
        models: [...settings.router().models],
        ratings: { ...settings.router().ratings },
        cooling: cooldown.snapshot(),
      },
      usageFile: path.join(dataDir, 'free-usage.json'),
      settingsFile: settings.file,
    }
  }

  /**
   * 校验并归一化契约文件。
   *
   * 只做结构校验，不猜内容：上游是逐字比对工具定义的，任何"帮忙修正"
   * 都会让整形后的请求必然对不上，所以缺字段只报警告、不补语义。
   */
  function normalizeContract(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new UpstreamError('契约文件的最外层必须是 JSON 对象', CODE.config)
    }
    if (!Array.isArray(raw.tools) || raw.tools.length === 0) {
      throw new UpstreamError('契约文件需要包含非空 tools 数组', CODE.config)
    }

    const warnings = []
    const seen = new Set()
    const tools = []
    for (const [index, tool] of raw.tools.entries()) {
      if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string' || tool.name.trim() === '') {
        warnings.push(`第 ${index + 1} 条工具缺少 name，已跳过`)
        continue
      }
      const name = tool.name.trim()
      if (seen.has(name)) {
        warnings.push(`工具 ${name} 重复声明，只保留第一条`)
        continue
      }
      seen.add(name)
      const description = typeof tool.description === 'string' ? tool.description : ''
      const parameters = tool.parameters && typeof tool.parameters === 'object' ? tool.parameters : null
      if (description === '') warnings.push(`工具 ${name} 没有 description，上游会按定义不一致拒绝`)
      if (parameters === null) warnings.push(`工具 ${name} 缺少 parameters，已按空 object 兜底`)
      tools.push({
        name,
        description,
        parameters: parameters ?? { type: 'object', properties: {} },
      })
    }

    if (tools.length === 0) throw new UpstreamError('契约里没有一条可用工具', CODE.config)
    const systemPrompt = typeof raw.systemPrompt === 'string' ? raw.systemPrompt : ''
    if (systemPrompt === '') warnings.push('缺少 systemPrompt，只整形工具面')
    return {
      version: typeof raw.version === 'string' ? raw.version : '',
      systemPrompt,
      tools,
      warnings,
    }
  }

  function importContract(filePath) {
    let raw
    try {
      const info = fs.statSync(filePath)
      if (info.size > CONTRACT_MAX_BYTES) {
        throw new UpstreamError(`契约文件超过 ${Math.round(CONTRACT_MAX_BYTES / 1024)} KB，请确认选对了文件`, CODE.config)
      }
      raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    } catch (error) {
      if (error instanceof UpstreamError) throw error
      throw new UpstreamError(`读取契约失败：${error?.message ?? error}`, CODE.config)
    }

    const { warnings, ...normalized } = normalizeContract(raw)
    fs.writeFileSync(contractPath, JSON.stringify(normalized, null, 2), { mode: 0o600 })
    contract = normalized
    settings.markContract({ version: normalized.version, importedAt: Date.now() })
    cache.delete('opencode')
    return { contract: snapshot().contract, warnings }
  }

  function clearContract() {
    try {
      fs.unlinkSync(contractPath)
    } catch {
      /* 本来就不存在 */
    }
    contract = null
    cache.delete('opencode')
    settings.markContract({ version: '', importedAt: 0 })
    return snapshot().contract
  }

  async function quickTest(id) {
    const result = await probe(id)
    // 连续两次探测之间留一点间隔，避免把免费额度当压测。
    await sleep(150)
    return result
  }

  return {
    snapshot,
    catalog,
    chat,
    probe,
    quickTest,
    usage: () => usage.summary(),
    insights,
    probeModel,
    probeModels,
    resetUsage: () => usage.reset(),
    saveChannel: (id, patch) => {
      const next = settings.patchChannel(id, patch)
      if (!next) throw new UpstreamError(`未知渠道 ${id}`, CODE.config)
      cache.delete(id)
      return snapshot()
    },
    importContract,
    clearContract,
    patchRouter: (patch = {}) => {
      if (patch.alias !== undefined) {
        const alias = String(patch.alias).trim()
        if (!autoRoute.isValidAlias(alias)) {
          throw new UpstreamError('通用模型名只能以字母或数字开头，只含字母、数字与 . _ - :，长度不超过 64', CODE.config)
        }
        if (byId.has(alias) || alias === 'auto') {
          throw new UpstreamError(`通用模型名不能与渠道 id 冲突：${alias}`, CODE.config)
        }
      }
      settings.patchRouter(patch)
      return snapshot()
    },
    rateModel: (key, vote) => {
      settings.rateModel(key, vote)
      return snapshot()
    },
    gatewaySettings: () => settings.gateway(),
    gatewayKeys: () => settings.gatewayKeys(),
    patchGateway: (patch) => settings.patchGateway(patch),
    ensureGatewayKey: () => settings.ensureGatewayKey(),
    createKey: (label, expiresAt = 0) => {
      settings.createKey(label, expiresAt)
      return snapshot()
    },
    setKeyExpiry: (id, expiresAt) => {
      settings.setKeyExpiry(id, expiresAt)
      return snapshot()
    },
    rotateKey: (id) => {
      settings.rotateKey(id)
      return snapshot()
    },
    deleteKey: (id) => {
      if (settings.gatewayKeys().length <= 1) {
        throw new UpstreamError('至少保留一把密钥，否则网关开着也没人能用', CODE.config)
      }
      settings.deleteKey(id)
      return snapshot()
    },
    dispose: () => {
      usage.flush()
      health.flush()
    },
  }
}

module.exports = { createFreeModelService }
