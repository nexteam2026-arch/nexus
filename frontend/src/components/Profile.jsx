import { useState, useEffect } from 'react'
import { X, Pencil, Eye, EyeOff } from 'lucide-react'

export function Profile({ open, user, apiUrl, onClose, onSave }) {
  const [username, setUsername] = useState('')
  const [editingUsername, setEditingUsername] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPwd, setShowCurrentPwd] = useState(false)
  const [showNewPwd, setShowNewPwd] = useState(false)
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
    setShowCurrentPwd(false)
    setShowNewPwd(false)
    setError('')
  }, [open, user])

  if (!open) return null

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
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
            <input
              type="text"
              value={nexId}
              readOnly
              tabIndex={-1}
              onFocus={(e) => e.target.blur()}
            />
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
              tabIndex={editingUsername ? 0 : -1}
              onFocus={(e) => {
                if (!editingUsername) e.target.blur()
              }}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
            />
          </div>

          <label>
            <span>Current password</span>
            <div className="password-input-wrap">
              <input
                type={showNewPassword && showCurrentPwd ? 'text' : 'password'}
                value={currentPassword}
                readOnly={!showNewPassword}
                tabIndex={showNewPassword ? 0 : -1}
                onFocus={(e) => {
                  if (!showNewPassword) e.target.blur()
                }}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={showNewPassword ? 'Enter your current password' : '••••••••'}
                autoComplete="current-password"
              />
              {showNewPassword && (
                <button
                  type="button"
                  className="password-eye-btn"
                  onClick={() => setShowCurrentPwd((prev) => !prev)}
                  aria-label={showCurrentPwd ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrentPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              )}
            </div>
            {showNewPassword && (
              <small className="field-hint">Enter your current password</small>
            )}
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
                    setShowCurrentPwd(false)
                    setShowNewPwd(false)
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
                <div className="password-input-wrap">
                  <input
                    type={showNewPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="password-eye-btn"
                    onClick={() => setShowNewPwd((prev) => !prev)}
                    aria-label={showNewPwd ? 'Hide new password' : 'Show new password'}
                  >
                    {showNewPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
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