import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export function PWAUpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r) {
      // Check for updates every 30 minutes while the app is open
      if (r) {
        setInterval(() => {
          r.update()
        }, 30 * 60 * 1000)
      }
    },
  })

  const [isUpdating, setIsUpdating] = useState(false)

  if (!needRefresh) return null

  const handleUpdate = async () => {
    setIsUpdating(true)
    await updateServiceWorker(true) // true = reload after update
  }

  return (
    <div className="pwa-update-banner">
      <div className="pwa-banner-content">
        <span className="pwa-banner-icon">🚀</span>
        <div className="pwa-banner-text">
          <strong>New version available!</strong>
          <span>Update now to get the latest features and bug fixes.</span>
        </div>
      </div>
      <div className="pwa-banner-actions">
        <button
          onClick={handleUpdate}
          disabled={isUpdating}
          className="pwa-btn-update"
        >
          {isUpdating ? 'Updating...' : 'Update Now'}
        </button>
      </div>
    </div>
  )
}
