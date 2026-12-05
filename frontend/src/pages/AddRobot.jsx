
import { useState, useRef } from 'react'
import { ArrowLeft, QrCode, Upload, Camera } from 'lucide-react'
import jsQR from 'jsqr'
import logo from '/imgs/logo.png'

// ==========================================
// EXTRACT AND VALIDATE NEX ID
// ==========================================

function parseNexIdFromQr(rawText) {
  const cleaned = String(rawText || '').trim()

  if (!cleaned) return ''

  const validateId = (value) => {
    const id = String(value || '').trim().toUpperCase()
    return /^NEX-\d+$/.test(id) ? id : ''
  }

  // JSON QR code
  // Example: {"nexId":"NEX-001"}

  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned)

      return validateId(
        parsed.nexId ||
        parsed.nex_id ||
        parsed.id
      )
    } catch {
      return ''
    }
  }

  // URL QR code
  // Example: https://example.com/robot/NEX-001
  // Example: https://example.com?nexId=NEX-001

  try {
    const url = new URL(cleaned)

    const queryId =
      url.searchParams.get('nexId') ||
      url.searchParams.get('nex_id') ||
      url.searchParams.get('id')

    if (queryId) {
      return validateId(queryId)
    }

    const pathId = url.pathname
      .split('/')
      .filter(Boolean)
      .pop()

    return validateId(pathId)

  } catch {
    // Not a URL, continue with plain text
  }

  // Plain text QR code
  // Example: NEX-001

  return validateId(cleaned)
}

// ==========================================
// ADD ROBOT COMPONENT
// ==========================================

export default function AddRobot({
  onBack,
  onVerified
}) {

  const [nexId, setNexId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [readingQr, setReadingQr] = useState(false)
  const [message, setMessage] = useState('')

  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const qrReadingRef = useRef(false)

  // ========================================
  // DEVICE DETECTION
  // ========================================

  const isMobile =
    /Android|iPhone|iPad|iPod|Windows Phone/i.test(
      navigator.userAgent
    ) ||
    (
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1
    )

  // ========================================
  // READ QR CODE FROM CAPTURED/UPLOADED IMAGE
  // ========================================

  async function handleQrImage(e) {
  const file = e.target.files?.[0]
  e.target.value = ''

  if (!file || qrReadingRef.current) return

  qrReadingRef.current = true
  setReadingQr(true)
  setMessage('Reading NEXUS QR code...')

  const imageUrl = URL.createObjectURL(file)

  try {
    const img = new Image()

    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = reject
      img.src = imageUrl
    })

    console.log('Original image:', img.width, img.height)

    const canvas = document.createElement('canvas')

    const ctx = canvas.getContext('2d', {
      willReadFrequently: true
    })

    if (!ctx) {
      throw new Error('Canvas unavailable')
    }

    let decodedText = ''

    // Try multiple image resolutions
    const resolutions = [1600, 1200, 800, 2000, 3000]

    for (const resolution of resolutions) {

      const scale = Math.min(
        1,
        resolution / Math.max(img.width, img.height)
      )

      canvas.width = Math.max(
        1,
        Math.round(img.width * scale)
      )

      canvas.height = Math.max(
        1,
        Math.round(img.height * scale)
      )

      ctx.fillStyle = '#FFFFFF'

      ctx.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
      )

      ctx.drawImage(
        img,
        0,
        0,
        canvas.width,
        canvas.height
      )

      const imageData = ctx.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      )

      const code = jsQR(
        imageData.data,
        imageData.width,
        imageData.height,
        {
          inversionAttempts: 'attemptBoth'
        }
      )

      console.log(
        'Trying resolution:',
        canvas.width,
        canvas.height
      )

      if (code?.data) {
        decodedText = code.data
        break
      }
    }

    if (!decodedText) {
      setMessage(
        'QR code not detected. Move closer and capture a clear image.'
      )
      return
    }

    console.log('Decoded QR:', decodedText)

    const scannedId = parseNexIdFromQr(decodedText)

    if (!scannedId) {
      setMessage('Invalid NEXUS QR code.')
      return
    }

    setNexId(scannedId)

    setMessage(
      `QR successfully scanned: ${scannedId}`
    )

  } catch (error) {

    console.error('QR Error:', error)

    setMessage(
      'Unable to process image. Please try a JPG or PNG image.'
    )

  } finally {

    URL.revokeObjectURL(imageUrl)

    qrReadingRef.current = false
    setReadingQr(false)
  }
}

  // ========================================
  // OPEN MOBILE CAMERA
  // ========================================

  function openMobileCamera() {

    if (!isMobile || readingQr || submitting) return

    setMessage('')

    cameraInputRef.current?.click()
  }

  // ========================================
  // OPEN GALLERY / FILE EXPLORER
  // ========================================

  function openGallery() {

    if (readingQr || submitting) return

    setMessage('')

    fileInputRef.current?.click()
  }

  // ========================================
  // VERIFY ROBOT WITH BACKEND
  // ========================================

  async function submit(e) {

    e.preventDefault()

    if (submitting || readingQr) return

    const cleanId = nexId.trim().toUpperCase()

    if (!cleanId) {
      setMessage('Please scan or enter a NEX ID.')
      return
    }

    if (!/^NEX-\d+$/.test(cleanId)) {
      setMessage(
        'Invalid NEX ID format. Example: NEX-001'
      )
      return
    }

    setSubmitting(true)
    setMessage('')

    try {

      const apiBase =
        import.meta.env.VITE_API_URL || ''

      const res = await fetch(
        `${apiBase}/api/robots/verify`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            nexId: cleanId
          })
        }
      )

      const data = await res.json()

      if (!res.ok) {

        setMessage(
          data.message ||
          `Could not verify ${cleanId}.`
        )

        return
      }

      if (!data.robot || !data.robot.nex_id) {
        setMessage('Invalid response from NEXUS server.')
        return
      }

      setNexId(data.robot.nex_id)

      setMessage(
        data.message ||
        'Robot verified successfully.'
      )

      if (onVerified) {
        onVerified(data.robot)
      }

    } catch (error) {

      console.error('Verification error:', error)

      setMessage(
        'Cannot reach NEXUS backend server.'
      )

    } finally {

      setSubmitting(false)

    }
  }

  // ========================================
  // USER INTERFACE
  // ========================================

  return (

    <main className="auth-screen robot-connect-screen">

      <section className="auth-wrap robot-connect-wrap">

        <div className="auth-card robot-connect-card">

          {/* BACK BUTTON */}

          {onBack && (

            <button
              className="robot-back auth-back"
              onClick={onBack}
              type="button"
              disabled={readingQr || submitting}
            >
              <ArrowLeft size={17} />
              Back
            </button>

          )}

          {/* NEXUS BRANDING */}

          <div className="auth-brand auth-brand-inside">

            <img
              src={logo}
              alt="NEXUS Logo"
              className="auth-logo-image"
            />

            <p>
              Bridging Safety, Sensing &amp; Security
            </p>

          </div>

          {/* PAGE HEADING */}

          <div className="robot-connect-heading">

            <h1>Connect Your Robot</h1>

            <p>
              Register your NEXUS robot to continue
            </p>

          </div>

          {/* QR CODE PANEL */}

          <div className="robot-qr-panel">

            <QrCode
              size={43}
              strokeWidth={2}
            />

            <h2>
              {isMobile
                ? 'Scan NEXUS QR Code'
                : 'Upload NEXUS QR Code'}
            </h2>

            <p>
              {isMobile
                ? 'Capture the QR code attached to your robot or upload an image'
                : 'Upload an image containing your robot QR code'}
            </p>

            <div className="robot-qr-actions">

              {/* MOBILE CAMERA BUTTON */}

              {isMobile && (

                <button
                  type="button"
                  className="robot-scan-btn"
                  onClick={openMobileCamera}
                  disabled={readingQr || submitting}
                >

                  <Camera size={17} />

                  {readingQr
                    ? 'READING QR CODE...'
                    : 'SCAN QR CODE'}

                </button>

              )}

              {/* UPLOAD BUTTON */}

              <button
                type="button"
                className="robot-scan-btn robot-upload-btn"
                onClick={openGallery}
                disabled={readingQr || submitting}
              >

                <Upload size={15} />

                {readingQr
                  ? 'PROCESSING IMAGE...'
                  : isMobile
                    ? 'UPLOAD FROM GALLERY'
                    : 'UPLOAD QR IMAGE'}

              </button>

              {/* NATIVE MOBILE CAMERA INPUT */}

              {isMobile && (

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleQrImage}
                  style={{ display: 'none' }}
                />

              )}

              {/* GALLERY / PC FILE INPUT */}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrImage}
                style={{ display: 'none' }}
              />

            </div>

          </div>

          {/* MANUAL ENTRY DIVIDER */}

          <div className="robot-or-divider">

            <span>OR ENTER MANUALLY</span>

          </div>

          {/* ROBOT VERIFICATION FORM */}

          <form
            className="robot-connect-form"
            onSubmit={submit}
          >

            <label className="auth-field">

              <span>NEX ID</span>

              <span className="auth-input-wrap">

                <input
                  type="text"
                  value={nexId}
                  onChange={(e) => {
                    setNexId(e.target.value.toUpperCase())
                    setMessage('')
                  }}
                  placeholder="Enter NEX ID"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  disabled={readingQr || submitting}
                  required
                />

              </span>

            </label>

            {/* STATUS MESSAGE */}

            {message && (

              <p
                className="robot-form-message"
                role="status"
                aria-live="polite"
              >
                {message}
              </p>

            )}

            {/* VERIFY BUTTON */}

            <button
              className="auth-submit robot-verify-btn"
              type="submit"
              disabled={
                submitting ||
                readingQr ||
                !nexId.trim()
              }
            >

              {submitting
                ? 'VERIFYING...'
                : readingQr
                  ? 'READING QR CODE...'
                  : 'VERIFY NEX ID'}

              <ArrowLeft
                size={17}
                style={{
                  transform: 'rotate(180deg)'
                }}
              />

            </button>

          </form>

        </div>

        {/* FOOTER */}

        <p className="auth-foot">

          NEXUS CONTROL SYSTEM
          <span> • </span>
          ROBOT REGISTRATION

        </p>

      </section>

    </main>
  )
}
