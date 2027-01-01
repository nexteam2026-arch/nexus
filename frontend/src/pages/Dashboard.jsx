import {
  Home,
  Building2,
  Cpu,
  BatteryMedium,
  Radar
} from 'lucide-react'

import { Panel, Badge, Ring } from '../components/ui'
import RobotHero from '../components/RobotHero'
import LiveTalkPanel, { liveTalkVisible } from '../components/LiveTalkPanel'


export default function Dashboard({
  t,
  setMode,
  userMode,
  userRole,
  userNexId,
  apiUrl
}) {
  // Battery percentage and ring colour
  const batteryPercent =
    t.batteryOnline &&
    typeof t.battery === 'number' &&
    Number.isFinite(t.battery)
      ? Math.max(0, Math.min(100, t.battery))
      : null

  const batteryTone =
    batteryPercent === null
      ? 'accent'
      : batteryPercent >= 59
        ? 'accent'
        : batteryPercent >= 10
          ? 'warn'
          : 'critical'

  // Get the mode assigned to the logged-in user
  const lockedMode =
    String(userMode || t.mode || 'house').toLowerCase() === 'office'
      ? 'office'
      : 'house'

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

        </Panel>

        {liveTalkVisible(userNexId) && <LiveTalkPanel apiUrl={apiUrl} />}


{/* Robot battery */}
<Panel title="Battery" icon={BatteryMedium}>
  <div className="battery">

    <Ring
      value={batteryPercent ?? 0}
      tone={batteryTone}
      label={
        batteryPercent === null
          ? '--%'
          : `${Math.round(batteryPercent)}%`
      }
      sub="charge"
      powerUp
    />

    <dl className="kv col">

      <dt>Pack voltage</dt>
      <dd>
        {t.batteryOnline &&
         Number.isFinite(t.batteryVoltage)
          ? `${t.batteryVoltage.toFixed(2)} V`
          : 'Unavailable'}
      </dd>

      <dt>Configuration</dt>
      <dd>12V 7Ah SLA</dd>

      <dt>Connection</dt>
      <dd>
        {t.batteryOnline
          ? 'Live'
          : t.batteryUpdatedAt
            ? 'Stale'
            : 'Waiting for Rover'}
      </dd>

    </dl>
  </div>
</Panel>


      </aside>
    </div>
  )
}
