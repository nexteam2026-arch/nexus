export const API = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_ESP32_URL ||
  ''
).replace(/\/+$/, '').replace(/\/api$/, '')

export const GAS_LIMIT = 400
export const STOP_DISTANCE = 20

export const rnd = (a, b) =>
  a + Math.random() * (b - a)

export const clamp = (v, a, b) =>
  Math.min(b, Math.max(a, v))

export const deriveState = ({ gas, flame, distance }) =>
  gas > GAS_LIMIT || flame
    ? 'alert'
    : distance < STOP_DISTANCE
      ? 'obstacle'
      : 'following'

// Fetch authenticated robot telemetry
export async function fetchRobotStatus() {
  const token =
    localStorage.getItem('nexus-token') ||
    localStorage.getItem('nexus_admin_token')

  if (!token) {
    throw new Error('Authentication token missing. Please log in again.')
  }

  const res = await fetch(`${API}/api/status`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  })

  if (res.status === 401) {
    throw new Error('Authentication failed. Please log in again.')
  }

  if (res.status === 403) {
    throw new Error('Access denied.')
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }

  return res.json()
}