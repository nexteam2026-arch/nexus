
import { useState, useEffect } from 'react'

import {
  ShieldCheck,
  Bot,
  House,
  Building2,
  QrCode,
  Download,
  Printer,
  LogOut,
  Plus,
  RefreshCw,
  CheckCircle2
} from 'lucide-react'

import QRCode from 'qrcode'
import logo from '/imgs/logo.png'
import './Technician.css'

const API_URL =
  import.meta.env.VITE_API_URL ||
  `http://${window.location.hostname}:5000`

export default function TechnicianPortal({
  token,
  technician,
  onLogout
}) {

  const [nexId, setNexId] = useState('')
  const [mode, setMode] = useState('Home')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  const [registeredRobot, setRegisteredRobot] = useState(null)
  const [qrImage, setQrImage] = useState('')
  const [robots, setRobots] = useState([])
  const [physicalDevice, setPhysicalDevice] = useState(null)

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [listMessage, setListMessage] = useState('')

  // ========================================
  // FETCH REGISTERED ROBOTS
  // ========================================

  async function fetchRobots() {
    setListError('')

    try {
      const response = await fetch(
        `${API_URL}/api/technician/robots`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      )

      if (response.status === 401 || response.status === 403) {
        onLogout()
        return
      }

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to fetch robots.')
      }

      setRobots(data.robots || [])
      setPhysicalDevice(data.physicalDevice || null)

    } catch (err) {
      setListError(err.message)
    }
  }

  useEffect(() => {
    fetchRobots()
  }, [token])

  // ========================================
  // GENERATE QR CODE
  // ========================================

  async function generateQr(robot) {
    const qrData = JSON.stringify({
      nexId: robot.nex_id,
      mode: robot.mode
    })

    const image = await QRCode.toDataURL(qrData, {
      width: 800,
      margin: 4,
      errorCorrectionLevel: 'H',

      color: {
        dark: '#000000',
        light: '#FFFFFF'
      }
    })

    setQrImage(image)
  }

  // ========================================
  // REGISTER NEW ROBOT
  // ========================================

  async function registerRobot(e) {
    e.preventDefault()

    if (loading) return

    setError('')
    setMessage('')
    setQrImage('')
    setRegisteredRobot(null)

    const cleanId = nexId.trim().toUpperCase()

    if (!/^NEX-\d+$/.test(cleanId)) {
      setError('Invalid NEX ID. Example: NEX-003')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(
        `${API_URL}/api/technician/register-robot`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },

          body: JSON.stringify({
            nexId: cleanId,
            mode,
            username: username.trim(),
            password
          })
        }
      )

      if (response.status === 401 || response.status === 403) {
        onLogout()
        return
      }

      const data = await response.json()

// If the robot is already registered,
// retrieve its existing details and generate its QR.
if (response.status === 409) {

  const existingResponse = await fetch(
    `${API_URL}/api/technician/robots`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )

  if (existingResponse.status === 401 ||
      existingResponse.status === 403) {
    onLogout()
    return
  }

  const existingData = await existingResponse.json()

  if (!existingResponse.ok) {
    throw new Error('Unable to retrieve existing robot.')
  }

  const existingRobot = existingData.robots?.find(
    robot => robot.nex_id === cleanId
  )

  if (!existingRobot) {
    throw new Error(
      'A customer account exists, but the robot is not registered.'
    )
  }

  setRegisteredRobot(existingRobot)

  await generateQr(existingRobot)

  setPassword('')

  setMessage(
    `${cleanId} is already registered. QR code generated successfully using its existing ${existingRobot.mode} mode.`
  )

  await fetchRobots()

  return
}

if (!response.ok) {
  throw new Error(data.message || 'Registration failed.')
}

      setRegisteredRobot(data.robot)
      setMessage(data.message)
      setPassword('')

      try {
        await generateQr(data.robot)
      } catch {
        setError('Robot registered. Use REGENERATE QR to create its label.')
      }

      await fetchRobots()

    } catch (error) {
      setError(error.message || 'Cannot connect to NEXUS server.')

    } finally {
      setLoading(false)
    }
  }

  // ========================================
  // REGENERATE EXISTING ROBOT QR
  // ========================================

  async function selectRobot(robot) {
    setError('')
    setMessage('')
    setQrImage('')
    setRegisteredRobot(robot)

    try {
      await generateQr(robot)
      setMessage(`QR generated for ${robot.nex_id}.`)

    } catch {
      setError('Unable to generate QR code.')
    }
  }

  // ========================================
  // DOWNLOAD QR
  // ========================================

  async function changeRegisteredMode(robot) {
    const nextMode = robot.mode === 'Home' ? 'Office' : 'Home'
    if (loading || !window.confirm(`Change ${robot.nex_id} to ${nextMode} mode? Keep the robot stationary. The customer must sign out and log in again.`)) return
    setLoading(true)
    setListError('')
    setListMessage('')
    try {
      const res = await fetch(`${API_URL}/api/technician/robots/${encodeURIComponent(robot.nex_id)}/mode`, {
        method: 'PATCH',
        headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}` },
        body: JSON.stringify({ mode:nextMode })
      })
      if (res.status === 401 || res.status === 403) { onLogout(); return }
      const data = await res.json()
      if (!res.ok) throw Error(data.message || 'Unable to change mode.')
      if (registeredRobot?.nex_id === robot.nex_id) {
        setRegisteredRobot(data.robot)
        setQrImage('')
        try { await generateQr(data.robot) }
        catch { setError('Mode changed. Use Regenerate QR for an updated edition label.') }
      }
      setListMessage(data.message)
      await fetchRobots()
    } catch (err) { setListError(err.message) }
    finally { setLoading(false) }
  }

  async function assignPhysicalDevice(robot) {
    if (loading || !window.confirm(`Assign ${physicalDevice?.id} permanently to ${robot.nex_id}? This is the single physical demo robot. Switch its mode instead of reassigning it.`)) return
    setLoading(true)
    setListError('')
    setListMessage('')
    try {
      const res = await fetch(`${API_URL}/api/technician/robots/${encodeURIComponent(robot.nex_id)}/bind-device`, {
        method:'POST', headers:{Authorization:`Bearer ${token}`}
      })
      if (res.status === 401 || res.status === 403) { onLogout(); return }
      const data = await res.json()
      if (!res.ok) throw Error(data.message || 'Unable to assign device.')
      setPhysicalDevice(data.physicalDevice)
      setListMessage(data.message)
      await fetchRobots()
    } catch (err) { setListError(err.message) }
    finally { setLoading(false) }
  }

  function downloadQr() {
    if (!qrImage || !registeredRobot) return

    const link = document.createElement('a')

    link.href = qrImage
    link.download =
      `${registeredRobot.nex_id}-${registeredRobot.mode}.png`

    link.click()
  }

  // ========================================
  // RESET FORM
  // ========================================

  function resetForm() {
    setNexId('')
    setMode('Home')
    setUsername('')
    setPassword('')
    setQrImage('')
    setRegisteredRobot(null)
    setMessage('')
    setError('')
  }

  return (
    <div className="tech-portal">

      {/* HEADER */}

      <header className="tech-header">

        <div className="tech-header-brand">
          <img src={logo} alt="NEXUS" />

          <div>
            <strong>Technician Portal</strong>
            <span>DEVICE PROVISIONING SYSTEM</span>
          </div>
        </div>

        <div className="tech-header-user">

          <ShieldCheck size={20} />

          <span>{technician?.username}</span>

          <button
            className="tech-secondary"
            onClick={onLogout}
          >
            <LogOut size={17} />
            Logout
          </button>

        </div>

      </header>

      <main className="tech-main">

        <div className="tech-page-heading">

          <div>
            <p className="tech-eyebrow">NEXUS MANUFACTURING</p>
            <h1>Robot Registration</h1>
            <p>
              Configure a new robot and generate its unique QR identity.
            </p>
          </div>

          <button
            className="tech-secondary"
            onClick={resetForm}
            disabled={loading}
          >
            <Plus size={17} />
            New Robot
          </button>

        </div>

        {/* REGISTRATION AND QR PANELS */}

        <div className="tech-grid">

          {/* REGISTRATION FORM */}

          <section className="tech-panel">

            <h2>
              <Bot size={22} />
              Robot Configuration
            </h2>

            <form
              className="tech-form"
              onSubmit={registerRobot}
            >

              <fieldset disabled={loading} className="tech-fields">

                <label>
                  ASSIGN NEX ID

                  <input
                    value={nexId}
                    onChange={e =>
                      setNexId(e.target.value.toUpperCase())
                    }
                    placeholder="NEX-003"
                    maxLength={20}
                    required
                  />
                </label>

                <label>OPERATING MODE</label>

                <div className="tech-mode-grid">

                  <button
                    type="button"
                    className={
                      `tech-mode-card ${mode === 'Home' ? 'selected' : ''}`
                    }
                    onClick={() => setMode('Home')}
                    aria-pressed={mode === 'Home'}
                  >
                    <House size={29} />

                    <strong>Home</strong>

                    <span>Residential Security</span>

                    {mode === 'Home' &&
                      <CheckCircle2 size={17} />}
                  </button>

                  <button
                    type="button"
                    className={
                      `tech-mode-card ${mode === 'Office' ? 'selected' : ''}`
                    }
                    onClick={() => setMode('Office')}
                    aria-pressed={mode === 'Office'}
                  >
                    <Building2 size={29} />

                    <strong>Office</strong>

                    <span>Security + Attendance</span>

                    {mode === 'Office' &&
                      <CheckCircle2 size={17} />}
                  </button>

                </div>

                <div className="tech-divider" />

                <h3>Customer Login Credentials</h3>

                <label>
                  CUSTOMER USERNAME

                  <input
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="Enter customer username"
                    maxLength={100}
                    required
                  />
                </label>

                <label>
                  INITIAL CUSTOMER PASSWORD

                    <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    autoComplete="new-password"
                    minLength={6}
                    required
                    />
                </label>

                <button
                  type="submit"
                  className="tech-primary"
                  disabled={loading}
                >
                  <QrCode size={19} />

                  {loading
                    ? 'REGISTERING ROBOT...'
                    : 'REGISTER & GENERATE QR'}
                </button>

              </fieldset>

              {error && (
                <div className="tech-message tech-error" role="alert">
                  {error}
                </div>
              )}

              {message && (
                <div className="tech-message tech-success" role="status">
                  {message}
                </div>
              )}

            </form>

          </section>

          {/* QR PREVIEW PANEL */}

          <section className="tech-panel">

            <h2>
              <QrCode size={22} />
              QR Identity Label
            </h2>

            {registeredRobot ? (

              <>

                <div className="tech-print-area">

                  <div className="tech-qr-label">

                    <h1>NEXUS</h1>

                    <span className="tech-label-mode">
                      {registeredRobot.mode.toUpperCase()} EDITION
                    </span>

                    {qrImage ? (
                      <img
                        src={qrImage}
                        alt={`QR for ${registeredRobot.nex_id}`}
                        className="tech-qr-image"
                      />
                    ) : (
                      <p>QR generation pending</p>
                    )}

                    <h2>{registeredRobot.nex_id}</h2>

                    <p>SCAN TO CONNECT YOUR ROBOT</p>

                  </div>

                </div>

                <div className="tech-actions">

                  <button
                    className="tech-primary"
                    onClick={downloadQr}
                    disabled={!qrImage || loading}
                  >
                    <Download size={18} />
                    DOWNLOAD PNG
                  </button>

                  <button
                    className="tech-secondary"
                    onClick={() => window.print()}
                    disabled={!qrImage || loading}
                  >
                    <Printer size={18} />
                    PRINT LABEL
                  </button>

                </div>

                <div className="tech-payload">
                  <strong>QR Payload</strong>

                  <pre>
                    {JSON.stringify(
                      {
                        nexId: registeredRobot.nex_id,
                        mode: registeredRobot.mode
                      },
                      null,
                      2
                    )}
                  </pre>

                </div>

              </>

            ) : (

              <div className="tech-empty">

                <QrCode size={65} />

                <h3>No QR Code Generated</h3>

                <p>
                  Register a robot or select an existing robot
                  to generate its QR identity.
                </p>

              </div>

            )}

          </section>

        </div>

        {/* REGISTERED ROBOTS */}

        <section className="tech-panel tech-robots">

          <div className="tech-table-heading">

            <h2>
              <Bot size={21} />
              Registered Robots
            </h2>

            <button
              className="tech-secondary"
              onClick={fetchRobots}
              disabled={loading}
            >
              <RefreshCw size={16} />
              Refresh
            </button>

          </div>

          {physicalDevice && (
            <div className="tech-device-binding">
              <strong>{physicalDevice.id}</strong>
              <span>{physicalDevice.nex_id
                ? `Physical robot assigned to ${physicalDevice.nex_id}`
                : physicalDevice.assigned ? 'Existing assignment missing — contact an administrator'
                : 'Physical robot not yet assigned. Choose its registered NEX ID below.'}</span>
            </div>
          )}

          {listMessage && <p className="tech-message tech-success" role="status">{listMessage}</p>}
          {listError && (
            <p className="tech-message tech-error" role="alert">
              {listError}
            </p>
          )}

          <div className="tech-table-wrap">

            <table className="tech-table">

              <thead>
                <tr>
                  <th>NEX ID</th>
                  <th>Mode</th>
                  <th>Customer</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>

                {robots.map(robot => (

                  <tr key={robot.nex_id}>

                    <td>{robot.nex_id}</td>

                    <td>
                      <span className={`tech-badge ${robot.mode.toLowerCase()}`}>
                        {robot.mode}
                      </span>
                    </td>

                    <td>{robot.username || 'Not assigned'}</td>

                    <td>

                      <button
                        className="tech-secondary"
                        disabled={loading}
                        onClick={() => selectRobot(robot)}
                      >
                        <QrCode size={15} />
                        Regenerate QR
                      </button>
                      <button
                        type="button"
                        className="tech-secondary"
                        disabled={loading}
                        onClick={() => changeRegisteredMode(robot)}
                      >
                        {robot.mode === 'Home' ? 'Switch to Office' : 'Switch to Home'}
                      </button>
                      {physicalDevice && !physicalDevice.assigned && (
                        <button type="button" className="tech-secondary" disabled={loading}
                          onClick={() => assignPhysicalDevice(robot)}>Assign physical robot</button>
                      )}
                      {physicalDevice?.nex_id === robot.nex_id && (
                        <span className="tech-bound-label">Physical robot assigned</span>
                      )}

                    </td>

                  </tr>

                ))}

                {robots.length === 0 && (
                  <tr>
                    <td colSpan={4}>No registered robots.</td>
                  </tr>
                )}

              </tbody>

            </table>

          </div>

        </section>

      </main>

    </div>
  )
}
