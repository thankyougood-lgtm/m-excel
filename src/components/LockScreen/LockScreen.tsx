import { useState } from 'react'
import { verifyPin } from '../../lib/appLock'
import './LockScreen.css'

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)

  const handleDigit = (digit: string) => {
    if (pin.length < 4) {
      const next = pin + digit
      setPin(next)
      setError(false)
      if (next.length === 4) {
        void checkPin(next)
      }
    }
  }

  const checkPin = async (pinToCheck: string) => {
    const valid = await verifyPin(pinToCheck)
    if (valid) {
      onUnlock()
    } else {
      setError(true)
      setPin('')
    }
  }

  const handleDelete = () => {
    setPin(pin.slice(0, -1))
    setError(false)
  }

  return (
    <div className="lock-screen">
      <div className="lock-header">
        <h1>🔒 Mark Book</h1>
        <p>Enter your PIN to unlock</p>
      </div>

      <div className={`lock-dots ${error ? 'error' : ''}`}>
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`lock-dot ${i < pin.length ? 'filled' : ''}`} />
        ))}
      </div>

      {error && <p className="lock-error">Incorrect PIN. Try again.</p>}

      <div className="lock-keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
          <button key={d} className="lock-key" onClick={() => handleDigit(d)}>{d}</button>
        ))}
        <div />
        <button className="lock-key" onClick={() => handleDigit('0')}>0</button>
        <button className="lock-key delete" onClick={handleDelete}>⌫</button>
      </div>
    </div>
  )
}
