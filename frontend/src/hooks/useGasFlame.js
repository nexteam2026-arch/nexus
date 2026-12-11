
import { useState, useEffect, useCallback } from 'react'

const API_URL =
  import.meta.env.VITE_API_URL ||
  `http://${window.location.hostname}:5000`

export const GAS_LIMIT = 3000

const MAX_HISTORY = 60
const FETCH_INTERVAL = 1000
const ROBOT_TIMEOUT = 15000
export function useGasFlame(
  initialGas = 0,
  initialFlame = false
) {

  const [gas, setGas] = useState(initialGas)
  const [flame, setFlame] = useState(initialFlame)

  const [gasHistory, setGasHistory] = useState([])
  const [gasAlert, setGasAlert] = useState(false)
  const [gasReady, setGasReady] = useState(false)
  const [sensorOnline, setSensorOnline] = useState(false)
  const [robotOnline, setRobotOnline] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)

  // Real-time sensor monitoring
  useEffect(() => {

    let active = true
    let timer
    let controller
    let lastSample = null
    let robotDeadline = 0

const connectionTimer = setInterval(() => {
  if (performance.now() >= robotDeadline) {
    setRobotOnline(false)
  }
}, 250)

    async function fetchSensors() {
      const requestStarted = performance.now()
      controller = new AbortController()

      const timeout = setTimeout(
        () => controller.abort(),
        4000
      )

      try {

        const token = localStorage.getItem('nexus-token')

        const response = await fetch(
          `${API_URL}/api/sensors/latest`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            },
            cache: 'no-store',
            signal: controller.signal
          }
        )

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = await response.json()

        if (!active) return

        const online = data.online === true

setSensorOnline(online)

if (
  Number.isFinite(data.sensorAgeMs) &&
  data.sensorAgeMs >= 0
) {
  robotDeadline =
    requestStarted +
    Math.max(0, ROBOT_TIMEOUT - data.sensorAgeMs)
} else {
  // Compatibility with the previous backend version
  robotDeadline = online
    ? requestStarted + 5000
    : 0
}

setRobotOnline(performance.now() < robotDeadline)

if (!online) return

        setGasReady(data.gasReady === true)
        setGasAlert(data.gasAlert === true)
        setFlame(data.flame === true)
        setLastUpdated(data.updatedAt)

        if (Number.isFinite(data.gas)) {

          const reading = Math.round(data.gas)

          setGas(reading)

          // Avoid recording the same sensor sample twice
          if (data.updatedAt !== lastSample) {

            lastSample = data.updatedAt

            setGasHistory(history => [
              ...history,
              reading
            ].slice(-MAX_HISTORY))

          }

        }

      } catch (error) {

        if (active) {

          setSensorOnline(false)

          console.error(
            'NEXUS sensor connection:',
            error.message
          )

        }

      } finally {

        clearTimeout(timeout)

        if (active) {
          timer = setTimeout(
            fetchSensors,
            FETCH_INTERVAL
          )
        }

      }

    }

    fetchSensors()

    return () => {

      active = false

      clearTimeout(timer)
clearInterval(connectionTimer)

controller?.abort()

    }

  }, [])

  // Use actual ESP32 hazard states
  const isGasDetected =
    sensorOnline && gasReady && gasAlert

  const isFlameDetected =
    sensorOnline && Boolean(flame)

  const multipleHazards =
    isGasDetected && isFlameDetected

  const hazardDetected =
    isGasDetected || isFlameDetected

  // Overall hazard status
  const hazardType =
    !sensorOnline
      ? 'offline'
      : multipleHazards
        ? 'multiple'
        : isFlameDetected
          ? 'fire'
          : isGasDetected
            ? 'gas'
            : !gasReady
              ? 'warming'
              : 'normal'

  // Retained for compatibility.
  // Live sensor polling is the authoritative source.
  const syncGasFlame = useCallback(() => {
    // Ignore legacy telemetry sensor values.
  }, [])

  // Disable random simulated readings
  const simulateGasFlameTick = useCallback(() => {
    return null
  }, [])

  return {

    gas,
    flame,
    gasHistory,

    GAS_LIMIT,

    gasReady,
    gasAlert,
   sensorOnline,
robotOnline,
lastUpdated,

    isGasDetected,
    isFlameDetected,
    multipleHazards,
    hazardDetected,
    hazardType,

    setGas,
    setFlame,
    syncGasFlame,
    simulateGasFlameTick,

  }

}
