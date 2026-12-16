'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHealthLedger, failureState } = require('./health.cjs')

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pooltoken-health-'))
}

test('model health keeps the latest five outcomes and computes recent availability', () => {
  const dir = tempDir()
  const health = createHealthLedger(dir)
  const base = { channel: 'kilo', model: 'm1', latencyMs: 800 }
  health.record({ ...base, at: 1000, ok: true, state: 'ok' })
  health.record({ ...base, at: 2000, ok: true, state: 'empty' })
  health.record({ ...base, at: 3000, ok: false, state: 'quota', error: '429' })

  const row = health.model('kilo/m1')
  assert.equal(row.key, 'kilo/m1')
  assert.equal(row.lastState, 'quota')
  assert.equal(row.lastOk, false)
  assert.equal(row.recent.length, 3)
  assert.deepEqual(row.recent.map((item) => item.state), ['quota', 'empty', 'ok'])
  assert.equal(row.recentSuccess, 1)
  assert.equal(row.consecutiveFailures, 1)
  assert.equal(row.lastError, '429')
  health.flush()

  const reopened = createHealthLedger(dir)
  assert.equal(reopened.model('kilo/m1').recent.length, 3)
})

test('tool-only 400 is a capability mismatch, not a dead model', () => {
  assert.equal(failureState({ code: 'upstream', status: 400, message: 'requires a non-empty tools array and can only respond with a tool choice' }), 'tool-only')
  assert.equal(failureState({ code: 'quota', status: 429, message: 'rate limited' }), 'quota')
  assert.equal(failureState({ code: 'upstream', status: 429, message: 'Provider returned error' }), 'quota')
})

test('quota observations persist only the latest upstream rate-limit headers per channel', () => {
  const health = createHealthLedger(tempDir())
  health.recordQuota('groq', { observedAt: 10, remainingTokens: 8000 })
  health.recordQuota('groq', { observedAt: 20, remainingTokens: 4200 })
  assert.equal(health.quota('groq').remainingTokens, 4200)
  assert.equal(health.quota('kilo'), null)
})
