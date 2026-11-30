
import { useState } from 'react'
import { ArrowLeft, QrCode } from 'lucide-react'
import logo from '/imgs/logo.png'

export default function AddRobot({ onBack }) {
  const [nexId, setNexId] = useState('NEX001')
  const [message, setMessage] = useState('')

  function submit(e) {
    e.preventDefault()
    setMessage('NEX ID verification is not connected to the NEXUS backend yet.')
  }

  return (
    <main className="auth-screen robot-connect-screen">
      <section className="auth-wrap robot-connect-wrap">
        <div className="auth-card robot-connect-card">

          {onBack && (
            <button className="robot-back auth-back" onClick={onBack} type="button">
              <ArrowLeft size={17} /> Back
            </button>
          )}

          <div className="auth-brand auth-brand-inside">
            <img src={logo} alt="NEXUS Logo" className="auth-logo-image" />
            <p>Bridging Safety, Sensing &amp; Security</p>
          </div>

          <div className="robot-connect-heading">
            <h1>Connect Your Robot</h1>
            <p>Register your NEXUS robot to continue</p>
          </div>

          <div className="robot-qr-panel">
            <QrCode size={43} strokeWidth={2} />
            <h2>Scan NEXUS QR Code</h2>
            <p>Scan the QR code attached to your robot</p>
            <button
              type="button"
              className="robot-scan-btn"
              onClick={() => setMessage('QR scanning will be enabled when the NEXUS QR scanner is integrated.')}
            >
              SCAN QR CODE
            </button>
          </div>

          <div className="robot-or-divider">
            <span>OR ENTER MANUALLY</span>
          </div>

          <form className="robot-connect-form" onSubmit={submit}>
            <label className="auth-field">
              <span>NEX ID</span>
              <span className="auth-input-wrap">
                <input
                  value={nexId}
                  onChange={e => setNexId(e.target.value)}
                  placeholder="Enter NEX ID"
                  required
                />
              </span>
            </label>

            {message && (
              <p className="robot-form-message" role="status">
                {message}
              </p>
            )}

            <button className="auth-submit robot-verify-btn" type="submit">
              VERIFY NEX ID
              <ArrowLeft size={17} style={{ transform: 'rotate(180deg)' }} />
            </button>
          </form>
        </div>

        <p className="auth-foot">
          NEXUS CONTROL SYSTEM <span>•</span> ROBOT REGISTRATION
        </p>
      </section>
    </main>
  )
}
