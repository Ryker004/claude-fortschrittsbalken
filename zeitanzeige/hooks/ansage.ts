// Liest aus Claudes Zwischentexten, wie lange die Runde dauern soll, zum Beispiel
// „Das dauert etwa 10 bis 15 Minuten“ oder später „noch rund 20 Minuten“.

const WORTE: Record<string, number> = {
  ein: 1, eine: 1, einen: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7,
  acht: 8, neun: 9, zehn: 10, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40,
  viertel: 0.25, halbe: 0.5, halben: 0.5, dreiviertel: 0.75, anderthalb: 1.5, eineinhalb: 1.5,
  zweieinhalb: 2.5,
}
const ZAHL = `(\\d+(?:[.,]\\d+)?|${Object.keys(WORTE).join('|')})`
const EINHEIT = '(sekunden?|minuten?|min|stunden?|std)'
const ZEIT = new RegExp(
  `(?<![\\p{L}\\d.,])${ZAHL}\\s*${EINHEIT}?\\s*(?:(?:bis|oder|-|–)\\s*(?:zu\\s*)?${ZAHL}\\s*)?${EINHEIT}(?![\\p{L}\\d])`,
  'u',
)

/** Der ganze Satz spricht über die Dauer. */
const DAUER = /dauer[nt]|rechne|brauche|schätz|voraussichtlich|fertig|noch/
/** Direkt vor der Zeit: Hier geht es sicher um die ganze restliche Arbeit. */
const REST = /(?:noch|insgesamt|rechne (?:dafür |jetzt |nun )?mit|brauche)\s+(?:(?:etwa|rund|ungefähr|circa|grob|wohl|mindestens|höchstens|maximal|bis zu|weitere)\s+)*$/

const sekunden = (zahl: string, einheit: string): number =>
  (WORTE[zahl] ?? Number(zahl.replace(',', '.'))) *
  (einheit.startsWith('st') ? 3600 : einheit.startsWith('m') ? 60 : 1)

/**
 * Die angesagte Zeit in s, von und bis, sonst null. Am Anfang der Runde genügt „dauert etwa“,
 * später meint das oft nur einen Teilschritt, dann zählt nur „noch etwa“ und Ähnliches.
 */
export function ansage(text: string, istSpaeter: boolean): readonly [von: number, bis: number] | null {
  const glatt = text
    .toLowerCase()
    .replace(/[*_`]/g, '')
    .replace(/\bca\.?(?=\s)/g, 'circa')
    .replace(/(?:ein paar|wenige) minuten/g, '2 bis 5 minuten')
    .replace(/(viertel)(stunde)/g, '$1 $2')
    .replace(/(?<!\p{L})(?:gute?[nrs]?|knappe?[nrs]?|ganze?[nrs]?|kleine?[nrs]?)\s+/gu, '')
    .replace(/(?<!\p{L})eine[rn]?\s+(?=(?:halbe|viertel|dreiviertel))/gu, '')
  for (const satz of glatt.split(/(?<=[.!?:])\s+|\n+/)) {
    const treffer = ZEIT.exec(satz)
    if (!treffer) continue
    if (!(istSpaeter ? REST.test(satz.slice(0, treffer.index)) : DAUER.test(satz))) continue
    const [, a = '', einheitA, b, einheit = ''] = treffer
    const von = sekunden(a, einheitA ?? einheit)
    const bis = b === undefined ? von : sekunden(b, einheit)
    // Mehr als zehn Stunden meint etwas anderes als diese Runde.
    if (von >= 5 && bis >= von && bis <= 36_000) return [von, bis]
  }
  return null
}
