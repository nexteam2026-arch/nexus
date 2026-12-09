import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { pool } from '../Config/db.js'

const router = Router()

router.delete('/alerts', requireAuth, async (req, res) => {
  let conn
  try {
    conn = await pool.getConnection()
    const result = await conn.query(
      "DELETE FROM hazard_alerts WHERE level <> 'info'"
    )

    return res.json({
      ok: true,
      cleared: true,
      deletedCount: Number(result?.affectedRows ?? 0)
    })
  } catch (err) {
    console.error('Error clearing hazard alerts:', err)
    return res.status(500).json({ error: 'Failed to clear alert history' })
  } finally {
    if (conn) conn.release()
  }
})

export default router