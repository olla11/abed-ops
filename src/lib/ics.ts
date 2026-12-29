// Fichiers agenda (iCalendar, RFC 5545) pour les réunions ABEDMeet : pièce
// jointe des invitations et flux d'abonnement personnel.

export type EvenementIcs = {
  uid: string
  debut: string            // ISO
  dureeMinutes: number
  titre: string
  description?: string | null
  lieu?: string | null
  url?: string | null
  sequence?: number
  annule?: boolean
  rappelMinutes?: number   // alarme de l'agenda (défaut 30 min)
}

const horodatage = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

const echapper = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// Lignes de 75 octets au plus, suite précédée d'un espace (RFC 5545 §3.1).
function plier(ligne: string): string {
  const octets = Buffer.from(ligne, 'utf8')
  if (octets.length <= 75) return ligne
  const morceaux: string[] = []
  let courant = ''
  let taille = 0
  for (const car of ligne) {
    const t = Buffer.byteLength(car, 'utf8')
    if (taille + t > (morceaux.length ? 74 : 75)) { morceaux.push(courant); courant = ''; taille = 0 }
    courant += car; taille += t
  }
  morceaux.push(courant)
  return morceaux.join('\r\n ')
}

export function genererIcs(evenements: EvenementIcs[], opts: { methode?: 'PUBLISH' | 'CANCEL'; nomAgenda?: string; rafraichirMinutes?: number } = {}): string {
  const maintenant = horodatage(new Date())
  const l: string[] = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ABED-ONG//ABEDMeet//FR', 'CALSCALE:GREGORIAN',
    `METHOD:${opts.methode ?? 'PUBLISH'}`,
  ]
  if (opts.nomAgenda) l.push(`X-WR-CALNAME:${echapper(opts.nomAgenda)}`, 'X-WR-TIMEZONE:Africa/Porto-Novo')
  if (opts.rafraichirMinutes) {
    l.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${opts.rafraichirMinutes}M`, `X-PUBLISHED-TTL:PT${opts.rafraichirMinutes}M`)
  }
  for (const e of evenements) {
    const debut = new Date(e.debut)
    const fin = new Date(debut.getTime() + e.dureeMinutes * 60000)
    const description = [e.description?.trim(), e.url ? `Rejoindre / détails : ${e.url}` : ''].filter(Boolean).join('\n\n')
    l.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${maintenant}`,
      `DTSTART:${horodatage(debut)}`,
      `DTEND:${horodatage(fin)}`,
      `SUMMARY:${echapper((e.annule ? 'ANNULÉE — ' : '') + e.titre)}`,
      `SEQUENCE:${e.sequence ?? 0}`,
      `STATUS:${e.annule ? 'CANCELLED' : 'CONFIRMED'}`,
      'TRANSP:OPAQUE',
    )
    if (description) l.push(`DESCRIPTION:${echapper(description)}`)
    if (e.lieu) l.push(`LOCATION:${echapper(e.lieu)}`)
    if (e.url) l.push(`URL:${e.url}`)
    if (!e.annule) {
      l.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${echapper(e.titre)}`, `TRIGGER:-PT${e.rappelMinutes ?? 30}M`, 'END:VALARM')
    }
    l.push('END:VEVENT')
  }
  l.push('END:VCALENDAR')
  return l.map(plier).join('\r\n') + '\r\n'
}
