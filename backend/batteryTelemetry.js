const MIN_BATTERY_MV = 6000
const MAX_BATTERY_MV = 16000

export function isValidBatteryMv(value) {
  return (
    Number.isInteger(value) &&
    value >= MIN_BATTERY_MV &&
    value <= MAX_BATTERY_MV
  )
}

export function isValidOptionalBatteryMv(value) {
  return (
    value === undefined ||
    value === null ||
    isValidBatteryMv(value)
  )
}

export function createBatteryTelemetry({
  clock = Date.now,
  staleAfterMs = 5000
} = {}) {
  let batteryMv = null
  let updatedAtMs = null
  let updatedAt = null

  function update(value) {
    if (!isValidBatteryMv(value)) {
      throw new RangeError('Invalid battery millivolts')
    }

    const timestamp = clock()

    batteryMv = value
    updatedAtMs = timestamp
    updatedAt = new Date(timestamp).toISOString()
  }

  function snapshot() {
    const ageMs =
      updatedAtMs === null
        ? null
        : Math.max(0, clock() - updatedAtMs)

    const batteryOnline =
      ageMs !== null && ageMs < staleAfterMs

    return {
      batteryMv: batteryOnline ? batteryMv : null,
      batteryVoltage: batteryOnline ? batteryMv / 1000 : null,
      batteryOnline,
      batteryUpdatedAt: updatedAt,
      batteryAgeMs: ageMs
    }
  }

  return { update, snapshot }
}

export function applyOptionalBatteryMv(telemetry, value) {
  if (value === undefined || value === null) {
    return false
  }

  if (!isValidBatteryMv(value)) {
    throw new RangeError('Invalid battery millivolts')
  }

  telemetry.update(value)
  return true
}
