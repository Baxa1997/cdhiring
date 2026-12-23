/**
 * The address that dials a number, or null when it is not clear which number that is.
 * Numbers without a country code are taken as US numbers.
 */
export function dialLink(phone: string) {
  const [number, extension] = phone.split(/(?:ext\.?|x|#)\s*(?=\d+\s*$)/i)
  if (/[^\d\s()+./-]/.test(number)) return null
  const digits = number.replace(/\D/g, '')
  const plus = number.trim().startsWith('+')
  const full = plus && digits.length >= 8 && digits.length <= 15 ? digits
    : digits.length === 10 ? `1${digits}`
    : digits.length === 11 && digits.startsWith('1') ? digits
    : null
  // The comma is a short pause before the extension.
  return full && `tel:+${full}${extension ? `,${extension.trim()}` : ''}`
}
