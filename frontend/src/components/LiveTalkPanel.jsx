import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Volume2 } from 'lucide-react'
import { Badge, Panel } from './ui'
import { LiveTalkClient } from '../hooks/liveTalkClient'
import './LiveTalkPanel.css'

const enabled = import.meta.env.VITE_LIVETALK_ENABLED === 'true'
export function liveTalkVisible(nexId) {
  return enabled && Boolean(String(nexId || '').trim())
}

export default function LiveTalkPanel({ apiUrl }) {
  const client = useRef(null)
  const [access, setAccess] = useState({ phase:'checking', message:'Checking robot connection…' })
  const [state, setState] = useState({phase:'idle',message:'Tap to speak through NEXUS.',volume:50,level:0})
  const id = 'nexus-livetalk-volume'
  useEffect(() => {
    const controller = new AbortController()
    setAccess({ phase:'checking', message:'Checking robot connection…' })
    const check = async () => {
      try {
        const url = new URL('/api/livetalk/access', apiUrl)
        const token = localStorage.getItem('nexus-token')
        if (!token) throw Error('Sign in to use LiveTalk.')
        const res = await fetch(url, { headers:{ Authorization:`Bearer ${token}` }, signal:controller.signal, cache:'no-store' })
        if (!res.ok) throw Error('Could not verify LiveTalk availability.')
        const data = await res.json()
        if (controller.signal.aborted) return
        setAccess(data.available
          ? { phase:'ready', message:'' }
          : { phase:'unavailable', message:data.reason === 'disabled'
            ? 'LiveTalk is not enabled on the server yet.'
            : 'This account is not linked to the physical robot, or authorization is unavailable.' })
      } catch (err) {
        if (!controller.signal.aborted) setAccess({ phase:'unavailable', message:'Could not verify robot access. Refresh the dashboard to retry.' })
      }
    }
    void check()
    return () => controller.abort()
  }, [apiUrl])
  useEffect(() => {
    const instance = new LiveTalkClient({
      apiUrl,
      workletUrl: new URL(`${import.meta.env.BASE_URL}livetalk-capture.js`, window.location.origin).href,
      getToken: () => localStorage.getItem('nexus-token'),
      onChange: setState,
    })
    client.current = instance
    const stopHidden = () => {
      if (document.hidden && instance.state.phase !== 'idle') instance.stop('Broadcast stopped in background.')
    }
    const stopPage = () => instance.stop('Broadcast stopped.')
    const stopOffline = () => {
      if (instance.state.phase !== 'idle') instance.stop('Network disconnected. Tap to reconnect.')
    }
    const tokenChanged = e => {
      if (e.key === 'nexus-token' || e.key === null) instance.stop('Sign-in session changed.')
    }
    document.addEventListener('visibilitychange', stopHidden)
    window.addEventListener('pagehide', stopPage)
    window.addEventListener('offline', stopOffline)
    document.addEventListener('freeze', stopPage)
    window.addEventListener('storage', tokenChanged)
    return () => {
      document.removeEventListener('visibilitychange', stopHidden)
      window.removeEventListener('pagehide', stopPage)
      window.removeEventListener('offline', stopOffline)
      document.removeEventListener('freeze', stopPage)
      window.removeEventListener('storage', tokenChanged)
      instance.dispose()
      if (client.current === instance) client.current = null
    }
  }, [apiUrl])
  const live = state.phase === 'live'
  const active = state.phase !== 'idle'
  return (
    <Panel title="LiveTalk" icon={Mic} className="livetalk-panel" action={
      <Badge tone={live ? 'ok' : 'neutral'}>{live ? 'Live' : active ? 'Connecting' : 'Off'}</Badge>
    }>
      <button
        type="button"
        className={`livetalk-mic ${active ? 'livetalk-mic-active' : ''}`}
        aria-label={active ? 'Stop LiveTalk broadcast' : 'Start LiveTalk broadcast'}
        aria-pressed={active}
        disabled={!active && access.phase !== 'ready'}
        onClick={() => active ? client.current?.stop() : client.current?.start()}
      >
        {active ? <MicOff size={21} /> : <Mic size={21} />}
        {active ? 'Stop LiveTalk' : 'Tap to talk'}
      </button>
      <div className="livetalk-meter" aria-hidden="true"><span style={{width:`${state.level}%`}} /></div>
      <p className="livetalk-status" role="status" aria-live="polite">{access.phase === 'ready' ? state.message : access.message}</p>
      <div className="livetalk-volume">
        <label htmlFor={id}><Volume2 size={16} /> LiveTalk volume</label>
        <output htmlFor={id}>{state.volume}%</output>
        <input id={id} type="range" min={0} max={100} step={1}
          value={state.volume} onChange={e=>client.current?.setVolume(e.target.value)} />
      </div>
      <p className="livetalk-note">Warning audio volume is unaffected.</p>
    </Panel>
  )
}
