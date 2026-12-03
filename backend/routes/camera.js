
import express from 'express'
import fs from 'node:fs/promises'
import path from 'node:path'

export default function createCameraRouter(
  requireAuth,
  requireAdmin
) {
  const router = express.Router()

  const MTX_API =
    process.env.MEDIAMTX_API_URL ||
    'http://127.0.0.1:9997'

  const CAMERA_PATH = 'nexus_camera'

  const RECORDINGS_DIR = path.resolve(
    process.env.CAMERA_RECORDINGS_DIR ||
    './recordings/nexus_camera'
  )

  let recordingMode = 'manual'

  // Protect all camera APIs
  router.use(requireAuth)

  // ==============================
  // MEDIAMTX API HELPER
  // ==============================

  async function mediaRequest(endpoint, options = {}) {
    const response = await fetch(
      `${MTX_API}${endpoint}`,
      {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers
        },
        signal: AbortSignal.timeout(5000)
      }
    )

    if (!response.ok) {
      const error = new Error(
        `MediaMTX returned ${response.status}`
      )

      error.status = response.status
      throw error
    }

    return response.json()
  }

  async function getConfig() {
    return mediaRequest(
      `/v3/config/paths/get/${CAMERA_PATH}`
    )
  }

  async function setRecording(enabled) {
    return mediaRequest(
      `/v3/config/paths/patch/${CAMERA_PATH}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          record: enabled
        })
      }
    )
  }

  async function isCameraOnline() {
    try {
      const data = await mediaRequest(
        `/v3/paths/get/${CAMERA_PATH}`
      )

      return data.ready === true

    } catch (error) {
      if (error.status === 404) return false
      throw error
    }
  }

  // ==============================
  // CAMERA STATUS
  // ==============================

  router.get('/status', async (req, res) => {
    try {
      const config = await getConfig()
      const online = await isCameraOnline()

      res.json({
        success: true,
        online,
        mode: recordingMode,
        recordingEnabled: config.record === true,
        recording: online && config.record === true
      })

    } catch (error) {
      console.error('[CAMERA STATUS]', error.message)

      res.status(503).json({
        success: false,
        online: false,
        recording: false,
        message: 'MediaMTX unavailable'
      })
    }
  })

  // ==============================
  // MANUAL START RECORDING
  // ==============================

  router.post('/record/start', requireAdmin,
    async (req, res) => {
      try {
        if (recordingMode === 'automatic') {
          return res.status(409).json({
            message: 'Switch to manual mode first'
          })
        }

        if (!(await isCameraOnline())) {
          return res.status(409).json({
            message: 'Camera is offline'
          })
        }

        await setRecording(true)

        res.json({
          success: true,
          recording: true,
          message: 'Recording started'
        })

      } catch (error) {
        console.error('[RECORD START]', error.message)

        res.status(503).json({
          message: 'Failed to start recording'
        })
      }
    }
  )

  // ==============================
  // MANUAL STOP RECORDING
  // ==============================

  router.post('/record/stop', requireAdmin,
    async (req, res) => {
      try {
        if (recordingMode === 'automatic') {
          return res.status(409).json({
            message: 'Switch to manual mode first'
          })
        }

        await setRecording(false)

        res.json({
          success: true,
          recording: false,
          message: 'Recording stopped'
        })

      } catch (error) {
        res.status(503).json({
          message: 'Failed to stop recording'
        })
      }
    }
  )

  // ==============================
  // CHANGE RECORDING MODE
  // ==============================

  router.post('/mode', requireAdmin,
    async (req, res) => {
      const { mode } = req.body ?? {}

      if (!['manual', 'automatic'].includes(mode)) {
        return res.status(400).json({
          message: 'Invalid recording mode'
        })
      }

      try {
        await setRecording(mode === 'automatic')

        recordingMode = mode

        res.json({
          success: true,
          mode: recordingMode,
          recordingEnabled: mode === 'automatic',
          message: `${mode} recording mode enabled`
        })

      } catch (error) {
        res.status(503).json({
          message: 'Failed to change recording mode'
        })
      }
    }
  )

  // ==============================
  // LIST RECORDING FILES
  // ==============================

  async function listRecordings() {
    await fs.mkdir(RECORDINGS_DIR, {
      recursive: true
    })

    const entries = await fs.readdir(
      RECORDINGS_DIR,
      { withFileTypes: true }
    )

    const files = await Promise.all(
      entries
        .filter(entry =>
          entry.isFile() &&
          /^[\d_-]+\.mp4$/i.test(entry.name)
        )
        .map(async entry => {
          const stats = await fs.stat(
            path.join(RECORDINGS_DIR, entry.name)
          )

          return {
            filename: entry.name,
            size: stats.size,
            sizeMB: Number(
              (stats.size / 1048576).toFixed(2)
            ),
            createdAt: stats.birthtime,
            modifiedAt: stats.mtime
          }
        })
    )

    return files.sort(
      (a, b) =>
        new Date(b.modifiedAt) -
        new Date(a.modifiedAt)
    )
  }

  router.get('/recordings', async (req, res) => {
    try {
      const files = await listRecordings()
      const config = await getConfig()

      // Hide newest file while recording is enabled
      // because it may still be receiving video.
      const available = config.record
        ? files.slice(1)
        : files

      res.json({
        success: true,
        count: available.length,
        totalSizeMB: Number(
          (
            files.reduce((sum, file) =>
              sum + file.size, 0
            ) / 1048576
          ).toFixed(2)
        ),
        recordings: available
      })

    } catch (error) {
      console.error('[RECORDINGS]', error.message)

      res.status(500).json({
        message: 'Failed to fetch recordings'
      })
    }
  })

  // ==============================
  // SAFE FILE VALIDATION
  // ==============================

  async function validateFile(filename) {
    if (!/^[\d_-]+\.mp4$/i.test(filename)) {
      return null
    }

    const filePath = path.join(
      RECORDINGS_DIR,
      filename
    )

    try {
      const stats = await fs.lstat(filePath)

      if (!stats.isFile()) return null

      return filePath

    } catch (error) {
      if (error.code === 'ENOENT') return null
      throw error
    }
  }

  async function isFileAvailable(filename) {
    const config = await getConfig()

    if (!config.record) return true

    const files = await listRecordings()

    return files[0]?.filename !== filename
  }

  // ==============================
  // PLAY RECORDING
  // ==============================

  router.get('/play/:filename', async (req, res) => {
    try {
      const filename = req.params.filename
      const filePath = await validateFile(filename)

      if (!filePath) {
        return res.status(404).json({
          message: 'Recording not found'
        })
      }

      if (!(await isFileAvailable(filename))) {
        return res.status(409).json({
          message: 'Recording is still in progress'
        })
      }

      res.type('video/mp4')
      res.sendFile(filePath)

    } catch (error) {
      res.status(500).json({
        message: 'Failed to play recording'
      })
    }
  })

  // ==============================
  // DOWNLOAD RECORDING
  // ==============================

  router.get('/download/:filename',
    async (req, res) => {
      try {
        const filename = req.params.filename
        const filePath = await validateFile(filename)

        if (!filePath) {
          return res.status(404).json({
            message: 'Recording not found'
          })
        }

        if (!(await isFileAvailable(filename))) {
          return res.status(409).json({
            message: 'Recording is still in progress'
          })
        }

        res.download(filePath, filename)

      } catch (error) {
        res.status(500).json({
          message: 'Failed to download recording'
        })
      }
    }
  )

  // ==============================
  // DELETE RECORDING
  // ==============================

  router.delete('/recordings/:filename',
    requireAdmin,
    async (req, res) => {
      try {
        if (req.body?.confirmed !== true) {
          return res.status(400).json({
            message: 'Deletion confirmation required'
          })
        }

        const config = await getConfig()

        if (config.record) {
          return res.status(409).json({
            message: 'Stop recording before deleting files'
          })
        }

        const filePath = await validateFile(
          req.params.filename
        )

        if (!filePath) {
          return res.status(404).json({
            message: 'Recording not found'
          })
        }

        await fs.unlink(filePath)

        res.json({
          success: true,
          message: 'Recording deleted successfully'
        })

      } catch (error) {
        console.error('[RECORD DELETE]', error.message)

        res.status(500).json({
          message: 'Failed to delete recording'
        })
      }
    }
  )

  return router
}
