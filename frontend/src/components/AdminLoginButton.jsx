import { useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'

export function AdminLoginButton({ onAdminLogin }) {
  const [open, setOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleAdminSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const apiBase = import.meta.env.VITE_API_URL || ''
      const res = await fetch(`${apiBase}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      })

      const data = await res.json()
      if (!res.ok) {
        setError(data.message || 'Admin login failed.')
        return
      }

      if (data.token) {
        localStorage.setItem('nexus_admin_token', data.token)
      }

      setOpen(false)
      setPassword('')
      if (onAdminLogin) {
        onAdminLogin(data.admin)
      }
    } catch {
      setError('Cannot reach NEXUS backend server.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="admin-entry-btn"
        onClick={() => {
          setError('')
          setOpen(true)
        }}
      >
        <ShieldCheck size={16} /> Admin
      </button>

      {open && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Admin Login"
        >
          <div className="admin-modal-card">
            <div className="admin-modal-header">
              <h2>Admin Login</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="admin-login-form">
              <label>
                <span>Admin Username</span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter admin username"
                  required
                />
              </label>

              <label>
                <span>Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                />
              </label>

              {error && <p className="admin-error-msg">{error}</p>}

              <button type="submit" disabled={loading}>
                {loading ? 'SIGNING IN...' : 'LOGIN AS ADMIN'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}