
import { useEffect, useState } from 'react'
import {
  Flame,
  TriangleAlert,
  Wind,
  ShieldCheck,
  WifiOff,
  Trash2,
  History,
CalendarDays,
X,
Loader2
} from 'lucide-react'

import { Panel, Sparkline, time } from '../components/ui'

const API_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`

const GAS_LIMIT = 3000
const MAX_HISTORY = 60

export function Warnings({ events = [] , onClearAlerts }) {

  const [sensor, setSensor] = useState(null)
  const [gasHistory, setGasHistory] = useState([])
  const [online, setOnline] = useState(false)
  
  const [confirmClear, setConfirmClear] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
const [historyRecords, setHistoryRecords] = useState([])
const [historyLoading, setHistoryLoading] = useState(false)
const [historyError, setHistoryError] = useState('')
const [fromDate, setFromDate] = useState('')
const [toDate, setToDate] = useState('')
const [nextCursor, setNextCursor] = useState(null)

  // Fetch live sensor readings every second
  useEffect(() => {

    let active = true
    let timer

    async function fetchSensors() {

      try {

        const token = localStorage.getItem('nexus-token')

        const response = await fetch(
          `${API_URL}/api/sensors/latest`,
          {
            headers: {
              Authorization: `Bearer ${token}`
            },
            cache: 'no-store'
          }
        )

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = await response.json()

        if (!active) return

        setSensor(data)
        setOnline(data.online === true)

        if (
          data.online === true &&
          Number.isFinite(data.gas)
        ) {
          setGasHistory(previous => [
            ...previous,
            data.gas
          ].slice(-MAX_HISTORY))
        }

      } catch (error) {

        if (active) {
          setOnline(false)
          console.error('Sensor fetch error:', error)
        }

      } finally {

        if (active) {
          timer = setTimeout(fetchSensors, 1000)
        }

      }

    }

    fetchSensors()

    return () => {
      active = false
      clearTimeout(timer)
    }

  }, [])

async function fetchHistory(cursor = null) {

  setHistoryLoading(true)
  setHistoryError('')

  try {

    const token =
      localStorage.getItem('nexus-token') ||
      localStorage.getItem('nexus_admin_token')

    if (!token) {
      throw new Error('Please log in again.')
    }

    if (fromDate && toDate && fromDate > toDate) {
      throw new Error('Invalid date range.')
    }

    const params = new URLSearchParams()

    if (fromDate) params.set('from', fromDate)
    if (toDate) params.set('to', toDate)
    if (cursor) params.set('before', cursor)

    const response = await fetch(
      `${API_URL}/api/hazards/history?${params}`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        },
        cache: 'no-store'
      }
    )

    const data = await response.json()

    if (!response.ok) {
      throw new Error(
        data.message || 'Failed to fetch history'
      )
    }

    setHistoryRecords(previous =>
      cursor
        ? [...previous, ...data.alerts]
        : data.alerts
    )

    setNextCursor(data.nextCursor || null)

  } catch (error) {

    setHistoryError(error.message)

  } finally {

    setHistoryLoading(false)

  }

}

function openHistory() {
  setShowHistory(true)
  fetchHistory()
}

  // Clear history button
async function handleConfirmClearHistory() {

  const token =
    localStorage.getItem('nexus-token') ||
    localStorage.getItem('nexus_admin_token')

  if (!token) {
    alert('Please log in again.')
    return
  }

  try {

    const response = await fetch(
      `${API_URL}/api/hazards/clear`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      }
    )

    const data = await response.json()

    if (!response.ok) {
      throw new Error(
        data.message || 'Failed to clear history'
      )
    }

    if (typeof onClearAlerts === 'function') {
      onClearAlerts()
    }

    setConfirmClear(false)

  } catch (error) {

    console.error('Clear history error:', error)

    alert(error.message)

  }

}

  // Sensor states
  const latestGas = sensor?.gas ?? null

  const gasReady = sensor?.gasReady === true

  const gasDetected =
    online && gasReady && sensor?.gasAlert === true

  const fireDetected =
    online && sensor?.flame === true

  const multipleHazards =
    gasDetected && fireDetected

  const alerts = events.filter(
  e => e.level !== 'info'
)

  const chartData =
    gasHistory.length >= 2
      ? gasHistory
      : [latestGas ?? 0, latestGas ?? 0]

  // Warning information
  let warningTitle = 'No active hazards'
  let warningMessage = 'No hazards currently reported.'
  let warningColor = '#22c55e'
  let WarningIcon = ShieldCheck

  if (!online) {

    warningTitle = 'Sensor offline'
    warningMessage = 'Waiting for live sensor data.'
    warningColor = '#94a3b8'
    WarningIcon = WifiOff

  } else if (multipleHazards) {

    warningTitle = 'MULTIPLE HAZARDS DETECTED'
    warningMessage =
      'Fire and combustible gas detected simultaneously.'
    warningColor = '#ef4444'
    WarningIcon = TriangleAlert

  } else if (fireDetected) {

    warningTitle = 'FIRE DETECTED'
    warningMessage =
      'The flame sensor has detected a possible fire.'
    warningColor = '#ef4444'
    WarningIcon = Flame

  } else if (gasDetected) {

    warningTitle = 'GAS DETECTED'
    warningMessage =
      'Gas sensor readings have exceeded the alert threshold.'
    warningColor = '#eab308'
    WarningIcon = Wind

  } else if (!gasReady) {

    warningTitle = 'MQ2 warming up'
    warningMessage =
      'Gas monitoring is not ready yet.'
    warningColor = '#f59e0b'
    WarningIcon = Wind

  }

  return (

    <div className="grid-2">

      {/* LIVE WARNING BANNER */}

      <div
        className="hazard-banner"
        style={{
          gridColumn: '1 / -1',
          borderColor: warningColor,
          background: `${warningColor}12`
        }}
        role="status"
      >

        <WarningIcon
          size={32}
          color={warningColor}
        />

        <div className="hazard-banner-content">

          <strong style={{ color: warningColor }}>
            {warningTitle}
          </strong>

          <p>{warningMessage}</p>

        </div>

        <span
          className="sensor-live-status"
          style={{
            color: online ? '#22c55e' : '#94a3b8'
          }}
        >
          {online ? '● LIVE' : '● OFFLINE'}
        </span>

      </div>

      {/* GAS MONITORING */}

      <Panel title="Gas level" icon={Wind}>

        <div className="gas-readout">

          <strong
            className={gasDetected ? 'text-critical' : ''}
          >
            {online && latestGas !== null
              ? `${Math.round(latestGas)} ADC`
              : '—'}
          </strong>

          <span>Limit: {GAS_LIMIT} ADC</span>

        </div>

        <Sparkline
          data={chartData}
          limit={GAS_LIMIT}
          max={4095}
          height={110}
        />

        <div className="sensor-footer">

          <span>MQ2 Sensor</span>

          <strong
            style={{
              color: !online
                ? '#94a3b8'
                : !gasReady
                  ? '#f59e0b'
                  : gasDetected
                    ? '#eab308'
                    : '#22c55e'
            }}
          >
            {!online
              ? 'OFFLINE'
              : !gasReady
                ? 'WARMING UP'
                : gasDetected
                  ? 'GAS ALERT'
                  : 'NORMAL'}
          </strong>

        </div>

      </Panel>

      {/* FLAME MONITORING */}

      <Panel title="Flame detection" icon={Flame}>

        <div className="flame-monitor">

          <Flame
            size={65}
            color={
              !online
                ? '#94a3b8'
                : fireDetected
                  ? '#ef4444'
                  : '#22c55e'
            }
            className={
              fireDetected ? 'hazard-pulse' : ''
            }
          />

          <strong
            style={{
              color: !online
                ? '#94a3b8'
                : fireDetected
                  ? '#ef4444'
                  : '#22c55e'
            }}
          >
            {!online
              ? 'OFFLINE'
              : fireDetected
                ? 'FIRE DETECTED'
                : 'CLEAR'}
          </strong>

          <span>
            {!online
              ? 'Waiting for sensor connection'
              : fireDetected
                ? 'Possible fire detected'
                : 'No flame detected'}
          </span>

        </div>

      </Panel>

      {/* ALERT HISTORY */}

      <div style={{ gridColumn: '1 / -1' }}>

        <Panel
          title="Alert history"
          icon={TriangleAlert}
          action={
  <div style={{
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap'
  }}>

    <button
      type="button"
      className="camera-button secondary"
      onClick={openHistory}
    >
      <History size={15} />
      History
    </button>

    <button
      type="button"
      className="camera-button secondary"
      disabled={alerts.length === 0 || confirmClear}
      onClick={() => setConfirmClear(true)}
    >
      <Trash2 size={15} />
      Clear history
    </button>

  </div>
}
        >

          {alerts.length === 0 ? (

            <p className="empty">
              No warnings so far.
              Alerts will appear here as they happen.
            </p>

          ) : (

            <ul className="feed">

              {alerts.map(e => (

                <li key={e.id} className={e.level}>

                  <time>{time(e.time)}</time>

                  {e.message}

                </li>

              ))}

            </ul>

          )}

        </Panel>

      </div>
      {/* CLEAR HISTORY POP-UP */}
      {confirmClear && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(3px)'
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '400px',
              padding: '20px',
              borderRadius: '12px',
              border: '1px solid rgba(239, 68, 68, 0.6)',
              background: '#0f172a',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)'
            }}
          >
            <strong
              style={{
                display: 'block',
                fontSize: '16px',
                marginBottom: '8px',
                color: '#f8fafc'
              }}
            >
              Clear alert history
            </strong>

            <p
              style={{
                margin: '0 0 18px',
                color: '#cbd5e1',
                fontSize: '14px'
              }}
            >
              Are you sure, you want to clear history?
            </p>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px'
              }}
            >
              <button
                type="button"
                className="camera-button secondary"
                onClick={() => setConfirmClear(false)}
              >
                No
              </button>

              <button
                type="button"
                className="camera-button secondary"
                style={{
                  borderColor: 'rgba(239, 68, 68, 0.7)',
                  color: '#fca5a5'
                }}
                onClick={handleConfirmClearHistory}
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}
      {/* HAZARD HISTORY POPUP */}

{showHistory && (

  <div
    role="dialog"
    aria-modal="true"
    aria-label="Hazard history"
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 60,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
      background: 'rgba(2, 6, 23, 0.80)',
      backdropFilter: 'blur(5px)'
    }}
  >

    <div style={{
      width: '100%',
      maxWidth: '850px',
      maxHeight: '85vh',
      overflowY: 'auto',
      padding: '24px',
      background: '#0f172a',
      border: '1px solid #334155',
      borderRadius: '16px',
      color: '#f8fafc'
    }}>

      {/* HEADER */}

      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '20px'
      }}>

        <h2 style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          margin: 0
        }}>
          <History size={22} />
          Hazard History
        </h2>

        <button
          className="camera-button secondary"
          onClick={() => setShowHistory(false)}
          aria-label="Close history"
        >
          <X size={18} />
        </button>

      </div>

      <p className="muted">
        View previously recorded fire and gas alerts.
        Clearing the dashboard does not delete these records.
      </p>

      {/* DATE FILTERS */}

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        alignItems: 'flex-end',
        margin: '20px 0'
      }}>

        <div className="rfid-field">

          <label htmlFor="history-from">
            From date
          </label>

          <input
            id="history-from"
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={e => setFromDate(e.target.value)}
            disabled={historyLoading}
          />

        </div>

        <div className="rfid-field">

          <label htmlFor="history-to">
            To date
          </label>

          <input
            id="history-to"
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={e => setToDate(e.target.value)}
            disabled={historyLoading}
          />

        </div>

        <button
          className="camera-button secondary"
          onClick={() => fetchHistory()}
          disabled={historyLoading}
        >
          <CalendarDays size={16} />
          Apply filter
        </button>

      </div>

      {/* LOADING */}

      {historyLoading && (
        <p className="muted">
          <Loader2 size={16} />
          {' '}Loading hazard records...
        </p>
      )}

      {/* ERROR */}

      {historyError && (
        <p role="alert" style={{
          color: '#f87171'
        }}>
          {historyError}
        </p>
      )}

      {/* HISTORY TABLE */}

      {!historyLoading &&
       !historyError &&
       historyRecords.length === 0 && (

        <p className="empty">
          No hazard records found.
        </p>

      )}

      {historyRecords.length > 0 && (

        <div style={{
          overflowX: 'auto'
        }}>

          <p className="muted">
            {historyRecords.length} records loaded
          </p>

          <table className="table">

            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Severity</th>
                <th>Alert</th>
              </tr>
            </thead>

            <tbody>

              {historyRecords.map(record => {

                const date =
                  new Date(record.created_at)

                return (

                  <tr key={record.id}>

                    <td>
                      {date.toLocaleDateString(
                        'en-IN',
                        { timeZone: 'Asia/Kolkata' }
                      )}
                    </td>

                    <td>
                      {date.toLocaleTimeString(
                        'en-IN',
                        { timeZone: 'Asia/Kolkata' }
                      )}
                    </td>

                    <td>

                      <span style={{
                        color:
                          record.level === 'critical'
                            ? '#f87171'
                            : '#fbbf24',
                        fontWeight: 600
                      }}>
                        {record.level.toUpperCase()}
                      </span>

                    </td>

                    <td>{record.message}</td>

                  </tr>

                )

              })}

            </tbody>

          </table>

        </div>

      )}

      {/* PAGINATION */}

      {nextCursor && (

        <button
          className="camera-button secondary"
          style={{ marginTop: '16px' }}
          disabled={historyLoading}
          onClick={() => fetchHistory(nextCursor)}
        >
          Load more records
        </button>

      )}

    </div>

  </div>

)}

    </div>

  )

}
