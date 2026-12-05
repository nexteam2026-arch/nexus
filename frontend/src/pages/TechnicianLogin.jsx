
import { useState } from 'react'
import {
  ShieldCheck,
  UserRound,
  LockKeyhole,
  ArrowRight,
  Eye,
  EyeOff
} from 'lucide-react'

import logo from '/imgs/logo.png'
import './Technician.css'

const API_URL =
  import.meta.env.VITE_API_URL ||
  `http://${window.location.hostname}:5000`

export default function TechnicianLogin({ onLogin }) {

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()

    if (loading) return

    setLoading(true)
    setError('')

    try {
      const response = await fetch(
        `${API_URL}/api/technician/login`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            username: username.trim(),
            password
          })
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Login failed.')
      }

      if (!data.token) {
        throw new Error('Invalid server response.')
      }

      onLogin(data)

    } catch (error) {
      setError(error.message || 'Cannot connect to server.')

    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="tech-login-screen">

      <section className="tech-login-card">

        <img
          src={logo}
          alt="NEXUS"
          className="tech-logo"
        />

        <div className="tech-security-icon">
          <ShieldCheck size={32} />
        </div>

        <h1>Technician Login</h1>

        <p className="tech-muted">
          Authorized personnel only
        </p>

        <form onSubmit={submit} className="tech-form">

          {error && (
            <div className="tech-message tech-error" role="alert">
              {error}
            </div>
          )}

          <label>
            TECHNICIAN USERNAME

            <div className="tech-input-wrap">
              <UserRound size={18} />

              <input
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter username"
                autoComplete="username"
                required
              />
            </div>
          </label>

          <label>
            PASSWORD

            <div className="tech-input-wrap">

              <LockKeyhole size={18} />

              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="tech-icon-btn"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword
                  ? <EyeOff size={18} />
                  : <Eye size={18} />}
              </button>

            </div>
          </label>

          <button
            type="submit"
            className="tech-primary"
            disabled={loading}
          >
            {loading ? 'AUTHENTICATING...' : 'ACCESS PORTAL'}
            <ArrowRight size={18} />
          </button>

        </form>

        <a href="/" className="tech-back-link">
          Return to customer portal
        </a>

      </section>

      <p className="tech-footer">
        NEXUS CONTROL SYSTEM • RESTRICTED ACCESS
      </p>

    </main>
  )
}
