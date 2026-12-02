import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import en from './i18n/en.json'
import am from './i18n/am.json'
import om from './i18n/om.json'
import { db } from './db/db'
import * as settingsRepo from './db/repositories/settingsRepo'
import { createSampleData } from './db/sampleData'
import { AddRecordPage } from './pages/AddRecord/AddRecordPage'
import { AttendancePage } from './pages/Attendance/AttendancePage'
import { HomePage } from './pages/Home/HomePage'
import { PWAUpdateBanner } from './components/PWAUpdateBanner'
import { LockScreen } from './components/LockScreen/LockScreen'
import { PinDialog } from './components/PinDialog/PinDialog'
import { isAppLocked } from './lib/appLock'
import { showToast } from './lib/toast'
import './theme.css'

const AnalyticsPage = lazy(() =>
  import('./pages/Analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)

type Language = 'en' | 'am' | 'om'
type ThemeMode = 'light' | 'dark'
type PageKey = 'home' | 'addRecord' | 'attendance' | 'analytics' | 'settings'

type NavItem = {
  key: PageKey
  labelKey: string
  icon: 'home' | 'plus' | 'calendar' | 'chart' | 'settings'
}

const navItems: NavItem[] = [
  { key: 'home', labelKey: 'nav.home', icon: 'home' },
  { key: 'addRecord', labelKey: 'nav.dataPlus', icon: 'plus' },
  { key: 'attendance', labelKey: 'nav.attendance', icon: 'calendar' },
  { key: 'analytics', labelKey: 'nav.analytics', icon: 'chart' },
  { key: 'settings', labelKey: 'nav.settings', icon: 'settings' },
]

const translations = {
  en: en as Record<string, string>,
  am: am as Record<string, string>,
  om: om as Record<string, string>,
}

function App() {
  const [page, setPage] = useState<PageKey>('home')
  const [isLocked, setIsLocked] = useState(() => isAppLocked())
  const [pinDialogMode, setPinDialogMode] = useState<'set' | 'remove' | null>(null)

  // Track page views with GoatCounter
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).goatcounter) {
      (window as any).goatcounter.count({
        path: '/' + page,
        title: page,
      })
    }
  }, [page])

  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLElement>(null)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('markbook-language')
    return saved === 'am' || saved === 'om' ? saved : 'en'
  })
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('markbook-theme')
    return saved === 'dark' ? 'dark' : 'light'
  })
  const [storageStatus, setStorageStatus] = useState({ supported: false, persisted: false })

  useEffect(() => {
    void db.open()
    void (async () => {
      const status = await settingsRepo.storageStatus()
      setStorageStatus(status)
      if (status.supported && !status.persisted) {
        const persisted = await settingsRepo.persistStorage()
        setStorageStatus({ supported: status.supported, persisted })
      }
    })()
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('theme-dark', theme === 'dark')
    document.documentElement.style.colorScheme = theme
    localStorage.setItem('markbook-theme', theme)
  }, [theme])

  useEffect(() => {
    const targetLang = language === 'am' ? 'am' : language === 'om' ? 'om' : 'en'
    document.documentElement.lang = targetLang
    localStorage.setItem('markbook-language', language)
  }, [language])

  useEffect(() => {
    const handleExportStatus = (event: Event) => {
      const customEvent = event as CustomEvent<{ exporting?: boolean }>
      if (typeof customEvent.detail?.exporting === 'boolean') {
        setIsExporting(customEvent.detail.exporting)
      }
    }
    window.addEventListener('markbook:export-status', handleExportStatus)
    return () => {
      window.removeEventListener('markbook:export-status', handleExportStatus)
    }
  }, [])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (aboutOpen) {
          setAboutOpen(false)
          return
        }
        if (exportMenuOpen) {
          setExportMenuOpen(false)
          return
        }
        if (menuOpen) setMenuOpen(false)
      }
    }

    const handlePopState = () => {
      if (aboutOpen) {
        setAboutOpen(false)
        return
      }
      if (exportMenuOpen) {
        setExportMenuOpen(false)
        return
      }
      if (menuOpen) {
        setMenuOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)
    window.addEventListener('popstate', handlePopState)

    return () => {
      window.removeEventListener('keydown', handleEscape)
      window.removeEventListener('popstate', handlePopState)
    }
  }, [menuOpen, exportMenuOpen, aboutOpen])

  // Apply inert attribute to hamburger menu when closed
  useEffect(() => {
    const el = menuRef.current
    if (!el) return
    if (menuOpen) {
      el.removeAttribute('inert')
    } else {
      el.setAttribute('inert', '')
    }
  }, [menuOpen])

  useEffect(() => {
    if (!exportMenuOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target && !target.closest('.export-menu-wrap')) {
        setExportMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleClickOutside)
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside)
    }
  }, [exportMenuOpen])

  const t = (key: string) => translations[language][key] ?? key

  const showExport = page === 'addRecord' || page === 'attendance' || page === 'analytics'

  const menuLinks = useMemo<Array<{ labelKey: string; target: PageKey }>>(
    () => [
      { labelKey: 'nav.home', target: 'home' },
      { labelKey: 'nav.dataPlus', target: 'addRecord' },
      { labelKey: 'nav.attendance', target: 'attendance' },
      { labelKey: 'nav.analytics', target: 'analytics' },
      { labelKey: 'nav.settings', target: 'settings' },
    ],
    [],
  )

  const openMenu = () => setMenuOpen(true)
  const closeMenu = () => setMenuOpen(false)

  const handleExportRequest = (format: 'csv' | 'xlsx' | 'pdf') => {
    setExportMenuOpen(false)
    window.dispatchEvent(new CustomEvent('markbook:export', { detail: { format } }))
  }

  const handleRosterExportRequest = (format: 'csv' | 'xlsx' | 'pdf') => {
    setExportMenuOpen(false)
    window.dispatchEvent(new CustomEvent('markbook:roster-export', { detail: { format } }))
  }

  const handleMenuSelect = (target: PageKey) => {
    setPage(target)
    closeMenu()
    setExportMenuOpen(false)
  }

  if (isLocked) {
    return <LockScreen onUnlock={() => setIsLocked(false)} />
  }

  return (
    <div className="app-shell min-h-screen bg-[var(--bg-page)] text-[var(--text)]">
      <header className="top-bar">
        <div className="top-bar-left">
          {showExport && (
            <div className="export-menu-wrap">
              <button
                type="button"
                className="export-button icon-button"
                aria-label={t('menu.export')}
                aria-expanded={exportMenuOpen}
                disabled={isExporting}
                onClick={() => setExportMenuOpen((current) => !current)}
              >
                {isExporting ? (
                  <span>{t('export.loading')}</span>
                ) : (
                  <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>{t('menu.export')}</span>
                  </>
                )}
              </button>
              <div className={`export-menu ${exportMenuOpen ? 'is-open' : ''}`} role="menu" aria-label={t('menu.export')}>
                <button type="button" className="menu-link" onClick={() => handleExportRequest('xlsx')}>
                  {t('export.excel')}
                </button>
                <button type="button" className="menu-link" onClick={() => handleExportRequest('csv')}>
                  {t('export.csv')}
                </button>
                {page === 'addRecord' && (
                  <>
                    <div className="menu-divider" />
                    <button type="button" className="menu-link" onClick={() => handleRosterExportRequest('xlsx')}>
                      {t('export.rosterXlsx')}
                    </button>
                    <button type="button" className="menu-link" onClick={() => handleRosterExportRequest('csv')}>
                      {t('export.rosterCsv')}
                    </button>
                    <button type="button" className="menu-link" onClick={() => handleRosterExportRequest('pdf')}>
                      {t('export.rosterPdf')}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="hamburger-button"
          onClick={openMenu}
          aria-label={t('nav.settings')}
          aria-expanded={menuOpen}
        >
          <span />
          <span />
          <span />
        </button>
      </header>

      <div
        className={`menu-overlay ${menuOpen ? 'is-open' : ''}`}
        onClick={closeMenu}
        aria-hidden={!menuOpen}
      />

      <aside ref={menuRef} className={`hamburger-menu ${menuOpen ? 'is-open' : ''}`} aria-hidden={!menuOpen}>
        {menuLinks.map((item) => (
          <button
            key={item.target}
            type="button"
            className="menu-link"
            onClick={() => handleMenuSelect(item.target)}
          >
            {t(item.labelKey)}
          </button>
        ))}
        <div className="menu-divider" />
        <button type="button" className="menu-link disabled" disabled>
          {t('menu.backupRestore')}
        </button>
        <button
          type="button"
          className="menu-link"
          onClick={() => {
            closeMenu()
            setAboutOpen(true)
          }}
        >
          {t('menu.about')}
        </button>
      </aside>

      <main className="content-area">
        {page === 'home' && <HomePage onOpenAddRecord={() => setPage('addRecord')} t={t} />}

        {page === 'addRecord' && <AddRecordPage />}
        {page === 'attendance' && <AttendancePage />}
        {page === 'analytics' && (
          <Suspense fallback={<div className="page-panel"><div className="placeholder-card"><p>{t('analytics.loading')}</p></div></div>}>
            <AnalyticsPage />
          </Suspense>
        )}

        {page === 'settings' && (
          <section className="page-panel">
            <div className="page-card settings-card">
              <div className="setting-row">
                <label htmlFor="darkMode-toggle">{t('settings.darkMode')}</label>
                <button
                  id="darkMode-toggle"
                  type="button"
                  className={`toggle-switch ${theme === 'dark' ? 'is-on' : ''}`}
                  aria-checked={theme === 'dark'}
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                >
                  <span />
                </button>
              </div>

              <div className="setting-row stacked">
                <label>{t('settings.language')}</label>
                <div className="toggle-group language-toggle-group">
                  <button
                    type="button"
                    className={`toggle-btn ${language === 'en' ? 'is-active' : ''}`}
                    onClick={() => setLanguage('en')}
                  >
                    {t('settings.language.en')}
                  </button>
                  <button
                    type="button"
                    className={`toggle-btn ${language === 'am' ? 'is-active' : ''}`}
                    onClick={() => setLanguage('am')}
                  >
                    {t('settings.language.am')}
                  </button>
                  <button
                    type="button"
                    className={`toggle-btn ${language === 'om' ? 'is-active' : ''}`}
                    onClick={() => setLanguage('om')}
                  >
                    {t('settings.language.om')}
                  </button>
                </div>
              </div>

              <div className="setting-row stacked">
                <label>Storage</label>
                <span className="setting-status">
                  {storageStatus.supported
                    ? storageStatus.persisted
                      ? 'Persisted'
                      : 'Not persisted'
                    : 'Unsupported'}
                </span>
              </div>

              
              <div className="setting-row stacked" style={{ marginTop: '16px', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
                <label>🔒 App Lock (PIN)</label>
                <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '8px', lineHeight: '1.4' }}>
                  Protect your data with a 4-digit PIN. You will need it every time you open the app.
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="toolbar-button primary-button"
                    onClick={() => setPinDialogMode('set')}
                  >
                    Set PIN
                  </button>
                  <button
                    type="button"
                    className="toolbar-button"
                    onClick={() => setPinDialogMode('remove')}
                  >
                    Remove PIN
                  </button>
                </div>
              </div>

              <div className="setting-row stacked" style={{ marginTop: '20px', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
                <label>📲 {t('home.installApp')}</label>
                <span className="setting-status" style={{ fontSize: '0.8rem', lineHeight: '1.4' }}>
                  {t('settings.installHint')}
                </span>
              </div>

              {import.meta.env.DEV && (
                <button
                  type="button"
                  className="sample-button"
                  onClick={async () => {
                    await createSampleData()
                  }}
                >
                  Create sample data
                </button>
              )}
            </div>
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {navItems.map((item) => {
          const isActive = page === item.key

          return (
            <button
              key={item.key}
              type="button"
              className={`nav-button ${isActive ? 'is-active' : ''}`}
              onClick={() => setPage(item.key)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="nav-icon">{renderIcon(item.icon, isActive)}</span>
              <span className="nav-label">{t(item.labelKey)}</span>
            </button>
          )
        })}
      </nav>

      {aboutOpen && (
            <div
              className="class-dialog-backdrop"
              onClick={() => setAboutOpen(false)}
              role="presentation"
            >
              <div
                className="class-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="about-dialog-title"
                onClick={(event) => event.stopPropagation()}
              >
                <h3 id="about-dialog-title">{t('about.title')}</h3>
                <p className="text-sm font-semibold text-[var(--navy)]">
                  {t('about.version')}: 1.0
                </p>
                <p className="text-sm text-[var(--muted)] leading-relaxed" style={{ marginBottom: '16px' }}>
                  {t('about.description')}
                </p>
                
                <div className="help-manual-scroll">
                  <div className="help-section">
                    <h4>{t('about.sec1Title')}</h4>
                    <p>{t('about.sec1P1')}</p>
                    <p>{t('about.sec1P2')}</p>
                    <p>{t('about.sec1P3')}</p>
                    <p>{t('about.sec1P4')}</p>
                    <p>{t('about.sec1P5')}</p>
                    <p style={{ color: 'var(--primary)', fontWeight: 700 }}>{t('about.sec1P6')}</p>
                  </div>
                  
                  <div className="help-section">
                    <h4>{t('about.sec2Title')}</h4>
                    <p>{t('about.sec2P1')}</p>
                  </div>

                  <div className="help-section">
                    <h4>{t('about.sec3Title')}</h4>
                    <p>{t('about.sec3P1')}</p>
                    <p>{t('about.sec3P2')}</p>
                    <p>{t('about.sec3P3')}</p>
                  </div>

                  <div className="help-section">
                    <h4>{t('about.sec4Title')}</h4>
                    <p>{t('about.sec4P1')}</p>
                    <p>{t('about.sec4P2')}</p>
                    <p>{t('about.sec4P3')}</p>
                  </div>

                  <div className="help-section">
                    <h4>{t('about.sec5Title')}</h4>
                    <p>{t('about.sec5P1')}</p>
                    <p>{t('about.sec5P2')}</p>
                  </div>

                  <div className="help-section">
                    <h4>{t('about.sec6Title')}</h4>
                    <p>{t('about.sec6P1')}</p>
                    <p>{t('about.sec6P2')}</p>
                    <p>{t('about.sec6P3')}</p>
                  </div>

                  <div className="help-section">
                    <h4>{t('about.sec7Title')}</h4>
                    <p>{t('about.sec7P1')}</p>
                    <p>{t('about.sec7P2')}</p>
                  </div>
                </div>
                
                <div className="dialog-actions">
                  <button
                    type="button"
                    className="toolbar-button primary-button"
                    onClick={() => setAboutOpen(false)}
                  >
                    {t('about.close')}
                  </button>
                </div>
              </div>
            </div>
          )}
          <PWAUpdateBanner />
      {pinDialogMode && (
        <PinDialog
          mode={pinDialogMode}
          onClose={() => setPinDialogMode(null)}
          onSuccess={() => {
            setPinDialogMode(null)
            showToast(pinDialogMode === 'set' ? 'PIN set successfully!' : 'PIN removed successfully!', 'success')
          }}
        />
      )}
    </div>
  )
}

function renderIcon(icon: NavItem['icon'], active: boolean) {
  const sharedProps = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: active ? 'var(--navy)' : 'var(--muted)',
    stroke: active ? 'var(--navy)' : 'var(--muted)',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  switch (icon) {
    case 'home':
      return (
        <svg {...sharedProps}>
          <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8.5Z" fill={active ? 'var(--navy)' : 'var(--muted)'} stroke="none" />
        </svg>
      )
    case 'plus':
      return (
        <svg {...sharedProps}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...sharedProps}>
          <rect x="3" y="5" width="18" height="16" rx="2" fill="none" />
          <path d="M8 3v4M16 3v4M3 9h18" />
          <circle cx="8" cy="14" r="1.2" fill={active ? 'var(--navy)' : 'var(--muted)'} stroke="none" />
          <circle cx="12" cy="14" r="1.2" fill={active ? 'var(--navy)' : 'var(--muted)'} stroke="none" />
          <circle cx="16" cy="14" r="1.2" fill={active ? 'var(--navy)' : 'var(--muted)'} stroke="none" />
        </svg>
      )
    case 'chart':
      return (
        <svg {...sharedProps}>
          <path d="M5 18V9M12 18V5M19 18v-8" />
          <path d="M3 18h18" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...sharedProps}>
          <path d="M12 8.5A3.5 3.5 0 1 1 12 15.5A3.5 3.5 0 0 1 12 8.5Z" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.86l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15.82 20a1.7 1.7 0 0 0-1 .49 1.7 1.7 0 0 0-.4 1.12V22a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9.4 20a1.7 1.7 0 0 0-1-.49 1.7 1.7 0 0 0-1.12.4l-.06.06A2 2 0 1 1 4.4 17.1l.06-.06A1.7 1.7 0 0 0 5 15.82a1.7 1.7 0 0 0-.49-1 1.7 1.7 0 0 0-1.12-.4H3.3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 5 9.4a1.7 1.7 0 0 0 .49-1 1.7 1.7 0 0 0-.4-1.12l-.06-.06A2 2 0 1 1 7.8 4.4l.06.06A1.7 1.7 0 0 0 9.18 5a1.7 1.7 0 0 0 1-.49 1.7 1.7 0 0 0 .4-1.12V3.3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 14.6 5a1.7 1.7 0 0 0 1 .49 1.7 1.7 0 0 0 1.12-.4l.06-.06A2 2 0 1 1 19.6 7.8l-.06.06A1.7 1.7 0 0 0 19 9.18a1.7 1.7 0 0 0 .49 1 1.7 1.7 0 0 0 1.12.4h.09a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19 14.6Z" fill="none" />
        </svg>
      )
    default:
      return null
  }
}

export default App
