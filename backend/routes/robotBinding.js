// One physical reader / one robot transport in the current commissioning build.
// No customer permission switch: the technician links the physical unit to the
// existing robots row once. The existing user<->robot relation grants access.
export function configuredDeviceId(env = process.env) {
  const id = String(env.NEXUS_DEVICE_ID || '').trim()
  if (id && !/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(id)) throw Error('Invalid NEXUS_DEVICE_ID')
  return id || null
}

export function normalizeNexId(raw) {
  const id = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  return /^NEX-\d+$/.test(id) && id.length <= 20 ? id : null
}

export function httpError(status, message) {
  return Object.assign(Error(message), { status })
}

export async function initPhysicalDevice(db, id) {
  if (!id) return
  // Core robots/users schema untouched. Their IDs are numeric; use a wide
  // numeric reference and validate the live join every time. No guessed FK type.
  await db.query(`CREATE TABLE IF NOT EXISTS nexus_physical_device (
    slot TINYINT UNSIGNED PRIMARY KEY,
    device_id VARCHAR(64) NOT NULL UNIQUE,
    robot_id BIGINT UNSIGNED NULL UNIQUE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`)
  await db.query(`INSERT INTO nexus_physical_device (slot, device_id, robot_id)
    VALUES (1, ?, NULL) ON DUPLICATE KEY UPDATE slot = slot`, [id])
  const rows = await db.query('SELECT device_id FROM nexus_physical_device WHERE slot = 1')
  if (rows.length !== 1 || rows[0].device_id !== id) throw Error('Physical device identity does not match the existing provisioning record')
}

export async function getPhysicalDevice(db, id) {
  if (!id) return null
  const rows = await db.query(`SELECT d.device_id, d.robot_id, r.nex_id, r.mode
    FROM nexus_physical_device d LEFT JOIN robots r ON r.id = d.robot_id
    WHERE d.slot = 1 AND d.device_id = ? LIMIT 1`, [id])
  if (rows.length !== 1) return null
  return { id: rows[0].device_id, assigned: rows[0].robot_id !== null,
    nex_id: rows[0].nex_id || null, mode: rows[0].mode || null }
}

export async function transaction(pool, work) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const result = await work(conn)
    await conn.commit()
    return result
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally { conn.release() }
}

export async function bindPhysicalDevice(pool, id, rawNexId) {
  if (!id) throw httpError(409, 'Physical device provisioning is not configured.')
  const nexId = normalizeNexId(rawNexId)
  if (!nexId) throw httpError(400, 'Invalid NEX ID.')
  return transaction(pool, async conn => {
    const slot = await conn.query('SELECT device_id, robot_id FROM nexus_physical_device WHERE slot = 1 FOR UPDATE')
    if (slot.length !== 1 || slot[0].device_id !== id) throw httpError(409, 'Physical device is not provisioned.')
    const robots = await conn.query(`SELECT r.id, r.nex_id, r.mode FROM robots r
      INNER JOIN users u ON u.nex_id = r.nex_id WHERE r.nex_id = ? LIMIT 1 FOR UPDATE`, [nexId])
    if (!robots.length) throw httpError(404, 'Registered robot not found.')
    const robot = robots[0]
    // The legacy telemetry/attendance/remote state is shared. Do NOT silently
    // move a physical unit between customers with existing data.
    if (slot[0].robot_id !== null && String(slot[0].robot_id) !== String(robot.id))
      throw httpError(409, 'This physical robot is already assigned. Change its mode instead; reassignment requires a reviewed data migration.')
    await conn.query('UPDATE nexus_physical_device SET robot_id = ? WHERE slot = 1 AND device_id = ?', [robot.id, id])
    return { id, assigned:true, nex_id:robot.nex_id, mode:robot.mode }
  })
}

export async function findBoundRobotForUser(db, id, user, { lock = false } = {}) {
  if (!id || !user?.id || !normalizeNexId(user.nexId)) return null
  const rows = await db.query(`SELECT r.id, r.nex_id, r.mode
    FROM nexus_physical_device d INNER JOIN robots r ON r.id = d.robot_id
    INNER JOIN users u ON u.nex_id = r.nex_id
    WHERE d.slot = 1 AND d.device_id = ? AND u.id = ? AND u.nex_id = ?
    LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id, String(user.id), normalizeNexId(user.nexId)])
  return rows[0] || null
}

export async function physicalDeviceOfficeMode(db, id, { lock = false } = {}) {
  if (!id) return true // unconfigured V6 deployments retain legacy behavior
  const rows = await db.query(`SELECT r.mode FROM nexus_physical_device d
    INNER JOIN robots r ON r.id = d.robot_id
    WHERE d.slot = 1 AND d.device_id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id])
  return String(rows[0]?.mode || '').toLowerCase() === 'office'
}

export async function changeRobotMode(pool, rawNexId, mode) {
  const nexId = normalizeNexId(rawNexId)
  if (!nexId || !['Home', 'Office'].includes(mode)) throw httpError(400, 'Select a valid NEX ID and Home or Office mode.')
  return transaction(pool, async conn => {
    const rows = await conn.query(`SELECT r.id, r.nex_id, r.mode, u.id AS user_id, u.username
      FROM robots r INNER JOIN users u ON u.nex_id = r.nex_id
      WHERE r.nex_id = ? LIMIT 1 FOR UPDATE`, [nexId])
    if (!rows.length) throw httpError(404, 'Registered robot not found.')
    const robot = rows[0]
    if (robot.mode !== mode) {
      await conn.query('UPDATE robots SET mode = ? WHERE id = ?', [mode, robot.id])
      if (mode === 'Home') {
        await conn.query(`UPDATE rfid_registration_state SET status = 'cancelled',
          message = 'Registration cancelled because the robot switched to Home mode'
          WHERE slot = 1 AND owner = ? AND status = 'waiting'`, [String(robot.user_id)])
      }
    }
    return { nex_id:robot.nex_id, mode, username:robot.username }
  })
}

export function createBoundSpeakerAuthenticator(deviceId, verify, lookup) {
  if (!deviceId || typeof verify !== 'function' || typeof lookup !== 'function') throw Error('Missing physical robot authorization')
  return async token => {
    try {
      const user = verify(token)
      if (!user?.id || !normalizeNexId(user.nexId) || !['user','admin'].includes(user.role) ||
          !Number.isFinite(user.exp) || user.exp * 1000 <= Date.now()) return null
      const subject = { id:String(user.id), nexId:normalizeNexId(user.nexId) }
      const robot = await lookup(subject)
      if (!robot) return null
      return { expiresAt:user.exp * 1000, subject, robotId:String(robot.id) }
    } catch { return null }
  }
}
