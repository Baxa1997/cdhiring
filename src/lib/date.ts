/** Local calendar day as yyyy-mm-dd, so plain string comparison orders dates. */
export function isoDay(offsetDays = 0, from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** The day it is for the database, app.today(): US Central time, wherever the user is. */
export function usDay(offsetDays = 0, now = new Date()) {
  const [y, m, d] = now.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }).split('-').map(Number)
  return isoDay(offsetDays, new Date(y, m - 1, d))
}
export function formatDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
/** A moment in the user's own time zone. The year only shows when it is not this one. */
export function formatTime(at: string, now = new Date()) {
  const d = new Date(at)
  const year = d.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year, hour: 'numeric', minute: '2-digit' })
}
