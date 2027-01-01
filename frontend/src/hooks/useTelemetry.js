import { useCallback, useEffect, useRef, useState } from 'react'
import {
  API,
  GAS_LIMIT,
  rnd,
  deriveState,
  fetchRobotStatus,
} from './telemetryConfig'

import { useBattery } from './useBattery'
import { useGasFlame } from './useGasFlame'
import { useCamera } from './useCamera'
import { useAttendance } from './useAttendance'

export { GAS_LIMIT }

// Approximate 12V SLA battery percentage.
// This is an estimate, not a calibrated state-of-charge measurement.
const estimateSlaPercentage = (voltage) => {
  const MIN_VOLTAGE = 11.80
  const MAX_VOLTAGE = 12.70

  const percentage =
    ((voltage - MIN_VOLTAGE) /
      (MAX_VOLTAGE - MIN_VOLTAGE)) * 100

  return Math.round(Math.max(0, Math.min(100, percentage)))
}

export function useTelemetry() {

  // Restore previously selected mode
  const [mode, setModeState] = useState(() => {
    const savedMode = localStorage.getItem('nexus-mode')

    return savedMode === 'office' || savedMode === 'house'
      ? savedMode
      : 'house'
  })

  const [distance, setDistance] = useState(120)
  const [ir, setIr] = useState([0, 1, 0])
  const [events, setEvents] = useState([])
  const [batteryVoltage, setBatteryVoltage] = useState(null)
  const [batteryOnline, setBatteryOnline] = useState(false)
  const [batteryUpdatedAt, setBatteryUpdatedAt] = useState(null)

  const wasHazard = useRef(false)
  const seenAlertIds = useRef(new Set())
  // Clear displayed alert history
const onClearAlerts = useCallback(() => {
  setEvents(previous =>
    previous.filter(event => event.level === 'info')
  )
}, [])

  // Event logging
  const log = useCallback(
    (level, message) =>
      setEvents((e) => [
        {
          id: globalThis.crypto?.randomUUID?.() ??
            `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          level,
          message,
          time: new Date(),
        },
        ...e,
      ].slice(0, 60)),
    []
  )

  // Battery
  const {
  battery,
  syncBattery,
  simulateBatteryTick
} = useBattery()

  // Real-time ESP32 sensors
  const {
    gas,
    flame,
    gasHistory,
sensorOnline,
robotOnline,
isGasDetected,
    isFlameDetected,
    hazardDetected,
    syncGasFlame,
  } = useGasFlame(180, false)

  // Actual ESP32 connection status
  const online = robotOnline

  // Camera
  const {
    camUrl,
    syncCamera
  } = useCamera()

  // Attendance
  const {
    attendance,
    syncAttendance,
    tapCard
  } = useAttendance(log)

  const state = deriveState({
    gas,
    flame,
    distance
  })

  // Backend polling
  useEffect(() => {

   const tick = async () => {
      const token =
        localStorage.getItem('nexus-token') ||
        localStorage.getItem('nexus_admin_token')

      if (API && token) {
        try {
          const data = await fetchRobotStatus()

          if (typeof data.distance === 'number') {
            setDistance(data.distance)
          }

          if (Array.isArray(data.ir)) {
            setIr(data.ir)
          }

          const hasFreshBatteryReading =
  data.batteryOnline === true &&
  Number.isFinite(data.batteryVoltage)

const correctedVoltage = hasFreshBatteryReading
  ? data.batteryVoltage + 0.600
  : null

setBatteryOnline(hasFreshBatteryReading)

setBatteryVoltage(correctedVoltage)

setBatteryUpdatedAt(
  typeof data.batteryUpdatedAt === 'string'
    ? data.batteryUpdatedAt
    : null
)

if (correctedVoltage !== null) {
  syncBattery(estimateSlaPercentage(correctedVoltage))
}

          syncGasFlame({
            ...data,
            online: Boolean(data.sensorOnline),
          })
          syncCamera(data.camUrl)
          syncAttendance(data.attendance)

          // Backend alert history
          // Synchronize active alerts with the backend
if (Array.isArray(data.alerts)) {

  const serverAlerts = data.alerts.map(a => ({
    ...a,
    id: String(a.id),
    level: a.level || 'critical',
    time: a.time
      ? new Date(a.time)
      : new Date()
  }))

  setEvents(existing => {

    const infoEvents = existing.filter(
      event => event.level === 'info'
    )

    return [
      ...serverAlerts,
      ...infoEvents
    ]
      .sort(
        (a, b) => new Date(b.time) - new Date(a.time)
      )
      .slice(0, 60)

  })

}

        } catch (error) {
          setBatteryOnline(false)
          setBatteryVoltage(null)
          console.error(
            'NEXUS telemetry connection:',
            error.message
          )

        }

        return

      }

      // Existing fallback
      simulateBatteryTick()
      setDistance(rnd(40, 160))
      setIr([0, 1, 0])

    }

    tick()

    const id = setInterval(tick, 1500)

    return () => clearInterval(id)

  }, [
    syncBattery,
    syncGasFlame,
    syncCamera,
    syncAttendance,
    simulateBatteryTick
  ])

  // Hazard notifications
  useEffect(() => {

    if (hazardDetected && !wasHazard.current) {

      if (isFlameDetected && isGasDetected) {

        log(
          'critical',
          `Flame and high gas (${Math.round(gas)} ADC) detected by robot sensors.`
        )

      } else if (isFlameDetected) {

        log(
          'critical',
          'Flame detected by robot sensor.'
        )

      } else if (isGasDetected) {

        log(
          'critical',
          `Gas leak detected (${Math.round(gas)} ADC).`
        )

      }

    }

    wasHazard.current = hazardDetected

  }, [
    hazardDetected,
    isFlameDetected,
    isGasDetected,
    gas,
    log
  ])

  // Save selected robot mode
  const setMode = (nextMode) => {

    if (
      nextMode !== 'house' &&
      nextMode !== 'office'
    ) return

    localStorage.setItem('nexus-mode', nextMode)

    setModeState(nextMode)

    log('info', `Switched to ${nextMode} mode.`)

  }

  return {

    t: {
      mode,
      online,
      sensorOnline,
      battery,
      batteryVoltage,
      batteryOnline,
      batteryUpdatedAt,
      gas,
      flame,
      distance,
      ir,
      camUrl,
      state,
    },

    gasHistory,
events,
onClearAlerts,
attendance,
tapCard,
setMode,
GAS_LIMIT,

  }

}