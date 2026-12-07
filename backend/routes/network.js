
import express from 'express'
import { randomUUID } from 'node:crypto'

export default function createNetworkRouter(
  requireAuth,
  requireAdmin,
  requireDevice
) {
  const router = express.Router()

  let status = null
  let pending = null

  const online = () =>
    status && Date.now() - status.updatedAt < 10000

  // ==========================================
  // COMMAND MANAGEMENT
  // ==========================================

  function finish(error, result) {
    if (!pending) return

    const job = pending
    pending = null

    clearTimeout(job.timer)

    job.resolve({ error, result })
  }

  function enqueue(type, payload = {}) {
    return new Promise(resolve => {
      pending = {
        id: randomUUID(),
        type,
        payload,
        resolve,
        delivered: false
      }

      pending.timer = setTimeout(
        () => finish('ESP32 command timed out'),
        type === 'scan' ? 11000 : 30000
      )
    })
  }

  // Disable response caching
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // ==========================================
  // GET CURRENT NETWORK STATUS
  // Accessible to authenticated users
  // ==========================================

  router.get('/status', requireAuth, (req, res) => {
    res.json(
      online()
        ? {
            ...status,
            online: true
          }
        : {
            online: false,
            connected: null,
            espNowConnected: null
          }
    )
  })

  // ==========================================
  // SCAN AVAILABLE WIFI NETWORKS
  // Administrator only
  // ==========================================

  router.post(
    '/scan',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      if (!online()) {
        return res.status(503).json({
          message:
            'Upper ESP32 network firmware is offline or not installed'
        })
      }

      if (pending) {
        return res.status(409).json({
          message: 'Another network operation is in progress'
        })
      }

      const { error, result } = await enqueue('scan')

      if (error) {
        return res.status(504).json({
          message: error
        })
      }

      res.json({
        networks: result.networks
      })
    }
  )

  // ==========================================
  // DISCONNECT WIFI
  // Administrator only
  // ==========================================

  router.post(
    '/disconnect',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      if (!online() || !status.connected) {
        return res.status(503).json({
          message: 'Upper ESP32 is offline'
        })
      }

      if (pending) {
        return res.status(409).json({
          message: 'Another network operation is in progress'
        })
      }

      const { error } = await enqueue('disconnect')

      if (error) {
        return res.status(504).json({
          message: error
        })
      }

      status = null

      res.json({
        message:
          'Disconnect acknowledged. Join NEXUS_SETUP to configure Wi-Fi.'
      })
    }
  )

  // ==========================================
  // CONNECT TO WIFI NETWORK
  // Administrator only
  // ==========================================

  router.post(
    '/connect',
    requireAuth,
    requireAdmin,
    (req, res) => {
      const {
        ssid,
        password = '',
        remember = true
      } = req.body ?? {}

      // Validate credentials
      if (
        typeof ssid !== 'string' ||
        !ssid.trim() ||
        Buffer.byteLength(ssid) > 32 ||
        typeof password !== 'string' ||
        (
          password.length !== 0 &&
          (password.length < 8 || password.length > 63)
        ) ||
        typeof remember !== 'boolean'
      ) {
        return res.status(400).json({
          message: 'Invalid Wi-Fi credentials'
        })
      }

      if (!online()) {
        return res.status(503).json({
          message: 'Upper ESP32 is offline'
        })
      }

      if (pending) {
        return res.status(409).json({
          message: 'Another network operation is in progress'
        })
      }

      // Network switching safety interlock
      if (
        process.env.NETWORK_SWITCH_ENABLED !== 'true' ||
        status.safeToSwitch !== true
      ) {
        return res.status(409).json({
          message:
            'Network switching is locked until the firmware safety interlock is verified'
        })
      }

      void enqueue('connect', {
        ssid,
        password,
        remember
      })

      res.status(202).json({
        message:
          'Connection requested. Reconnect to the dashboard after switching if necessary.'
      })
    }
  )

  // ==========================================
  // RECEIVE NETWORK STATUS FROM ESP32
  // Device key authentication
  // ==========================================

  router.post(
    '/device/status',
    requireDevice,
    (req, res) => {
      const b = req.body ?? {}

      if (typeof b.connected !== 'boolean') {
        return res.status(400).json({
          message: 'Invalid network status'
        })
      }

      status = {
        connected: b.connected,

        ssid:
          typeof b.ssid === 'string'
            ? b.ssid.slice(0, 32)
            : null,

        ip:
          typeof b.ip === 'string'
            ? b.ip.slice(0, 45)
            : null,

        rssi:
          Number.isFinite(b.rssi)
            ? b.rssi
            : null,

        channel:
          Number.isInteger(b.channel)
            ? b.channel
            : null,

        espNowConnected:
          typeof b.espNowConnected === 'boolean'
            ? b.espNowConnected
            : null,

        safeToSwitch: b.safeToSwitch === true,

        updatedAt: Date.now()
      }

      res.json({
        success: true
      })
    }
  )

  // ==========================================
  // ESP32 FETCHES PENDING COMMAND
  // ==========================================

  router.get(
    '/device/command',
    requireDevice,
    (req, res) => {
      if (!pending || pending.delivered) {
        return res.json({
          command: null
        })
      }

      const { id, type, payload } = pending

      pending.delivered = true

      // Remove credentials after delivery
      pending.payload = {}

      res.json({
        command: {
          id,
          type,
          ...payload
        }
      })
    }
  )

  // ==========================================
  // RECEIVE COMMAND RESULT FROM ESP32
  // ==========================================

  router.post(
    '/device/result',
    requireDevice,
    (req, res) => {
      const b = req.body ?? {}

      if (
        !pending ||
        !pending.delivered ||
        b.id !== pending.id
      ) {
        return res.status(409).json({
          message: 'No matching pending command'
        })
      }

      if (b.success !== true) {
        finish('ESP32 reported command failure')

        return res.json({
          success: true
        })
      }

      if (pending.type === 'scan') {
        if (!Array.isArray(b.networks)) {
          return res.status(400).json({
            message: 'Invalid scan result'
          })
        }

        const networks = b.networks
          .filter(
            n =>
              n &&
              typeof n.ssid === 'string' &&
              n.ssid.length &&
              Number.isFinite(n.rssi) &&
              typeof n.secured === 'boolean'
          )
          .slice(0, 100)
          .map(n => ({
            ssid: n.ssid,
            rssi: n.rssi,
            secured: n.secured
          }))

        finish(null, { networks })
      } else {
        finish(null, {})
      }

      res.json({
        success: true
      })
    }
  )

  return router
}
