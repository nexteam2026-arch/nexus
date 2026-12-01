import { useState, useEffect, useCallback } from 'react'

import {
  UserCheck,
  Nfc,
  Download,
  UserPlus,
  Users,
  CheckCircle2,
  XCircle,
  Loader2,
  Trash2,
  AlertTriangle,
  ShieldAlert
} from 'lucide-react'

import { Panel, Badge, time } from '../components/ui'

const API_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`

// ==============================
// API REQUEST
// ==============================

async function apiRequest(path, options = {}) {
  const token = localStorage.getItem('nexus-token')

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers
    }
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.message || 'Request failed')
  }

  return data
}

// ==============================
// EXPORT TIMESTAMP
// ==============================

function formatExportTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')

  const year = date.getFullYear()
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())
  const hours = pad(date.getHours())
  const minutes = pad(date.getMinutes())
  const seconds = pad(date.getSeconds())

  return {
    readable: `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`,
    fileSafe: `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`
  }
}

function escapeCsvCell(value) {
  let str = String(value ?? '')

  if (/^[=+\-@\t\r\n]/.test(str)) {
    str = "'" + str
  }

  return `"${str.replace(/"/g, '""')}"`
}

// ==============================
// ATTENDANCE PAGE
// ==============================

export function Attendance({ attendance = [] }) {

  const [employees, setEmployees] = useState([])
  const [liveAttendance, setLiveAttendance] = useState(null)

  const [employeeId, setEmployeeId] = useState('')
  const [employeeName, setEmployeeName] = useState('')

  const [cardUid, setCardUid] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [scanStatus, setScanStatus] = useState('idle')
  const [expiresAt, setExpiresAt] = useState(0)
  const [remaining, setRemaining] = useState(30)

  // ==============================
  // REMOVE EMPLOYEE STATES
  // ==============================

  const [selectedEmployee, setSelectedEmployee] = useState(null)
  const [removeStep, setRemoveStep] = useState(0)
  const [removeConfirmed, setRemoveConfirmed] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState('')

  const scanning =
    scanStatus === 'waiting' ||
    scanStatus === 'processing'

  // ==============================
  // FETCH EMPLOYEES
  // ==============================

  const fetchEmployees = useCallback(async () => {

    try {

      const data = await apiRequest('/api/employees')

      setEmployees(data)

    } catch (err) {

      setError(err.message)

    }

  }, [])

  // ==============================
  // GENERATE NEXT EMPLOYEE ID
  // ==============================

  const fetchNextEmployeeId = useCallback(async () => {

    try {

      const data = await apiRequest(
        '/api/employees/next-id'
      )

      setEmployeeId(data.employee_id)

    } catch (err) {

      setEmployeeId('')
      setError(err.message)

    }

  }, [])

  useEffect(() => {

    fetchEmployees()
    fetchNextEmployeeId()

  }, [fetchEmployees, fetchNextEmployeeId])

  // ==============================
  // FETCH LIVE ATTENDANCE
  // ==============================

  const fetchAttendance = useCallback(async () => {

    try {

      const data = await apiRequest('/api/attendance')

      const formatted = data.map((record) => ({
        id: record.id,
        employee_ref: record.employee_ref,
        employee_id: record.employee_id,
        uid: record.uid,
        name: record.name,
        type: record.event_type,
        time: new Date(record.recorded_at)
      }))

      setLiveAttendance(formatted)

    } catch (err) {

      console.error(
        'Attendance fetch failed:',
        err.message
      )

    }

  }, [])

  useEffect(() => {

    fetchAttendance()

    const interval = setInterval(
      fetchAttendance,
      1500
    )

    return () => clearInterval(interval)

  }, [fetchAttendance])

  const records = liveAttendance ?? attendance

  // Count employees whose account is currently active
  const activeEmployees = employees.filter(
    (employee) => Number(employee.is_active) === 1
  ).length

  // ==============================
  // START RFID REGISTRATION
  // ==============================

  const handleRegister = async (e) => {

    e.preventDefault()

    if (loading || scanning || selectedEmployee) return

    setMessage('')
    setError('')
    setCardUid('')

    if (
      !/^EMP-\d{5}$/.test(employeeId.trim()) ||
      !employeeName.trim()
    ) {

      setError(
        'Enter a valid employee ID and name.'
      )

      return
    }

    setLoading(true)

    try {

      const data = await apiRequest(
        '/api/rfid/register/start',
        {
          method: 'POST',

          body: JSON.stringify({
            employee_id: employeeId.trim(),
            name: employeeName.trim()
          })
        }
      )

      setScanStatus('waiting')
      setExpiresAt(data.session.expiresAt)
      setRemaining(30)

    } catch (err) {

      setScanStatus('failed')
      setError(err.message)

      await fetchNextEmployeeId()

    } finally {

      setLoading(false)

    }

  }

  // ==============================
  // REGISTRATION COUNTDOWN
  // ==============================

  useEffect(() => {

    if (!scanning) return

    const updateCountdown = () => {

      const seconds = Math.max(
        0,
        Math.ceil(
          (expiresAt - Date.now()) / 1000
        )
      )

      setRemaining(seconds)

    }

    updateCountdown()

    const interval = setInterval(
      updateCountdown,
      250
    )

    return () => clearInterval(interval)

  }, [scanning, expiresAt])

  // ==============================
  // CHECK REGISTRATION STATUS
  // ==============================

  useEffect(() => {

    if (!scanning) return

    let active = true
    let busy = false

    const checkStatus = async () => {

      if (busy) return

      busy = true

      try {

        const data = await apiRequest(
          '/api/rfid/register/status'
        )

        if (!active) return

        if (data.status === 'waiting') {

          setScanStatus('waiting')

        } else if (
          data.status === 'processing'
        ) {

          setScanStatus('processing')

        } else if (
          data.status === 'success'
        ) {

          setScanStatus('success')
          setCardUid(data.uid)

          setMessage(
            `RFID card successfully assigned to ${data.name}`
          )

          setError('')
          setEmployeeName('')

          await fetchEmployees()
          await fetchNextEmployeeId()
          await fetchAttendance()

        } else if (
          data.status === 'expired'
        ) {

          setScanStatus('expired')

          setError(
            'Registration timed out. Please try again.'
          )

        } else if (
          data.status === 'failed'
        ) {

          setScanStatus('failed')

          setError(
            data.message || 'Registration failed.'
          )

          await fetchNextEmployeeId()

        } else if (
          data.status === 'cancelled'
        ) {

          setScanStatus('idle')
          setMessage('Registration cancelled.')
          setError('')

        } else if (
          data.status === 'idle'
        ) {

          setScanStatus('idle')

          setError(
            'Registration session ended. Please try again.'
          )

        }

      } catch (err) {

        if (active) {

          setError(
            'Unable to check registration: ' +
            err.message
          )

        }

      } finally {

        busy = false

      }

    }

    checkStatus()

    const interval = setInterval(
      checkStatus,
      700
    )

    return () => {

      active = false
      clearInterval(interval)

    }

  }, [
    scanning,
    fetchEmployees,
    fetchNextEmployeeId,
    fetchAttendance
  ])

  // ==============================
  // CANCEL REGISTRATION
  // ==============================

  const handleCancel = async () => {

    setLoading(true)

    try {

      const data = await apiRequest(
        '/api/rfid/register/cancel',
        {
          method: 'POST'
        }
      )

      if (
        data.status === 'cancelled' ||
        data.status === 'idle' ||
        data.status === 'expired'
      ) {

        setScanStatus('idle')
        setCardUid('')
        setMessage('Registration cancelled.')
        setError('')

      }

    } catch (err) {

      setError(err.message)

    } finally {

      setLoading(false)

    }

  }

  // ==============================
  // OPEN REMOVE CONFIRMATION
  // ==============================

  const openRemoveDialog = (employee) => {

    if (scanning || loading || removing) return

    setSelectedEmployee(employee)
    setRemoveStep(1)
    setRemoveConfirmed(false)
    setRemoveError('')
    setMessage('')
    setError('')

  }

  // ==============================
  // CLOSE REMOVE CONFIRMATION
  // ==============================

  const closeRemoveDialog = () => {

    if (removing) return

    setSelectedEmployee(null)
    setRemoveStep(0)
    setRemoveConfirmed(false)
    setRemoveError('')

  }

  // ==============================
  // REMOVE RFID ASSIGNMENT
  // ==============================

  const handleRemoveEmployee = async () => {

    if (
      !selectedEmployee ||
      removeStep !== 2 ||
      !removeConfirmed ||
      removing
    ) {
      return
    }

    setRemoving(true)
    setRemoveError('')

    try {

      const data = await apiRequest(
        `/api/employees/${selectedEmployee.id}`,
        {
          method: 'DELETE',

          body: JSON.stringify({
            confirmed: true,
            uid: selectedEmployee.uid
          })
        }
      )

      setMessage(
        `${selectedEmployee.name}: ${data.message}`
      )

      setSelectedEmployee(null)
      setRemoveStep(0)
      setRemoveConfirmed(false)

      setScanStatus('idle')
      setCardUid('')

      await fetchEmployees()
      await fetchNextEmployeeId()
      await fetchAttendance()

    } catch (err) {

      setRemoveError(err.message)

    } finally {

      setRemoving(false)

    }

  }

  // ==============================
  // CURRENTLY INSIDE
  // ==============================

  const inside = new Set()

  ;[...records].reverse().forEach((r) => {

    const key = r.employee_ref ?? r.uid

    if (r.type === 'Entry') {

      inside.add(key)

    } else if (r.type === 'Exit') {

      inside.delete(key)

    }

  })

  // ==============================
  // DOWNLOAD ATTENDANCE LOG
  // ==============================

  const handleDownloadLog = () => {

    const exportedAt =
      formatExportTimestamp(new Date())

    const lines = [

      `Downloaded At,${escapeCsvCell(exportedAt.readable)}`,

      '',

      ['Employee ID', 'Name', 'Card', 'Type', 'Time']
        .map(escapeCsvCell)
        .join(','),

      ...records.map((r) => {

        const recordDate = r.time
          ? new Date(r.time)
          : null

        const formattedTime =
          recordDate &&
          !Number.isNaN(recordDate.getTime())
            ? `${recordDate.toLocaleDateString('en-IN')} ${time(recordDate)}`
            : ''

        return [
          r.employee_id,
          r.name,
          r.uid,
          r.type,
          formattedTime
        ]
          .map(escapeCsvCell)
          .join(',')

      })

    ]

    const blob = new Blob(
      [lines.join('\n')],
      {
        type: 'text/csv;charset=utf-8;'
      }
    )

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url

    link.download =
      `nexus-attendance-log_${exportedAt.fileSafe}.csv`

    document.body.appendChild(link)

    link.click()

    document.body.removeChild(link)

    URL.revokeObjectURL(url)

  }

  // ==============================
  // USER INTERFACE
  // ==============================

  return (

    <>

      <style>{`
        /* Registered Employees: active count badge */
        .attendance-active-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 32px;
          padding: 6px 12px;
          border: 1px solid rgba(52, 211, 153, 0.28);
          border-radius: 999px;
          background: rgba(52, 211, 153, 0.10);
          color: #34d399;
          font-size: 12px;
          font-weight: 650;
          line-height: 1;
          letter-spacing: 0.01em;
          white-space: nowrap;
          flex-shrink: 0;
        }

        .attendance-active-dot {
          display: inline-block;
          width: 8px;
          height: 8px;
          flex: 0 0 8px;
          border-radius: 50%;
          background: #34d399;
          box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.13);
        }

        @media (max-width: 520px) {
          .attendance-active-count {
            gap: 6px;
            min-height: 28px;
            padding: 5px 9px;
            font-size: 11px;
          }
        }
      `}</style>

      <div className="grid-2">


        {/* EMPLOYEE REGISTRATION */}

        <Panel
          title="Register employee"
          icon={UserPlus}
        >

          <p className="muted">

            Assign a physical RFID card to an employee.

          </p>

          <form
            className="rfid-form"
            onSubmit={handleRegister}
          >

            {/* EMPLOYEE ID */}

            <div className="rfid-field">

              <label htmlFor="employee-id">

                Employee ID

              </label>

              <input
                id="employee-id"
                type="text"
                value={employeeId}
                placeholder="EMP-00001"
                readOnly
                required
              />

              <small className="muted">

                Automatically generated employee ID

              </small>

            </div>

            {/* EMPLOYEE NAME */}

            <div className="rfid-field">

              <label htmlFor="employee-name">

                Employee name

              </label>

              <input
                id="employee-name"
                type="text"
                value={employeeName}
                onChange={(e) =>
                  setEmployeeName(e.target.value)
                }
                placeholder="Enter employee name"
                maxLength={120}
                disabled={scanning || loading}
                required
              />

            </div>

            {/* RFID SCANNING AREA */}

            <div
              className={`rfid-scan-box ${scanStatus}`}
              aria-live="polite"
            >

              {scanStatus === 'idle' && (

                <>

                  <Nfc size={42} />

                  <strong>Ready to scan</strong>

                  <span className="muted">

                    Click Scan & Assign to register a card.

                  </span>

                </>

              )}

              {scanStatus === 'waiting' && (

                <>

                  <Nfc
                    size={42}
                    className="rfid-pulse"
                  />

                  <strong>

                    Waiting for RFID card...

                  </strong>

                  <span className="muted">

                    Tap the card on the NEXUS reader.

                  </span>

                  <span className="rfid-countdown">

                    {remaining}s remaining

                  </span>

                  <div className="rfid-progress">

                    <div
                      className="rfid-progress-fill"
                      style={{
                        width: `${Math.min(
                          100,
                          remaining / 30 * 100
                        )}%`
                      }}
                    />

                  </div>

                </>

              )}

              {scanStatus === 'processing' && (

                <>

                  <Loader2
                    size={42}
                    className="rfid-spinner"
                  />

                  <strong>

                    Registering card...

                  </strong>

                </>

              )}

              {scanStatus === 'success' && (

                <>

                  <CheckCircle2 size={42} />

                  <strong>

                    Card registered successfully

                  </strong>

                  <span className="mono">

                    UID: {cardUid}

                  </span>

                </>

              )}

              {(
                scanStatus === 'failed' ||
                scanStatus === 'expired'
              ) && (

                <>

                  <XCircle size={42} />

                  <strong>

                    {scanStatus === 'expired'
                      ? 'Scanning timed out'
                      : 'Registration failed'}

                  </strong>

                  <span className="muted">

                    Please try again.

                  </span>

                </>

              )}

            </div>

            {/* STATUS MESSAGES */}

            {message && (

              <p
                className="rfid-success"
                role="status"
              >

                {message}

              </p>

            )}

            {error && (

              <p
                className="rfid-error"
                role="alert"
              >

                {error}

              </p>

            )}

            {/* SCAN BUTTON */}

            {scanning ? (

              <button
                type="button"
                className="btn"
                onClick={handleCancel}
                disabled={
                  loading ||
                  scanStatus === 'processing'
                }
              >

                <XCircle size={16} />

                Cancel registration

              </button>

            ) : (

              <button
                type="submit"
                className="btn"
                disabled={
                  loading ||
                  !employeeId ||
                  !!selectedEmployee
                }
              >

                {loading ? (

                  <Loader2
                    size={16}
                    className="rfid-spinner"
                  />

                ) : (

                  <Nfc size={16} />

                )}

                {loading
                  ? 'Starting scanner...'
                  : 'Scan & Assign RFID Card'}

              </button>

            )}

          </form>

        </Panel>

        {/* REGISTERED EMPLOYEES */}

        <Panel
          title="Registered employees"
          icon={Users}
          action={
            <div className="attendance-active-count">
              <span className="attendance-active-dot" />
              {activeEmployees} Active Employees
            </div>
          }
        >

          <p className="muted">

            {employees.length} registered employees

          </p>

          {employees.length === 0 ? (

            <p className="empty">

              No employees registered yet.

            </p>

          ) : (

            <div className="rfid-table-wrap">

              <table className="table">

                <thead>

                  <tr>

                    <th>ID</th>
                    <th>Name</th>
                    <th>Card UID</th>
                    <th>Status</th>
                    <th>Action</th>

                  </tr>

                </thead>

                <tbody>

                  {employees.map((employee) => (

                    <tr key={employee.id}>

                      <td className="mono">

                        {employee.employee_id}

                      </td>

                      <td>

                        {employee.name}

                      </td>

                      <td className="mono">

                        {employee.uid}

                      </td>

                      <td>

                        <Badge
                          tone={
                            Number(employee.is_active) === 1
                              ? 'ok'
                              : 'neutral'
                          }
                        >

                          {Number(employee.is_active) === 1
                            ? 'Active'
                            : 'Inactive'}

                        </Badge>

                      </td>

                      <td>

                        <button
                          type="button"
                          className="rfid-remove-btn"
                          onClick={() =>
                            openRemoveDialog(employee)
                          }
                          disabled={
                            scanning ||
                            loading ||
                            removing
                          }
                          title="Unassign RFID card"
                        >

                          <Trash2 size={14} />

                          Remove

                        </button>

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          )}

        </Panel>

        {/* ATTENDANCE LOG */}

        <Panel
          title="Attendance log"
          icon={UserCheck}

          action={
            <button
              type="button"
              className="btn btn-download"
              onClick={handleDownloadLog}
              disabled={records.length === 0}
            >
              <Download size={14} />
              Download log
            </button>
          }
        >

          {records.length === 0 ? (

            <p className="empty">

              No taps recorded yet.

              Logs will appear here as RFID scans
              arrive from the robot.

            </p>

          ) : (

            <div className="rfid-table-wrap">

              <table className="table">

                <thead>

                  <tr>

                    <th>Employee ID</th>
                    <th>Name</th>
                    <th>Card</th>
                    <th>Type</th>
                    <th>Time</th>

                  </tr>

                </thead>

                <tbody>
                 {records.map((r) => (
                        <tr key={r.id}>
                          <td className="mono">{r.employee_id || '—'}</td>
                          <td>{r.name}</td>
                          <td className="mono">{r.uid}</td>
                          <td>
                            <Badge tone={r.type === 'Entry' ? 'ok' : 'neutral'}>
                              {r.type}
                            </Badge>
                          </td>
                          <td>{time(r.time)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

        </Panel>

      </div>

      {/* ==============================
          REMOVE CONFIRMATION MODAL
      ============================== */}

      {selectedEmployee && removeStep > 0 && (

        <div className="rfid-modal-overlay">

          <div
            className="rfid-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rfid-remove-title"
          >

            {/* FIRST CONFIRMATION */}

            {removeStep === 1 && (

              <>

                <div className="rfid-modal-icon warning">

                  <AlertTriangle size={32} />

                </div>

                <span className="rfid-modal-step">

                  STEP 1 OF 2

                </span>

                <h2 id="rfid-remove-title">

                  Remove employee?

                </h2>

                <p className="muted">

                  Are you sure you want to unassign
                  this employee's RFID card?

                </p>

                <div className="rfid-modal-details">

                  <div>

                    <span>Employee ID</span>

                    <strong className="mono">

                      {selectedEmployee.employee_id}

                    </strong>

                  </div>

                  <div>

                    <span>Employee name</span>

                    <strong>

                      {selectedEmployee.name}

                    </strong>

                  </div>

                  <div>

                    <span>RFID Card UID</span>

                    <strong className="mono">

                      {selectedEmployee.uid}

                    </strong>

                  </div>

                </div>

                <p className="rfid-modal-note">

                  Previous attendance records
                  will not be deleted.

                </p>

                <div className="rfid-modal-actions">

                  <button
                    type="button"
                    className="btn"
                    onClick={closeRemoveDialog}
                  >

                    Cancel

                  </button>

                  <button
                    type="button"
                    className="rfid-danger-btn"
                    onClick={() => {

                      setRemoveStep(2)
                      setRemoveConfirmed(false)

                    }}
                  >

                    Continue

                  </button>

                </div>

              </>

            )}

            {/* SECOND CONFIRMATION */}

            {removeStep === 2 && (

              <>

                <div className="rfid-modal-icon danger">

                  <ShieldAlert size={32} />

                </div>

                <span className="rfid-modal-step">

                  STEP 2 OF 2

                </span>

                <h2 id="rfid-remove-title">

                  Confirm RFID removal

                </h2>

                <p className="muted">

                  You are about to unassign the RFID
                  card belonging to:

                </p>

                <div className="rfid-modal-details">

                  <div>

                    <span>Employee</span>

                    <strong>

                      {selectedEmployee.name}

                    </strong>

                  </div>

                  <div>

                    <span>Employee ID</span>

                    <strong className="mono">

                      {selectedEmployee.employee_id}

                    </strong>

                  </div>

                  <div>

                    <span>Card UID</span>

                    <strong className="mono">

                      {selectedEmployee.uid}

                    </strong>

                  </div>

                </div>

                <div className="rfid-removal-warning">

                  <AlertTriangle size={20} />

                  <p>

                    This employee will no longer be
                    able to record attendance using
                    this RFID card.

                    The card will become available
                    for another employee.

                  </p>

                </div>

                <label className="rfid-confirm-checkbox">

                  <input
                    type="checkbox"
                    checked={removeConfirmed}
                    onChange={(e) =>
                      setRemoveConfirmed(
                        e.target.checked
                      )
                    }
                    disabled={removing}
                  />

                  <span>

                    I understand and confirm the
                    removal of this RFID card.

                  </span>

                </label>

                {removeError && (

                  <p
                    className="rfid-error"
                    role="alert"
                  >

                    {removeError}

                  </p>

                )}

                <div className="rfid-modal-actions">

                  <button
                    type="button"
                    className="btn"
                    onClick={closeRemoveDialog}
                    disabled={removing}
                  >

                    Cancel

                  </button>

                  <button
                    type="button"
                    className="rfid-danger-btn"
                    onClick={handleRemoveEmployee}
                    disabled={
                      !removeConfirmed ||
                      removing
                    }
                  >

                    {removing ? (

                      <Loader2
                        size={16}
                        className="rfid-spinner"
                      />

                    ) : (

                      <Trash2 size={16} />

                    )}

                    {removing
                      ? 'Removing...'
                      : 'Confirm removal'}

                  </button>

                </div>

              </>

            )}

          </div>

        </div>

      )}

    </>

  )
}