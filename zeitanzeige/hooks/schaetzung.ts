// Reine Rechnung, ohne Oberfläche: Wie lange dauert eine laufende Runde voraussichtlich?
// Drei Hinweise, vom frühesten zum schärfsten:
// 1. Erfahrung: Denkstufe, Länge der Nachricht und der Aufgabenliste, laufend nachgelernt.
// 2. Ansage: die Zeit, die Claude im ersten Satz selbst nennt, um die übliche Abweichung berichtigt.
// 3. Fortschritt: wie viel der Liste nach welcher Zeit erledigt war.
// Gerechnet wird mit dem Logarithmus der Dauer, denn der ist ungefähr normalverteilt.

import { GRUND } from './startwerte'

/** Eine beendete Runde, nur Zahlen und kein Text. */
export type Runde = readonly [
  /** In s, ohne das Warten auf Antworten. */
  dauer: number,
  /** Denkstufe von 0 (low) bis 4 (max). */
  stufe: number,
  /** Länge der Nachricht. */
  zeichen: number,
  /** Schritte der ersten Aufgabenliste, 0 = keine. */
  schritte: number,
  /** Angesagte Gesamtdauer in s, 0 = keine. */
  ansage: number,
]

/** Was über die laufende Runde bekannt ist. */
export type Lage = {
  stufe: number
  zeichen: number
  schritte: number
  /** Angesagte Gesamtdauer in s, von und bis. */
  ansage: readonly [von: number, bis: number] | null
  /** Erledigter Anteil der Liste und nach wie vielen s er erreicht war. */
  fortschritt: readonly [anteil: number, nach: number] | null
}

/** Voraussichtliche Gesamtdauer in s. Etwa jede zweite Runde endet zwischen früh und spät. */
export type Erwartung = readonly [frueh: number, mitte: number, spaet: number]

/** Eine Glockenkurve über dem Logarithmus der Dauer. */
type Kurve = readonly [gewicht: number, mitte: number, streuung: number]

export const STUFEN = ['low', 'medium', 'high', 'xhigh', 'max'] as const

const FRUEH = 0.25
const SPAET = 0.75
/** Läuft eine Runde länger, als 99 von 100 es täten, wird nichts mehr geschätzt. */
const SELTEN = 0.01
/** So oft liegt eine Ansage oder die Liste ganz daneben, dann zählt der Hinweis davor. */
const IRRTUM = 0.15
/** Erst ab diesem Anteil sagen erledigte Schritte etwas über das Ende. */
const AB_ANTEIL = 1 / 3

/** Wie viel eine frühere Runde auf anderer Denkstufe zählt. */
const naehe = (a: number, b: number): number => [1, 0.2, 0.03][Math.abs(a - b)] ?? 0

/** Anteil der Normalverteilung oberhalb von z, Näherung nach Abramowitz und Stegun 7.1.26. */
function anteilUeber(z: number): number {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const reihe =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
  const jenseits = (reihe * Math.exp(-x * x)) / 2
  return z < 0 ? 1 - jenseits : jenseits
}

/**
 * Jede Denkstufe dauert länger als die darunter, die höchste noch einmal deutlich länger. Lange
 * Nachrichten und Listen verlängern. Unter 80 Zeichen sagt die Länge nichts mehr, auch ein kurzer
 * Satz kann ein großer Auftrag sein. Die Zahlen dazu stehen in GRUND, Lernen.ps1 passt sie an.
 */
function grundwert(stufe: number, zeichen: number, schritte: number): number {
  const laenge = Math.log(Math.min(3000, Math.max(80, zeichen))) - 5.5
  if (schritte === 0) {
    const [start, jeStufe, hoechste, jeLaenge] = GRUND.ohneListe
    return start + jeStufe * (stufe - 2) + (stufe === 4 ? hoechste : 0) + jeLaenge * laenge
  }
  const [start, jeStufe, hoechste, bisDrei, fuenf, abSechs, jeLaenge] = GRUND.mitListe
  const liste = schritte <= 3 ? bisDrei : schritte === 4 ? 0 : schritte === 5 ? fuenf : abSechs
  return start + jeStufe * (stufe - 2) + (stufe === 4 ? hoechste : 0) + liste + jeLaenge * laenge
}

function ausErfahrung(runden: readonly Runde[], { stufe, zeichen, schritte }: Lage): Kurve {
  // Was der Grundwert zuletzt verfehlt hat, wird aufgeschlagen. Neuere Runden zählen mehr.
  const reste = runden.flatMap(([dauer, st, ze, sc], i): [number, number][] =>
    schritte > 0 && sc === 0
      ? []
      : [[
          naehe(stufe, st) * 0.5 ** ((runden.length - i) / 150),
          Math.log(Math.max(5, dauer)) - grundwert(st, ze, schritte > 0 ? sc : 0),
        ]],
  )
  const gewicht = reste.reduce((summe, [g]) => summe + g, 6)
  const rest = reste.reduce((summe, [g, r]) => summe + g * r, 0) / gewicht
  const quadrate = reste.reduce((summe, [g, r]) => summe + g * (r - rest) ** 2, 6 * 1.05 ** 2)
  return [1, grundwert(stufe, zeichen, schritte) + rest, Math.sqrt(quadrate / gewicht)]
}

function ausAnsage(runden: readonly Runde[], stufe: number, von: number, bis: number): Kurve {
  // Wie weit Ansagen bisher danebenlagen, Ausreißer gekappt.
  let gewicht = 5
  let summe = 0
  for (const [dauer, st, , , ansage] of runden) {
    if (ansage === 0) continue
    gewicht += naehe(stufe, st)
    summe += naehe(stufe, st) * Math.min(0.7, Math.max(-0.7, Math.log(dauer / ansage)))
  }
  // Zwischen den beiden genannten Zeiten endet etwa jede zweite Runde.
  const streuung = bis > von ? Math.max(0.3, Math.log(bis / von) / 1.35) : 0.35
  return [1 - IRRTUM, Math.log(von * bis) / 2 + summe / gewicht, streuung]
}

/** Zwei Hinweise zusammen: Der schärfere zählt mehr, passen sie nicht zusammen, sinkt das Gewicht. */
function mitFortschritt([gewicht, mitte, streuung]: Kurve, anteil: number, nach: number): Kurve[] {
  // Die ersten Schritte dauern länger als die letzten.
  const m = Math.log(nach / (1 - (1 - anteil) ** 1.5))
  const v = Math.max(0.12, 1 - anteil) ** 2
  const beide = streuung ** 2 + v
  return [
    [
      (1 - IRRTUM) * gewicht,
      (mitte * v + m * streuung ** 2) / beide,
      Math.sqrt((streuung ** 2 * v) / beide),
    ],
    [IRRTUM * gewicht, mitte, streuung],
  ]
}

/** Null, wenn kaum eine ähnliche Runde je so lange lief. */
export function erwarte(runden: readonly Runde[], sekunden: number, lage: Lage): Erwartung | null {
  const erfahrung = ausErfahrung(runden, lage)
  let kurven: Kurve[] = [erfahrung]
  if (lage.ansage) {
    kurven = [ausAnsage(runden, lage.stufe, ...lage.ansage), [IRRTUM, erfahrung[1], erfahrung[2]]]
  }
  if (lage.fortschritt && lage.fortschritt[0] >= AB_ANTEIL) {
    const [anteil, nach] = lage.fortschritt
    kurven = kurven.flatMap(k => mitFortschritt(k, anteil, nach))
  }
  const laenger = (log: number) =>
    kurven.reduce((summe, [g, m, s]) => summe + g * anteilUeber((log - m) / s), 0)
  const jetzt = Math.log(Math.max(1, sekunden))
  const offen = laenger(jetzt)
  if (offen < SELTEN) return null
  const nach = (p: number): number => {
    let unten = jetzt
    let oben = 14
    for (let i = 0; i < 40; i += 1) {
      const mitte = (unten + oben) / 2
      if (laenger(mitte) > (1 - p) * offen) unten = mitte
      else oben = mitte
    }
    return Math.exp(unten)
  }
  return [nach(FRUEH), nach(0.5), nach(SPAET)]
}
