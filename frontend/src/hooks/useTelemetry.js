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

  const wasHazard = useRef(false)
  const seenAlertIds = useRef(new Set())

const clearedAlertIds = useRef(new Set())

useEffect(() => {
  try {
    const saved = JSON.parse(
      localStorage.getItem('nexus-cleared-alerts') || '[]'
    )

    clearedAlertIds.current = new Set(saved.map(String))
  } catch {
    clearedAlertIds.current = new Set()
  }
}, [])
  // Clear displayed alert history
const onClearAlerts = useCallback(() => {
  seenAlertIds.current.forEach(id => {
    clearedAlertIds.current.add(String(id))
  })

  localStorage.setItem(
    'nexus-cleared-alerts',
    JSON.stringify([...clearedAlertIds.current])
  )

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
    voltage,
    syncBattery,
    simulateBatteryTick
  } = useBattery(82)

  // Real-time ESP32 sensors
  const {
    gas,
    flame,
    gasHistory,
    sensorOnline,
    isGasDetected,
    isFlameDetected,
    hazardDetected,
    syncGasFlame,
  } = useGasFlame(180, false)

  // Actual ESP32 connection status
  const online = sensorOnline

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

          syncBattery(data.battery)
          syncGasFlame({
            ...data,
            online: Boolean(data.sensorOnline),
          })
          syncCamera(data.camUrl)
          syncAttendance(data.attendance)

          // Backend alert history
          if (
            Array.isArray(data.alerts) &&
            data.alerts.length > 0
          ) {

            const freshAlerts = data.alerts
              .filter(
                (a) => !seenAlertIds.current.has(a.id)
              )
              .map((a) => {

                seenAlertIds.current.add(a.id)

                return {
                  ...a,
                  level: a.level || 'critical',
                  time: a.time
                    ? new Date(a.time)
                    : new Date(),
                }

              })

            if (freshAlerts.length > 0) {

              setEvents((existing) =>
                [...freshAlerts, ...existing].slice(0, 60)
              )

            }

          }

        } catch (error) {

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
      battery,
      voltage,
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