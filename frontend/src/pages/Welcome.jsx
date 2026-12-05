import { ArrowRight, Bot } from 'lucide-react'
import logo from '/imgs/logo.png'
import { AdminLoginButton } from '../components/AdminLoginButton'

export default function Welcome({ onLogin, onAddRobot, onAdminLogin }) {
  return (
    <main className="auth-screen welcome-screen">
      <section className="auth-wrap welcome-wrap">
        <div className="auth-card welcome-card">
          <div className="auth-brand auth-brand-inside">
            <img src={logo} alt="NEXUS Logo" className="auth-logo-image" />
            <p>Bridging Safety, Sensing &amp; Security</p>
          </div>

          <div className="welcome-actions">
            <button className="auth-submit" onClick={onLogin} type="button">
              LOGIN <ArrowRight size={18} />
            </button>
            <button className="welcome-add-robot" onClick={onAddRobot} type="button">
              <Bot size={19} /> ADD A ROBOT <ArrowRight size={18} />
            </button>
            <AdminLoginButton onAdminLogin={onAdminLogin} />
          </div>
        </div>
        <p className="auth-foot">NEXUS CONTROL SYSTEM <span>•</span> DASHBOARD ACCESS</p>
      </section>
    </main>
  )
}