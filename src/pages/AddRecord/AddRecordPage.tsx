import { useEffect, useMemo, useRef, useState } from 'react'
import { SheetTabs } from '../../components/Sheets/SheetTabs'
import type { MarkBookClass, Semester, StudentRow, SubjectRow } from '../../db/db'
import * as classRepo from '../../db/repositories/classRepo'
import * as scoreRepo from '../../db/repositories/scoreRepo'
import * as studentRepo from '../../db/repositories/studentRepo'
import * as subjectRepo from '../../db/repositories/subjectRepo'
import * as studentSemesterRepo from '../../db/repositories/studentSemesterRepo'
import * as attendanceRepo from '../../db/repositories/attendanceRepo'
import { exportData } from '../../export'
import { buildRoster } from '../../export/roster/buildRoster'
import { autoMapSubjects } from '../../export/roster/autoMapSubjects'
import { auditRoster } from '../../export/roster/auditRoster'
import { writeRosterXlsx } from '../../export/roster/writeRosterXlsx'
import { writeRosterCsv } from '../../export/roster/writeRosterCsv'
import { formatAcademicYear } from '../../export/roster/academicYear'
import { RosterSetupDialog } from './RosterSetupDialog'
import type { ExportColumn, ExportPayload, ExportStudentRow } from '../../export/types'
import en from '../../i18n/en.json'
import am from '../../i18n/am.json'
import om from '../../i18n/om.json'
import { showToast } from '../../lib/toast'

// ---- Serial-number column detection (skip "NO", "S/N", "Serial", ...) ----
const normHeader = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
    .replace(/\s*\/\s*\d+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const SERIAL_HEADERS = new Set([
  'no', 'n0', 'num', 'number', 'nr', 'sn', 'serial', 'serialno',
  'serialnumber', 'ser', 'seq', 'ቁ', 'ተቁ',
])

const isSerialHeader = (v: unknown): boolean => {
  const compact = normHeader(v).replace(/[^\p{L}\p{N}]/gu, '')
  return SERIAL_HEADERS.has(compact) || compact.startsWith('serial')
}

const looksLikeRowNumbers = (rows: any[][], col: number, fromRow: number): boolean => {
  const vals: number[] = []
  for (let r = fromRow; r < rows.length && vals.length < 8; r++) {
    const raw = rows[r]?.[col]
    if (raw === '' || raw == null) continue
    const n = Number(String(raw).trim())
    if (!Number.isInteger(n)) return false
    vals.push(n)
  }
  if (vals.length < 3 || (vals[0] !== 0 && vals[0] !== 1)) return false
  return vals.every((v, i) => i === 0 || v === vals[i - 1] + 1)
}


const dictionaries = {
  en: en as Record<string, string>,
  am: am as Record<string, string>,
  om: om as Record<string, string>,
}
type Locale = keyof typeof dictionaries
type SaveState = 'saved' | 'saving' | 'retry'
type CellValue = number | string | null

function getLocale(): Locale {
  const saved = localStorage.getItem('markbook-language')
  return saved === 'am' || saved === 'om' ? saved : 'en'
}
function getText(key: string) {
  return dictionaries[getLocale()][key] ?? key
}


function MetaCell({
  value, onChange, type = 'text', inputMode, className = '', press, consume,
}: {
  value: string | number
  onChange: (v: string) => void
  type?: string
  inputMode?: 'text' | 'numeric' | 'decimal'
  className?: string
  press: React.HTMLAttributes<HTMLTableCellElement>
  consume: () => boolean
}) {
  const [editing, setEditing] = useState(false)
  return (
    <td className={`grid-cell press-zone ${className}`} {...press}
        onClick={() => { if (!consume()) setEditing(true) }}>
      {editing ? (
        <input className="inline-grid-input" type={type} inputMode={inputMode} autoFocus
               value={value} onChange={(e) => onChange(e.target.value)}
               onBlur={() => setEditing(false)} />
      ) : (
        <div className="meta-display">{value === '' ? '\u00A0' : value}</div>
      )}
    </td>
  )
}

export function AddRecordPage() {
  const [classes, setClasses] = useState<MarkBookClass[]>([])
  const [selectedClassId, setSelectedClassId] = useState<number | null>(() => {
    const saved = localStorage.getItem('markbook-selected-sheet')
    if (!saved) return null
    const classId = Number(saved.split('-')[0])
    return Number.isFinite(classId) && classId > 0 ? classId : null
  })
  const [semester, setSemester] = useState<Semester>(() => {
    const saved = localStorage.getItem('markbook-selected-sheet')
    if (!saved) return 1
    return Number(saved.split('-')[1]) === 2 ? 2 : 1
  })

  const [students, setStudents] = useState<StudentRow[]>([])
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [scores, setScores] = useState<Record<number, Record<number, CellValue>>>({})
  const [remarks, setRemarks] = useState<Record<number, string | null>>({})

  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [createClassOpen, setCreateClassOpen] = useState(false)
  const [columnDialogOpen, setColumnDialogOpen] = useState(false)
  const [pasteDialogOpen, setPasteDialogOpen] = useState(false)
  const importExcelRef = useRef<HTMLInputElement>(null)
  const [pasteText, setPasteText] = useState('')
  const [rosterDialogOpen, setRosterDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'student' | 'subject' | 'class'; id: number; name: string } | null>(null)
  const [alertState, setAlertState] = useState<{ title: string; message: string } | null>(null)

  const [columnForm, setColumnForm] = useState({ name: '', maxScore: 100 })
  const [createClassForm, setCreateClassForm] = useState({
    schoolName: '',
    grade: '',
    section: 'A',
    semester: 1 as Semester,
    academicYear: getText('addRecord.defaultYear'),
  })

  const [columnWidths] = useState<Record<string, number>>({
    no: 48, name: 140, sex: 64, age: 64, sem: 80, total: 88,
  })

  const isMountedRef = useRef(true)
    const LONG_PRESS_MS = 550
  const MOVE_TOLERANCE = 10
  const pressTimerRef = useRef<number | null>(null)
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const longPressFiredRef = useRef(false)

  const cancelPress = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
    pressOriginRef.current = null
  }

  const consumeLongPress = () => {
    const fired = longPressFiredRef.current
    longPressFiredRef.current = false
    return fired
  }

  const startPress = (target: { type: 'student' | 'subject'; id: number; name: string }, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    cancelPress()
    longPressFiredRef.current = false
    pressOriginRef.current = { x: e.clientX, y: e.clientY }
    pressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true
      navigator.vibrate?.(30)
      setDeleteTarget(target)
      pressTimerRef.current = null
    }, LONG_PRESS_MS)
  }

  const movePress = (e: React.PointerEvent) => {
    const o = pressOriginRef.current
    if (!o) return
    if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > MOVE_TOLERANCE) cancelPress()
  }

  const pressProps = (target: { type: 'student' | 'subject'; id: number; name: string }) => ({
    onPointerDown: (e: React.PointerEvent) => startPress(target, e),
    onPointerMove: movePress,
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault()
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      cancelPress()
      setDeleteTarget(target)
    },
  })
  const studentsRef = useRef(students)
  const scoresRef = useRef(scores)
  const remarksRef = useRef(remarks)

  // Keep refs in sync with state
  useEffect(() => { studentsRef.current = students }, [students])
  useEffect(() => { scoresRef.current = scores }, [scores])
  useEffect(() => { remarksRef.current = remarks }, [remarks])
  const abortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      cancelPress()
      if (abortControllerRef.current) abortControllerRef.current.abort()
    }
  }, [])

  const activeClass = classes.find((item) => item.id === selectedClassId) ?? null

  const sheetTabs = useMemo(() => {
    const tabs = []
    for (const item of classes) {
      const semesters = Array.isArray(item.openSemesters) ? item.openSemesters : [1]
      for (const sem of semesters) {
        const label = Number(sem) === 1 ? getText('semester.short.i') : getText('semester.short.ii')
        tabs.push({
          id: (item.id ?? 0) * 10 + Number(sem),
          label: `${item.name} · ${label}`,
          active: item.id === selectedClassId && semester === Number(sem),
        })
      }
    }
    return tabs
  }, [classes, selectedClassId, semester])

  const loadClasses = async () => {
    const items = await classRepo.listClasses()
    setClasses(items)
    if (!items.length) {
      setSelectedClassId(null); setStudents([]); setSubjects([]); setScores({}); setRemarks({})
      return
    }
    const savedExists = selectedClassId != null && items.some((item) => item.id === selectedClassId)
    const nextSelected = savedExists ? selectedClassId : (items[0]?.id ?? null)
    setSelectedClassId(nextSelected)
    const nextClass = items.find((item) => item.id === nextSelected) ?? items[0]
    if (nextClass && nextClass.openSemesters.length) {
      const allowed = nextClass.openSemesters.map((n) => Number(n))
      if (!allowed.includes(semester)) setSemester((allowed[0] as Semester) || 1)
    }
  }

  useEffect(() => { void loadClasses() }, [])

  useEffect(() => {
    if (selectedClassId != null) localStorage.setItem('markbook-selected-sheet', selectedClassId + '-' + semester)
  }, [selectedClassId, semester])

  useEffect(() => {
    if (selectedClassId == null) return

    let isCurrent = true
    const classId = selectedClassId

    void (async () => {
      try {
        const [nStudents, nSubjects, nScores, nRemarks] = await Promise.all([
          studentRepo.listStudents(classId),
          subjectRepo.listSubjects(classId),
          scoreRepo.listScoresForSemester(classId, semester),
          studentSemesterRepo.listRemarksForSemester(classId, semester),
        ])
        
        if (isCurrent) {
          console.log('[LOAD] Loaded scores:', nScores)
          setStudents(nStudents)
          setSubjects(nSubjects)
          setScores(nScores)
          setRemarks(nRemarks)
        }
      } catch (err) {
        console.error('[LOAD] Failed to load data:', err)
      }
    })()

    return () => { isCurrent = false }
  }, [selectedClassId, semester])

  // ── Manual save only. Nothing is written to the DB until the user clicks Save.
  const performSave = async () => {
    if (!activeClass?.id) return
    setSaveState('saving')
    
    // Read from refs to guarantee we have the absolute latest data
    const currentStudents = studentsRef.current
    const currentScores = scoresRef.current
    const currentRemarks = remarksRef.current

    try {
      // 1. Save every student's info
      for (const s of currentStudents) {
        if (!s.id) continue
        await studentRepo.updateStudent(s)
      }
      
      // 2. Save every mark
      for (const student of currentStudents) {
        if (!student.id) continue
        const studentScores = currentScores[student.id] || {}
        
        for (const subject of subjects) {
          if (!subject.id) continue
          const val = studentScores[subject.id]
          if (val !== undefined) {
            await scoreRepo.setScore({ 
              studentId: student.id, 
              semester, 
              subjectId: subject.id, 
              value: val 
            })
          }
        }
      }

      // 3. Save every remark
      for (const student of currentStudents) {
        if (!student.id) continue
        const remark = currentRemarks[student.id] || null
        await studentSemesterRepo.setRemark({ 
          studentId: student.id, 
          semester, 
          remark 
        })
      }
      
      if (isMountedRef.current) setSaveState('saved')
    } catch (err) {
      console.error('Manual save failed', err)
      if (isMountedRef.current) setSaveState('retry')
    }
  }

  // These three functions ONLY update React state. They do NOT write to the DB.
  const updateStudentField = (studentId: number, field: keyof StudentRow, value: any) => {
    setStudents((cur) => cur.map((s) => (s.id === studentId ? { ...s, [field]: value } : s)))
    setSaveState('retry') // 'retry' means "unsaved changes"
  }

  const updateScoreValue = (studentId: number, subjectId: number, rawValue: string) => {
    const subject = subjects.find((s) => s.id === subjectId)
    const isBlank = rawValue.trim() === ''
    let next: CellValue
    if (subject && (subject.kind ?? 'score') === 'score') {
      if (isBlank) next = null
      else {
        const n = Number(rawValue)
        if (Number.isNaN(n) || n < 0 || n > subject.maxScore) return
        next = n
      }
    } else {
      next = isBlank ? null : rawValue
    }
    setScores((cur) => {
      const curRow = cur[studentId] ?? {}
      return { ...cur, [studentId]: { ...curRow, [subjectId]: next } }
    })
    setSaveState('retry')
  }

  const updateRemarkValue = (studentId: number, value: string) => {
    const remark = value.trim() === '' ? null : value
    setRemarks((cur) => ({ ...cur, [studentId]: remark }))
    setSaveState('retry')
  }

  const executeDelete = async () => {
    if (!deleteTarget) return
    if (deleteTarget.type === 'student') {
      await studentRepo.archiveStudent(deleteTarget.id)
      setStudents((cur) => cur.filter((s) => s.id !== deleteTarget.id))
    } else if (deleteTarget.type === 'subject') {
      await subjectRepo.archiveSubject(deleteTarget.id)
      setSubjects((cur) => cur.filter((s) => s.id !== deleteTarget.id))
    } else if (deleteTarget.type === 'class') {
      await classRepo.archiveClass(deleteTarget.id)
      window.location.reload() // Reload to clear the class from the UI
      return
    }
    setDeleteTarget(null)
  }

  const addStudent = async () => {
    if (!activeClass?.id) return
    const nextOrder = students.length
    const next = await studentRepo.createStudent({
      classId: activeClass.id,
      serialNo: nextOrder + 1,
      fullName: `Student ${nextOrder + 1}`,
      order: nextOrder,
    })
    setStudents((cur) => [...cur, next])
  }

  const saveColumn = async () => {
    if (!activeClass?.id || !columnForm.name.trim()) return
    try {
      const created = await subjectRepo.createSubject({
        classId: activeClass.id,
        name: columnForm.name.trim(),
        maxScore: columnForm.maxScore,
        kind: 'score',
      })
      if (created) setSubjects((cur) => [...cur, created])
      setColumnDialogOpen(false)
    } catch { setAlertState({ title: getText('common.attention'), message: getText('addRecord.classExists') }) }
  }

  const createClass = async (e: React.FormEvent) => {
    e.preventDefault()
    const section = (createClassForm.section.trim() || 'A').toUpperCase()
    const year = createClassForm.academicYear.trim() || getText('addRecord.defaultYear')
    const gradeStr = createClassForm.grade.trim()
    const numericGrade = Number(gradeStr)
    const name = !Number.isNaN(numericGrade) && numericGrade >= 1 && numericGrade <= 12
      ? `Grade ${numericGrade} ${section}`
      : (gradeStr || 'Class') + ' ' + section
    try {
      const created = await classRepo.createClass({
        name, grade: numericGrade || 0, section, academicYear: year,
        schoolName: createClassForm.schoolName.trim(),
        semester: createClassForm.semester,
        allowDuplicate: false,
      })
      await classRepo.openSheet(created.id!, createClassForm.semester)
      setClasses((cur) => [...cur, created])
      setSelectedClassId(created.id!)
      setSemester(createClassForm.semester)
      setCreateClassOpen(false)
    } catch { setAlertState({ title: getText('common.attention'), message: getText('addRecord.classExists') }) }
  }

  const handleTabClick = (tabId: number) => {
    setSelectedClassId(Math.floor(tabId / 10))
    setSemester((tabId % 10) as Semester)
  }

  const getColumnWidth = (key: string) => columnWidths[key] ?? 88



  const handleImportExcel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !activeClass?.id) return
    
    event.target.value = ''
    setSaveState('saving')
    
    try {
      // Dynamically load xlsx
      const XLSX = await import('xlsx-js-style')
      const data = await file.arrayBuffer()
      const workbook = XLSX.read(data)
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][]
      
      // Find the header row (look for "name" or "students name")
      let headerRowIndex = -1
      for (let i = 0; i < Math.min(5, rows.length); i++) {
        if (rows[i] && rows[i].some((cell: any) => String(cell || '').toLowerCase().includes('name'))) {
          headerRowIndex = i
          break
        }
      }
      
      if (headerRowIndex === -1) {
        showToast(getText('addRecord.importError'), 'error')
        setSaveState('saved')
        return
      }
      
      const headers = rows[headerRowIndex].map((h: any) => String(h || '').trim())
      
      // Detect columns
      const nameColIdx = headers.findIndex(h => h.toLowerCase().includes('name') || h.toLowerCase() === 'student')
      const sexColIdx = headers.findIndex(h => h.toLowerCase() === 'sex' || h.toLowerCase() === 'gender')
      const ageColIdx = headers.findIndex(h => h.toLowerCase() === 'age')
      
      const findCol = (pred: (h: string) => boolean) =>
        headers.findIndex(h => pred(normHeader(h)))

      const reservedCols = new Set<number>([
        nameColIdx, sexColIdx, ageColIdx,
        findCol(h => h.includes('total')),
        findCol(h => h.includes('rank')),
        findCol(h => h.includes('average')),
        findCol(h => h === 'sem' || h === 'semester'),
        ...headers.map((h, i) => (isSerialHeader(h) ? i : -1)),
      ].filter(i => i !== -1))

      // Subject columns: every non-reserved column that is not row numbering
      const subjectCols: { idx: number; name: string }[] = []
      for (let i = 0; i < headers.length; i++) {
        if (reservedCols.has(i) || !headers[i]) continue
        if (looksLikeRowNumbers(rows, i, headerRowIndex + 1)) continue
        const subjectName = headers[i].replace(/\s*\/\s*\d+\s*$/, '').trim()
        if (subjectName && !isSerialHeader(subjectName)) {
          subjectCols.push({ idx: i, name: subjectName })
        }
      }

      // 1. Create the subjects in the database
      const subjectIdMap: Record<number, number> = {}
      for (const sub of subjectCols) {
        const existing = subjects.find(s => s.name.toLowerCase() === sub.name.toLowerCase())
        if (existing && existing.id) {
          subjectIdMap[sub.idx] = existing.id
        } else {
          const created = await subjectRepo.createSubject({
            classId: activeClass.id,
            name: sub.name,
            maxScore: 100,
            kind: 'score',
            order: subjects.length + Object.keys(subjectIdMap).length, // Push to the end
          })
          subjectIdMap[sub.idx] = created.id!
          setSubjects(cur => [...cur, created])
        }
      }
      
      // 2. Process each student row
      const newStudents: StudentRow[] = []
      const scoresToSave: { studentId: number; subjectId: number; value: number }[] = []
      
      for (let r = headerRowIndex + 1; r < rows.length; r++) {
        const row = rows[r]
        if (!row || !row[nameColIdx]) continue
        
        const studentName = String(row[nameColIdx] || '').trim()
        if (!studentName || studentName === '0') continue
        
        const sex = sexColIdx !== -1 && (String(row[sexColIdx]).toUpperCase() === 'M' || String(row[sexColIdx]).toUpperCase() === 'F') ? String(row[sexColIdx]).toUpperCase() as 'M' | 'F' : null
        const age = ageColIdx !== -1 && !isNaN(Number(row[ageColIdx])) ? Number(row[ageColIdx]) : null
        
        const created = await studentRepo.createStudent({
          classId: activeClass.id,
          serialNo: students.length + newStudents.length + 1,
          fullName: studentName,
          sex,
          age,
          order: students.length + newStudents.length,
        })
        newStudents.push(created)
        
        // Collect scores
        for (const sub of subjectCols) {
          const raw = Number(row[sub.idx])
          if (!isNaN(raw) && raw >= 0) {
            scoresToSave.push({ studentId: created.id!, subjectId: subjectIdMap[sub.idx], value: raw })
          }
        }
      }
      
      // 3. Save all scores
      for (const s of scoresToSave) {
        await scoreRepo.setScore({ studentId: s.studentId, semester, subjectId: s.subjectId, value: s.value })
      }
      
      // ── AUTO-DELETE: Remove serial columns and empty columns ──
      // A column is "serial" if its values are sequential numbers (1,2,3... or 0,1,2...)
      // A column is "empty" if it has no marks at all
      const subjectsToDelete: number[] = []
      
      for (const sub of subjectCols) {
        const subjectId = subjectIdMap[sub.idx]
        if (!subjectId) continue
        
        // Get all marks for this subject
        const marks = scoresToSave.filter(s => s.subjectId === subjectId).map(s => s.value)
        
        // Check 1: Is it empty? (no marks)
        if (marks.length === 0) {
          subjectsToDelete.push(subjectId)
          continue
        }
        
        // Check 2: Is it sequential? (1,2,3,4... or 0,1,2,3...)
        const sorted = [...marks].sort((a, b) => a - b)
        const isSequential = sorted.every((v, i) => {
          if (i === 0) return v === 0 || v === 1
          return v === sorted[i - 1] + 1
        })
        
        if (isSequential && sorted.length >= 3) {
          subjectsToDelete.push(subjectId)
        }
      }
      
      // Delete the serial/empty subjects from the database
      if (subjectsToDelete.length > 0) {
        console.log('[import] Auto-deleting serial/empty columns:', subjectsToDelete)
        for (const id of subjectsToDelete) {
          await subjectRepo.archiveSubject(id)
        }
        setSubjects(cur => cur.filter(s => !subjectsToDelete.includes(s.id!)))
      }

      // 4. Update ALL React state so the UI shows instantly
      setStudents(cur => [...cur, ...newStudents])
      
      // Build the new scores map for React state
      setScores((cur) => {
        const newScores = { ...cur }
        for (const s of scoresToSave) {
          if (!newScores[s.studentId]) newScores[s.studentId] = {}
          newScores[s.studentId][s.subjectId] = s.value
        }
        return newScores
      })
      
      setSaveState('saved')
      setTimeout(() => showToast(getText('addRecord.importDone'), 'success'), 100)
      
    } catch (err) {
      console.error('Import failed:', err)
      showToast(getText('addRecord.importError'), 'error')
      setSaveState('saved')
    }
  }

  const handlePasteImport = async () => {
    if (!activeClass?.id || !pasteText.trim()) return
    
    // Split by newline, trim whitespace, and remove empty lines
    const names = pasteText.split('\n').map(n => n.trim()).filter(n => n.length > 0)
    
    if (names.length === 0) return

    try {
      setSaveState('saving')
      
      // Get current max order
      const currentCount = students.length
      
      // Create each student in the database
      const newStudents: StudentRow[] = []
      for (let i = 0; i < names.length; i++) {
        const created = await studentRepo.createStudent({
          classId: activeClass.id,
          serialNo: currentCount + i + 1,
          fullName: names[i],
          order: currentCount + i,
        })
        newStudents.push(created)
      }
      
      // Update UI
      setStudents((cur) => [...cur, ...newStudents])
      setPasteDialogOpen(false)
      setPasteText('')
      setSaveState('saved')
      
      // Show success message
      setTimeout(() => showToast(getText('addRecord.importSuccess'), 'success'), 100)
    } catch (err) {
      console.error('Failed to import students:', err)
      setSaveState('retry')
    }
  }

  const visibleColumns: Array<{ key: string; label: string; className?: string; subjectId?: number }> = [
    { key: 'no', label: getText('addRecord.no') },
    { key: 'name', label: getText('addRecord.studentName'), className: 'student-name-col' },
    { key: 'sex', label: getText('addRecord.sex') },
    { key: 'age', label: getText('addRecord.age') },
    { key: 'sem', label: getText('addRecord.sheetLabel') },
    ...subjects.map((s) => ({ key: `subject-${s.id}`, label: `${s.name} /${s.maxScore}`, subjectId: s.id })),
    { key: 'total', label: getText('addRecord.total') },
  ]


  // Smart paste: paste a column of marks into the grid
    const applyPaste = (grid: string[][], startStudentIdx: number, startSubjectId: number) => {
    const subjStart = subjects.findIndex((s) => s.id === startSubjectId)
    if (subjStart < 0) return
    grid.forEach((cells, r) => {
      const student = students[startStudentIdx + r]
      if (!student) return
      cells.forEach((raw, c) => {
        const sub = subjects[subjStart + c]
        if (!sub) return
        const v = raw.trim().replace(',', '.')
        if (v === '' || !/^\d+(\.\d+)?$/.test(v)) return
        updateScoreValue(student.id!, sub.id!, v)
      })
    })
  }

  const handleGridPaste = (e: React.ClipboardEvent, startStudentIdx: number, subjectId: number) => {
    const text = e.clipboardData.getData('text/plain')
    if (!text) return
    const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
    if (rows.length === 1 && !rows[0].includes('\t')) return
    e.preventDefault()
    applyPaste(rows.map((r) => r.split('\t')), startStudentIdx, subjectId)
  }

  const pasteColumnFromClipboard = async (subjectId: number) => {
    try {
      const text = await navigator.clipboard.readText()
      const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
      applyPaste(rows.map((r) => r.split('\t')), 0, subjectId)
    } catch { /* user can use native paste instead */ }
  }

  const totalForStudent = (studentId: number) => {
    let sum = 0; let hasScore = false
    for (const s of subjects) {
      if ((s.kind ?? 'score') !== 'score') continue
      const v = scores[studentId]?.[s.id!]
      if (typeof v === 'number') { sum += v; hasScore = true }
    }
    return hasScore ? sum : ''
  }

  // ── Export Current Sheet ──────────────────────────────────────────
  const exportCurrentSheet = async (format: 'csv' | 'xlsx') => {
    if (!activeClass?.id) return
    if (abortControllerRef.current) abortControllerRef.current.abort()
    const ac = new AbortController()
    abortControllerRef.current = ac
    window.dispatchEvent(new CustomEvent('markbook:export-status', { detail: { exporting: true } }))
    try {
      const activeSubjects = subjects.filter((s) => !s.archivedAt)
      const activeStudents = students.filter((s) => !s.archivedAt)
      const columns: ExportColumn[] = [
        { id: 'no', label: 'NO', widthPx: getColumnWidth('no'), kind: 'no' },
        { id: 'name', label: 'Students name', widthPx: getColumnWidth('name'), kind: 'name' },
        { id: 'sex', label: 'Sex', widthPx: getColumnWidth('sex'), kind: 'sex' },
        { id: 'age', label: 'Age', widthPx: getColumnWidth('age'), kind: 'age' },
        ...activeSubjects.map((s) => ({
          id: String(s.id),
          label: `${s.name} /${s.maxScore}`,
          widthPx: getColumnWidth(`subject-${s.id}`),
          kind: 'score' as const,
          maxScore: s.maxScore,
        })),
        { id: 'total', label: 'Total', widthPx: getColumnWidth('total'), kind: 'total' },
      ]
      const rows: ExportStudentRow[] = activeStudents.map((student, idx) => {
        const sid = student.id ?? idx + 1
        const row = scores[sid] ?? {}
        const colScores: Record<string, number | string | null> = {}
        const { sum, hasScore } = activeSubjects.reduce(
          (acc, sub) => {
            const subId = sub.id ?? -1
            const val = row[subId]
            colScores[String(subId)] = val !== undefined && val !== null ? val : null
            if (typeof val === 'number' && (sub.kind ?? 'score') === 'score') return { sum: acc.sum + val, hasScore: true }
            return acc
          },
          { sum: 0, hasScore: false },
        )
        return {
          studentId: sid, serialNo: idx + 1, name: student.fullName,
          sex: student.sex ?? '', age: student.age != null ? student.age : '',
          scores: colScores, total: hasScore ? sum : null, remark: '',
        }
      })
      const payload: ExportPayload = {
        schoolName: activeClass.schoolName, className: activeClass.name,
        semester: (semester === 2 ? 2 : 1) as 1 | 2,
        academicYear: activeClass.academicYear,
        columns, rows,
      }
      await exportData(format, payload, ac.signal)
    } catch (err) {
      if (ac.signal.aborted) return
      console.error('Export failed', err)
    } finally {
      if (isMountedRef.current) window.dispatchEvent(new CustomEvent('markbook:export-status', { detail: { exporting: false } }))
    }
  }

  // ── Roster Export ────────────────────────────────────────────────
  const executeRosterExport = async (format: 'xlsx' | 'csv', sem1Id: number | null, sem2Id: number | null) => {
    if (!activeClass?.id) return
    setRosterDialogOpen(false)
    window.dispatchEvent(new CustomEvent('markbook:export-status', { detail: { exporting: true } }))
    
    try {
      // 1. Load students from BOTH classes (in case they are split) and merge by name
      const sem1Students = sem1Id !== null ? await studentRepo.listStudents(activeClass.id) : []
      const sem2Students = sem2Id !== null ? await studentRepo.listStudents(activeClass.id) : []
      
      const studentMap = new Map<string, { id: number; fullName: string; sex: 'M' | 'F' | null; age: number | null }>()
      for (const s of sem1Students) {
        if (s.id) studentMap.set(s.fullName.trim(), { id: s.id, fullName: s.fullName, sex: (s.sex as 'M' | 'F' | null) ?? null, age: s.age ?? null })
      }
      for (const s of sem2Students) {
        if (s.id && !studentMap.has(s.fullName.trim())) {
          studentMap.set(s.fullName.trim(), { id: s.id, fullName: s.fullName, sex: (s.sex as 'M' | 'F' | null) ?? null, age: s.age ?? null })
        }
      }
      const mergedStudents = Array.from(studentMap.values())

      // 2. Load subjects for BOTH
      const sem1Subjects = sem1Id !== null ? await subjectRepo.listSubjects(activeClass.id) : []
      const sem2Subjects = sem2Id !== null ? await subjectRepo.listSubjects(activeClass.id) : []

      // 3. Load marks for BOTH semesters
      const sem1MarksRaw = sem1Id !== null ? await scoreRepo.listScoresForSemester(activeClass.id, 1) : {}
      const sem2MarksRaw = sem2Id !== null ? await scoreRepo.listScoresForSemester(activeClass.id, 2) : {}

      // 4. Map marks to the merged students by name
      const nameToMasterId = new Map<string, number>()
      for (const s of mergedStudents) nameToMasterId.set(s.fullName.trim(), s.id)

      const flattenMarks = (map: Record<number, Record<number, CellValue>>, semesterStudents: typeof sem1Students): any[] => {
        const out: any[] = []
        for (const studentId in map) {
          const student = semesterStudents.find(s => s.id === Number(studentId))
          if (!student) continue
          const masterId = nameToMasterId.get(student.fullName.trim())
          if (!masterId) continue
          for (const subId in map[studentId]) {
            out.push({ studentId: masterId, subjectId: Number(subId), value: map[studentId][subId] as number | null })
          }
        }
        return out
      }

      const flat1 = flattenMarks(sem1MarksRaw, sem1Students)
      const flat2 = flattenMarks(sem2MarksRaw, sem2Students)
      const rosterSubjects = autoMapSubjects(sem1Subjects, sem2Subjects, flat1, flat2)

      // 5. Load attendance and remarks
      const allSessions = await attendanceRepo.listAttendanceSessions(activeClass.id)
      const allRecords = await attendanceRepo.listAttendanceRecords(allSessions.map(s => s.id))
      const absentsMap: Record<number, number> = {}
      for (const rec of allRecords) {
        if (rec.status === 'A') absentsMap[rec.studentId] = (absentsMap[rec.studentId] || 0) + 1
      }
      const remarks1 = await studentSemesterRepo.listRemarksForSemester(activeClass.id, 1)
      const remarks2 = await studentSemesterRepo.listRemarksForSemester(activeClass.id, 2)
      const combinedRemarks: Record<number, string> = {}
      for (const s of mergedStudents) {
        const r = remarks2[s.id] || remarks1[s.id]
        if (r) combinedRemarks[s.id] = r
      }

      // 6. Build the model
      const model = buildRoster({
        students: mergedStudents,
        rosterSubjects,
        sem1Marks: flat1,
        sem2Marks: flat2,
        attendanceAbsents: absentsMap,
        conduct: {},
        remarks: combinedRemarks,
      })

      // 6.5 Safety Audit
      const issues = auditRoster(model)
      if (issues.filter(i => i.severity === 'error').length > 0) {
        if (!window.confirm('Data check failed. Download anyway?')) {
          window.dispatchEvent(new CustomEvent('markbook:export-status', { detail: { exporting: false } }))
          return
        }
      }

      // 7. Generate the file
      const dateStr = new Date().toISOString().split('T')[0]
      const cleanClassName = activeClass.name.replace(/[^a-z0-9]/gi, '')
      const filename = `${cleanClassName}_Roster_${dateStr}.${format}`
      
      if (format === 'xlsx') {
        const buffer = await writeRosterXlsx({
          model, 
          schoolName: activeClass.schoolName ?? '',
          className: activeClass.name,
          grade: activeClass.grade || 0,
          section: activeClass.section || 'A',
          academicYear: formatAcademicYear(activeClass.academicYear),
        })
        const blob = new Blob([buffer.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
      } else {
        const csv = writeRosterCsv({
          model,
          schoolName: activeClass.schoolName ?? '',
          grade: activeClass.grade || 0,
          section: activeClass.section || 'A',
          academicYear: formatAcademicYear(activeClass.academicYear),
          semester: semester === 2 ? 2 : 1,
        })
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
      }
    } catch (err) {
      console.error('Roster failed', err); showToast('Roster export failed.', 'error')
    } finally {
      window.dispatchEvent(new CustomEvent('markbook:export-status', { detail: { exporting: false } }))
    }
  }

  useEffect(() => {
    const onExport = (e: Event) => {
      const ce = e as CustomEvent<{ format?: 'csv' | 'xlsx' }>
      if (ce.detail?.format) void exportCurrentSheet(ce.detail.format)
    }
    const onRoster = () => setRosterDialogOpen(true)
    window.addEventListener('markbook:export', onExport)
    window.addEventListener('markbook:roster-export', onRoster)
    return () => {
      window.removeEventListener('markbook:export', onExport)
      window.removeEventListener('markbook:roster-export', onRoster)
    }
  }, [activeClass, students, subjects, scores, semester])

  // ── Render ───────────────────────────────────────────────────────
  if (!classes.length) {
    return (
      <section className="add-record-page">
        <div className="add-record-header">
          <div className="record-meta-block"><div className="record-class-name">{getText('page.addRecord')}</div></div>
          <div className="save-indicator">{getText('addRecord.saved')}</div>
        </div>
        <div className="record-toolbar">
          <button type="button" className="toolbar-button primary-button" onClick={() => setCreateClassOpen(true)}>{getText('addRecord.classDialogTitle')}</button>
        </div>
        <div className="spreadsheet-shell">
          <div className="grid-row" style={{ padding: '24px', color: 'var(--muted)' }}>{getText('addRecord.empty')}</div>
        </div>
        <SheetTabs tabs={sheetTabs.length ? sheetTabs : [{ id: 0, label: '+', active: true }]} onSelect={handleTabClick} onAdd={() => setCreateClassOpen(true)} />
        {createClassOpen && (
          <div className="class-dialog-backdrop" onClick={() => setCreateClassOpen(false)} role="presentation">
            <form className="class-dialog" onClick={(e) => e.stopPropagation()} onSubmit={createClass}>
              <h3>{getText('addRecord.classDialogTitle')}</h3>
              <label><span>{getText('addRecord.school')}</span><input value={createClassForm.schoolName} onChange={(e) => setCreateClassForm((c) => ({ ...c, schoolName: e.target.value }))} /></label>
              <div className="dialog-two-col">
                <label><span>{getText('addRecord.grade')}</span><input value={createClassForm.grade} onChange={(e) => setCreateClassForm((c) => ({ ...c, grade: e.target.value }))} /></label>
                <label><span>{getText('addRecord.section')}</span><input value={createClassForm.section} maxLength={3} onChange={(e) => setCreateClassForm((c) => ({ ...c, section: e.target.value.toUpperCase() }))} /></label>
              </div>
              <div className="dialog-two-col">
                <label><span>{getText('addRecord.semester')}</span>
                  <div className="toggle-group">
                    <button type="button" className={`toggle-btn ${createClassForm.semester === 1 ? 'is-active' : ''}`} onClick={() => setCreateClassForm((c) => ({ ...c, semester: 1 }))}>I</button>
                    <button type="button" className={`toggle-btn ${createClassForm.semester === 2 ? 'is-active' : ''}`} onClick={() => setCreateClassForm((c) => ({ ...c, semester: 2 }))}>II</button>
                  </div>
                </label>
                <label><span>{getText('addRecord.year')}</span><input value={createClassForm.academicYear} onChange={(e) => setCreateClassForm((c) => ({ ...c, academicYear: e.target.value }))} /></label>
              </div>
              <div className="dialog-actions">
                <button type="button" className="toolbar-button" onClick={() => setCreateClassOpen(false)}>{getText('common.cancel')}</button>
                <button type="submit" className="toolbar-button primary-button">{getText('common.save')}</button>
              </div>
            </form>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="add-record-page">
      <div className="add-record-header">
        <div className="record-meta-block">
          <div className="record-class-name">{activeClass?.name}</div>
          <div className="record-semester">{activeClass?.academicYear} · {semester === 1 ? getText('semester.short.i') : getText('semester.short.ii')}</div>
        </div>
        <button
          type="button"
          className={`merged-save-btn ${saveState}`}
          onClick={() => { void performSave() }}
          title="Save all changes"
        >
          {saveState === 'saving' && <span>{getText('addRecord.saving')}</span>}
          {saveState === 'saved' && (
            <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg><span>{getText('addRecord.saved')}</span></>
          )}
          {saveState === 'retry' && <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg><span>Save</span></>}
        </button>
      </div>

      <div className="record-toolbar">
        <button type="button" className="toolbar-button icon-button" onClick={() => setPasteDialogOpen(true)} style={{ marginLeft: '8px' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
          <span>{getText('addRecord.pasteList')}</span>
        </button>
        <button type="button" className="toolbar-button icon-button" onClick={() => importExcelRef.current?.click()}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          <span>{getText('addRecord.importExcel')}</span>
        </button>
        <input type="file" ref={importExcelRef} accept=".xlsx,.csv" onChange={handleImportExcel} style={{ display: 'none' }} />
        <button type="button" className="toolbar-button primary-button icon-button" onClick={addStudent}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
          <span>{getText('addRecord.addStudent')}</span>
        </button>
        <button type="button" className="toolbar-button icon-button" onClick={() => setColumnDialogOpen(true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><line x1="10" y1="7" x2="16" y2="7" /><line x1="10" y1="11" x2="16" y2="11" /></svg>
          <span>{getText('addRecord.addAssess')}</span>
        </button>
      </div>

      <div className="spreadsheet-shell">
        <table className="spreadsheet-table" style={{ tableLayout: 'fixed', width: 'max-content', minWidth: '100%' }}>
          <colgroup>{visibleColumns.map((c) => <col key={c.key} style={{ width: getColumnWidth(c.key) }} />)}</colgroup>
          <thead>
            <tr>
              {visibleColumns.map((c) => {
                const subjectId =
                  (c as any).subjectId ??
                  (c.key?.startsWith('subject-') ? Number(c.key.replace('subject-', '')) : null)
                const deletable = subjectId != null && !isNaN(subjectId)

                return (
                  <th
                    key={c.key}
                    className={`grid-cell header-cell${deletable ? ' pressable' : ''}`}
                    {...(deletable && {
                      onPointerDown: (e: React.PointerEvent) =>
                        startPress({ type: 'subject', id: subjectId as number, name: c.label }, e),
                      onPointerUp: cancelPress,
                      onPointerLeave: cancelPress,
                      onPointerCancel: cancelPress,
                      onContextMenu: (e: React.MouseEvent) => {
                        e.preventDefault()
                        setDeleteTarget({ type: 'subject', id: subjectId as number, name: c.label })
                      },
                    })}
                  >
                    <div className="column-header-wrap">
                      <span>{c.label}</span>
                      {deletable && (
                        <button 
                          type="button" 
                          className="paste-col-btn" 
                          title="Paste column"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => { e.stopPropagation(); void pasteColumnFromClipboard(subjectId as number) }}
                        >
                          ⎘
                        </button>
                      )}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {students.map((student, idx) => {
              const press = pressProps({ type: 'student', id: student.id!, name: student.fullName })
              return (
                <tr key={student.id}>
                  <td className="grid-cell row-index press-zone" {...press}>{idx + 1}</td>

                  <MetaCell className="student-name-col" press={press} consume={consumeLongPress}
                    value={student.fullName}
                    onChange={(v) => updateStudentField(student.id!, 'fullName', v)} />

                  <td className="grid-cell is-sex-cell press-zone" style={{ cursor: 'pointer', textAlign: 'center' }}
                    {...press}
                    onClick={() => {
                      if (consumeLongPress()) return
                      const cur = student.sex ?? ''
                      updateStudentField(student.id!, 'sex', cur === '' ? 'M' : cur === 'M' ? 'F' : '')
                    }}>
                    {student.sex ?? '–'}
                  </td>

                  <MetaCell type="number" inputMode="numeric" press={press} consume={consumeLongPress}
                    value={student.age ?? ''}
                    onChange={(v) => updateStudentField(student.id!, 'age', v === '' ? null : Number(v))} />

                  <MetaCell press={press} consume={consumeLongPress}
                    value={remarks[student.id!] ?? ''}
                    onChange={(v) => updateRemarkValue(student.id!, v)} />

                  {subjects.map((sub) => (
                    <td key={`${student.id}-${sub.id}`} className="grid-cell">
                      <input
                        className="inline-grid-input score-cell"
                        inputMode="decimal"
                        value={scores[student.id!]?.[sub.id!] ?? ''}
                        onChange={(e) => updateScoreValue(student.id!, sub.id!, e.target.value)}
                        onPaste={(e) => handleGridPaste(e, idx, sub.id!)}
                      />
                    </td>
                  ))}

                  <td className="grid-cell total-cell">{totalForStudent(student.id!)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <SheetTabs 
        tabs={sheetTabs} 
        onSelect={handleTabClick} 
        onAdd={() => setCreateClassOpen(true)} 
        onLongPress={(tabId) => {
          const classId = Math.floor(tabId / 10)
          const targetClass = classes.find(c => c.id === classId)
          setDeleteTarget({ 
            type: 'class', 
            id: classId, 
            name: targetClass ? targetClass.name : 'this class' 
          })
        }}
      />


      {pasteDialogOpen && (
        <div className="class-dialog-backdrop" onClick={() => setPasteDialogOpen(false)} role="presentation">
          <div className="class-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>{getText('addRecord.pasteList')}</h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '12px' }}>
              {getText('addRecord.pasteListDesc')}
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"Abebe Kebede\nSara Tesfaye\nJohn Doe\n..."}
              style={{ width: '100%', height: '200px', padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', fontFamily: 'inherit', fontSize: '0.9rem', resize: 'vertical' }}
            />
            <div className="dialog-actions" style={{ marginTop: '16px' }}>
              <button type="button" className="toolbar-button" onClick={() => setPasteDialogOpen(false)}>
                {getText('common.cancel')}
              </button>
              <button type="button" className="toolbar-button primary-button" onClick={() => void handlePasteImport()} disabled={!pasteText.trim()}>
                {getText('addRecord.import')}
              </button>
            </div>
          </div>
        </div>
      )}

      {columnDialogOpen && (
        <div className="class-dialog-backdrop" onClick={() => setColumnDialogOpen(false)}>
          <form className="class-dialog" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void saveColumn() }}>
            <h3>Add Subject</h3>
            <label><span>Name</span><input value={columnForm.name} onChange={(e) => setColumnForm((c) => ({ ...c, name: e.target.value }))} autoFocus /></label>
            <label><span>Max Score</span><input type="number" value={columnForm.maxScore} onChange={(e) => setColumnForm((c) => ({ ...c, maxScore: Number(e.target.value) }))} /></label>
            <div className="dialog-actions"><button type="button" className="toolbar-button" onClick={() => setColumnDialogOpen(false)}>Cancel</button><button type="submit" className="toolbar-button primary-button">Save</button></div>
          </form>
        </div>
      )}

      {createClassOpen && (
        <div className="class-dialog-backdrop" onClick={() => setCreateClassOpen(false)} role="presentation">
          <form className="class-dialog" onClick={(e) => e.stopPropagation()} onSubmit={createClass}>
            <h3>{getText('addRecord.classDialogTitle')}</h3>
            <label><span>{getText('addRecord.school')}</span><input value={createClassForm.schoolName} onChange={(e) => setCreateClassForm((c) => ({ ...c, schoolName: e.target.value }))} /></label>
            <div className="dialog-two-col">
              <label><span>{getText('addRecord.grade')}</span><input value={createClassForm.grade} onChange={(e) => setCreateClassForm((c) => ({ ...c, grade: e.target.value }))} /></label>
              <label><span>{getText('addRecord.section')}</span><input value={createClassForm.section} maxLength={3} onChange={(e) => setCreateClassForm((c) => ({ ...c, section: e.target.value.toUpperCase() }))} /></label>
            </div>
            <div className="dialog-two-col">
              <label><span>{getText('addRecord.semester')}</span>
                <div className="toggle-group">
                  <button type="button" className={`toggle-btn ${createClassForm.semester === 1 ? 'is-active' : ''}`} onClick={() => setCreateClassForm((c) => ({ ...c, semester: 1 }))}>I</button>
                  <button type="button" className={`toggle-btn ${createClassForm.semester === 2 ? 'is-active' : ''}`} onClick={() => setCreateClassForm((c) => ({ ...c, semester: 2 }))}>II</button>
                </div>
              </label>
              <label><span>{getText('addRecord.year')}</span><input value={createClassForm.academicYear} onChange={(e) => setCreateClassForm((c) => ({ ...c, academicYear: e.target.value }))} /></label>
            </div>
            <div className="dialog-actions">
              <button type="button" className="toolbar-button" onClick={() => setCreateClassOpen(false)}>{getText('common.cancel')}</button>
              <button type="submit" className="toolbar-button primary-button">{getText('common.save')}</button>
            </div>
          </form>
        </div>
      )}

      {rosterDialogOpen && (
        <RosterSetupDialog
          sheetOptions={classes.flatMap(c => c.openSemesters.map(s => ({ id: c.id!, name: c.name, semester: s as Semester })))}
          t={getText}
          onExport={executeRosterExport}
          onCancel={() => setRosterDialogOpen(false)}
        />
      )}
    

      {alertState && (
        <div className="class-dialog-backdrop" onClick={() => setAlertState(null)} role="presentation">
          <div className="class-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>{alertState.title}</h3>
            <p style={{ margin: '8px 0 16px', color: 'var(--text)', lineHeight: '1.5' }}>
              {alertState.message}
            </p>
            <div className="dialog-actions">
              <button type="button" className="toolbar-button primary-button" onClick={() => setAlertState(null)} autoFocus>
                {getText('common.ok')}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div className="class-dialog-backdrop" onClick={() => setDeleteTarget(null)} role="presentation">
          <div className="class-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>{getText('common.confirmDeleteTitle')}</h3>
            <p style={{ margin: '8px 0 16px', color: 'var(--text)' }}>
              {deleteTarget.type === 'class' 
                ? 'Are you sure you want to delete this class and ALL its students, marks, and attendance? This cannot be undone.'
                : getText('common.confirmDeleteMsg')} 
              <br />
              <strong style={{ color: 'var(--navy)' }}>{deleteTarget.name}</strong>
            </p>
            <div className="dialog-actions">
              <button type="button" className="toolbar-button" onClick={() => setDeleteTarget(null)}>
                {getText('common.cancel')}
              </button>
              <button type="button" className="toolbar-button danger-button" onClick={() => void executeDelete()}>
                {getText('common.yesDelete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
