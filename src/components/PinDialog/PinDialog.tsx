import { useState } from 'react'
import './PinDialog.css'

type Mode = 'set' | 'remove'

interface PinDialogProps {
  mode: Mode
  onClose: () => void
  onSuccess: () => void
}

export function PinDialog({ mode, onClose, onSuccess }: PinDialogProps) {
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [error, setError] = useState('')

  const handleDigit = (digit: string) => {
    setError('')
    if (mode === 'set') {
      if (pin.length < 4) {
        const next = pin + digit
        setPin(next)
        if (next.length === 4) setTimeout(() => focusConfirm(), 100)
      } else if (confirmPin.length < 4) {
        setConfirmPin(confirmPin + digit)
      }
    } else {
      if (pin.length < 4) setPin(pin + digit)
    }
  }

  const focusConfirm = () => {
    // just a helper for UX, no focus actually needed
  }

  const handleDelete = () => {
    setError('')
    if (mode === 'set') {
      if (confirmPin.length > 0) setConfirmPin(confirmPin.slice(0, -1))
      else setPin(pin.slice(0, -1))
    } else {
      setPin(pin.slice(0, -1))
    }
  }

  const handleSave = async () => {
    if (mode === 'set') {
      if (pin.length !== 4) return setError('PIN must be 4 digits')
      if (confirmPin.length !== 4) return setError('Confirm PIN first')
      if (pin !== confirmPin) return setError('PINs do not match')
      
      const { setAppPin } = await import('../../lib/appLock')
      await setAppPin(pin)
      onSuccess()
    } else {
      if (pin.length !== 4) return setError('Enter your 4-digit PIN')
      
      const { verifyPin, removeAppPin } = await import('../../lib/appLock')
      const valid = await verifyPin(pin)
      if (!valid) return setError('Incorrect PIN')
      
      removeAppPin()
      onSuccess()
    }
  }

  const currentPin = mode === 'set' ? (pin.length === 4 ? confirmPin : pin) : pin
  const isConfirming = mode === 'set' && pin.length === 4

  return (
    <div className="pin-dialog-backdrop" onClick={onClose} role="presentation">
      <div className="pin-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>{mode === 'set' ? '🔒 Set App PIN' : '🔓 Remove App Lock'}</h3>
        <p className="pin-dialog-sub">
          {mode === 'set'
            ? (isConfirming ? 'Confirm your PIN' : 'Choose a 4-digit PIN')
            : 'Enter your current PIN'}
        </p>

        <div className={`pin-dots ${error ? 'error' : ''}`}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} className={`pin-dot ${i < currentPin.length ? 'filled' : ''}`} />
          ))}
        </div>

        {error && <p className="pin-error">{error}</p>}

        <div className="pin-keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
            <button key={d} className="pin-key" onClick={() => handleDigit(d)}>{d}</button>
          ))}
          <div />
          <button className="pin-key" onClick={() => handleDigit('0')}>0</button>
          <button className="pin-key delete" onClick={handleDelete}>⌫</button>
        </div>

        <div className="pin-actions">
          <button type="button" className="toolbar-button" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="toolbar-button primary-button"
            onClick={() => void handleSave()}
            disabled={isConfirming ? confirmPin.length !== 4 : pin.length !== 4}
          >
            {mode === 'set' ? (isConfirming ? 'Save PIN' : 'Next') : 'Remove Lock'}
          </button>
        </div>
      </div>
    </div>
  )
}
