// Was links und rechts über dem Balken steht.
import type { Erwartung } from './schaetzung'

/** Bis 10 min auf 1 min, bis 60 min auf 5 min, darüber auf 10 min gerundet. */
export function minuten(sekunden: number): number {
  const m = sekunden / 60
  if (m < 9.5) return Math.round(m)
  return m < 57.5 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10
}

export function dauerText(sekunden: number): string {
  if (sekunden < 60) return Math.max(0, Math.floor(sekunden)) + ' s'
  const m = Math.floor(sekunden / 60)
  if (m < 60) return m + ' min'
  const rest = m % 60
  return Math.floor(m / 60) + ' h' + (rest ? ' ' + rest + ' min' : '')
}

export function laufText(sekunden: number): string {
  // In der ersten Minute in Zehnerschritten, damit die Zeile nicht zappelt.
  const gezeigt = sekunden < 60 ? Math.floor(sekunden / 10) * 10 : sekunden
  return gezeigt < 10 ? 'Gerade gestartet' : 'Läuft seit ' + dauerText(gezeigt)
}

export function restText(erwartung: Erwartung | null, sekunden: number): string {
  if (erwartung === null) return 'so lange dauert es selten'
  const [frueh, , spaet] = erwartung
  const von = minuten(frueh - sekunden)
  const bis = minuten(spaet - sekunden)
  if (bis < 1) return 'gleich fertig'
  if (von < 1) return 'noch bis zu ' + bis + ' min'
  if (von === bis) return 'noch etwa ' + bis + ' min'
  // Eine breite Spanne ist nur Erfahrung, das soll man ihr ansehen.
  return (bis > 3 * von ? 'meist noch ' : 'noch etwa ') + von + ' bis ' + bis + ' min'
}
