'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { pickers } = require('./providers.cjs')

test('OpenCode zero-cost picker excludes paid models', () => {
  const free = { id: 'free-model', cost: { text: { input: { price: 0 }, output: { price: 0 } } } }
  const paid = { id: 'paid-model', cost: { text: { input: { price: 1 }, output: { price: 2 } } } }
  assert.equal(pickers.zeroCost(free), true)
  assert.equal(pickers.zeroCost(paid), false)
  assert.equal(pickers.zeroCost({ id: 'unknown' }), false)
})
