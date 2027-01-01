import express from 'express'
import { createServer } from 'node:http'
import { installLiveTalk, createLocalDispatcher } from './routes/liveTalkTransport.js'
import { configuredDeviceId, initPhysicalDevice, findBoundRobotForUser, physicalDeviceOfficeMode, createBoundSpeakerAuthenticator } from './routes/robotBinding.js'
import cors from 'cors'
import dotenv from 'dotenv'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { pool, initDatabase } from './Config/db.js'
import createCameraRouter from './routes/camera.js'
import createNetworkRouter from './routes/network.js'
import robotRoutes from './routes/robots.js';
import adminRoutes from './routes/admin.js';
import technicianRoutes from './routes/technician.js'
import { createBatteryTelemetry, isValidOptionalBatteryMv } from './batteryTelemetry.js'

dotenv.config()

const physicalDeviceId = configuredDeviceId()
const lookupPhysicalRobot = user => findBoundRobotForUser(pool, physicalDeviceId, user)
let authenticateLiveTalkSpeaker = null

const app = express()
const PORT = process.env.PORT || 5000



// ==============================
// RFID CONFIGURATION
// ==============================

// Registration state is shared in MariaDB.

const REGISTRATION_TIMEOUT = 30000
const RFID_COOLDOWN = 3000
const RFID_DEVICE_KEY = process.env.RFID_DEVICE_KEY

const recentScans = new Map()

// ==============================
// MIDDLEWARE
// ==============================

app.use(cors())
app.use(express.json())

app.set('json replacer', (key, value) =>
  typeof value === 'bigint' ? value.toString() : value
)

//ROBOT SCAN ID=======
app.use('/api/robots', robotRoutes);

//ADMIN================
app.use('/api/admin', adminRoutes);

app.use('/api/technician', technicianRoutes)
// ========================================
// LIVE SENSOR MONITORING
// ========================================

let latestSensorData = {
  gas: null,
  flame: null,
  gasAlert: null,
  gasReady: false,
  updatedAt: null
};

const batteryTelemetry = createBatteryTelemetry();

// Receive sensor readings from ESP32

app.post('/api/sensors', requireDevice, (req, res) => {

  const {
    gas,
    flame,
    gasAlert,
    gasReady,
    batteryMv
  } = req.body;

  if (
    !Number.isInteger(gas) ||
    gas < 0 ||
    gas > 4095 ||
    typeof flame !== 'boolean' ||
    typeof gasAlert !== 'boolean' ||
    typeof gasReady !== 'boolean' ||
    !isValidOptionalBatteryMv(batteryMv)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid sensor data'
    });
  }

  if (batteryMv !== undefined && batteryMv !== null) {
    batteryTelemetry.update(batteryMv);
  }

  latestSensorData = {
    gas,
    flame,
    gasAlert,
    gasReady,
    updatedAt: new Date().toISOString()
  };

  res.status(200).json({
    success: true,
    message: 'Sensor data updated'
  });
});

// Send latest readings to dashboard

app.get('/api/sensors/latest', requireAuth, (req, res) => {

  const sensorAgeMs =
    latestSensorData.updatedAt !== null
      ? Math.max(
          0,
          Date.now() -
          new Date(latestSensorData.updatedAt).getTime()
        )
      : null

  const online =
    sensorAgeMs !== null &&
    sensorAgeMs < 5000

  res.json({
    ...latestSensorData,
    ...batteryTelemetry.snapshot(),
    online,
    sensorAgeMs
  })

})

// ==============================
// AUTHENTICATION MIDDLEWARE
// ==============================

function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1]

  if (!token) {
    return res.status(401).json({
      message: 'Authentication required'
    })
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET)
    next()

  } catch (error) {
    return res.status(401).json({
      message: 'Invalid or expired token'
    })
  }
}

// ==============================
// ADMIN MIDDLEWARE
// ==============================

async function requireAdmin(req, res, next) {
  try {
    const configuredAdmin = String(process.env.NEX_ADMIN || '').trim()
    const adminUser = req.admin || req.user || {}
    const currentUsername = String(adminUser.username || '').trim()

    if (!configuredAdmin || !currentUsername || currentUsername !== configuredAdmin) {
      return res.status(403).json({
        message: 'Administrator access required',
      })
    }

    const [rows] = await pool.query(
      'SELECT id FROM nexus_db.Admin WHERE id = ? AND username = ? LIMIT 1',
      [adminUser.id, currentUsername]
    )

    if (!rows || rows.length === 0) {
      return res.status(403).json({
        message: 'Administrator access required',
      })
    }

    return next()
  } catch (error) {
    console.error('[ADMIN ERROR]', error)
    return res.status(500).json({
      message: 'Failed to verify administrator',
    })
  }
}

// ==============================
// OFFICE MODE ACCESS MIDDLEWARE
// ==============================

async function requireOffice(req, res, next) {
  try {
    const rows = await pool.query(
      `SELECT u.id, u.nex_id, r.mode
       FROM users u
       INNER JOIN robots r ON r.nex_id = u.nex_id
       WHERE u.id = ? AND u.nex_id = ?
       LIMIT 1`,
      [req.user.id, req.user.nexId]
    )

    if (!rows.length) {
      return res.status(403).json({
        message: 'Unauthorized user'
      })
    }

    const assigned = physicalDeviceId ? await lookupPhysicalRobot(req.user) : rows[0]
    if (!assigned) {
      return res.status(403).json({ message: 'This account is not assigned to the physical robot' })
    }

    if (String(assigned.mode).toLowerCase() !== 'office') {
      return res.status(403).json({
        message: 'RFID attendance requires Office mode'
      })
    }

    return next()

  } catch (error) {
    console.error('[OFFICE ACCESS ERROR]', error)

    return res.status(500).json({
      message: 'Failed to verify Office mode access'
    })
  }
}

// ==============================
// RFID DEVICE AUTHENTICATION
// ==============================

function requireDevice(req, res, next) {

  if (
    !RFID_DEVICE_KEY ||
    req.headers['x-device-key'] !== RFID_DEVICE_KEY
  ) {
    return res.status(401).json({
      message: 'Unauthorized RFID device'
    })
  }

  next()
}

// ==============================
// SERVER STATUS
// ==============================

app.get('/', (req, res) => {
  res.json({
    message: 'NEXUS Backend is running',
    status: 'online'
  })
})

// ==============================
// DATABASE HEALTH
// ==============================

app.get('/api/health', async (req, res) => {
  try {

    await pool.query('SELECT 1')

    res.json({
      server: 'online',
      database: 'connected'
    })

  } catch (error) {

    res.status(503).json({
      server: 'online',
      database: 'disconnected'
    })

  }
})

// ==============================
// USER LOGIN
// ==============================

app.post('/api/auth/login', async (req, res) => {
  try {
    const { nexId, password } = req.body ?? {}

    if (
      typeof nexId !== 'string' ||
      typeof password !== 'string' ||
      !nexId.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: 'Please enter your NEX ID and password.'
      })
    }

    const normalizedNexId = nexId.trim().toUpperCase()

    console.log('[LOGIN ATTEMPT]', {
      nexId: normalizedNexId,
      passwordReceived: Boolean(password)
    })

    // Match the real schema: users(id, nex_id, username, password)
    // and robots(id, nex_id, mode).
    const rows = await pool.query(
      `SELECT
         u.id,
         u.nex_id,
         u.username,
         u.password,
         r.mode
       FROM users u
       INNER JOIN robots r ON r.nex_id = u.nex_id
       WHERE UPPER(u.nex_id) = ?
       LIMIT 1`,
      [normalizedNexId]
    )

    console.log('[LOGIN LOOKUP]', {
  nexId: normalizedNexId,
  rowsFound: rows.length
})

    if (!rows.length) {
      return res.status(401).json({
        message: 'Incorrect NEX ID or password.'
      })
    }

    const user = rows[0]
    const validPassword = await bcrypt.compare(password, user.password)

    console.log('[PASSWORD CHECK]', {
      userFound: Boolean(user),
      passwordValid: validPassword,
      mode: user.mode
    })

    if (!validPassword) {
      return res.status(401).json({
        message: 'Incorrect NEX ID or password.'
      })
    }

    const mode = String(user.mode || '')
    if (!['Office', 'Home'].includes(mode)) {
      console.error('[AUTH ERROR] Invalid robot mode for:', user.nex_id)
      return res.status(403).json({
        message: 'Your robot mode is not configured correctly.'
      })
    }

    const adminNexId = String(process.env.ADMIN_NEX_ID || '').trim().toUpperCase()
    const role = normalizedNexId === adminNexId ? 'admin' : 'user'

    const token = jwt.sign(
      {
        id: String(user.id),
        nexId: user.nex_id,
        username: user.username,
        mode,
        role
      },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    )

    console.log(`[AUTH] Login successful: ${user.nex_id} (${mode})`)

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: String(user.id),
        nexId: user.nex_id,
        username: user.username,
        fullName: user.username,
        mode,
        role
      }
    })
  } catch (error) {
    console.error('[AUTH ERROR]', error)
    return res.status(500).json({
      message: 'Authentication server error.'
    })
  }
})

// ==============================
// VERIFY LOGIN SESSION
// ==============================

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const rows = await pool.query(
      `SELECT u.id, u.nex_id, u.username, r.mode
       FROM users u
       INNER JOIN robots r ON r.nex_id = u.nex_id
       WHERE u.id = ?
       LIMIT 1`,
      [req.user.id]
    )

    if (!rows.length) {
      return res.status(401).json({
        message: 'Invalid user session'
      })
    }

    const user = rows[0]
    const adminNexId = String(process.env.ADMIN_NEX_ID || '').trim().toUpperCase()
    const role = String(user.nex_id).trim().toUpperCase() === adminNexId
      ? 'admin'
      : 'user'

    return res.json({
      success: true,
      user: {
        id: String(user.id),
        nexId: user.nex_id,
        username: user.username,
        fullName: user.username,
        mode: user.mode,
        role
      }
    })
  } catch (error) {
    console.error('[SESSION ERROR]', error)
    res.status(500).json({
      message: 'Failed to verify session'
    })
  }
})

// ==============================
// UNIFIED DASHBOARD STATUS
// ==============================

// Supplies the shape expected by the React dashboard while keeping
// sensor readings, telemetry history, alerts and attendance in sync.
app.get('/api/status', requireAuth, async (req, res) => {
  try {
    const [telemetryRows, alertRows, attendanceRows] = await Promise.all([
      pool.query('SELECT * FROM telemetry_logs ORDER BY id DESC LIMIT 1'),
      pool.query(`
  SELECT
    h.id,
    h.level,
    h.message,
    h.created_at
  FROM hazard_alerts h
  LEFT JOIN hazard_clear_status c
    ON c.user_id = ?
  WHERE h.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
    AND (
      c.cleared_at IS NULL
      OR h.created_at > c.cleared_at
    )
  ORDER BY h.id DESC
  LIMIT 60
`, [String(req.user.id)]),
      pool.query(`
        SELECT a.id, a.uid, a.name, a.event_type, a.recorded_at,
               e.employee_id
        FROM attendance_logs a
        LEFT JOIN employees e ON e.id = a.employee_ref
        ORDER BY a.id DESC
        LIMIT 100
      `),
    ])

    const telemetry = telemetryRows[0] || {}
    const sensorOnline =
      latestSensorData.updatedAt !== null &&
      Date.now() - new Date(latestSensorData.updatedAt).getTime() < 5000

    res.json({
      battery: telemetry.battery == null ? null : Number(telemetry.battery),
      ...batteryTelemetry.snapshot(),
      distance: telemetry.distance == null ? null : Number(telemetry.distance),
      ir: [0, 1, 0],
      gas: sensorOnline ? latestSensorData.gas : null,
      flame: sensorOnline ? latestSensorData.flame : null,
      gasReady: sensorOnline ? latestSensorData.gasReady : false,
      gasAlert: sensorOnline ? latestSensorData.gasAlert : false,
      sensorOnline,
      updatedAt: latestSensorData.updatedAt,
      camUrl: null,
      attendance: attendanceRows.map(row => ({
        id: String(row.id),
        uid: row.uid,
        name: row.name,
        employee_id: row.employee_id,
        type: row.event_type,
        time: row.recorded_at,
      })),
      alerts: alertRows.map(row => ({
        id: String(row.id),
        level: row.level,
        message: row.message,
        time: row.created_at,
      })),
    })
  } catch (error) {
    console.error('[STATUS ERROR]', error)
    res.status(500).json({ message: 'Failed to fetch dashboard status' })
  }
})

// ==============================
// RECEIVE TELEMETRY
// ==============================

app.post('/api/telemetry', async (req, res) => {
  try {

    const {
      mode = 'house',
      battery,
      gas,
      flame = false,
      distance,
      robot_state
    } = req.body

    await pool.query(
      `INSERT INTO telemetry_logs
       (mode, battery, gas, flame, distance, robot_state)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        mode,
        battery ?? null,
        gas ?? null,
        flame,
        distance ?? null,
        robot_state ?? null
      ]
    )

    res.status(201).json({
      success: true,
      message: 'Telemetry received'
    })

  } catch (error) {

    console.error('[TELEMETRY ERROR]', error)

    res.status(500).json({
      message: 'Failed to save telemetry'
    })

  }
})

// ==============================
// LATEST TELEMETRY
// ==============================

app.get('/api/telemetry/latest', async (req, res) => {
  try {

    const rows = await pool.query(`
      SELECT * FROM telemetry_logs
      ORDER BY id DESC
      LIMIT 1
    `)

    res.json(rows[0] || null)

  } catch (error) {

    res.status(500).json({
      message: 'Failed to fetch telemetry'
    })

  }
})

// ==============================
// TELEMETRY HISTORY
// ==============================

app.get('/api/telemetry', async (req, res) => {
  try {

    const rows = await pool.query(`
      SELECT * FROM telemetry_logs
      ORDER BY id DESC
      LIMIT 100
    `)

    res.json(rows)

  } catch (error) {

    res.status(500).json({
      message: 'Failed to fetch telemetry history'
    })

  }
})

// ==============================
// MANUAL EMPLOYEE REGISTRATION
// ==============================

app.post(
  '/api/employees',
  requireAuth,
  requireAdmin,
  async (req, res) => {

    try {

      const employee_id = String(
        req.body.employee_id ?? ''
      ).trim()

      const name = String(
        req.body.name ?? ''
      ).trim()

      const uid = String(
        req.body.uid ?? ''
      ).trim().toUpperCase()

      if (
        !/^EMP-\d{5}$/.test(employee_id) ||
        !name ||
        name.length > 120 ||
        !/^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)
      ) {
        return res.status(400).json({
          message: 'Invalid employee details'
        })
      }

      const result = await pool.query(
        `INSERT INTO employees
         (employee_id, name, uid)
         VALUES (?, ?, ?)`,
        [employee_id, name, uid]
      )

      res.status(201).json({
        success: true,
        message: 'Employee registered successfully',
        employee: {
          id: String(result.insertId),
          employee_id,
          name,
          uid,
          is_active: true
        }
      })

    } catch (error) {

      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          message: 'Employee ID or RFID card already registered'
        })
      }

      console.error('[EMPLOYEE ERROR]', error)

      res.status(500).json({
        message: 'Failed to register employee'
      })

    }
  }
)

// ==============================
// GET REGISTERED EMPLOYEES
// ==============================

app.get(
  '/api/employees',
  requireAuth,
  requireOffice,
  async (req, res) => {

    try {

      const rows = await pool.query(`
        SELECT
          id,
          employee_id,
          name,
          uid,
          is_active,
          created_at
        FROM employees
        WHERE is_active = TRUE AND uid IS NOT NULL
        ORDER BY employee_id ASC
      `)

      res.json(rows)

    } catch (error) {

      console.error('[EMPLOYEE ERROR]', error)

      res.status(500).json({
        message: 'Failed to fetch employees'
      })

    }
  }
)

// ==============================
// NEXT EMPLOYEE ID
// ==============================

app.get('/api/employees/next-id', requireAuth, requireOffice, async (req, res) => {
  try {
    const rows = await pool.query(`
      SELECT COALESCE(MAX(CAST(SUBSTRING(employee_id, 5) AS UNSIGNED)), 0) AS max_id
      FROM employees
      WHERE employee_id REGEXP '^EMP-[0-9]{5}$'
    `)
    const next = Number(rows[0].max_id) + 1
    if (next > 99999) {
      return res.status(409).json({ message: 'Employee ID limit reached' })
    }
    res.json({ employee_id: `EMP-${String(next).padStart(5, '0')}` })
  } catch (error) {
    console.error('[NEXT ID ERROR]', error)
    res.status(500).json({ message: 'Failed to generate employee ID' })
  }
})

// ==============================
// SAFE RFID UNASSIGNMENT
// ==============================

app.delete('/api/employees/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = req.params.id
  const { confirmed, uid } = req.body ?? {}

  if (!/^[1-9][0-9]{0,18}$/.test(id) || confirmed !== true || typeof uid !== 'string') {
    return res.status(400).json({ message: 'Employee ID, card UID and explicit confirmation required' })
  }

  let connection
  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()

    const rows = await connection.query(`
      SELECT id, employee_id, name, uid, is_active
      FROM employees WHERE id = ? FOR UPDATE
    `, [id])
    const employee = rows[0]

    if (!employee || Number(employee.is_active) !== 1 || !employee.uid) {
      await connection.rollback()
      return res.status(404).json({ message: 'Active employee not found' })
    }

    if (employee.uid !== uid.trim().toUpperCase()) {
      await connection.rollback()
      return res.status(409).json({ message: 'Card assignment changed. Refresh and confirm again.' })
    }

    const previous = await connection.query(`
      SELECT event_type FROM attendance_logs
      WHERE employee_ref = ? ORDER BY id DESC LIMIT 1
    `, [employee.id])

    if (previous[0]?.event_type === 'Entry') {
      await connection.rollback()
      return res.status(409).json({ message: 'Employee is currently inside. Record Exit before removing the card.' })
    }

    await connection.query(`
      UPDATE employees
      SET uid = NULL, is_active = FALSE, removed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [employee.id])

    await connection.commit()
    recentScans.delete(employee.uid)
    console.log(`[RFID] Card unassigned from ${employee.employee_id}`)
    res.json({ success: true, message: 'RFID card successfully unassigned', employee_id: employee.employee_id, uid: employee.uid })
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {})
    console.error('[EMPLOYEE REMOVE ERROR]', error)
    res.status(500).json({ message: 'Failed to unassign RFID card' })
  } finally {
    if (connection) connection.release()
  }
})

// ==============================
// SHARED RFID REGISTRATION STATE (single reader)
// ==============================

async function initSharedRfid() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rfid_registration_state (
      slot TINYINT UNSIGNED PRIMARY KEY,
      employee_id VARCHAR(20) NULL,
      name VARCHAR(120) NULL,
      owner VARCHAR(64) NULL,
      status ENUM('idle','waiting','success','failed','expired','cancelled') NOT NULL DEFAULT 'idle',
      uid VARCHAR(64) NULL,
      message VARCHAR(255) NULL,
      expires_at_ms BIGINT UNSIGNED NOT NULL DEFAULT 0
    ) ENGINE=InnoDB
  `)
  await pool.query(`
    INSERT INTO rfid_registration_state (slot) VALUES (1)
    ON DUPLICATE KEY UPDATE slot = slot
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS rfid_scan_cooldown (
      uid VARCHAR(64) PRIMARY KEY,
      scanned_at_ms BIGINT UNSIGNED NOT NULL
    ) ENGINE=InnoDB
  `)
  console.log('[RFID] Shared registration state ready')
}

async function rfidDbNow(connection) {
  const rows = await connection.query(
    'SELECT CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000 AS UNSIGNED) AS now_ms'
  )
  return Number(rows[0].now_ms)
}

// Must be called inside a transaction. Existing one-reader architecture:
// one row serializes registration start, cancel, status and physical scans.
async function lockRfidSession(connection) {
  const rows = await connection.query(`
    SELECT employee_id, name, owner, status, uid, message, expires_at_ms
    FROM rfid_registration_state WHERE slot = 1 FOR UPDATE
  `)
  if (rows.length !== 1) throw new Error('RFID registration state missing')
  const row = rows[0]
  const now = await rfidDbNow(connection)
  if (row.status === 'waiting' && now >= Number(row.expires_at_ms)) {
    row.status = 'expired'
    row.message = 'Registration timed out'
    await connection.query(`
      UPDATE rfid_registration_state
      SET status = 'expired', message = ? WHERE slot = 1
    `, [row.message])
  }
  return {
    employee_id: row.employee_id, name: row.name,
    owner: row.owner, status: row.status, uid: row.uid,
    message: row.message, expiresAt: Number(row.expires_at_ms)
  }
}

async function withRfidTransaction(work) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const result = await work(connection)
    await connection.commit()
    return result
  } catch (error) {
    await connection.rollback().catch(() => {})
    throw error
  } finally {
    connection.release()
  }
}

async function rememberSharedRfidScan(connection, uid) {
  await connection.query(`
    INSERT INTO rfid_scan_cooldown (uid, scanned_at_ms) VALUES (?, ?)
    ON DUPLICATE KEY UPDATE scanned_at_ms = VALUES(scanned_at_ms)
  `, [uid, await rfidDbNow(connection)])
}

async function sharedRfidCooldown(connection, uid) {
  const rows = await connection.query(
    'SELECT scanned_at_ms FROM rfid_scan_cooldown WHERE uid = ?', [uid]
  )
  if (!rows.length) return false
  return await rfidDbNow(connection) - Number(rows[0].scanned_at_ms) < RFID_COOLDOWN
}

app.post('/api/rfid/register/start', requireAuth, requireOffice, async (req, res) => {
  const employee_id = String(req.body?.employee_id ?? '').trim()
  const name = String(req.body?.name ?? '').trim()
  if (!/^EMP-\d{5}$/.test(employee_id) || !name || name.length > 120) {
    return res.status(400).json({ message: 'Valid employee ID and name required' })
  }
  try {
    const result = await withRfidTransaction(async connection => {
      if (physicalDeviceId) {
        const assigned = await findBoundRobotForUser(connection, physicalDeviceId, req.user, { lock:true })
        if (String(assigned?.mode || '').toLowerCase() !== 'office')
          return { code:403, body:{ message:'Physical robot must be assigned to this Office account' } }
      }
      const current = await lockRfidSession(connection)
      const existing = await connection.query(
        'SELECT id FROM employees WHERE employee_id = ? LIMIT 1', [employee_id]
      )
      if (existing.length) return { code: 409, body: { message: 'Employee ID already exists' } }
      if (current.status === 'waiting') {
        return { code: 409, body: { message: 'Another registration is in progress' } }
      }
      const session = {
        employee_id, name, owner: String(req.user.id), status: 'waiting',
        uid: null, message: 'Tap RFID card on the reader',
        expiresAt: await rfidDbNow(connection) + REGISTRATION_TIMEOUT
      }
      await connection.query(`
        UPDATE rfid_registration_state
        SET employee_id = ?, name = ?, owner = ?, status = 'waiting',
            uid = NULL, message = ?, expires_at_ms = ? WHERE slot = 1
      `, [employee_id, name, session.owner, session.message, session.expiresAt])
      return { code: 200, body: { success: true, message: session.message, session } }
    })
    return res.status(result.code).json(result.body)
  } catch (error) {
    console.error('[RFID REGISTER ERROR]', error)
    return res.status(500).json({ message: 'Failed to start registration' })
  }
})

app.get('/api/rfid/register/status', requireAuth, requireOffice, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    const session = await withRfidTransaction(lockRfidSession)
    return res.json(session.owner === String(req.user.id) ? session : { status: 'idle' })
  } catch (error) {
    console.error('[RFID STATUS ERROR]', error)
    return res.status(500).json({ message: 'Failed to read registration status' })
  }
})

app.post('/api/rfid/register/cancel', requireAuth, requireOffice, async (req, res) => {
  try {
    const body = await withRfidTransaction(async connection => {
      const session = await lockRfidSession(connection)
      if (session.owner !== String(req.user.id)) return { success: true, status: 'idle' }
      if (session.status === 'waiting') {
        await connection.query(`
          UPDATE rfid_registration_state
          SET status = 'cancelled', message = 'Registration cancelled' WHERE slot = 1
        `)
        session.status = 'cancelled'
      }
      return { success: true, status: session.status }
    })
    return res.json(body)
  } catch (error) {
    console.error('[RFID CANCEL ERROR]', error)
    return res.status(500).json({ message: 'Failed to cancel registration' })
  }
})

app.post('/api/rfid/scan', requireDevice, async (req, res) => {
    const uid = String(req.body?.uid ?? '').trim().toUpperCase()
    if (!/^(?:[0-9A-F]{8}|[0-9A-F]{14}|[0-9A-F]{20})$/.test(uid)) {
      return res.status(400).json({ message: 'Invalid RFID UID' })
    }
    console.log(`[RFID] Card scanned: ${uid}`)
    let connection
    try {
      connection = await pool.getConnection()
      await connection.beginTransaction()
      // One physical reader. Gate the scan inside the same transaction as
      // RFID mutation so a Home-mode change cannot race a new attendance write.
      if (!(await physicalDeviceOfficeMode(connection, physicalDeviceId, { lock:true }))) {
        await connection.commit()
        return res.json({ success:true, action:'ignored', message:'Attendance disabled outside assigned Office mode' })
      }
      const session = await lockRfidSession(connection)
      // Shared cooldown also protects the registration branch across instances.
      if (await sharedRfidCooldown(connection, uid)) {
        await connection.commit()
        return res.json({ success: true, action: 'ignored', message: 'Duplicate scan ignored' })
      }

      if (session.status === 'waiting') {
        try {
          await connection.query(
            'INSERT INTO employees (employee_id, name, uid) VALUES (?, ?, ?)',
            [session.employee_id, session.name, uid]
          )
        } catch (error) {
          // InnoDB duplicate key aborts the statement, not the transaction.
          // Other errors roll back through the outer catch.
          if (error.code !== 'ER_DUP_ENTRY') throw error
          const message = 'Card or employee ID already registered'
          await connection.query(`
            UPDATE rfid_registration_state SET status = 'failed', message = ?
            WHERE slot = 1
          `, [message])
          await connection.commit()
          return res.status(409).json({ success: false, action: 'registration_failed', message })
        }
        const message = 'RFID card registered successfully'
        await connection.query(`
          UPDATE rfid_registration_state SET status = 'success', uid = ?, message = ?
          WHERE slot = 1
        `, [uid, message])
        await rememberSharedRfidScan(connection, uid)
        await connection.commit()
        recentScans.set(uid, Date.now())
        return res.status(201).json({
          success: true, action: 'registered', employee_id: session.employee_id,
          name: session.name, uid, message
        })
      }

      // ==============================
      // NORMAL ATTENDANCE MODE
      // ==============================

      // Find employee using RFID UID

      const employees = await connection.query(
        `SELECT
           id,
           employee_id,
           name,
           uid,
           is_active
         FROM employees
         WHERE uid = ?
         FOR UPDATE`,
        [uid]
      )

      // ==============================
      // UNKNOWN CARD
      // ==============================

      if (!employees.length) {

        await connection.rollback()

        console.log(`[RFID] Unknown card: ${uid}`)

        return res.status(404).json({
          success: false,
          action: 'unregistered',
          message: 'RFID card is not registered'
        })

      }

      const employee = employees[0]

      // ==============================
      // INACTIVE EMPLOYEE
      // ==============================

      if (Number(employee.is_active) !== 1) {

        await connection.rollback()

        return res.status(403).json({
          success: false,
          action: 'inactive',
          message: 'Employee is inactive'
        })

      }

      // ==============================
      // DUPLICATE SCAN PREVENTION
      // ==============================

      const now = Date.now()

      for (const [card, timestamp] of recentScans) {
        if (now - timestamp >= RFID_COOLDOWN) {
          recentScans.delete(card)
        }
      }

      const recentScan = recentScans.get(uid)

      if (
        recentScan &&
        now - recentScan < RFID_COOLDOWN
      ) {

        await connection.rollback()

        return res.json({
          success: true,
          action: 'ignored',
          message: 'Duplicate scan ignored'
        })

      }

      // ==============================
      // FIND PREVIOUS ATTENDANCE
      // ==============================

      const previous = await connection.query(
        `SELECT event_type, recorded_at
         FROM attendance_logs
         WHERE employee_ref = ?
         ORDER BY id DESC
         LIMIT 1`,
        [employee.id]
      )

      // Database-level cooldown check

      if (previous.length > 0) {

        const lastScanTime = new Date(
          previous[0].recorded_at
        ).getTime()

        if (
          Date.now() - lastScanTime < RFID_COOLDOWN
        ) {

          await connection.rollback()

          return res.json({
            success: true,
            action: 'ignored',
            message: 'Duplicate scan ignored'
          })

        }

      }

      // ==============================
      // DETERMINE ENTRY OR EXIT
      // ==============================

      const event_type =
        previous.length > 0 &&
        previous[0].event_type === 'Entry'
          ? 'Exit'
          : 'Entry'

      // ==============================
      // SAVE ATTENDANCE
      // ==============================

      const result = await connection.query(
        `INSERT INTO attendance_logs
         (employee_ref, uid, name, event_type)
         VALUES (?, ?, ?, ?)`,
        [
          employee.id,
          uid,
          employee.name,
          event_type
        ]
      )

      await rememberSharedRfidScan(connection, uid)
      await connection.commit()

      recentScans.set(uid, Date.now())

      console.log('================================')
      console.log('[RFID] ATTENDANCE RECORDED')
      console.log(`Employee ID: ${employee.employee_id}`)
      console.log(`Name: ${employee.name}`)
      console.log(`UID: ${uid}`)
      console.log(`Event: ${event_type}`)
      console.log('================================')

      res.status(201).json({
        success: true,
        action: 'attendance',
        id: String(result.insertId),
        employee_id: employee.employee_id,
        name: employee.name,
        uid,
        event_type,
        message: `${event_type} recorded successfully`
      })

    } catch (error) {

      if (connection) {
        await connection.rollback().catch(() => {})
      }

      console.error('[RFID SCAN ERROR]', error)

      res.status(500).json({
        message: 'Failed to process RFID scan'
      })

    } finally {

      if (connection) {
        connection.release()
      }

    }

  }
)

//================================
// Profile API
//================================
app.patch('/api/auth/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.user.id
    const rawUsername = (
      req.body.username ??
      req.body.fullName ??
      req.body.name ??
      ''
    ).trim()
    const { currentPassword, newPassword } = req.body

    if (!rawUsername) {
      return res.status(400).json({ message: 'Username is required.' })
    }

    const rows = await pool.query(
      `SELECT id, nex_id, username, password
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    )

    const dbUser = rows?.[0]
    if (!dbUser) {
      return res.status(404).json({ message: 'User not found.' })
    }

    const updates = ['username = ?']
    const params = [rawUsername]

    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({
          message: 'Current password is required to set a new password.'
        })
      }

      const isValidCurrent = await bcrypt.compare(
        currentPassword,
        dbUser.password
      )

      if (!isValidCurrent) {
        return res.status(401).json({
          message: 'Current password is incorrect.'
        })
      }

      const nextHash = await bcrypt.hash(newPassword, 10)
      updates.push('password = ?')
      params.push(nextHash)
    }

    params.push(userId)

    await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
      params
    )

    const updatedRows = await pool.query(
      `SELECT id, nex_id, username
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [userId]
    )

    const updated = updatedRows[0]

    return res.json({
      success: true,
      user: {
        id: String(updated.id),
        nexId: updated.nex_id,
        fullName: updated.username,
        name: updated.username,
        username: updated.username,
      },
    })
  } catch (error) {
    console.error('[PROFILE UPDATE ERROR]', error)
    return res.status(500).json({ message: 'Failed to update profile.' })
  }
})
// ==============================
// LEGACY ATTENDANCE API
// ==============================

// Retained for compatibility.
// All new physical RFID scans must use /api/rfid/scan.

app.post('/api/attendance', requireDevice, (req, res) => {

  res.status(410).json({
    message: 'Use /api/rfid/scan to record RFID attendance'
  })

})

// ==============================
// GET ATTENDANCE LOGS
// ==============================

app.get('/api/attendance', requireAuth, requireOffice, async (req, res) => {
  try {

    const rows = await pool.query(`
      SELECT
        a.id,
        a.employee_ref,
        e.employee_id,
        a.uid,
        a.name,
        a.event_type,
        a.recorded_at
      FROM attendance_logs a
      LEFT JOIN employees e
        ON a.employee_ref = e.id
      ORDER BY a.id DESC
    `)

    res.json(rows)

  } catch (error) {

    console.error('[ATTENDANCE ERROR]', error)

    res.status(500).json({
      message: 'Failed to fetch attendance'
    })

  }
})

// ==============================
// HAZARD ALERTS
// ==============================

const hazardRequests = new Map()

app.post('/api/hazards', requireDevice, async (req, res) => {
  const { level = 'critical', message, eventId } = req.body ?? {}
  if (typeof message !== 'string' || !message.trim() || message.length > 255 ||
      typeof level !== 'string' || !level.trim() || level.length > 24 ||
      (eventId !== undefined && (typeof eventId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}$/i.test(eventId)))) {
    return res.status(400).json({ message: 'Invalid hazard alert' })
  }
  try {
    const now = Date.now()
    for (const [id, entry] of hazardRequests) {
      if (entry.done && now - entry.time > 86400000) hazardRequests.delete(id)
    }
    const existing = eventId && hazardRequests.get(eventId)
    if (existing) {
      await existing.promise
      return res.json({ success: true, message: 'Hazard already recorded' })
    }
    const promise = pool.query(
      'INSERT INTO hazard_alerts (level, message) VALUES (?, ?)',
      [level, message]
    )
    const entry = { promise, time: now, done: false }
    if (eventId) hazardRequests.set(eventId, entry)
    try {
      await promise
      entry.done = true
      entry.time = Date.now()
    } catch (error) {
      if (eventId) hazardRequests.delete(eventId)
      throw error
    }
    console.log(`[HAZARD] ${message}`)
    res.status(201).json({ success: true, message: 'Hazard alert recorded' })
  } catch (error) {
    console.error('[HAZARD ERROR]', error)
    res.status(500).json({ message: 'Failed to record hazard' })
  }
})

// ==============================
// GET HAZARD ALERTS
// ==============================

app.get('/api/hazards', async (req, res) => {
  try {

    const rows = await pool.query(`
      SELECT * FROM hazard_alerts
      ORDER BY id DESC
      LIMIT 100
    `)

    res.json(rows)

  } catch (error) {

    console.error('[HAZARD ERROR]', error)

    res.status(500).json({
      message: 'Failed to fetch hazard alerts'
    })

  }
})

  // ==============================
// HISTORICAL HAZARD ALERTS
// ==============================

app.get('/api/hazards/history', requireAuth, async (req, res) => {
  try {
    const { from, to, before } = req.query

    const conditions = []
    const params = []

    function validDate(value) {
      if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
      ) return false

      const date = new Date(`${value}T00:00:00Z`)

      return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    }

    if (
      (from !== undefined && !validDate(from)) ||
      (to !== undefined && !validDate(to)) ||
      (from && to && from > to)
    ) {
      return res.status(400).json({
        message: 'Invalid date range'
      })
    }

    // Convert Indian calendar dates to UTC.
    if (from) {
      conditions.push(
        "created_at >= DATE_SUB(?, INTERVAL 330 MINUTE)"
      )
      params.push(`${from} 00:00:00`)
    }

    if (to) {
      conditions.push(
        "created_at < DATE_SUB(DATE_ADD(?, INTERVAL 1 DAY), INTERVAL 330 MINUTE)"
      )
      params.push(`${to} 00:00:00`)
    }

    if (before !== undefined) {
      if (!/^\d+$/.test(String(before))) {
        return res.status(400).json({
          message: 'Invalid history cursor'
        })
      }

      conditions.push('id < ?')
      params.push(String(before))
    }

    const where = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : ''

    const rows = await pool.query(`
      SELECT
        CAST(id AS CHAR) AS id,
        level,
        message,
        created_at
      FROM hazard_alerts
      ${where}
      ORDER BY id DESC
      LIMIT 101
    `, params)

    const hasMore = rows.length > 100
    const records = rows.slice(0, 100)

    res.json({
      success: true,
      alerts: records,
      hasMore,
      nextCursor: hasMore
        ? records[records.length - 1].id
        : null
    })

  } catch (error) {
    console.error('[HAZARD HISTORY ERROR]', error)

    res.status(500).json({
      message: 'Failed to fetch hazard history'
    })
  }
})

// ==============================
// CLEAR DISPLAYED HAZARD HISTORY
// ==============================

app.post('/api/hazards/clear', requireAuth, async (req, res) => {

  try {

    const userId = String(req.user.id ?? '')

    if (!userId) {
      return res.status(401).json({
        message: 'Invalid user session'
      })
    }

    await pool.query(`
      INSERT INTO hazard_clear_status (
        user_id,
        cleared_at
      )
      VALUES (?, CURRENT_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE
        cleared_at = CURRENT_TIMESTAMP(3)
    `, [userId])

    console.log(
      `[HAZARDS] History cleared for user ${userId}`
    )

    return res.json({
      success: true,
      message: 'Alert history cleared successfully'
    })

  } catch (error) {

    console.error('[CLEAR HAZARDS ERROR]', error)

    return res.status(500).json({
      success: false,
      message: 'Failed to clear alert history'
    })

  }

})

// ==============================
// CAMERA AND RECORDING API
// ==============================

app.use(
  '/api/camera',
  createCameraRouter(
    requireAuth,
    requireAdmin
  )
)

app.use('/api/network', createNetworkRouter(requireAuth, requireAdmin, requireDevice))

// ==============================
// LIVETALK BUILT-IN FEATURE AVAILABILITY
// ==============================
app.get('/api/livetalk/access', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  if (!authenticateLiveTalkSpeaker) return res.json({ available:false, reason:'disabled' })
  const token = req.headers.authorization?.split(' ')[1]
  const auth = await authenticateLiveTalkSpeaker(token)
  return res.json({ available:Boolean(auth), reason:auth ? null : 'unassigned' })
})

// ==============================
// ROUTE NOT FOUND
// ==============================

app.use((req, res) => {

  res.status(404).json({
    message: 'API route not found',
    method: req.method,
    path: req.originalUrl
  })

})

// ==============================
// START SERVER
// ==============================

async function startServer() {
  try {

    if (!process.env.JWT_SECRET) {
      throw new Error(
        'JWT_SECRET is missing from .env'
      )
    }

    if (!RFID_DEVICE_KEY) {
      throw new Error(
        'RFID_DEVICE_KEY is missing from .env'
      )
    }

    await initDatabase()
    await initSharedRfid()
    await initPhysicalDevice(pool, physicalDeviceId)

    const server = createServer(app)
    if (process.env.LIVETALK_ENABLED === 'true') {
      const browserOrigins = String(process.env.LIVETALK_ALLOWED_ORIGINS || '')
        .split(',').map(s => s.trim()).filter(Boolean)
      if (!physicalDeviceId || !browserOrigins.length ||
          browserOrigins.some(s => { try { const u=new URL(s); return u.protocol!=='https:' || u.origin!==s } catch { return true } })) {
        throw new Error('LiveTalk requires NEXUS_DEVICE_ID and explicit HTTPS browser origins')
      }
      authenticateLiveTalkSpeaker = createBoundSpeakerAuthenticator(
        physicalDeviceId,
        token => jwt.verify(token, process.env.JWT_SECRET, { algorithms:['HS256'] }),
        lookupPhysicalRobot
      )
      installLiveTalk(server, {
        deviceToken: process.env.LIVETALK_DEVICE_TOKEN,
        browserOrigins,
        authenticateSpeaker: authenticateLiveTalkSpeaker,
        reauthorizeSpeaker: async auth => {
          const robot = await lookupPhysicalRobot(auth.subject)
          return Boolean(robot && String(robot.id) === auth.robotId)
        },
        dispatch: createLocalDispatcher(PORT, RFID_DEVICE_KEY)
      })
      console.log('[LiveTalk] Shared TLS transport enabled for configured robot')
    }
    server.listen(PORT, '0.0.0.0', () => {

      console.log('================================')
      console.log('       NEXUS BACKEND SERVER')
      console.log('================================')
      console.log(`Server: http://localhost:${PORT}`)
      console.log('Database: Connected')
      console.log('Authentication: Enabled')
      console.log('Employee Registration: Enabled')
      console.log('RFID Scan Registration: Enabled')
      console.log('Automatic Entry/Exit: Enabled')
      console.log('Duplicate Protection: Enabled')
      console.log('RFID Device Authentication: Enabled')
      console.log('Registration Timeout: 30 seconds')
      console.log('RFID Cooldown: 3 seconds')
      console.log('Status: Online')
      console.log('================================')

    })

  } catch (error) {

    console.error('Server startup failed:', error)

    process.exit(1)

  }
}

startServer()