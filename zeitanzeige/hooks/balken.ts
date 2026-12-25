// Der Fortschrittsbalken als Zeichnung. Breiten in Prozent passen ihn jeder Fensterbreite an, die
// Schiene in der Textfarbe der App passt hell wie dunkel.
import type { Zeile } from '../types'

export const HOEHE = 6

const FARBEN = {
  läuft: ['#c4623f', '#e58b69', 1],
  wartet: ['#c4623f', '#e58b69', 0.45],
  fertig: ['#2f8f4e', '#5cb878', 1],
  beendet: ['currentColor', 'currentColor', 0.35],
} as const

/** Ein Rest bleibt immer sichtbar, sonst wirkt der Balken am Anfang leer. */
const breite = (anteil: number): string => (Math.min(1, Math.max(0.012, anteil)) * 100).toFixed(1) + '%'

export function balken({ art, anteil, vorher }: Omit<Zeile, 'links' | 'rechts'>): string {
  const [von, bis, deckung] = FARBEN[art]
  const form = `height="${HOEHE}" rx="${HOEHE / 2}"`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${HOEHE}">` +
    `<style>@keyframes weiter{from{width:${breite(vorher)}}}` +
    '.voll{animation:weiter .8s cubic-bezier(.2,0,0,1)}' +
    '@media(prefers-reduced-motion:reduce){.voll{animation:none}}</style>' +
    `<linearGradient id="farbe"><stop stop-color="${von}"/><stop offset="1" stop-color="${bis}"/></linearGradient>` +
    `<rect width="100%" ${form} fill="currentColor" fill-opacity=".1"/>` +
    `<rect class="voll" width="${breite(anteil)}" ${form} fill="url(#farbe)" fill-opacity="${deckung}"/></svg>`
  )
}
