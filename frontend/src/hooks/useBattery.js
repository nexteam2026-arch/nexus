import { useState, useCallback } from 'react'
import { clamp, rnd } from './telemetryConfig'

export function useBattery(initialBattery = null) {
  const [battery, setBattery] = useState(initialBattery)

  const syncBattery = useCallback((nextBattery) => {
    if (nextBattery === null || nextBattery === undefined) {
      setBattery(null)
      return
    }

    if (
      typeof nextBattery === 'number' &&
      Number.isFinite(nextBattery) &&
      nextBattery >= 0 &&
      nextBattery <= 100
    ) {
      setBattery(nextBattery)
    }
  }, [])

  const simulateBatteryTick = useCallback(() => {
    setBattery((prev) =>
      typeof prev === 'number'
        ? clamp(prev - rnd(0, 0.15), 0, 100)
        : prev
    )
  }, [])

  return {
    battery,
    setBattery,
    syncBattery,
    simulateBatteryTick,
  }
}