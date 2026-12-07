
import { useState } from 'react'

import TechnicianLogin from './TechnicianLogin'
import TechnicianPortal from './TechnicianPortal'

export default function TechnicianAccess() {

  const [session, setSession] = useState(null)

  function handleLogin(data) {
    setSession({
      token: data.token,
      technician: data.technician
    })
  }

  function handleLogout() {
    setSession(null)
  }

  if (!session) {
    return (
      <TechnicianLogin
        onLogin={handleLogin}
      />
    )
  }

  return (
    <TechnicianPortal
      token={session.token}
      technician={session.technician}
      onLogout={handleLogout}
    />
  )
}
