import { useState, useEffect, useCallback } from 'react'

import {
  Wifi,
  WifiOff,
  RefreshCw,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  RadioTower,
  CheckCircle2,
  AlertCircle,
  Signal,
  Globe,
  Cpu,
  Settings
} from 'lucide-react'

import './NetworkPage.css'

export function NetworkPage({ apiUrl }) {

  const [status, setStatus] = useState(null)
  const [networks, setNetworks] = useState([])
  const [selected, setSelected] = useState(null)

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)

  const [scanning, setScanning] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [disconnectMessage, setDisconnectMessage] = useState(null)
  const [message, setMessage] = useState(null)

  // ==============================
  // API REQUEST
  // ==============================

  const request = useCallback(async (path, options = {}) => {

    const token = localStorage.getItem('nexus-token')

    const response = await fetch(
      `${apiUrl}/api/network${path}`,
      {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...options.headers
        },
        signal: options.signal || AbortSignal.timeout(15000)
      }
    )

    const data = await response.json().catch(() => ({}))

    if (!response.ok) {
      throw new Error(
        data.message || 'Network service unavailable'
      )
    }

    return data

  }, [apiUrl])

  // ==============================
  // CURRENT NETWORK STATUS
  // ==============================

  const loadStatus = useCallback(async () => {

    try {

      const data = await request('/status')
      setStatus(data)

    } catch {

      setStatus(null)

    }

  }, [request])

  useEffect(() => {

    loadStatus()

    const timer = setInterval(loadStatus, 5000)

    return () => clearInterval(timer)

  }, [loadStatus])

  // ==============================
  // SCAN AVAILABLE NETWORKS
  // ==============================

  const scanNetworks = async () => {

    setScanning(true)
    setMessage(null)
    setSelected(null)
    setPassword('')
    setNetworks([])

    try {

      const data = await request('/scan', {
        method: 'POST'
      })

      const available = Array.isArray(data.networks)
        ? data.networks
        : []

      setNetworks(
        [...available].sort((a, b) => b.rssi - a.rssi)
      )

      if (!available.length) {
        setMessage({
          type: 'info',
          text: 'No Wi-Fi networks found.'
        })
      }

    } catch (error) {

      setMessage({
        type: 'error',
        text: error.message
      })

    } finally {

      setScanning(false)

    }

  }

  // ==============================
  // CONNECT TO NETWORK
  // ==============================

  const connectNetwork = async (event) => {

    event.preventDefault()

    if (!selected) return

    if (selected.secured && password.length < 8) {

      setMessage({
        type: 'error',
        text: 'Enter a valid Wi-Fi password.'
      })

      return

    }

    setConnecting(true)
    setMessage(null)

    try {

      const data = await request('/connect', {
        method: 'POST',
        body: JSON.stringify({
          ssid: selected.ssid,
          password: selected.secured ? password : '',
          remember
        })
      })

      setMessage({
        type: 'info',
        text: data.message ||
          'Connection requested. Waiting for ESP32 confirmation.'
      })

      setPassword('')
      setSelected(null)

      await loadStatus()

    } catch (error) {

      setMessage({
        type: 'error',
        text: error.message +
          '. Check the robot connection before retrying.'
      })

    } finally {

      setConnecting(false)

    }

  }

  // ==============================
  // SIGNAL STRENGTH
  // ==============================

  const disconnectNetwork = async () => {
    if (!window.confirm('Stop the robot first. Disconnect Wi-Fi and activate NEXUS_SETUP?')) return
    setDisconnecting(true)
    setDisconnectMessage(null)
    try {
      const data = await request('/disconnect', { method: 'POST', signal: AbortSignal.timeout(35000) })
      setDisconnectMessage(data.message)
      setStatus(null)
      setNetworks([])
      setSelected(null)
      setPassword('')
    } catch (error) {
      setDisconnectMessage(error.message + '. Check whether NEXUS_SETUP appeared before retrying.')
    } finally { setDisconnecting(false) }
  }

  const signalStrength = (rssi) => {

    if (!Number.isFinite(rssi)) return 'Unknown'
    if (rssi >= -50) return 'Excellent'
    if (rssi >= -65) return 'Good'
    if (rssi >= -75) return 'Fair'

    return 'Weak'

  }

  const connected = status?.connected === true

  // ==============================
  // PAGE CONTENT
  // ==============================

  return (

    <div className="network-page">

      {/* PAGE INTRODUCTION */}

      <div className="network-intro">

        <div className="network-intro-icon">
          <Wifi size={28} />
        </div>

        <div>
          <h2>Network Management</h2>

          <p>
            Configure and manage NEXUS wireless connectivity.
          </p>
        </div>

      </div>

      {/* CURRENT CONNECTION */}

      <section className="panel">

        <div className="panel-head">

          <h3>
            <Globe size={17} />
            Current Connection
          </h3>

          <span className={
            connected
              ? 'badge badge-ok'
              : 'badge'
          }>
            <i />

            {connected
              ? 'Connected'
              : status
                ? 'Disconnected'
                : 'Status unavailable'}
          </span>

        </div>

        <div className="network-current">

          <div className={
            `network-current-icon ${
              connected ? 'online' : 'offline'
            }`
          }>

            {connected
              ? <Wifi size={34} />
              : <WifiOff size={34} />
            }

          </div>

          <div>

            <h2>
              {connected
                ? status.ssid
                : 'No confirmed connection'}
            </h2>

            <p>Upper ESP32 Controller</p>

          </div>

        </div>

        <div className="network-stats">

          <div className="network-stat">
            <Globe size={19} />
            <span>IP Address</span>
            <strong>{status?.ip || '—'}</strong>
          </div>

          <div className="network-stat">
            <Signal size={19} />
            <span>Signal Strength</span>

            <strong>
              {Number.isFinite(status?.rssi)
                ? `${status.rssi} dBm`
                : '—'}
            </strong>

            <small>
              {signalStrength(status?.rssi)}
            </small>
          </div>

          <div className="network-stat">
            <Wifi size={19} />
            <span>Frequency</span>
            <strong>2.4 GHz</strong>
          </div>

          <div className="network-stat">
            <RadioTower size={19} />
            <span>Wi-Fi Channel</span>
            <strong>{status?.channel ?? '—'}</strong>
          </div>

        </div>

        <div className="network-disconnect-actions">
          <button className="network-button danger" disabled={!connected || disconnecting || scanning || connecting} onClick={disconnectNetwork}>
            <WifiOff size={17} /> {disconnecting ? 'Disconnecting...' : 'Disconnect Wi-Fi'}
          </button>
        </div>
        {disconnectMessage && <div className="network-message info" role="status">{disconnectMessage}</div>}
      </section>

      {/* AVAILABLE NETWORKS */}

      <section className="panel">

        <div className="panel-head">

          <h3>
            <Wifi size={17} />
            Available Wi-Fi Networks
          </h3>

          <button
            className="network-button secondary"
            onClick={scanNetworks}
            disabled={scanning || connecting || disconnecting}
          >

            <RefreshCw
              size={16}
              className={scanning ? 'network-spin' : ''}
            />

            {scanning ? 'Scanning...' : 'Scan Networks'}

          </button>

        </div>

        <p className="network-description">
          Discover nearby wireless networks and select
          the network you want NEXUS to connect to.
        </p>

        <div className="network-list">

          {scanning && (

            <div className="network-empty">
              <RefreshCw
                size={30}
                className="network-spin"
              />
              <p>Searching for nearby Wi-Fi networks...</p>
            </div>

          )}

          {!scanning && networks.length === 0 && (

            <div className="network-empty">
              <Wifi size={34} />
              <h4>No networks listed</h4>
              <p>
                Click Scan Networks to discover
                available connections.
              </p>
            </div>

          )}

          {!scanning && networks.map((network, index) => {

            const active =
              connected && status.ssid === network.ssid

            const chosen = selected === network

            return (

              <button
                type="button"
                key={`${network.ssid}-${index}`}
                className={
                  `network-item ${chosen ? 'selected' : ''}`
                }
                disabled={connecting || active}
                onClick={() => {
                  setSelected(network)
                  setPassword('')
                  setShowPassword(false)
                  setMessage(null)
                }}
              >

                <div className="network-item-icon">
                  <Wifi size={23} />
                </div>

                <div className="network-item-info">

                  <strong>{network.ssid}</strong>

                  <span>
                    {active
                      ? 'Currently connected'
                      : network.secured
                        ? 'Secured network'
                        : 'Open network'
                    }
                  </span>

                </div>

                <div className="network-item-signal">

                  <strong>{network.rssi} dBm</strong>

                  <small>
                    {signalStrength(network.rssi)}
                  </small>

                </div>

                {network.secured
                  ? <Lock size={15} />
                  : <Unlock size={15} />
                }

                {active && (
                  <CheckCircle2
                    size={19}
                    className="network-success-icon"
                  />
                )}

              </button>

            )

          })}

        </div>

        {/* CONNECTION FORM */}

        {selected && (

          <form
            className="network-connect-form"
            onSubmit={connectNetwork}
          >

            <h3>
              Connect to {selected.ssid}
            </h3>

            {selected.secured && (

              <div className="network-field">

                <label htmlFor="network-password">
                  Wi-Fi Password
                </label>

                <div className="network-password">

                  <Lock size={17} />

                  <input
                    id="network-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter Wi-Fi password"
                    value={password}
                    onChange={(e) =>
                      setPassword(e.target.value)
                    }
                    minLength={8}
                    maxLength={63}
                    autoComplete="off"
                    required
                  />

                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? 'Hide password'
                        : 'Show password'
                    }
                    onClick={() =>
                      setShowPassword(!showPassword)
                    }
                  >

                    {showPassword
                      ? <EyeOff size={18} />
                      : <Eye size={18} />
                    }

                  </button>

                </div>

              </div>

            )}

            {!selected.secured && (

              <p className="network-description">
                This network does not require a password.
                Only connect to trusted networks.
              </p>

            )}

            <label className="network-checkbox">

              <input
                type="checkbox"
                checked={remember}
                onChange={(e) =>
                  setRemember(e.target.checked)
                }
              />

              Remember this network

            </label>

            <div className="network-notice">

              <AlertCircle size={19} />

              <p>
                Switching Wi-Fi networks may temporarily
                disconnect NEXUS from the dashboard.
                Stop the robot before switching networks.
              </p>

            </div>

            <div className="network-actions">

              <button
                type="button"
                className="network-button secondary"
                disabled={connecting}
                onClick={() => {
                  setSelected(null)
                  setPassword('')
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="network-button primary"
                disabled={connecting}
              >

                {connecting
                  ? <RefreshCw
                      size={16}
                      className="network-spin"
                    />
                  : <Wifi size={17} />
                }

                {connecting
                  ? 'Connecting...'
                  : 'Connect'
                }

              </button>

            </div>

          </form>

        )}

        {/* STATUS MESSAGE */}

        {message && (

          <div className={
            `network-message ${message.type}`
          }>

            <AlertCircle size={18} />
            <span>{message.text}</span>

          </div>

        )}

      </section>

      {/* ESP-NOW STATUS */}

      <section className="panel">

        <div className="panel-head">
          <h3>
            <Cpu size={17} />
            Internal Communication
          </h3>
        </div>

        <div className="network-device">

          <div className="network-item-icon">
            <Cpu size={24} />
          </div>

          <div className="network-item-info">

            <strong>Lower ESP32 Controller</strong>

            <span>ESP-NOW Wireless Communication</span>

          </div>

          <span className={
            status?.espNowConnected
              ? 'badge badge-ok'
              : 'badge'
          }>

            <i />

            {status?.espNowConnected === true
              ? 'Connected'
              : status?.espNowConnected === false
                ? 'Disconnected'
                : 'Unknown'
            }

          </span>

        </div>

      </section>

      {/* FALLBACK CONFIGURATION */}

      <section className="panel">

        <div className="panel-head">

          <h3>
            <Settings size={17} />
            Offline Network Configuration
          </h3>

        </div>

        <div className="network-fallback">

          <div className="network-fallback-icon">
            <RadioTower size={32} />
          </div>

          <div>

            <h3>NEXUS Setup Hotspot</h3>

            <p>
              When no saved Wi-Fi network is available,
              NEXUS will create its own configuration
              hotspot.
            </p>

          </div>

        </div>

        <dl className="network-details">

          <div>
            <dt>Hotspot Name</dt>
            <dd>NEXUS_SETUP</dd>
          </div>

          <div>
            <dt>Configuration Address</dt>
            <dd>192.168.4.1</dd>
          </div>

          <div>
            <dt>Activation</dt>
            <dd>Automatic fallback</dd>
          </div>

          <div>
            <dt>Internet Required</dt>
            <dd>No</dd>
          </div>

        </dl>

        <div className="network-instructions">

          <h4>How to configure NEXUS offline</h4>

          <ol>
            <li>Open Wi-Fi settings on your phone.</li>
            <li>Connect to NEXUS_SETUP.</li>
            <li>Enter the robot's setup hotspot password.</li>
            <li>Open the automatic sign-in page, or visit 192.168.4.1 if it does not appear.</li>
            <li>Select an available Wi-Fi network.</li>
            <li>Enter its password and connect.</li>
          </ol>

        </div>

        <a
          className="network-button primary"
          href="http://192.168.4.1"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Settings size={17} />
          Open Setup Portal
        </a>

      </section>

    </div>

  )

}