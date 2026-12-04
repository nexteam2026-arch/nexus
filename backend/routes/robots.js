import express from 'express';
import { pool } from '../Config/db.js';

const router = express.Router();

// POST /api/robots/verify
router.post('/verify', async (req, res) => {
  try {
    const rawNexId = req.body?.nexId ?? req.body?.nex_id ?? '';
    const nexId = String(rawNexId).trim().toUpperCase();
    const requestedMode = req.body?.mode;

    if (!nexId) {
      return res.status(400).json({ message: 'NEX ID is required.' });
    }

    const [rows] = await pool.query(
      'SELECT id, nex_id, mode FROM robots WHERE nex_id = ? LIMIT 1',
      [nexId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        message: `Robot ${nexId} not found in NEXUS database.`,
      });
    }

    let robot = rows[0];

    if (requestedMode === 'Home' || requestedMode === 'Office') {
      await pool.query(
        'UPDATE robots SET mode = ? WHERE id = ?',
        [requestedMode, robot.id]
      );
      robot = { ...robot, mode: requestedMode };
    }

    return res.status(200).json({
      message: `Connected to ${robot.nex_id} (${robot.mode} Mode).`,
      robot,
    });
  } catch (err) {
    console.error('Error in POST /api/robots/verify:', err);
    return res.status(500).json({ message: 'Failed to verify NEX ID.' });
  }
});

// GET /api/robots/:nexId
router.get('/:nexId', async (req, res) => {
  try {
    const nexId = String(req.params.nexId || '').trim().toUpperCase();
    const [rows] = await pool.query(
      'SELECT id, nex_id, mode FROM robots WHERE nex_id = ? LIMIT 1',
      [nexId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: `Robot ${nexId} not found.` });
    }

    return res.status(200).json({ robot: rows[0] });
  } catch (err) {
    console.error('Error in GET /api/robots/:nexId:', err);
    return res.status(500).json({ message: 'Failed to fetch robot.' });
  }
});

export default router;