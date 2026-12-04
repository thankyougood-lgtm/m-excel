import { useState, useEffect } from 'react'
import { parseAndMergeTwoFiles } from '../../lib/import/mergeTeacherFiles'
import { writeRosterXlsx } from '../../export/roster/writeRosterXlsx'
import { formatAcademicYear } from '../../export/roster/academicYear'
import { showToast } from '../../lib/toast'
import './HomePage.css'

interface HomePageProps {
  onOpenAddRecord: () => void
  t: (key: string) => string
}

export function HomePage({ onOpenAddRecord, t }: HomePageProps) {
  const [sem1File, setSem1File] = useState<File | null>(null)
  const [sem2File, setSem2File] = useState<File | null>(null)
  const [isMerging, setIsMerging] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [isInstalled, setIsInstalled] = useState(false)

  useEffect(() => {
    // Aggressive detection of "installed" state
    const checkInstalled = () => {
      // 1. localStorage flag (set when user installs)
      const flagInstalled = localStorage.getItem('markbook-installed') === 'true'
      
      // 2. Standalone display mode (multiple checks)
      const displayModes = [
        window.matchMedia('(display-mode: standalone)').matches,
        window.matchMedia('(display-mode: minimal-ui)').matches,
        window.matchMedia('(display-mode: fullscreen)').matches,
        (window.navigator as any).standalone === true, // iOS
      ]
      const anyStandalone = displayModes.some(Boolean)
      
      
      if (flagInstalled || anyStandalone) {
        setIsInstalled(true)
        return
      }
      
      // If we're not sure, do a delayed re-check
      setTimeout(() => {
        const standalone = window.matchMedia('(display-mode: standalone)').matches
        if (standalone) {
          setIsInstalled(true)
          localStorage.setItem('markbook-installed', 'true')
        }
      }, 500)
    }
    
    checkInstalled()

    // Listen for the browser's install prompt
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)

    // Listen for successful installation
    const installedHandler = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
      localStorage.setItem('markbook-installed', 'true')
    }
    window.addEventListener('appinstalled', installedHandler)

    // Re-check display-mode changes
    const mediaQuery = window.matchMedia('(display-mode: standalone)')
    const mediaListener = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true)
        localStorage.setItem('markbook-installed', 'true')
      }
    }
    mediaQuery.addEventListener('change', mediaListener)

    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener('appinstalled', installedHandler)
      mediaQuery.removeEventListener('change', mediaListener)
    }
  }, [])

  const handleInstallClick = async () => {
    if (installPrompt) {
      // Native prompt available — use it
      installPrompt.prompt()
      const { outcome } = await installPrompt.userChoice
      if (outcome === 'accepted') {
        setInstallPrompt(null)
        setIsInstalled(true)
      }
    } else {
      // No native prompt — show help dialog
      setShowInstallHelp(true)
    }
  }

  const handleMerge = async () => {
    if (!sem1File || !sem2File) {
      showToast('Please select both files.', 'error')
      return
    }
    setIsMerging(true)
    try {
      const result = await parseAndMergeTwoFiles(sem1File, sem2File)
      if (result.error || !result.model) {
        showToast(result.error || 'Failed to merge files.', 'error')
        return
      }
      const buffer = await writeRosterXlsx({
        model: result.model,
        schoolName: 'Merged Roster',
        className: 'Combined Class',
        grade: 'All',
        section: 'All',
        academicYear: formatAcademicYear('2018 EC'),
      })
      const blob = new Blob([buffer.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Merged_Roster_${new Date().toISOString().split('T')[0]}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      showToast(`Merged ${result.model.students.length} students!`, 'success')
      setSem1File(null)
      setSem2File(null)
    } catch (err: any) {
      showToast(err.message || 'Failed to merge files.', 'error')
    } finally {
      setIsMerging(false)
    }
  }

  return (
    <section className="page-panel home-panel">

      {/* Show the install button ONLY if not already installed */}
      {!isInstalled && (
        <button
          onClick={handleInstallClick}
          className="home-install-btn"
          style={{
            background: 'linear-gradient(135deg, #2F5BE0, #4068f0)',
            color: 'white',
            padding: '14px 28px',
            borderRadius: '30px',
            border: 'none',
            fontSize: '1rem',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 6px 20px rgba(47, 91, 224, 0.35)',
            margin: '0 0 16px',
            cursor: 'pointer',
            width: '100%',
            maxWidth: '440px',
            justifyContent: 'center',
            animation: 'pulseInstall 2s ease-in-out infinite',
          }}
        >
          📲 {t('home.installApp') || 'Install App'}
        </button>
      )}

      <div className="home-pro-card" onClick={onOpenAddRecord}>
        <div className="pro-card-icon primary-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <div className="pro-card-content">
          <div className="pro-card-title">{t('home.addTitle') || 'Add new record'}</div>
          <div className="pro-card-subtitle">Academic document</div>
        </div>
      </div>

      <div className="home-pro-card upload-card">
        <div className="pro-card-icon secondary-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
            <path d="M12 12v9"></path>
            <path d="m16 16-4-4-4 4"></path>
          </svg>
        </div>
        <div className="pro-card-content">
          <div className="pro-card-title">{t('home.uploadTitle') || 'Upload semester file'}</div>
          <div className="pro-card-subtitle">Sync / update</div>
        </div>

        <div className="pro-upload-actions">
          <label className={`pro-file-btn ${sem1File ? 'has-file' : ''}`}>
            <span>{sem1File ? sem1File.name : 'Select Semester I File'}</span>
            <input type="file" accept=".xlsx" onChange={(e) => setSem1File(e.target.files?.[0] || null)} />
          </label>
          <label className={`pro-file-btn ${sem2File ? 'has-file' : ''}`}>
            <span>{sem2File ? sem2File.name : 'Select Semester II File'}</span>
            <input type="file" accept=".xlsx" onChange={(e) => setSem2File(e.target.files?.[0] || null)} />
          </label>
          <button type="button" className="pro-merge-btn" onClick={handleMerge} disabled={!sem1File || !sem2File || isMerging}>
            {isMerging ? 'Merging...' : 'Generate Final Roster'}
          </button>
        </div>
      </div>

      {showInstallHelp && (
        <div className="class-dialog-backdrop" onClick={() => setShowInstallHelp(false)} role="presentation">
          <div className="class-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>📲 Install Mark Book</h3>
            <p style={{ marginBottom: '16px', lineHeight: '1.6' }}>
              <strong>On iPhone (Safari):</strong><br />
              1. Tap the Share button (square with up arrow)<br />
              2. Scroll down and tap "Add to Home Screen"<br />
              3. Tap "Add" in the top right
            </p>
            <p style={{ marginBottom: '16px', lineHeight: '1.6' }}>
              <strong>On Android (Chrome):</strong><br />
              1. Tap the 3 dots in the top right<br />
              2. Tap "Install app" or "Add to Home Screen"<br />
              3. Tap "Install"
            </p>
            <div className="dialog-actions">
              <button type="button" className="toolbar-button primary-button" onClick={() => setShowInstallHelp(false)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
