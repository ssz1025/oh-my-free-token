'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { parseRateLimits, assessQuality, quotaForChannel, summarizeFreeTokens, normalizeModelMeta, estimateFreeTokens } = require('./insights.cjs')

test('parseRateLimits reads Groq remaining minute tokens and daily requests', () => {
  const parsed = parseRateLimits(new Headers({
    'x-ratelimit-limit-requests': '100',
    'x-ratelimit-remaining-requests': '94',
    'x-ratelimit-limit-tokens': '8000',
    'x-ratelimit-remaining-tokens': '7321',
    'x-ratelimit-reset-requests': '2m59s',
    'x-ratelimit-reset-tokens': '7.66s',
    'retry-after': '12',
  }))
  assert.equal(parsed.limitRequests, 100)
  assert.equal(parsed.remainingRequests, 94)
  assert.equal(parsed.limitTokens, 8000)
  assert.equal(parsed.remainingTokens, 7321)
  assert.equal(parsed.resetRequests, '2m59s')
  assert.equal(parsed.resetTokens, '7.66s')
  assert.equal(parsed.retryAfterMs, 12000)
  assert.ok(parsed.observedAt > 0)
})

test('assessQuality recognizes large reasoning models and constrained tool-only models', () => {
  const strong = assessQuality({
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    description: 'frontier reasoning model, 55B active parameters out of 550B total',
    context: 1000000,
    reasoning: true,
    tools: true,
  })
  assert.ok(strong.score >= 24)
  assert.equal(strong.paramsTotalB, 550)
  assert.equal(strong.paramsActiveB, 55)
  assert.ok(strong.reasons.some((reason) => reason.includes('推理')))

  const toolOnly = assessQuality({
    id: 'scaledown/toolcall:free',
    description: 'Constrained Decoding Model; it only returns a tool choice',
    context: 1000000,
  })
  assert.equal(toolOnly.specialized, true)
  assert.ok(toolOnly.score < strong.score)
})

test('Kilo quota is request based and never presents context as remaining tokens', () => {
  const view = quotaForChannel('kilo', {
    hourUsed: 12,
    todayUsed: 80,
    observed: null,
  })
  assert.equal(view.mode, 'requests')
  assert.equal(view.hourLimit, 200)
  assert.equal(view.hourUsed, 12)
  assert.equal(view.hourRemaining, 188)
  assert.equal(view.fixedTokenTotal, null)
  assert.match(view.headline, /200/)
})

test('Groq observed token remaining is labeled as a minute window', () => {
  const view = quotaForChannel('groq', {
    todayUsed: 100,
    observed: { remainingTokens: 4321, limitTokens: 8000, remainingRequests: 96, limitRequests: 100 },
  })
  assert.equal(view.remainingTokens, 4321)
  assert.equal(view.tokenWindow, 'minute')
  assert.equal(view.remainingRequests, 96)
  assert.equal(view.requestWindow, 'day')
})

test('model metadata normalizes Kilo and OpenCode capability shapes without losing description', () => {
  const kilo = normalizeModelMeta({
    id: 'z-ai/glm-5.3:free',
    name: 'GLM 5.3',
    description: 'large reasoning model for software engineering',
    context_length: 1048576,
    top_provider: { max_completion_tokens: 943718 },
    supported_parameters: ['tools', 'reasoning'],
    architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
  })
  assert.equal(kilo.context, 1048576)
  assert.equal(kilo.maxOutput, 943718)
  assert.equal(kilo.tools, true)
  assert.equal(kilo.reasoning, true)
  assert.equal(kilo.vision, true)
  assert.match(kilo.description, /reasoning/)

  const opencode = normalizeModelMeta({
    id: 'big-pickle',
    description: 'Reasoning model for tool use',
    limit: { context: 200000, output: 32000 },
    capabilities: { tools: { supported: true }, reasoning: { supported: true } },
    modalities: { input: ['text'], output: ['text'] },
  })
  assert.equal(opencode.context, 200000)
  assert.equal(opencode.maxOutput, 32000)
  assert.equal(opencode.tools, true)
})

test('estimateFreeTokens converts request quotas and sums daily/monthly totals', () => {
  const estimate = estimateFreeTokens({
    enabledIds: new Set(['kilo', 'openrouter', 'groq', 'google', 'ollama', 'opencode', 'custom']),
  })
  const byId = Object.fromEntries(estimate.rows.map((row) => [row.id, row]))
  assert.equal(byId.kilo.dailyTokens, 4800 * 2000)
  assert.equal(byId.openrouter.dailyTokens, 50 * 2000)
  assert.equal(byId.openrouter.creditedDailyTokens, 1000 * 2000)
  assert.equal(byId.groq.dailyTokens, 800000)
  assert.equal(byId.google.dailyTokens, 250 * 2000)
  assert.equal(byId.ollama.dailyTokens, null)
  assert.equal(byId.opencode.dailyTokens, null)
  assert.equal(byId.custom.dailyTokens, null)
  assert.equal(estimate.dailyTokens, 11000000)
  assert.equal(estimate.monthlyTokens, 330000000)
  assert.equal(estimate.enabledIncludedChannels, 4)
  assert.equal(estimate.excludedChannels, 3)

  const onlyKilo = estimateFreeTokens({ enabledIds: new Set(['kilo']) })
  assert.equal(onlyKilo.dailyTokens, 9600000)
  assert.equal(onlyKilo.allDailyTokens, 11000000)
})

test('free token summary refuses to add unlike request and token quotas', () => {
  const summary = summarizeFreeTokens([
    { id: 'kilo', mode: 'requests', fixedTokenTotal: null },
    { id: 'groq', mode: 'tokens', fixedTokenTotal: null, remainingTokens: 100, tokenWindow: 'minute' },
  ])
  assert.equal(summary.fixedTokenTotal, null)
  assert.equal(summary.remainingTokens, null)
  assert.equal(summary.requestBasedChannels, 1)
  assert.equal(summary.observedTokenChannels, 1)
})
