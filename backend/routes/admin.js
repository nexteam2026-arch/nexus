import express from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool } from '../Config/db.js'

const router = express.Router()
const JWT_SECRET = process.env.JWT_SECRET || 'nexus_dev_secret'

// Convert MariaDB/MySQL query results into a rows array.
function getRows(result) {
  if (Array.isArray(result) && Array.isArray(result[0])) {
    return result[0]
  }
  return Array.isArray(result) ? result : []
}

router.post('/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim()
    const password = String(req.body?.password || '')
    const targetNexId = String(req.body?.nexId || '').trim().toUpperCase()

    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password are required.' })
    }

    if (!targetNexId) {
      return res.status(400).json({ message: 'Target robot ID (nex_id) is required.' })
    }

    const configuredAdmin = String(process.env.NEX_ADMIN || '').trim()
    if (!configuredAdmin) {
      return res.status(500).json({ message: 'NEX_ADMIN is not configured on the server.' })
    }

    if (username !== configuredAdmin) {
      return res.status(401).json({ message: 'Invalid admin credentials.' })
    }

    const adminResult = await pool.query(
      'SELECT id, username, password_hash FROM nexus_db.Admin WHERE username = ? LIMIT 1',
      [username]
    )
    const adminRows = getRows(adminResult)
    const admin = adminRows[0]

    if (!admin || typeof admin.password_hash !== 'string' || !admin.password_hash) {
      return res.status(401).json({ message: 'Invalid admin credentials.' })
    }

    const isMatch = await bcrypt.compare(password, admin.password_hash)
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid admin credentials.' })
    }

    const robotResult = await pool.query(
      'SELECT nex_id, mode FROM robots WHERE UPPER(nex_id) = ? LIMIT 1',
      [targetNexId]
    )
    const robotRows = getRows(robotResult)
    const robot = robotRows[0]

    if (!robot) {
      return res.status(404).json({ message: `Robot ${targetNexId} was not found.` })
    }

    const token = jwt.sign(
      {
        id: admin.id,
        username: admin.username,
        role: 'admin',
        nexId: robot.nex_id,
        mode: robot.mode,
        supportAccess: true,
      },
      JWT_SECRET,
      { expiresIn: '12h' }
    )

    return res.status(200).json({
      message: 'Support access granted.',
      token,
      admin: { id: admin.id, username: admin.username, role: 'admin' },
      robot: { nex_id: robot.nex_id, mode: robot.mode },
    })
  } catch (err) {
    console.error('Error in POST /api/admin/login:', err)
    return res.status(500).json({ message: 'Server error during admin login.' })
  }
})

// Restore the separate Admin session after a browser refresh.
router.get('/me', async (req, res) => {
  try {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : null

    if (!token) {
      return res.status(401).json({ message: 'Admin token missing.' })
    }

    const decoded = jwt.verify(token, JWT_SECRET)
    const configuredAdmin = String(process.env.NEX_ADMIN || '').trim()

    if (
      decoded.role !== 'admin' ||
      decoded.supportAccess !== true ||
      !configuredAdmin ||
      decoded.username !== configuredAdmin
    ) {
      return res.status(403).json({ message: 'Administrator access required.' })
    }

    const adminResult = await pool.query(
      'SELECT id, username FROM nexus_db.Admin WHERE id = ? AND username = ? LIMIT 1',
      [decoded.id, decoded.username]
    )
    const adminRows = getRows(adminResult)
    const admin = adminRows[0]

    if (!admin) {
      return res.status(401).json({ message: 'Admin account not found.' })
    }

    const nexId = String(decoded.nexId || '').trim().toUpperCase()
    if (!nexId) {
      return res.status(401).json({ message: 'Robot information missing from admin session.' })
    }

    const robotResult = await pool.query(
      'SELECT nex_id, mode FROM robots WHERE UPPER(nex_id) = ? LIMIT 1',
      [nexId]
    )
    const robotRows = getRows(robotResult)
    const robot = robotRows[0]

    if (!robot) {
      return res.status(404).json({ message: 'Robot linked to this admin session was not found.' })
    }

    return res.json({
      success: true,
      user: {
        id: String(admin.id),
        username: admin.username,
        fullName: admin.username,
        name: admin.username,
        role: 'admin',
        nexId: robot.nex_id,
        mode: robot.mode,
      },
    })
  } catch (error) {
    console.error('Error in GET /api/admin/me:', error)
    return res.status(401).json({ message: 'Invalid or expired admin session.' })
  }
})

export default router
