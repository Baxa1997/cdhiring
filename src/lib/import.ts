import Papa from 'papaparse'

export interface LeadRow {
  name: string
  phone: string
  email: string
  home: string
  extra: Record<string, string>
}

/** Turns a table with a header row into leads. Unknown columns are kept in `extra`. */
export function tableToLeads(table: string[][]): LeadRow[] {
  const [head, ...rows] = table.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean))
  if (!head || !rows.length) throw new Error('Add a header row and at least one driver row.')
  const find = (...patterns: RegExp[]) => {
    for (const p of patterns) {
      const i = head.findIndex((h) => p.test(h))
      if (i >= 0) return i
    }
    return -1
  }
  const phone = find(/phone|mobile|cell|tel/i)
  const email = find(/mail/i)
  const home = find(/^(home )?state$/i)
  const name = find(/driver.*name|full.*name|^name$/i, /name|driver/i)
  if (name < 0 || phone < 0) throw new Error('The sheet needs a driver name column and a phone column.')
  const known = [name, phone, email, home]
  return rows.map((r) => {
    const state = home >= 0 ? (r[home] ?? '') : ''
    const extra = Object.fromEntries(head.flatMap((h, i) => (h && r[i] && !known.includes(i) ? [[h, r[i]]] : [])))
    const isCode = /^[A-Za-z]{2}$/.test(state)
    if (state && !isCode) extra[head[home]] = state
    return { name: r[name] ?? '', phone: r[phone] ?? '', email: email >= 0 ? (r[email] ?? '') : '', home: isCode ? state.toUpperCase() : '', extra }
  })
}

export const parseText = (text: string) => tableToLeads(Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { delimitersToGuess: [',', '\t', ';', '|'] }).data)

export async function parseFile(file: File): Promise<LeadRow[]> {
  if (/\.csv$/i.test(file.name)) return parseText(await file.text())
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose a .csv or .xlsx file.')
  const { readSheet } = await import('read-excel-file/browser')
  const rows = await readSheet(file)
  return tableToLeads(rows.map((r) => r.map((c) => (c === null ? '' : String(c)))))
}
