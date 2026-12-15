'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createUsageLedger } = require('./usage.cjs')

test('windowStats counts successful and failed requests in the current clock hour and today', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pooltoken-usage-'))
  const usage = createUsageLedger(dir)
  const now = new Date('2026-12-16T10:45:00').getTime()
  usage.record({ at: now - 5 * 60000, channel: 'kilo', model: 'a', input: 100, output: 20, ok: true })
  usage.record({ at: now - 10 * 60000, channel: 'kilo', model: 'a', input: 0, output: 0, ok: false })
  usage.record({ at: now - 2 * 60 * 60000, channel: 'kilo', model: 'a', input: 500, output: 100, ok: true })

  const stats = usage.windowStats(now)
  assert.equal(stats.hour.requests, 2)
  assert.equal(stats.hour.failed, 1)
  assert.equal(stats.hour.input + stats.hour.output, 120)
  assert.equal(stats.today.requests, 3)
  assert.equal(stats.today.input + stats.today.output, 720)
  assert.equal(stats.byChannel.kilo.hourRequests, 2)
  assert.equal(stats.byChannel.kilo.todayRequests, 3)
  assert.equal(stats.byModel['kilo/a'].todayRequests, 3)
  assert.equal(stats.byModel['kilo/a'].todayTokens, 720)
})
