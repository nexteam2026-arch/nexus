import { useState, useEffect } from 'react'
import { X, Pencil } from 'lucide-react'

export function Profile({ open, user, apiUrl, onClose, onSave }) {
  const [username, setUsername] = useState('')
  const [editingUsername, setEditingUsername] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const initialName = user?.fullName || user?.name || user?.username || ''
  const nexId = user?.nexId || 'NEX001'
  const initials = (username || nexId || 'NX').slice(0, 2).toUpperCase()

  useEffect(() => {
    if (!open || !user) return
    setUsername(user.fullName || user.name || user.username || '')
    setEditingUsername(false)
    setCurrentPassword('')
    setShowNewPassword(false)
    setNewPassword('')
    setConfirmPassword('')
    setError('')
  }, [open, user])

  if (!open) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const trimmedName = username.trim()
    if (!trimmedName) {
      setError('Username cannot be empty.')
      return
    }

    if (showNewPassword) {
      if (!currentPassword) {
        setError('Enter your current password to change it.')
        return
      }
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters.')
        return
      }
      if (newPassword !== confirmPassword) {
        setError('New password and confirmation do not match.')
        return
      }
    }

    setSaving(true)

    const payload = {
      fullName: trimmedName,
      name: trimmedName,
      username: trimmedName,
      ...(showNewPassword && newPassword
        ? { currentPassword, newPassword }
        : {}),
    }

    try {
      const token = localStorage.getItem('nexus-token')
      const res = await fetch(`${apiUrl}/api/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        throw new Error(data.message || `Failed to update profile (HTTP ${res.status})`)
      }

      onSave({
        ...user,
        fullName: trimmedName,
        name: trimmedName,
        username: trimmedName,
        ...(data.user || {}),
      })
      onClose()
    } catch (err) {
      setError(err.message || 'Could not update profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label="Profile">
        <div className="modal-head">
          <h2>Profile</h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close profile"
          >
            <X size={18} />
          </button>
        </div>

        <div className="profile-avatar-wrap">
          <div className="profile-avatar-lg">{initials}</div>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <label>
            <span>NEXUS ID</span>
            <input type="text" value={nexId} readOnly />
          </label>

          <div>
            <div className="field-label-row">
              <span>Username</span>
              <button
                type="button"
                className="link-action-btn"
                onClick={() => {
                  setEditingUsername((prev) => {
                    if (prev) setUsername(initialName)
                    return !prev
                  })
                }}
              >
                <Pencil size={13} />
                {editingUsername ? 'Cancel edit' : 'Change username'}
              </button>
            </div>
            <input
              type="text"
              value={username}
              readOnly={!editingUsername}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
            />
          </div>

          <label>
            <span>Current password</span>
            <input
              type="password"
              value={currentPassword}
              readOnly={!showNewPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </label>

          <div className="password-toggle-row">
            <button
              type="button"
              className="new-password-btn"
              onClick={() => {
                setShowNewPassword((prev) => {
                  const next = !prev
                  if (!next) {
                    setCurrentPassword('')
                    setNewPassword('')
                    setConfirmPassword('')
                    setError('')
                  }
                  return next
                })
              }}
            >
              {showNewPassword ? 'Cancel new password' : 'New password'}
            </button>
          </div>

          {showNewPassword && (
            <>
              <label>
                <span>New password</span>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  autoComplete="new-password"
                />
              </label>

              <label>
                <span>Confirm new password</span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
              </label>
            </>
          )}

          {error && <p className="modal-error">{error}</p>}

          <div className="modal-actions">
            <button type="button" className="modal-cancel-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="modal-save-btn" disabled={saving}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}