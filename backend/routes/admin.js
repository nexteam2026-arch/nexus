import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../Config/db.js';

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const targetNexId = String(req.body?.nexId || '').trim().toUpperCase();

    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password are required.' });
    }

    if (!targetNexId) {
      return res.status(400).json({ message: 'Target robot ID (nex_id) is required.' });
    }

    const configuredAdmin = String(process.env.NEX_ADMIN || '').trim();
    if (!configuredAdmin) {
      return res.status(500).json({ message: 'NEX_ADMIN is not configured on the server.' });
    }

    if (username !== configuredAdmin) {
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    const queryResult = await pool.query(
      'SELECT id, username, password_hash FROM nexus_db.Admin WHERE username = ? LIMIT 1',
      [username]
    );
    const rows = Array.isArray(queryResult) && Array.isArray(queryResult[0])
      ? queryResult[0]
      : queryResult;

    const admin = Array.isArray(rows) ? rows[0] : undefined;
    if (!admin || typeof admin.password_hash !== 'string' || !admin.password_hash) {
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    const isMatch = await bcrypt.compare(password, admin.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid admin credentials.' });
    }

    const robotResult = await pool.query(
      'SELECT nex_id, mode FROM robots WHERE UPPER(nex_id) = ? LIMIT 1',
      [targetNexId]
    );
    const robotRows = Array.isArray(robotResult) && Array.isArray(robotResult[0])
      ? robotResult[0]
      : robotResult;
    const robot = Array.isArray(robotRows) ? robotRows[0] : undefined;

    if (!robot) {
      return res.status(404).json({ message: `Robot ${targetNexId} was not found.` });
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
      process.env.JWT_SECRET || 'nexus_dev_secret',
      { expiresIn: '12h' }
    );

    return res.status(200).json({
      message: 'Support access granted.',
      token,
      admin: { id: admin.id, username: admin.username, role: 'admin' },
      robot: { nex_id: robot.nex_id, mode: robot.mode },
    });
  } catch (err) {
    console.error('Error in POST /api/admin/login:', err);
    return res.status(500).json({ message: 'Server error during admin login.' });
  }
});

export default router;