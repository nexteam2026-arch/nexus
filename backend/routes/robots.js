
import express from 'express';
import { pool } from '../Config/db.js';

const router = express.Router();

// ==========================================
// POST /api/robots/verify
// ==========================================

router.post('/verify', async (req, res) => {
  try {
    const rawNexId =
      req.body?.nexId ??
      req.body?.nex_id ??
      '';

    const nexId = String(rawNexId)
      .trim()
      .toUpperCase();

    console.log('Verifying NEX ID:', nexId);

    if (!nexId) {
      return res.status(400).json({
        message: 'NEX ID is required.'
      });
    }

    if (!/^NEX-\d+$/.test(nexId)) {
      return res.status(400).json({
        message: 'Invalid NEX ID format.'
      });
    }

    // MariaDB query
    const rows = await pool.query(
      `SELECT id, nex_id, mode
       FROM robots
       WHERE nex_id = ?
       LIMIT 1`,
      [nexId]
    );

    console.log('Database result:', rows);

    if (!rows || rows.length === 0) {
      return res.status(404).json({
        message: `Robot ${nexId} not found in NEXUS database.`
      });
    }

    const robot = rows[0];

    console.log('Robot verified:', robot);

    return res.status(200).json({
      message: `Connected to ${robot.nex_id} (${robot.mode} Mode).`,
      robot: {
        id: robot.id,
        nex_id: robot.nex_id,
        mode: robot.mode
      }
    });

  } catch (err) {
    console.error(
      'Error in POST /api/robots/verify:',
      err
    );

    return res.status(500).json({
      message: 'Failed to verify NEX ID.'
    });
  }
});

// ==========================================
// GET /api/robots/:nexId
// ==========================================

router.get('/:nexId', async (req, res) => {
  try {
    const nexId = String(
      req.params.nexId || ''
    ).trim().toUpperCase();

    const rows = await pool.query(
      `SELECT id, nex_id, mode
       FROM robots
       WHERE nex_id = ?
       LIMIT 1`,
      [nexId]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({
        message: `Robot ${nexId} not found.`
      });
    }

    const robot = rows[0];

    return res.status(200).json({
      robot: {
        id: robot.id,
        nex_id: robot.nex_id,
        mode: robot.mode
      }
    });

  } catch (err) {
    console.error(
      'Error in GET /api/robots/:nexId:',
      err
    );

    return res.status(500).json({
      message: 'Failed to fetch robot.'
    });
  }
});

export default router;
