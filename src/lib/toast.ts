export type ToastType = 'success' | 'error' | 'info'

export function showToast(message: string, type: ToastType = 'success') {
  // Remove any existing toast
  const existing = document.getElementById('markbook-toast')
  if (existing) existing.remove()

  const toast = document.createElement('div')
  toast.id = 'markbook-toast'
  toast.className = `markbook-toast toast-${type}`

  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'
  toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-message">${message}</span>`

  document.body.appendChild(toast)

  // Trigger animation
  requestAnimationFrame(() => toast.classList.add('is-visible'))

  // Auto-remove after 3 seconds
  setTimeout(() => {
    toast.classList.remove('is-visible')
    setTimeout(() => toast.remove(), 300)
  }, 3000)
}
