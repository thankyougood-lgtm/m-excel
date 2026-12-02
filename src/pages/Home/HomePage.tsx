import { useState } from 'react'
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

  const handleMerge = async () => {
    if (!sem1File || !sem2File) {
      showToast('Please select both Semester I and Semester II files.', 'error')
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

      const blob = new Blob([buffer.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Merged_Roster_${new Date().toISOString().split('T')[0]}.xlsx`
      a.click()
      URL.revokeObjectURL(url)

      showToast(`Merged ${result.model.students.length} students successfully!`, 'success')
      setSem1File(null)
      setSem2File(null)
    } catch (err: any) {
      console.error(err)
      showToast(err.message || 'Failed to merge files.', 'error')
    } finally {
      setIsMerging(false)
    }
  }

  return (
    <section className="page-panel home-panel">
      {/* 1. Add Record Card */}
      <div className="home-pro-card" onClick={onOpenAddRecord}>
        <div className="pro-card-icon primary-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>
        <div className="pro-card-content">
          <div className="pro-card-title">{t('home.addTitle')}</div>
          <div className="pro-card-subtitle">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
            {t('home.addDesc')}
          </div>
        </div>
      </div>

      {/* 2. Upload & Merge Card */}
      <div className="home-pro-card upload-card">
        <div className="pro-card-icon secondary-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path>
            <path d="M12 12v9"></path>
            <path d="m16 16-4-4-4 4"></path>
          </svg>
        </div>
        <div className="pro-card-content">
          <div className="pro-card-title">{t('home.uploadTitle')}</div>
          <div className="pro-card-subtitle">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path>
              <path d="M21 3v5h-5"></path>
            </svg>
            {t('home.uploadDesc')}
          </div>
        </div>

        <div className="pro-upload-actions">
          <label className={`pro-file-btn ${sem1File ? 'has-file' : ''}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
            </svg>
            <span>{sem1File ? sem1File.name : 'Select Semester I File'}</span>
            <input type="file" accept=".xlsx" onChange={(e) => setSem1File(e.target.files?.[0] || null)} />
          </label>

          <label className={`pro-file-btn ${sem2File ? 'has-file' : ''}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"></path>
            </svg>
            <span>{sem2File ? sem2File.name : 'Select Semester II File'}</span>
            <input type="file" accept=".xlsx" onChange={(e) => setSem2File(e.target.files?.[0] || null)} />
          </label>

          <button
            type="button"
            className="pro-merge-btn"
            onClick={handleMerge}
            disabled={!sem1File || !sem2File || isMerging}
          >
            {isMerging ? 'Merging...' : 'Generate Final Roster'}
          </button>
        </div>
      </div>
    </section>
  )
}
