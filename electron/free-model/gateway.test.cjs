'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createGateway } = require('./gateway.cjs')

function fakeService(patches) {
  return {
    gatewaySettings: () => ({ port: 0, enabled: true }),
    gatewayKeys: () => [{ id: 'k1', key: 'ptk-test', label: 'test', expiresAt: 0 }],
    ensureGatewayKey: () => {},
    patchGateway: (patch) => patches.push(patch),
    catalog: async () => ({ models: [], warnings: [] }),
  }
}

test('quitting the app stops the listener without persisting gateway off', async () => {
  const patches = []
  const gateway = createGateway({ service: fakeService(patches) })
  const started = await gateway.start(0)
  assert.equal(started.running, true)

  gateway.stop({ persist: false })

  assert.equal(gateway.status().running, false)
  assert.equal(patches.some((patch) => patch.enabled === false), false)
})

test('the user closing the gateway from the UI persists the choice', async () => {
  const patches = []
  const gateway = createGateway({ service: fakeService(patches) })
  await gateway.start(0)

  gateway.stop()

  assert.equal(patches.some((patch) => patch.enabled === false), true)
})
