
import { useState, useEffect } from 'react'
import { NetworkPage } from './pages/NetworkPage'
import TechnicianAccess from './pages/TechnicianAccess'
import {
  LayoutDashboard,
  TriangleAlert,
  Camera,
  UserCheck,
  Info,
  Bell,
  Wifi
} from 'lucide-react'

import { useTelemetry } from './hooks/useTelemetry'

import Dashboard from './pages/Dashboard'
import Auth from './pages/Auth'
import Welcome from './pages/Welcome'
import AddRobot from './pages/AddRobot'
import { Warnings } from './pages/warning'
import { CameraPage } from './pages/Camera'
import { Attendance } from './pages/Attendance'
import { About } from './pages/About'
import { Profile } from './components/Profile'

// ==============================
// NAVIGATION ITEMS
// ==============================

const NAV = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['warning', 'Warning', TriangleAlert],
  ['camera', 'Camera', Camera],
  ['attendance', 'Attendance', UserCheck],
  ['network', 'Network', Wifi],
  ['about', 'About us', Info],
]

export default function App() {
  if (
    window.location.pathname.replace(/\/+$/, '') === '/technician'
  ) {
    return <TechnicianAccess />
  }

  return <CustomerApp />
}

function CustomerApp() {

  // ==============================
  // PROFILE WINDOW
  // ==============================

  const [profileOpen, setProfileOpen] = useState(false)

  // ==============================
  // CURRENT PAGE
  // ==============================

  const [page, setPage] = useState('dashboard')
  const [entryPage, setEntryPage] = useState('welcome')

  // ==============================
  // VERIFIED ROBOT
  // ==============================

  const [verifiedRobot, setVerifiedRobot] = useState(null)

  // ==============================
  // AUTHENTICATION
  // ==============================

  const [authenticated, setAuthenticated] = useState(false)
  const [authChecking, setAuthChecking] = useState(true)
  const [currentUser, setCurrentUser] = useState(null)

  const API_URL =
    import.meta.env.VITE_API_URL ||
    `http://${window.location.hostname}:5000`

  // ==============================
  // VERIFY SAVED LOGIN SESSION
  // ==============================

  useEffect(() => {

    const token = localStorage.getItem('nexus-token')

    if (!token) {
      setAuthChecking(false)
      return
    }

    fetch(`${API_URL}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
    })

      .then(async (response) => {

        const data = await response.json().catch(() => ({}))

        if (!response.ok) {
          throw new Error(
            data.message || 'Session expired'
          )
        }

        if (!data.user?.mode) {
          throw new Error(
            'Account mode missing from server response'
          )
        }

        setCurrentUser(data.user)
        setAuthenticated(true)

      })

      .catch((error) => {

        console.error('[AUTH SESSION ERROR]', error)

        localStorage.removeItem('nexus-token')

        setCurrentUser(null)
        setAuthenticated(false)

      })

      .finally(() => {

        setAuthChecking(false)

      })

  }, [API_URL])

  // ==============================
  // ROBOT VERIFICATION HANDLER
  // ==============================

  function handleRobotVerified(robot) {

    if (!robot?.nex_id) {

      console.error(
        '[NEXUS] Invalid robot verification response:',
        robot
      )

      return
    }

    console.log('[NEXUS] Robot verified successfully')
    console.log('[NEXUS] NEX ID:', robot.nex_id)
    console.log('[NEXUS] Mode:', robot.mode)

    // Save verified robot details
    setVerifiedRobot(robot)

    // Redirect to login page
    setEntryPage('login')
  }

  // ==============================
  // ADMIN LOGIN FUNCTION
  // ==============================

  function handleAdminLogin(adminData, token) {

    const savedToken =
      token || localStorage.getItem('nexus_admin_token')

    if (savedToken) {
      localStorage.setItem('nexus-token', savedToken)
    }

    const adminName = adminData?.username || 'adNEX'

    setCurrentUser({
      ...(adminData || {}),
      username: adminName,
      fullName: adminName,
      name: adminName,
      role: 'admin',
      mode: adminData?.mode || 'Office',
    })

    setVerifiedRobot(null)
    setAuthenticated(true)
    setPage('dashboard')
  }

  // ==============================
  // LOGIN FUNCTION
  // ==============================

  const login = (data) => {

    if (!data?.token || !data?.user?.mode) {

      console.error(
        'Login response is missing token or account mode'
      )

      return
    }

    localStorage.setItem('nexus-token', data.token)

    setCurrentUser(data.user)
    setVerifiedRobot(null)
    setAuthenticated(true)
    setPage('dashboard')
  }

  // ==============================
  // LOGOUT FUNCTION
  // ==============================

  const logout = () => {

    localStorage.removeItem('nexus-token')
    localStorage.removeItem('nexus_admin_token')

    setCurrentUser(null)
    setVerifiedRobot(null)
    setAuthenticated(false)
    setProfileOpen(false)

    setPage('dashboard')
    setEntryPage('welcome')
  }

  // ==============================
  // ROBOT TELEMETRY
  // ==============================

  const d = useTelemetry()
  const { t } = d

  // ==============================
  // ACCOUNT MODE
  // ==============================

  const accountMode =
    String(currentUser?.mode || '').toLowerCase() === 'office'
      ? 'office'
      : 'house'

  // ==============================
  // ATTENDANCE ACCESS CONTROL
  // ==============================

  useEffect(() => {

    if (
      accountMode !== 'office' &&
      page === 'attendance'
    ) {
      setPage('dashboard')
    }

  }, [accountMode, page])

  // ==============================
  // PAGE ACCESS CONTROL
  // ==============================

  const handlePageChange = (nextPage) => {

    if (
      nextPage === 'attendance' &&
      accountMode !== 'office'
    ) {
      return
    }

    setPage(nextPage)
  }

  // ==============================
  // ALERT COUNT
  // ==============================

  const alerts = d.events.filter(
    (e) => e.level === 'critical'
  ).length

  // ==============================
  // SYSTEM STATUS
  // ==============================

  const secure = t.state !== 'alert'

  // ==============================
  // PAGE TITLE
  // ==============================

  const title =
    NAV.find((n) => n[0] === page)?.[1] ||
    'Dashboard'

  // ==============================
  // CHECKING LOGIN SESSION
  // ==============================

  if (authChecking) {

    return (
      <div className="auth-screen">
        <p>Checking NEXUS session...</p>
      </div>
    )
  }

  // ==============================
  // AUTHENTICATION PAGES
  // ==============================

  if (!authenticated) {

    // ============================
    // LOGIN PAGE
    // ============================

    if (entryPage === 'login') {

      return (
        <Auth
          onLogin={login}

          nexId={verifiedRobot?.nex_id || ''}

          mode={verifiedRobot?.mode || ''}

          onBack={() => {
            setVerifiedRobot(null)
            setEntryPage('welcome')
          }}
        />
      )
    }

    // ============================
    // ADD ROBOT PAGE
    // ============================

    if (entryPage === 'add-robot') {

      return (
        <AddRobot

          onBack={() => {
            setVerifiedRobot(null)
            setEntryPage('welcome')
          }}

          onVerified={handleRobotVerified}

        />
      )
    }

    // ============================
    // WELCOME PAGE
    // ============================

    return (
      <Welcome

        onLogin={() => {
          setVerifiedRobot(null)
          setEntryPage('login')
        }}

        onAddRobot={() => {
          setVerifiedRobot(null)
          setEntryPage('add-robot')
        }}

        onAdminLogin={handleAdminLogin}

      />
    )
  }

  

  // ==============================
  // MAIN APPLICATION
  // ==============================

  return (

    <div className="app">

      {/* ========================
          SIDEBAR
      ======================== */}

      <aside className="side">

        <div className="brand">
          NEXUS
        </div>

        {/* NAVIGATION */}

        <nav>

          {NAV

            .filter(([id]) =>
              id !== 'attendance' ||
              accountMode === 'office'
            )

            .map(([id, label, Icon]) => (

              <button

                key={id}

                className={
                  page === id ? 'on' : ''
                }

                onClick={() => handlePageChange(id)}

                aria-current={
                  page === id ? 'page' : undefined
                }

              >

                <Icon size={18} />

                {label}

                {id === 'warning' && !secure && (
                  <span className="dot-alert" />
                )}

              </button>

            ))}

        </nav>

        <small className="ver">
          v 2.2.0
        </small>

      </aside>

      {/* ========================
          MAIN CONTENT
      ======================== */}

      <main>

        {/* TOP HEADER */}

        <header className="top">

          <div>

            <h1>{title}</h1>

            <p>
              Welcome back, {
                currentUser?.fullName ||
                currentUser?.username ||
                currentUser?.name ||
                currentUser?.nexId ||
                'User'
              }
            </p>

          </div>

          <div className="who">

            {/* NOTIFICATION BUTTON */}

            <button

              className="icon-btn"

              aria-label={`${alerts} critical alerts`}

              onClick={() =>
                handlePageChange('warning')
              }

            >

              <Bell size={18} />

              {alerts > 0 && (
                <b>{alerts}</b>
              )}

            </button>

            {/* USER DETAILS + PROFILE TRIGGER */}

            <button

              type="button"

              className="profile-btn"

              onClick={() =>
                setProfileOpen(true)
              }

              title="Edit profile"

            >

              <div className="user">

                <strong>
                  {currentUser?.fullName ||
                    currentUser?.nexId ||
                    'NEXUS User'}
                </strong>

                <span>
                  {accountMode === 'office'
                    ? 'Office'
                    : 'Home'}
                </span>

              </div>

              <div className="avatar">

                {(currentUser?.fullName ||
                  currentUser?.nexId ||
                  'NX')

                  .slice(0, 2)
                  .toUpperCase()}

              </div>

            </button>

            {/* PROFILE WINDOW */}

            <Profile

              open={profileOpen}

              user={currentUser}

              apiUrl={API_URL}

              onClose={() =>
                setProfileOpen(false)
              }

              onSave={(nextUser) =>
                setCurrentUser(nextUser)
              }

            />

            {/* LOGOUT BUTTON */}

            <button

              className="logout-btn"

              onClick={logout}

            >
              Logout
            </button>

          </div>

        </header>

        {/* ========================
            DYNAMIC PAGE CONTENT
        ======================== */}

        <div className="content">

          {/* NETWORK SETTINGS */}

          {page === 'network' && (

            <NetworkPage apiUrl={API_URL} />

          )}

          {/* DASHBOARD */}

          {page === 'dashboard' && (

            <Dashboard

              t={t}

              setMode={() => {}}

              userMode={accountMode}

            />

          )}

          {/* WARNINGS */}

          {page === 'warning' && (

            <Warnings {...d} />

          )}

          {/* CAMERA */}

          {page === 'camera' && (

            <CameraPage state={t.state} />

          )}

          {/* ATTENDANCE - OFFICE MODE ONLY */}

          {page === 'attendance' &&
            accountMode === 'office' && (

              <Attendance {...d} />

            )}

          {/* ABOUT */}

          {page === 'about' && (

            <About />

          )}

        </div>

      </main>

    </div>

  )
}
