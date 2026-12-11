import {
  Home,
  Building2,
  Cpu,
  BatteryMedium,
  Radar,
  Gamepad2,
  ExternalLink
} from 'lucide-react'

import { Panel, Badge, Ring } from '../components/ui'
import RobotHero from '../components/RobotHero'

const REMOTE_URL = import.meta.env.VITE_REMOTE_URL

export default function Dashboard({
  t,
  setMode,
  userMode,
  userRole
}) {
  const isAdmin = userRole === 'admin'
  const low = t.battery < 20

  // Get the mode assigned to the logged-in user
  const lockedMode =
    String(userMode || t.mode || 'house').toLowerCase() === 'office'
      ? 'office'
      : 'house'

  // Open NEXUS Remote Control
  const openRemoteControl = () => {
    window.open(
      REMOTE_URL,
      '_blank',
      'noopener,noreferrer'
    )
  }

  return (
    <div className="grid-dash">

      {/* Robot display */}
      <Panel className="stage">
        <RobotHero state={t.state} />
      </Panel>

      <aside className="stack">

        {/* Robot mode */}
        <Panel title="Robot mode" icon={Cpu}>
          <div
            className="seg"
            role="radiogroup"
            aria-label="Robot mode"
          >
            {[
              ['house', Home, 'House'],
              ['office', Building2, 'Office']
            ].map(([id, Icon, label]) => {
              const selected = lockedMode === id

              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled
                  className={selected ? 'on' : ''}
                  title="Mode is locked to your account"
                >
                  <Icon size={16} />
                  {label}
                </button>
              )
            })}
          </div>

          <dl className="kv">
            <dt>Current mode</dt>
            <dd>
              {lockedMode === 'house' ? 'House' : 'Office'}
            </dd>
          </dl>
        </Panel>

        {/* Robot status */}
        <Panel title="Robot status" icon={Radar}>
          <dl className="kv">
            <dt>Connection</dt>
            <dd>
              <Badge tone={t.online ? 'ok' : 'critical'}>
                {t.online ? 'Online' : 'Offline'}
              </Badge>
            </dd>
          </dl>
          {t.online && !t.sensorOnline && (
  <p className="muted" role="status">
    Connected — waiting for fresh sensor data.
  </p>
)}

          {/* Remote Control Button */}
          {isAdmin && REMOTE_URL && (
            <button
              type="button"
              className="btn"
              onClick={openRemoteControl}
              style={{
                width: '100%',
                marginTop: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px'
              }}
            >
              <Gamepad2 size={18} />
              Remote Control
              <ExternalLink size={14} />
            </button>
          )}

        </Panel>

        {/* Robot battery */}
        <Panel title="Battery" icon={BatteryMedium}>
          <div className="battery">
            <Ring
              value={t.battery}
              tone={low ? 'critical' : 'accent'}
              label={`${Math.round(t.battery)}%`}
              sub="charge"
            />

            <dl className="kv col">
              <dt>Pack voltage</dt>
              <dd>{t.voltage.toFixed(1)} V</dd>

              <dt>Configuration</dt>
              <dd>3S2P Li-ion</dd>
            </dl>
          </div>
        </Panel>

      </aside>
    </div>
  )
}