import type { RosterModel, RosterStudentBlock, RosterRow } from '../../export/roster/buildRoster'

// Read one Excel file and return its students + marks
async function extractFileData(file: File): Promise<{
  students: Map<string, Record<string, number>>
  subjects: Set<string>
  semesterDetected: 1 | 2 | null
}> {
  const XLSX = await import('xlsx-js-style')
  const data = await file.arrayBuffer()
  const workbook = XLSX.read(data)
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][]

  // Find header row
  let headerRowIndex = -1
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    if (rows[i] && rows[i].some((cell: any) =>
      String(cell || '').toLowerCase().includes('students name') ||
      String(cell || '').toLowerCase() === 'name' ||
      String(cell || '').toLowerCase() === 'student'
    )) {
      headerRowIndex = i
      break
    }
  }

  const students = new Map<string, Record<string, number>>()
  const subjects = new Set<string>()
  let semesterDetected: 1 | 2 | null = null

  if (headerRowIndex === -1) {
    return { students, subjects, semesterDetected }
  }

  const headers = rows[headerRowIndex].map((h: any) => String(h || '').trim())
  const nameColIdx = headers.findIndex(h => {
    const lower = h.toLowerCase()
    return lower.includes('name') || lower === 'student'
  })

  const semColIdx = headers.findIndex(h => {
    const lower = h.toLowerCase()
    return lower === 'sem' || lower === 'semester'
  })

  // Detect semester from the Sem column data
  if (semColIdx !== -1) {
    for (let r = headerRowIndex + 1; r < rows.length; r++) {
      const val = String(rows[r]?.[semColIdx] || '').trim().toUpperCase()
      if (val === 'I' || val === 'SEM I' || val === '1' || val === 'SEMESTER I') {
        semesterDetected = 1
        break
      }
      if (val === 'II' || val === 'SEM II' || val === '2' || val === 'SEMESTER II') {
        semesterDetected = 2
        break
      }
    }
  }

  const reserved = ['no', 'students name', 'name', 'student', 'sex', 'age', 'sem', 'semester', 'total', 'average', 'avg', 'rank', 'conduct', 'absents', 'remark', 'remarks']

  // Find subject columns
  const subjectCols: { index: number; name: string }[] = []
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i].toLowerCase()
    if (!h || i === nameColIdx || i === semColIdx) continue
    if (reserved.some(r => h.startsWith(r))) continue

    const name = headers[i].replace(/\/\d+$/, '').trim()
    if (name) {
      subjectCols.push({ index: i, name })
      subjects.add(name)
    }
  }

  // Extract student data
  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!row) continue
    const studentName = String(row[nameColIdx] || '').trim()
    if (!studentName || studentName === '0' || studentName.toLowerCase() === 'student') continue

    if (!students.has(studentName)) students.set(studentName, {})
    const studentData = students.get(studentName)!

    for (const col of subjectCols) {
      const val = Number(row[col.index])
      if (!isNaN(val) && val > 0) studentData[col.name] = val
    }
  }

  return { students, subjects, semesterDetected }
}

export async function parseAndMergeTwoFiles(
  file1: File,
  file2: File
): Promise<{ model: RosterModel | null; error: string | null }> {
  // Read both files
  const data1 = await extractFileData(file1)
  const data2 = await extractFileData(file2)

  // Validate: both files must have students
  if (data1.students.size === 0) {
    return { model: null, error: `No students found in "${file1.name}". Make sure the file has a "Students name" or "Name" column.` }
  }
  if (data2.students.size === 0) {
    return { model: null, error: `No students found in "${file2.name}". Make sure the file has a "Students name" or "Name" column.` }
  }

  // Check if both files have the same students (by name)
  const names1 = Array.from(data1.students.keys()).sort()
  const names2 = Array.from(data2.students.keys()).sort()

  const missingIn2 = names1.filter(n => !data2.students.has(n))
  const missingIn1 = names2.filter(n => !data1.students.has(n))

  if (missingIn2.length > 0 || missingIn1.length > 0) {
    const details: string[] = []
    if (missingIn2.length > 0) details.push(`In Semester I but not II: ${missingIn2.slice(0, 3).join(', ')}${missingIn2.length > 3 ? '...' : ''}`)
    if (missingIn1.length > 0) details.push(`In Semester II but not I: ${missingIn1.slice(0, 3).join(', ')}${missingIn1.length > 3 ? '...' : ''}`)
    return { model: null, error: `Student mismatch! Both files must be from the same class.\n\n${details.join('\n')}` }
  }

  // Merge subjects
  const allSubjects = new Set([...data1.subjects, ...data2.subjects])
  const subjectList = Array.from(allSubjects).map((name) => ({
    key: name,
    label: name,
    sem1SubjectId: null,
    sem2SubjectId: null,
  }))

  // Build students with I, II, AV rows
  const students: RosterStudentBlock[] = names1.map((name, index) => {
    const marks1 = data1.students.get(name) || {}
    const marks2 = data2.students.get(name) || {}

    const buildRow = (semester: 'I' | 'II' | 'AV'): RosterRow => {
      const subjectValues: Record<string, number | null> = {}
      let total = 0
      let hasMarks = false
      let count = 0

      for (const sub of subjectList) {
        const v1 = marks1[sub.label]
        const v2 = marks2[sub.label]
        let val: number | null = null

        if (semester === 'I') val = v1 ?? null
        else if (semester === 'II') val = v2 ?? null
        else if (semester === 'AV') {
          if (typeof v1 === 'number' && typeof v2 === 'number') val = (v1 + v2) / 2
        }

        if (val !== null && !isNaN(val)) {
          subjectValues[sub.key] = Math.round(val * 100) / 100
          total += val
          hasMarks = true
          count++
        } else {
          subjectValues[sub.key] = null
        }
      }

      return {
        semester,
        subjectValues,
        total: hasMarks ? total : null,
        average: hasMarks && count > 0 ? Math.round(total / count) : null,
        rank: null,
        conduct: null,
        absents: null,
        remark: null,
      }
    }

    return {
      no: index + 1,
      studentId: index + 1,
      name,
      sex: '',
      age: '',
      rows: [buildRow('I'), buildRow('II'), buildRow('AV')],
    }
  })

  // Calculate ranks for I, II, AV
  for (const type of ['I', 'II', 'AV'] as const) {
    const idx = type === 'I' ? 0 : type === 'II' ? 1 : 2
    const withMarks = students.filter(s => s.rows[idx].total !== null).sort((a, b) => b.rows[idx].total! - a.rows[idx].total!)
    let currentRank = 1
    for (let i = 0; i < withMarks.length; i++) {
      if (i > 0 && withMarks[i].rows[idx].total !== withMarks[i - 1].rows[idx].total) {
        currentRank = i + 1
      }
      withMarks[i].rows[idx].rank = currentRank
    }
  }

  return { model: { subjects: subjectList, students }, error: null }
}
