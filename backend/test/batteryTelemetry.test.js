import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  createBatteryTelemetry,
  isValidBatteryMv,
  isValidOptionalBatteryMv,
  applyOptionalBatteryMv
} from '../batteryTelemetry.js'

test('accepts only integer battery readings from 6000 to 16000 mV', () => {
  assert.equal(isValidBatteryMv(6000), true)
  assert.equal(isValidBatteryMv(11720), true)
  assert.equal(isValidBatteryMv(16000), true)

  assert.equal(isValidBatteryMv(5999), false)
  assert.equal(isValidBatteryMv(16001), false)
  assert.equal(isValidBatteryMv(11720.5), false)
  assert.equal(isValidBatteryMv('11720'), false)
  assert.equal(isValidBatteryMv(true), false)
})

test('allows old firmware to omit the optional battery field', () => {
  assert.equal(isValidOptionalBatteryMv(undefined), true)
  assert.equal(isValidOptionalBatteryMv(null), true)
  assert.equal(isValidOptionalBatteryMv(11720), true)
  assert.equal(isValidOptionalBatteryMv(17000), false)
})

test('starts offline when no battery reading has arrived', () => {
  const telemetry = createBatteryTelemetry()

  const result = telemetry.snapshot()

  assert.equal(result.batteryOnline, false)
  assert.equal(result.batteryMv, null)
  assert.equal(result.batteryVoltage, null)
  assert.equal(result.batteryUpdatedAt, null)
})

test('keeps the last valid reading when an older payload omits batteryMv', () => {
  let now = 100000

  const telemetry = createBatteryTelemetry({
    clock: () => now
  })

  assert.equal(applyOptionalBatteryMv(telemetry, 11720), true)

  const original = telemetry.snapshot()

  assert.equal(applyOptionalBatteryMv(telemetry, undefined), false)
  assert.equal(applyOptionalBatteryMv(telemetry, null), false)

  const result = telemetry.snapshot()

  assert.equal(result.batteryMv, 11720)
  assert.equal(result.batteryVoltage, 11.72)
  assert.equal(result.batteryUpdatedAt, original.batteryUpdatedAt)
})

test('rejects invalid readings without replacing the previous reading', () => {
  const telemetry = createBatteryTelemetry()

  telemetry.update(11720)

  assert.throws(
    () => applyOptionalBatteryMv(telemetry, 17000),
    RangeError
  )

  assert.equal(telemetry.snapshot().batteryMv, 11720)
})

test('marks battery data stale at five seconds', () => {
  let now = 100000

  const telemetry = createBatteryTelemetry({
    clock: () => now,
    staleAfterMs: 5000
  })

  telemetry.update(11720)

  now += 4999

  assert.equal(telemetry.snapshot().batteryOnline, true)

  now += 1

  const result = telemetry.snapshot()

  assert.equal(result.batteryOnline, false)
  assert.equal(result.batteryMv, null)
  assert.equal(result.batteryVoltage, null)
  assert.equal(result.batteryUpdatedAt !== null, true)
})
