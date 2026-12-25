// Ab Werk: allgemeine Grundwerte, noch keine eigenen Runden. Lernen.ps1 schreibt diese Datei neu.
import type { Runde } from './schaetzung'

/** Kennung des letzten Lernlaufs. Ändert sie sich, gelten die Startwerte statt der bisher gemerkten Runden. */
export const STAND: string = ''

/** Logarithmus der Dauer in s: Start, je Denkstufe, höchste Stufe extra, Listenlänge, Länge der Nachricht. */
export const GRUND = {
  ohneListe: [5.08, 0.49, 0.83, 0.32],
  mitListe: [5.24, 0.36, 0.23, -0.56, 0.61, 1.02, 0.1],
} as const

/** Je Runde nur Zahlen: Dauer in s, Denkstufe, Zeichen der Nachricht, Schritte der Liste, Ansage in s. */
export const STARTWERTE: readonly Runde[] = []
