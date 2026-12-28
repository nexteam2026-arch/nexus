
import express from 'express'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { pool } from '../Config/db.js'
import { configuredDeviceId, getPhysicalDevice, bindPhysicalDevice, changeRobotMode } from './robotBinding.js'

const router = express.Router()

// ==========================================
// TECHNICIAN AUTHENTICATION MIDDLEWARE
// ==========================================

function requireTechnician(req, res, next) {
  const header = req.headers.authorization || ''

  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : null

  if (!token) {
    return res.status(401).json({
      message: 'Technician authentication required.'
    })
  }

  try {
    const secret = process.env.TECHNICIAN_JWT_SECRET

    if (!secret || secret === process.env.JWT_SECRET) {
      throw new Error('Invalid technician JWT configuration')
    }

    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      audience: 'nexus-technician'
    })

    if (decoded.role !== 'technician') {
      return res.status(403).json({
        message: 'Technician access required.'
      })
    }

    req.technician = decoded

    next()

  } catch {
    return res.status(401).json({
      message: 'Invalid or expired technician session.'
    })
  }
}

// ==========================================
// POST /api/technician/login
// ==========================================

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {}

    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: 'Enter username and password.'
      })
    }

    const rows = await pool.query(
      `SELECT id, username, password
       FROM technicians
       WHERE username = ?
       LIMIT 1`,
      [username.trim()]
    )

    const technician = rows[0]

    if (
      !technician ||
      !(await bcrypt.compare(password, technician.password))
    ) {
      return res.status(401).json({
        message: 'Invalid technician credentials.'
      })
    }

    const secret = process.env.TECHNICIAN_JWT_SECRET

    if (!secret || secret === process.env.JWT_SECRET) {
      throw new Error('Invalid technician JWT configuration')
    }

    const token = jwt.sign(
      {
        id: String(technician.id),
        username: technician.username,
        role: 'technician'
      },
      secret,
      {
        algorithm: 'HS256',
        audience: 'nexus-technician',
        expiresIn: '2h'
      }
    )

    return res.json({
      message: 'Technician login successful.',
      token,
      technician: {
        id: String(technician.id),
        username: technician.username
      }
    })

  } catch (error) {
    console.error('[TECHNICIAN LOGIN]', error)

    return res.status(500).json({
      message: 'Technician login failed.'
    })
  }
})

// ==========================================
// POST /api/technician/register-robot
// ==========================================

router.post(
  '/register-robot',
  requireTechnician,
  async (req, res) => {

    let connection

    try {
      const {
        nexId,
        mode,
        username,
        password
      } = req.body || {}

      const cleanId = String(nexId || '')
        .trim()
        .toUpperCase()

      // Validate NEX ID
      if (
        !/^NEX-\d+$/.test(cleanId) ||
        cleanId.length > 20
      ) {
        return res.status(400).json({
          message: 'Invalid NEX ID. Example: NEX-003'
        })
      }

      // Prevent registration of reserved admin identity
      if (
        cleanId === String(process.env.ADMIN_NEX_ID || '')
          .trim()
          .toUpperCase()
      ) {
        return res.status(400).json({
          message: 'This NEX ID is reserved.'
        })
      }

      // Validate mode
      if (!['Home', 'Office'].includes(mode)) {
        return res.status(400).json({
          message: 'Select Home or Office mode.'
        })
      }

      // Validate customer login details
      if (
        typeof username !== 'string' ||
        !username.trim() ||
        username.trim().length > 100
      ) {
        return res.status(400).json({
          message: 'Enter a valid customer username.'
        })
      }

      if (
        typeof password !== 'string' ||
        password.length < 6 ||
        Buffer.byteLength(password, 'utf8') > 72
      ) {
        return res.status(400).json({
          message: 'Password must contain at least 12 characters and no more than 72 bytes.'
        })
      }

      const hashedPassword = await bcrypt.hash(password, 12)

      connection = await pool.getConnection()

      await connection.beginTransaction()

      // Check whether robot already exists
      const existingRobot = await connection.query(
        'SELECT nex_id FROM robots WHERE nex_id = ?',
        [cleanId]
      )

      if (existingRobot.length > 0) {
        await connection.rollback()

        return res.status(409).json({
          message: `${cleanId} is already registered.`
        })
      }

      // Check whether customer account already exists
      const existingUser = await connection.query(
        'SELECT nex_id FROM users WHERE nex_id = ?',
        [cleanId]
      )

      if (existingUser.length > 0) {
        await connection.rollback()

        return res.status(409).json({
          message: 'A customer account already uses this NEX ID.'
        })
      }

      // STEP 1: Create customer login account FIRST
await connection.query(
  `INSERT INTO users (nex_id, username, password)
   VALUES (?, ?, ?)`,
  [cleanId, username.trim(), hashedPassword]
)

// STEP 2: Register robot SECOND
await connection.query(
  `INSERT INTO robots (nex_id, mode)
   VALUES (?, ?)`,
  [cleanId, mode]
)

// STEP 3: Commit both records
await connection.commit()

      console.log(
        '[ROBOT REGISTERED]',
        cleanId,
        mode,
        req.technician.username
      )

      return res.status(201).json({
        message: `${cleanId} registered successfully.`,
        robot: {
          nex_id: cleanId,
          mode,
          username: username.trim()
        },
        qrData: JSON.stringify({
          nexId: cleanId,
          mode
        })
      })

    } catch (error) {

      if (connection) {
        await connection.rollback().catch(() => {})
      }

      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          message: 'This NEX ID is already registered.'
        })
      }

      console.error('[REGISTER ROBOT]', error)

      return res.status(500).json({
        message: 'Failed to register robot.'
      })

    } finally {

      if (connection) {
        connection.release()
      }
    }
  }
)

// ==========================================
// GET /api/technician/robots
// ==========================================

router.get('/robots', requireTechnician, async (req, res) => {
  try {
    const rows = await pool.query(`
      SELECT r.nex_id, r.mode, u.username
      FROM robots r
      LEFT JOIN users u ON u.nex_id = r.nex_id
      ORDER BY r.id DESC
    `)

    const physicalDevice = await getPhysicalDevice(pool, configuredDeviceId())
    return res.json({ robots: rows, physicalDevice })

  } catch (error) {
    console.error('[FETCH ROBOTS]', error)

    return res.status(500).json({
      message: 'Failed to fetch registered robots.'
    })
  }
})

// Technician-only, not customer-editable. Changing the mode retains the
// same NEX ID, customer credentials, hardware credentials and QR identity.
router.patch('/robots/:nexId/mode', requireTechnician, async (req, res) => {
  try {
    const robot = await changeRobotMode(pool, req.params.nexId, req.body?.mode)
    return res.json({ robot, message: `${robot.nex_id} is now in ${robot.mode} mode. Sign out and back in on the customer dashboard.` })
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message:err.message })
    console.error('[ROBOT MODE UPDATE]', err)
    return res.status(500).json({ message:'Failed to update robot mode.' })
  }
})

router.post('/robots/:nexId/bind-device', requireTechnician, async (req, res) => {
  try {
    const physicalDevice = await bindPhysicalDevice(pool, configuredDeviceId(), req.params.nexId)
    return res.json({ physicalDevice, message:`Physical robot assigned to ${physicalDevice.nex_id}.` })
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message:err.message })
    console.error('[PHYSICAL DEVICE ASSIGNMENT]', err)
    return res.status(500).json({ message:'Failed to assign physical robot.' })
  }
})

export default router
