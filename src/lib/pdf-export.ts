import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { format } from 'date-fns'

interface EmployeeMonthlySummary {
  employee: {
    id?: string
    full_name: string
    designation?: string | null
    salary?: number | null
    branch?: { name?: string } | null
  }
  daysPresent: number
  lateDays: number
  totalLateHours: number
  earlyDays: number
  totalEarlyHours: number
  totalHoursDeducted: number
  totalDeductions: number
  baseSalary: number
  netSalary: number
}

interface ExportMonthlyPdfOptions {
  monthStr: string // e.g. "2026-08"
  branchName?: string
  summaries: EmployeeMonthlySummary[]
}

export function generateMonthlyAttendancePdf({
  monthStr,
  branchName = 'All Branches',
  summaries,
}: ExportMonthlyPdfOptions) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  })

  // Format Month (e.g., "August 2026")
  let formattedMonth = monthStr
  try {
    const [year, m] = monthStr.split('-').map(Number)
    formattedMonth = format(new Date(year, m - 1, 1), 'MMMM yyyy')
  } catch {
    formattedMonth = monthStr
  }

  // Calculate Aggregates
  const totalEmployees = summaries.length
  const totalBaseSalary = summaries.reduce((acc, s) => acc + s.baseSalary, 0)
  const totalDeductions = summaries.reduce((acc, s) => acc + s.totalDeductions, 0)
  const totalNetSalary = summaries.reduce((acc, s) => acc + s.netSalary, 0)

  // Document Colors
  const primaryColor: [number, number, number] = [37, 99, 235] // #2563eb
  const darkTextColor: [number, number, number] = [15, 23, 42] // #0f172a
  const secondaryTextColor: [number, number, number] = [100, 116, 139] // #64748b

  // 1. Header Title Banner
  doc.setFillColor(...primaryColor)
  doc.rect(0, 0, 297, 24, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('NIRE STAFF MANAGEMENT — MONTHLY ATTENDANCE & PAYROLL REPORT', 10, 12)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(`Period: ${formattedMonth}   |   Branch: ${branchName}`, 10, 18)

  doc.setFontSize(9)
  doc.text(`Generated: ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`, 287, 18, { align: 'right' })

  // 2. Summary Metrics Cards Section (Only Financial Totals)
  let startY = 28

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...darkTextColor)
  doc.text('MONTHLY PAYROLL OVERVIEW', 10, startY)

  startY += 3

  // Draw 4 Metric Cards: Employees, Base Payroll, Deductions, Net Payable
  const cardWidth = 66
  const cardHeight = 15
  const gap = 4
  const cardY = startY

  const metricCards = [
    { label: 'Total Employees', value: `${totalEmployees} Staff Members`, color: darkTextColor },
    { label: 'Total Base Payroll', value: `PKR ${totalBaseSalary.toLocaleString('en-PK')}`, color: darkTextColor },
    { label: 'Total Deductions', value: `- PKR ${totalDeductions.toLocaleString('en-PK')}`, color: [220, 38, 38] as [number, number, number] },
    { label: 'Net Payable Payroll', value: `PKR ${totalNetSalary.toLocaleString('en-PK')}`, color: [16, 185, 129] as [number, number, number] },
  ]

  metricCards.forEach((card, i) => {
    const x = 10 + i * (cardWidth + gap)
    doc.setFillColor(248, 250, 252) // #f8fafc
    doc.setDrawColor(226, 232, 240) // #e2e8f0
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(...secondaryTextColor)
    doc.text(card.label.toUpperCase(), x + 4, cardY + 5)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...card.color)
    doc.text(card.value, x + 4, cardY + 11)
  })

  startY = cardY + cardHeight + 6

  // 3. Detailed Table Headers & Rows
  const tableHeaders = [
    [
      '#',
      'Employee Name',
      'Branch',
      'Designation',
      'Present',
      'Late (Count / Hrs)',
      'Early (Count / Hrs)',
      'Base Salary (PKR)',
      'Deductions (PKR)',
      'Net Payable (PKR)',
    ],
  ]

  const tableRows = summaries.map((s, index) => [
    index + 1,
    s.employee.full_name || '—',
    s.employee.branch?.name || 'Unassigned',
    s.employee.designation || '—',
    `${s.daysPresent} days`,
    s.lateDays > 0 ? `${s.lateDays}d (${s.totalLateHours.toFixed(1)}h)` : '0d (0h)',
    s.earlyDays > 0 ? `${s.earlyDays}d (${s.totalEarlyHours.toFixed(1)}h)` : '0d (0h)',
    s.baseSalary > 0 ? s.baseSalary.toLocaleString('en-PK') : '—',
    s.totalDeductions > 0 ? `- ${s.totalDeductions.toLocaleString('en-PK')}` : '0',
    s.netSalary > 0 ? s.netSalary.toLocaleString('en-PK') : '0',
  ])

  // Total Summary Row (ONLY Base Salary, Deductions, and Net Payable)
  tableRows.push([
    '',
    'TOTAL SUMMARY',
    '',
    '',
    '—',
    '—',
    '—',
    totalBaseSalary.toLocaleString('en-PK'),
    `- ${totalDeductions.toLocaleString('en-PK')}`,
    totalNetSalary.toLocaleString('en-PK'),
  ])

  autoTable(doc, {
    startY: startY,
    head: tableHeaders,
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [51, 65, 85],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' }, // #
      1: { cellWidth: 42, fontStyle: 'bold' }, // Name
      2: { cellWidth: 28 }, // Branch
      3: { cellWidth: 30 }, // Designation
      4: { cellWidth: 20, halign: 'center' }, // Present
      5: { cellWidth: 30, halign: 'center' }, // Late
      6: { cellWidth: 30, halign: 'center' }, // Early
      7: { cellWidth: 30, halign: 'right' }, // Base Salary
      8: { cellWidth: 28, halign: 'right', textColor: [220, 38, 38] }, // Deductions (Red)
      9: { cellWidth: 31, halign: 'right', fontStyle: 'bold', textColor: [16, 185, 129] }, // Net Salary (Green)
    },
    didParseCell: (data) => {
      // Style the total summary row at the bottom
      if (data.row.index === tableRows.length - 1) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fillColor = [241, 245, 249]
        data.cell.styles.textColor = [15, 23, 42]
      }
    },
    margin: { top: 12, left: 10, right: 10, bottom: 12 },
  })

  // 4. Page Numbers Footer
  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(148, 163, 184)
    doc.text(
      `Page ${i} of ${totalPages}   •   Nire Staff Management System   •   Confidential Report`,
      148.5,
      202,
      { align: 'center' }
    )
  }

  // Save the PDF file
  const fileName = `Nire_Monthly_Attendance_${monthStr.replace('-', '_')}_${branchName.replace(/\s+/g, '_')}.pdf`
  doc.save(fileName)
}

export interface MonthlyVisitExportRecord {
  id: string
  employee_id: string
  purpose: string | null
  place_name: string | null
  address: string | null
  lat?: number | null
  lng?: number | null
  visited_at: string
  notes?: string | null
  employee?: {
    id?: string
    full_name: string
    designation?: string | null
    phone?: string | null
    branch?: {
      id?: string
      name: string
    } | null
  } | null
}

export interface ExportMonthlyVisitsPdfOptions {
  monthStr: string // e.g. "2026-12"
  branchName?: string
  employeeName?: string
  searchQuery?: string
  visits: MonthlyVisitExportRecord[]
}

function cleanPdfText(value?: string | null, fallback = '-'): string {
  if (!value) return fallback
  const normalized = value.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim()
  return normalized.length > 0 ? normalized : fallback
}

function sanitizeFileSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function formatMonthLabel(monthStr: string): string {
  try {
    const [year, m] = monthStr.split('-').map(Number)
    if (!isNaN(year) && !isNaN(m)) {
      return format(new Date(year, m - 1, 1), 'MMMM yyyy')
    }
  } catch {
    // Fallback below
  }
  return monthStr
}

function formatVisitTimestamp(visitedAt: string): { dateKey: string; display: string } {
  const parsed = new Date(visitedAt)
  if (isNaN(parsed.getTime())) {
    return { dateKey: '', display: cleanPdfText(visitedAt) }
  }
  return {
    dateKey: format(parsed, 'yyyy-MM-dd'),
    display: `${format(parsed, 'dd MMM yyyy')}\n${format(parsed, 'EEE, hh:mm a')}`,
  }
}

export function generateMonthlyVisitsPdf({
  monthStr,
  branchName = 'All Branches',
  employeeName = 'All Employees',
  searchQuery = '',
  visits,
}: ExportMonthlyVisitsPdfOptions) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  })

  const formattedMonth = formatMonthLabel(monthStr)
  const trimmedSearch = searchQuery.trim()

  // Calculate summary metrics from the filtered visits
  const totalVisits = visits.length
  const uniqueEmployeeIds = new Set<string>()
  const uniqueLocations = new Set<string>()
  const activeDateKeys = new Set<string>()

  type EmployeeVisitStats = {
    name: string
    designation: string
    branch: string
    visitCount: number
    days: Set<string>
    locations: Set<string>
  }
  const employeeStatsMap = new Map<string, EmployeeVisitStats>()

  for (const v of visits) {
    const empId = v.employee_id || v.employee?.id || 'unknown'
    uniqueEmployeeIds.add(empId)

    const locationKey = (v.place_name || v.address || '').trim().toLowerCase()
    if (locationKey) uniqueLocations.add(locationKey)

    const { dateKey } = formatVisitTimestamp(v.visited_at)
    if (dateKey) activeDateKeys.add(dateKey)

    let stats = employeeStatsMap.get(empId)
    if (!stats) {
      stats = {
        name: cleanPdfText(v.employee?.full_name, 'Unknown Employee'),
        designation: cleanPdfText(v.employee?.designation, '-'),
        branch: cleanPdfText(v.employee?.branch?.name, 'Unassigned'),
        visitCount: 0,
        days: new Set<string>(),
        locations: new Set<string>(),
      }
      employeeStatsMap.set(empId, stats)
    }
    stats.visitCount += 1
    if (dateKey) stats.days.add(dateKey)
    if (locationKey) stats.locations.add(locationKey)
  }

  const employeeBreakdown = Array.from(employeeStatsMap.values()).sort(
    (a, b) => b.visitCount - a.visitCount || a.name.localeCompare(b.name)
  )

  // Document Colors (consistent with Attendance PDF report)
  const primaryColor: [number, number, number] = [37, 99, 235] // #2563eb
  const darkTextColor: [number, number, number] = [15, 23, 42] // #0f172a
  const secondaryTextColor: [number, number, number] = [100, 116, 139] // #64748b

  // 1. Header Banner
  const bannerHeight = trimmedSearch ? 28 : 24
  doc.setFillColor(...primaryColor)
  doc.rect(0, 0, 297, bannerHeight, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14.5)
  doc.text('NIRE STAFF MANAGEMENT - MONTHLY VISITS REPORT', 10, 11)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.text(`Generated: ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`, 287, 11, {
    align: 'right',
  })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text(
    `Period: ${formattedMonth}   |   Branch: ${branchName}   |   Employee: ${employeeName}`,
    10,
    18
  )

  if (trimmedSearch) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8.5)
    doc.setTextColor(219, 234, 254)
    const displaySearch =
      trimmedSearch.length > 90 ? `${trimmedSearch.slice(0, 87)}...` : trimmedSearch
    doc.text(`Search Filter: "${displaySearch}"`, 10, 24)
  }

  // 2. Summary Metric Cards (total width = 4 * 66.25 + 3 * 4 = 277mm)
  let startY = bannerHeight + 6

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...darkTextColor)
  doc.text('MONTHLY VISITS OVERVIEW', 10, startY)

  startY += 3

  const cardWidth = 66.25
  const cardHeight = 15
  const gap = 4
  const cardY = startY

  const metricCards = [
    {
      label: 'Total Recorded Visits',
      value: `${totalVisits} ${totalVisits === 1 ? 'Visit' : 'Visits'}`,
      color: primaryColor,
    },
    {
      label: 'Active Field Staff',
      value: `${uniqueEmployeeIds.size} ${uniqueEmployeeIds.size === 1 ? 'Employee' : 'Employees'}`,
      color: darkTextColor,
    },
    {
      label: 'Unique Locations',
      value: `${uniqueLocations.size} ${uniqueLocations.size === 1 ? 'Location' : 'Locations'}`,
      color: [16, 185, 129] as [number, number, number],
    },
    {
      label: 'Active Visit Days',
      value: `${activeDateKeys.size} ${activeDateKeys.size === 1 ? 'Day' : 'Days'}`,
      color: [79, 70, 229] as [number, number, number],
    },
  ]

  metricCards.forEach((card, i) => {
    const x = 10 + i * (cardWidth + gap)
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(x, cardY, cardWidth, cardHeight, 2, 2, 'FD')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(...secondaryTextColor)
    doc.text(card.label.toUpperCase(), x + 4, cardY + 5.2)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...card.color)
    doc.text(card.value, x + 4, cardY + 11.5)
  })

  startY = cardY + cardHeight + 7

  // 3. Detailed Visit Logs Table
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...darkTextColor)
  doc.text(
    `DETAILED VISIT LOGS (${totalVisits} ${totalVisits === 1 ? 'RECORD' : 'RECORDS'})`,
    10,
    startY
  )

  startY += 3

  const tableHeaders = [
    [
      '#',
      'Date & Time',
      'Employee',
      'Branch',
      'Place / Client',
      'Purpose',
      'Location / Address',
      'Notes',
    ],
  ]

  const tableRows = visits.map((v, index) => {
    const { display: dateTimeDisplay } = formatVisitTimestamp(v.visited_at)
    const empName = cleanPdfText(v.employee?.full_name, 'Unknown Employee')
    const empDesignation = v.employee?.designation?.trim()
    const employeeCell = empDesignation ? `${empName}\n${empDesignation}` : empName

    const branchCell = cleanPdfText(v.employee?.branch?.name, 'Unassigned')
    const placeCell = cleanPdfText(v.place_name)
    const purposeCell = cleanPdfText(v.purpose)

    let addressCell = cleanPdfText(v.address, '')
    if (!addressCell) {
      if (typeof v.lat === 'number' && typeof v.lng === 'number') {
        addressCell = `${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}`
      } else {
        addressCell = '-'
      }
    }

    const notesCell = cleanPdfText(v.notes)

    return [
      String(index + 1),
      dateTimeDisplay,
      employeeCell,
      branchCell,
      placeCell,
      purposeCell,
      addressCell,
      notesCell,
    ]
  })

  autoTable(doc, {
    startY,
    head: tableHeaders,
    body: tableRows,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2.4,
      textColor: [51, 65, 85],
      overflow: 'linebreak',
      valign: 'top',
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: primaryColor,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' }, // #
      1: { cellWidth: 32, fontStyle: 'bold' }, // Date & Time
      2: { cellWidth: 38 }, // Employee
      3: { cellWidth: 26 }, // Branch
      4: { cellWidth: 34 }, // Place / Client
      5: { cellWidth: 36 }, // Purpose
      6: { cellWidth: 58 }, // Location / Address
      7: { cellWidth: 43 }, // Notes
    },
    margin: { top: 12, left: 10, right: 10, bottom: 16 },
  })

  // 4. Optional Employee Breakdown Summary Table (when multiple employees are in the filtered result)
  if (employeeBreakdown.length > 1) {
    const docWithAutoTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } }
    let summaryStartY = (docWithAutoTable.lastAutoTable?.finalY ?? startY) + 9

    if (summaryStartY > 165) {
      doc.addPage()
      summaryStartY = 16
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...darkTextColor)
    doc.text('VISITS SUMMARY BY EMPLOYEE', 10, summaryStartY)

    const summaryRows = employeeBreakdown.map((item, idx) => [
      String(idx + 1),
      item.name,
      item.designation,
      item.branch,
      String(item.visitCount),
      String(item.days.size),
      String(item.locations.size),
    ])

    summaryRows.push([
      '',
      'TOTAL',
      '',
      `${employeeBreakdown.length} Staff`,
      String(totalVisits),
      String(activeDateKeys.size),
      String(uniqueLocations.size),
    ])

    autoTable(doc, {
      startY: summaryStartY + 3,
      head: [['#', 'Employee Name', 'Designation', 'Branch', 'Total Visits', 'Active Days', 'Unique Locations']],
      body: summaryRows,
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.5,
        textColor: [51, 65, 85],
        overflow: 'linebreak',
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'left',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 65, fontStyle: 'bold' },
        2: { cellWidth: 48 },
        3: { cellWidth: 44 },
        4: { cellWidth: 35, halign: 'center', fontStyle: 'bold', textColor: primaryColor },
        5: { cellWidth: 35, halign: 'center' },
        6: { cellWidth: 40, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === summaryRows.length - 1) {
          data.cell.styles.fontStyle = 'bold'
          data.cell.styles.fillColor = [241, 245, 249]
          data.cell.styles.textColor = darkTextColor
        }
      },
      margin: { top: 12, left: 10, right: 10, bottom: 16 },
    })
  }

  // 5. Page Numbers & Footer
  const totalPages = doc.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.25)
    doc.line(10, 198, 287, 198)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(148, 163, 184)
    doc.text(`Period: ${formattedMonth}   |   Branch: ${branchName}`, 10, 203.5)
    doc.text('Nire Staff Management System', 148.5, 203.5, { align: 'center' })
    doc.text(`Page ${i} of ${totalPages}`, 287, 203.5, { align: 'right' })
  }

  // Build descriptive, filesystem-safe filename reflecting selected filters
  const fileParts = ['Nire_Monthly_Visits', monthStr.replace('-', '_')]
  const branchSegment = sanitizeFileSegment(branchName)
  const employeeSegment = sanitizeFileSegment(employeeName)

  if (branchName !== 'All Branches' && branchSegment) {
    fileParts.push(branchSegment)
  }
  if (employeeName !== 'All Employees' && employeeSegment) {
    fileParts.push(employeeSegment)
  }
  if (branchName === 'All Branches' && employeeName === 'All Employees') {
    fileParts.push('All_Branches')
  }
  if (trimmedSearch) {
    fileParts.push('Filtered')
  }

  doc.save(`${fileParts.join('_')}.pdf`)
}
