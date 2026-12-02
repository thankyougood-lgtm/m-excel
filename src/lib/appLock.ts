// Hash the PIN so it's not stored in plain text
export async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(pin)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

export function isAppLocked(): boolean {
  return localStorage.getItem('markbook-lock-hash') !== null
}

export async function setAppPin(pin: string): Promise<void> {
  const hash = await hashPin(pin)
  localStorage.setItem('markbook-lock-hash', hash)
}

export function removeAppPin(): void {
  localStorage.removeItem('markbook-lock-hash')
}

export async function verifyPin(pin: string): Promise<boolean> {
  const storedHash = localStorage.getItem('markbook-lock-hash')
  if (!storedHash) return true // No lock set
  const inputHash = await hashPin(pin)
  return storedHash === inputHash
}
