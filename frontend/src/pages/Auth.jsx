
import { useState } from 'react'

import {
  ArrowRight,
  LockKeyhole,
  Eye,
  EyeOff,
  ShieldCheck,
  Fingerprint
} from 'lucide-react'

import logo from '/imgs/logo.png'

const API_URL =
  import.meta.env.VITE_API_URL ||
  `http://${window.location.hostname}:5000`

export default function Auth({
  onLogin,
  onBack,
  nexId: verifiedNexId = '',
  mode = ''
}) {

  // ==============================
  // AUTHENTICATION STATES
  // ==============================

  const [nexId, setNexId] = useState(
    verifiedNexId.trim().toUpperCase()
  )

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // Check whether robot was already verified
  const isVerified = Boolean(verifiedNexId.trim())

  // ==============================
  // LOGIN FUNCTION
  // ==============================

  async function submit(e) {

    e.preventDefault()

    if (loading) return

    setError('')

    const cleanId = (
      isVerified ? verifiedNexId : nexId
    ).trim().toUpperCase()

    // Validate required fields

    if (!cleanId || !password) {

      setError(
        'Please enter your NEX ID and password.'
      )

      return
    }

    // Validate NEX ID format

    if (!/^NEX-\d+$/.test(cleanId)) {

      setError(
        'Invalid NEX ID format. Example: NEX-001'
      )

      return
    }

    setLoading(true)

    try {

      const response = await fetch(
        `${API_URL}/api/auth/login`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            nexId: cleanId,
            password
          })
        }
      )

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {

        throw new Error(
          data.message ||
          'Incorrect NEX ID or password.'
        )
      }

      // Validate backend response

      if (!data.token || !data.user?.mode) {

        throw new Error(
          'Invalid authentication response from NEXUS server.'
        )
      }

      console.log('[NEXUS] Login successful')
      console.log('[NEXUS] Robot:', cleanId)
      console.log('[NEXUS] Mode:', data.user.mode)

      // Redirect to dashboard

      onLogin(data)

    } catch (err) {

      console.error('[NEXUS LOGIN ERROR]', err)

      setError(
        err.message ||
        'Cannot connect to NEXUS server.'
      )

    } finally {

      setLoading(false)

    }
  }

  // ==============================
  // LOGIN USER INTERFACE
  // ==============================

  return (

    <main className="auth-screen">

      <section className="auth-wrap">

        {/* BACK BUTTON */}

        {onBack && (

          <button
            className="robot-back auth-back"
            type="button"
            onClick={onBack}
            disabled={loading}
          >

            <ArrowRight
              size={16}
              style={{
                transform: 'rotate(180deg)'
              }}
            />

            Back

          </button>

        )}

        <div className="auth-card">

          {/* NEXUS LOGO */}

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

          {/* VERIFIED ROBOT STATUS */}

          {isVerified && (

            <div className="auth-verified-robot">

              <ShieldCheck size={20} />

              <div>

                <strong>
                  Robot Verified Successfully
                </strong>

                <p>
                  {verifiedNexId}
                  {mode && ` • ${mode} Mode`}
                </p>

              </div>

            </div>

          )}

          {/* LOGIN FORM */}

          <form
            onSubmit={submit}
            className="auth-form"
          >

            {/* ERROR MESSAGE */}

            {error && (

              <p
                className="auth-error"
                role="alert"
              >
                {error}
              </p>

            )}

            {/* NEX ID */}

            <label className="auth-field">

              <span>NEX ID</span>

              <span className="auth-input-wrap">

                <Fingerprint size={17} />

                <input

                  type="text"

                  value={
                    isVerified
                      ? verifiedNexId
                      : nexId
                  }

                  onChange={(e) => {

                    if (!isVerified) {

                      setNexId(
                        e.target.value.toUpperCase()
                      )

                      setError('')
                    }

                  }}

                  placeholder="Enter your NEX ID"

                  autoComplete="username"

                  autoCapitalize="characters"

                  spellCheck={false}

                  readOnly={isVerified}

                  disabled={loading}

                  required

                  className={
                    isVerified
                      ? 'verified-nex-input'
                      : ''
                  }

                />

                {/* VERIFIED ID LOCK */}

                {isVerified && (

                  <LockKeyhole
                    size={15}
                    className="verified-lock-icon"
                  />

                )}

              </span>

            </label>

            {/* PASSWORD */}

            <label className="auth-field">

              <span>Password</span>

              <span className="auth-input-wrap">

                <LockKeyhole size={17} />

                <input

                  type={
                    showPassword
                      ? 'text'
                      : 'password'
                  }

                  value={password}

                  onChange={(e) => {

                    setPassword(e.target.value)
                    setError('')

                  }}

                  placeholder="Enter your password"

                  autoComplete="current-password"

                  autoFocus={isVerified}

                  disabled={loading}

                  required

                />

                {/* SHOW / HIDE PASSWORD */}

                <button

                  type="button"

                  className="auth-eye"

                  onClick={() =>
                    setShowPassword(v => !v)
                  }

                  aria-label={
                    showPassword
                      ? 'Hide password'
                      : 'Show password'
                  }

                >

                  {showPassword
                    ? <EyeOff size={17} />
                    : <Eye size={17} />
                  }

                </button>

              </span>

            </label>

            {/* LOGIN BUTTON */}

            <button

              className="auth-submit"

              type="submit"

              disabled={loading}

            >

              {loading
                ? 'VERIFYING...'
                : 'LOGIN'
              }

              {!loading && (
                <ArrowRight size={17} />
              )}

            </button>

          </form>

        </div>

        {/* FOOTER */}

        <p className="auth-foot">

          NEXUS CONTROL SYSTEM

          <span>•</span>

          DASHBOARD ACCESS

        </p>

      </section>

    </main>

  )
}
