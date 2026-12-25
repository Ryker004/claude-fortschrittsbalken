/** Was über dem Eingabefeld steht. */
export type Zeile = {
  art: 'läuft' | 'wartet' | 'fertig' | 'beendet'
  links: string
  rechts: string
  /** Füllstand des Balkens von 0 bis 1. */
  anteil: number
  /** Der Füllstand davor, von dort läuft der Balken weich weiter. */
  vorher: number
}

declare module 'claude-code' {
  interface PluginState {
    zeitanzeige: {
      /** Null, solange es nichts zu zeigen gibt. */
      zeile: Zeile | null
      /** Mit /zeitanzeige ausgeblendet. */
      aus: boolean
    }
  }
}
