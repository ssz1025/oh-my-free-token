'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createFreeModelService } = require('./service.cjs')

test('insights only sums enabled channels and does not claim local unlimited while Ollama is off', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pooltoken-service-'))
  const service = createFreeModelService({ dataDir })
  try {
    const insights = service.insights()
    assert.deepEqual(insights.quotas.map((quota) => quota.id), ['kilo'])
    assert.equal(insights.summary.requestBasedChannels, 1)
    assert.equal(insights.summary.unlimitedLocal, false)
  } finally {
    service.dispose()
  }
})
