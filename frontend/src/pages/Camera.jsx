import { useEffect, useState, useRef, useCallback } from 'react'

import {
  Camera as Cam,
  Circle,
  Square,
  Play,
  Download,
  Trash2,
  RefreshCw,
  HardDrive,
  FolderOpen,
  Video,
  X,
  Wifi,
  WifiOff
} from 'lucide-react'

import { Panel, Badge } from '../components/ui'

const CAM_URL = import.meta.env.VITE_CAM_URL

const CAMERA_API_URL = (
  import.meta.env.VITE_CAMERA_API_URL ||
  'http://127.0.0.1:5000'
).replace(/\/api\/?$/, '').replace(/\/$/, '')

const API_URL = (
  import.meta.env.VITE_API_URL ||
  'https://nexus-backend-s9vx.onrender.com'
).replace(/\/api\/?$/, '').replace(/\/$/, '')

// ========================================
// AUTHENTICATED CAMERA API
// ========================================

async function cameraRequest(endpoint, options = {}) {

  const token = localStorage.getItem('nexus-token')

  if (!token) {
    throw new Error('Please log in again')
  }

  const response = await fetch(
    `${CAMERA_API_URL}/api/camera${endpoint}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...options.headers
      }
    }
  )

  if (!response.ok) {

    const error = await response.json().catch(() => ({}))

    throw new Error(
      error.message ||
      error.error ||
      `Request failed (${response.status})`
    )
  }

  return response
}


// ========================================
// CAMERA PAGE
// ========================================

export function CameraPage({ state }) {

  const [status, setStatus] = useState({
    online: false,
    mode: 'manual',
    recording: false,
    recordingEnabled: false
  })

  const [recordings, setRecordings] = useState([])
  const [storage, setStorage] = useState(0)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [player, setPlayer] = useState(null)
  const [streamKey, setStreamKey] = useState(0)

  const playerUrl = useRef(null)
  const actionPending = useRef(false)
  const requestVersion = useRef(0)


  // ========================================
  // FETCH CAMERA STATUS
  // ========================================

  const fetchStatus = useCallback(async () => {

    const version = requestVersion.current

    try {

      const response = await cameraRequest('/status')
      const data = await response.json()

      if (
        version === requestVersion.current &&
        !actionPending.current
      ) {
        setStatus(data)
        setError('')
      }

    } catch (err) {

      if (version !== requestVersion.current) return

      setStatus(previous => ({
        ...previous,
        online: false,
        recording: false
      }))

      setError(err.message)
    }

  }, [])


  // ========================================
  // FETCH RECORDINGS
  // ========================================

  const fetchRecordings = useCallback(async () => {

    setLoading(true)

    try {

      const response = await cameraRequest('/recordings')
      const data = await response.json()

      setRecordings(data.recordings || [])
      setStorage(data.totalSizeMB || 0)

    } catch (err) {

      setError(err.message)

    } finally {

      setLoading(false)
    }

  }, [])


  // ========================================
  // AUTOMATIC REFRESH
  // ========================================

  useEffect(() => {

    fetchStatus()
    fetchRecordings()

    const statusTimer = setInterval(fetchStatus, 3000)

    const recordingsTimer = setInterval(
      fetchRecordings,
      15000
    )

    return () => {

      clearInterval(statusTimer)
      clearInterval(recordingsTimer)

      if (playerUrl.current) {
        URL.revokeObjectURL(playerUrl.current)
      }
    }

  }, [fetchStatus, fetchRecordings])


  // ========================================
  // RECORDING ACTIONS
  // ========================================

  async function runAction(endpoint, body) {

    if (actionPending.current) return

    actionPending.current = true
    requestVersion.current += 1

    setBusy(true)
    setError('')
    setNotice('')

    try {

      const response = await cameraRequest(endpoint, {
        method: 'POST',
        ...(body ? {
          body: JSON.stringify(body)
        } : {})
      })

      const data = await response.json()

      setNotice(data.message || 'Action completed')

    } catch (err) {

      setError(err.message)

    } finally {

      actionPending.current = false

      await fetchStatus()
      await fetchRecordings()

      setBusy(false)
    }
  }


  function startRecording() {

    return runAction('/record/start')
  }


  function stopRecording() {

    return runAction('/record/stop')
  }


  function changeMode(mode) {

    if (mode === status.mode) return

    return runAction('/mode', { mode })
  }


  // ========================================
  // PLAY RECORDING
  // ========================================

  async function playRecording(filename) {

    setBusy(true)
    setError('')

    try {

      const response = await cameraRequest(
        `/play/${encodeURIComponent(filename)}`
      )

      const blob = await response.blob()

      if (playerUrl.current) {
        URL.revokeObjectURL(playerUrl.current)
      }

      const url = URL.createObjectURL(blob)

      playerUrl.current = url

      setPlayer({
        filename,
        url
      })

    } catch (err) {

      setError(err.message)

    } finally {

      setBusy(false)
    }
  }


  function closePlayer() {

    if (playerUrl.current) {

      URL.revokeObjectURL(playerUrl.current)
      playerUrl.current = null
    }

    setPlayer(null)
  }


  // ========================================
  // DOWNLOAD RECORDING
  // ========================================

  async function downloadRecording(filename) {

    setBusy(true)
    setError('')

    try {

      const response = await cameraRequest(
        `/download/${encodeURIComponent(filename)}`
      )

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)

      const link = document.createElement('a')

      link.href = url
      link.download = filename

      document.body.appendChild(link)

      link.click()
      link.remove()

      setTimeout(() => URL.revokeObjectURL(url), 30000)

    } catch (err) {

      setError(err.message)

    } finally {

      setBusy(false)
    }
  }


  // ========================================
  // DELETE RECORDING
  // ========================================

  async function deleteRecording(filename) {

    const confirmed = window.confirm(
      `Permanently delete this recording?\n\n${filename}`
    )

    if (!confirmed) return

    setBusy(true)
    setError('')

    try {

      await cameraRequest(
        `/recordings/${encodeURIComponent(filename)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({
            confirmed: true
          })
        }
      )

      if (player?.filename === filename) {
        closePlayer()
      }

      setNotice('Recording deleted successfully')

      await fetchRecordings()

    } catch (err) {

      setError(err.message)

    } finally {

      setBusy(false)
    }
  }


  // ========================================
  // DATE FORMATTING
  // ========================================

  function formatDate(value) {

    return new Date(value).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }


  // ========================================
  // CAMERA UI
  // ========================================

  return (

    <div className="camera-page">

      <Panel
        title="Live surveillance"
        icon={Cam}
        action={
          <Badge tone="critical">
            WebRTC
          </Badge>
        }
      >

        <div className="viewport">

          {CAM_URL ? (

            <iframe
              key={streamKey}
              src={CAM_URL}
              title="NEXUS Live CCTV Camera"
              allow="autoplay; fullscreen; local-network-access; local-network"
              allowFullScreen
              className="camera-iframe"
            />

          ) : (

            <div className="noise">
              <Cam size={28} />
              <p>Camera unavailable</p>
              <span>
                Configure VITE_CAM_URL
              </span>
            </div>

          )}

          <div className="osd">
            NEXUS-CAM · {state}
          </div>

          {status.recording && (

            <div className="camera-rec-overlay">
              <span className="camera-rec-dot" />
              REC
            </div>

          )}

        </div>


        {/* CAMERA CONNECTION STATUS */}

        <div className="camera-status-bar">

          <div className={
            status.online
              ? 'camera-online'
              : 'camera-offline'
          }>

            {status.online
              ? <Wifi size={16} />
              : <WifiOff size={16} />
            }

            {status.online
              ? 'Camera online'
              : 'Camera offline'
            }

          </div>

          <button
            className="camera-button secondary"
            onClick={() => {
              setStreamKey(previous => previous + 1)
              fetchStatus()
            }}
          >
            <RefreshCw size={15} />
            Reconnect
          </button>

        </div>

      </Panel>


      {/* RECORDING CONTROLS + STACKED STORAGE STATS */}

      <div className="camera-management-layout">

        <Panel
          title="Recording management"
          icon={Video}
        >

          <div className="camera-record-header">

            <div>
              <h4>Recording mode</h4>
              <p>
                Manage how surveillance footage is saved.
              </p>
            </div>

            <span className={
              status.recording
                ? 'camera-record-badge active'
                : 'camera-record-badge'
            }>

              {status.recording
                ? '● RECORDING'
                : status.recordingEnabled
                  ? 'ARMED'
                  : 'STANDBY'
              }

            </span>

          </div>

          <div className="camera-mode-switch">

            <button
              disabled={busy}
              className={
                status.mode === 'manual'
                  ? 'selected'
                  : ''
              }
              onClick={() => changeMode('manual')}
            >
              Manual
            </button>

            <button
              disabled={busy}
              className={
                status.mode === 'automatic'
                  ? 'selected'
                  : ''
              }
              onClick={() => changeMode('automatic')}
            >
              Automatic
            </button>

          </div>


          {status.mode === 'manual' ? (

            <div className="camera-record-actions">

              <button
                className="camera-button primary"
                disabled={
                  busy ||
                  !status.online ||
                  status.recordingEnabled
                }
                onClick={startRecording}
              >
                <Circle size={17} />
                Start recording
              </button>

              <button
                className="camera-button danger"
                disabled={
                  busy ||
                  !status.recordingEnabled
                }
                onClick={stopRecording}
              >
                <Square size={16} />
                Stop recording
              </button>

            </div>

          ) : (

            <div className="camera-auto-info">

              <Video size={20} />

              <div>

                <strong>Automatic recording enabled</strong>

                <p>
                  Footage is recorded whenever the
                  camera stream is available.
                </p>

              </div>

            </div>

          )}

          {error && (
            <div className="camera-message error">
              {error}
            </div>
          )}

          {notice && (
            <div className="camera-message success">
              {notice}
            </div>
          )}

        </Panel>


        {/* STORAGE INFORMATION (STACKED VERTICALLY) */}

        <div className="camera-storage-grid">

          <div className="camera-storage-card">

            <FolderOpen size={23} />

            <div>
              <span>Saved recordings</span>
              <strong>{recordings.length}</strong>
            </div>

          </div>

          <div className="camera-storage-card">

            <HardDrive size={23} />

            <div>
              <span>Storage used</span>
              <strong>{storage} MB</strong>
            </div>

          </div>

        </div>

      </div>


      {/* RECORDINGS LIBRARY */}

      <Panel
        title="Saved recordings"
        icon={FolderOpen}
        action={
          <button
            className="camera-button secondary"
            disabled={loading}
            onClick={fetchRecordings}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        }
      >

        {recordings.length === 0 ? (

          <div className="camera-empty">

            <FolderOpen size={38} />

            <h4>
              {loading
                ? 'Loading recordings...'
                : 'No saved recordings'
              }
            </h4>

            <p>
              Completed recordings will appear here.
            </p>

          </div>

        ) : (

          <div className="camera-recordings-list">

            {recordings.map(file => (

              <div
                className="camera-file"
                key={file.filename}
              >

                <div className="camera-file-icon">
                  <Video size={23} />
                </div>

                <div className="camera-file-info">

                  <strong>
                    {formatDate(file.createdAt)}
                  </strong>

                  <span>
                    {file.filename}
                  </span>

                  <small>
                    MP4 · {file.sizeMB} MB
                  </small>

                </div>

                <div className="camera-file-actions">

                  <button
                    title="Play recording"
                    aria-label="Play recording"
                    disabled={busy}
                    onClick={() =>
                      playRecording(file.filename)
                    }
                  >
                    <Play size={18} />
                  </button>

                  <button
                    title="Download recording"
                    aria-label="Download recording"
                    disabled={busy}
                    onClick={() =>
                      downloadRecording(file.filename)
                    }
                  >
                    <Download size={18} />
                  </button>

                  <button
                    title="Delete recording"
                    aria-label="Delete recording"
                    className="delete"
                    disabled={
                      busy ||
                      status.recordingEnabled
                    }
                    onClick={() =>
                      deleteRecording(file.filename)
                    }
                  >
                    <Trash2 size={18} />
                  </button>

                </div>

              </div>

            ))}

          </div>

        )}

      </Panel>


      {/* RECORDING VIDEO PLAYER */}

      {player && (

        <div
          className="camera-modal-backdrop"
          onClick={closePlayer}
        >

          <div
            className="camera-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Recording playback"
            onClick={event => event.stopPropagation()}
          >

            <div className="camera-modal-header">

              <div>
                <h3>Recording playback</h3>
                <span>{player.filename}</span>
              </div>

              <button
                className="camera-button secondary"
                onClick={closePlayer}
                aria-label="Close player"
              >
                <X size={20} />
              </button>

            </div>

            <video
              src={player.url}
              controls
              autoPlay
              playsInline
              onError={() =>
                setError('Unable to play this recording')
              }
            />

            <div className="camera-modal-footer">

              <button
                className="camera-button primary"
                disabled={busy}
                onClick={() =>
                  downloadRecording(player.filename)
                }
              >
                <Download size={17} />
                Download video
              </button>

            </div>

          </div>

        </div>

      )}

    </div>
  )
}