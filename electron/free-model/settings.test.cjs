'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createSettings } = require('./settings.cjs')

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pooltoken-settings-'))
}

test('fresh install starts the local gateway by default', () => {
  const settings = createSettings(tempDir())
  assert.equal(settings.gateway().enabled, true)
})

test('legacy config without the new version is migrated to gateway on', () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'free-model.json'), JSON.stringify({
    version: 1,
    gateway: { enabled: false, port: 8788, keys: [] },
    channels: {},
  }))
  const settings = createSettings(dir)
  assert.equal(settings.gateway().enabled, true)
})

test('an explicit off choice from the current version is kept', () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'free-model.json'), JSON.stringify({
    version: 2,
    gateway: { enabled: false, port: 8788, keys: [] },
    channels: {},
  }))
  const settings = createSettings(dir)
  assert.equal(settings.gateway().enabled, false)
})
