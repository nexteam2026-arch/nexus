import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, QrCode, Upload, X } from 'lucide-react'
import { Html5Qrcode } from 'html5-qrcode'
import logo from '/imgs/logo.png'

function parseNexIdFromQr(rawText) {
  const cleaned = String(rawText || '').trim()
  if (!cleaned) return ''

  // Supports JSON QR like {"nexId":"NEX-001"} or {"id":"NEX-001"}
  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned)
      const extracted = parsed.nexId || parsed.nex_id || parsed.id || ''
      return String(extracted).trim().toUpperCase()
    } catch {
      return cleaned.toUpperCase()
    }
  }

  // Supports URL QR like https://.../robot/NEX-001 or ?nexId=NEX-001
  if (cleaned.includes('nexId=')) {
    const match = cleaned.match(/nexId=([A-Za-z0-9_-]+)/i)
    if (match?.[1]) return match[1].toUpperCase()
  }

  // Supports plain text QR like NEX-001
  return cleaned.toUpperCase()
}

export default function AddRobot({ onBack, onVerified }) {
  const [nexId, setNexId] = useState('NEX-001')
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [scanning, setScanning] = useState(false)
  const scannerRef = useRef(null)
  const fileInputRef = useRef(null)

  async function stopScanner() {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop()
        }
        scannerRef.current.clear()
      } catch {
        // Ignore cleanup errors if camera already closed
      } finally {
        scannerRef.current = null
      }
    }
    setScanning(false)
  }

  async function handleGalleryUpload(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // Allow re-selecting the same image later
    if (!file) return

    await stopScanner()
    setMessage('Reading QR code from image...')

    const tempId = 'nexus-file-qr-temp'
    let tempHost = document.getElementById(tempId)
    if (!tempHost) {
      tempHost = document.createElement('div')
      tempHost.id = tempId
      tempHost.style.display = 'none'
      document.body.appendChild(tempHost)
    }

    const fileScanner = new Html5Qrcode(tempId)

    try {
      const decodedText = await fileScanner.scanFile(file, false)
      const scannedId = parseNexIdFromQr(decodedText)

      if (scannedId) {
        setNexId(scannedId)
        setMessage(`Scanned NEX ID from gallery: ${scannedId}`)
      } else {
        setMessage('QR code detected, but no valid NEX ID was found.')
      }
    } catch {
      setMessage('Could not read a QR code from that image. Try a clearer or higher-contrast image.')
    } finally {
      try {
        await fileScanner.clear()
      } catch {
        // Ignore cleanup error
      }
      tempHost.remove()
    }
  }

  useEffect(() => {
    if (!scanning) return

    let cancelled = false
    const qrRegionId = 'nexus-qr-reader'
    const html5QrCode = new Html5Qrcode(qrRegionId)
    scannerRef.current = html5QrCode

    html5QrCode
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.0,
        },
        async (decodedText) => {
          if (cancelled) return
          const scannedId = parseNexIdFromQr(decodedText)
          if (scannedId) {
            setNexId(scannedId)
            setMessage(`Scanned NEX ID: ${scannedId}`)
            await stopScanner()
          }
        },
        () => {}
      )
      .catch((err) => {
        if (cancelled) return
        setScanning(false)
        setMessage(
          err?.message?.includes('Permission')
            ? 'Camera permission denied. Allow camera access in your browser settings.'
            : 'Could not open phone camera. Make sure you are on HTTPS or localhost.'
        )
      })

    return () => {
      cancelled = true
      stopScanner()
    }
  }, [scanning])

  async function submit(e) {
    e.preventDefault()
    const cleanId = nexId.trim().toUpperCase()
    if (!cleanId) {
      setMessage('Please scan or enter a NEX ID.')
      return
    }

    setSubmitting(true)
    setMessage('')

    try {
      const apiBase = import.meta.env.VITE_API_URL || ''
      const res = await fetch(`${apiBase}/api/robots/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nexId: cleanId }),
      })

      const data = await res.json()

      if (!res.ok) {
        setMessage(data.message || `Could not verify ${cleanId}.`)
        return
      }

      setNexId(data.robot.nex_id)
      setMessage(data.message)

      if (onVerified) {
        onVerified(data.robot)
      }
    } catch {
      setMessage('Cannot reach NEXUS backend server.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-screen robot-connect-screen">
      <section className="auth-wrap robot-connect-wrap">
        <div className="auth-card robot-connect-card">

          {onBack && (
            <button
              className="robot-back auth-back"
              onClick={async () => {
                await stopScanner()
                onBack()
              }}
              type="button"
            >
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
            {!scanning ? (
              <>
                <QrCode size={43} strokeWidth={2} />
                <h2>Scan NEXUS QR Code</h2>
                <p>Scan the QR code attached to your robot or upload an image</p>

                <div className="robot-qr-actions">
                  <button
                    type="button"
                    className="robot-scan-btn"
                    onClick={() => {
                      setMessage('')
                      setScanning(true)
                    }}
                  >
                    SCAN QR CODE
                  </button>

                  <button
                    type="button"
                    className="robot-scan-btn robot-upload-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} /> UPLOAD FROM GALLERY
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleGalleryUpload}
                    style={{ display: 'none' }}
                  />
                </div>
              </>
            ) : (
              <div className="qr-scanner-active">
                <div id="nexus-qr-reader" className="qr-video-box" />
                <button
                  type="button"
                  className="robot-scan-btn qr-cancel-btn"
                  onClick={stopScanner}
                >
                  <X size={15} /> CANCEL SCAN
                </button>
              </div>
            )}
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

            <button className="auth-submit robot-verify-btn" type="submit" disabled={submitting}>
              {submitting ? 'VERIFYING...' : 'VERIFY NEX ID'}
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