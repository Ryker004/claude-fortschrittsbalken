import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Zeile } from '../types'
import { ansage } from './ansage'
import { balken, HOEHE } from './balken'
import { erwarte, STUFEN } from './schaetzung'
import type { Lage, Runde } from './schaetzung'
import { STAND, STARTWERTE } from './startwerte'
import { dauerText, laufText, restText } from './texte'

/** So oft rückt der Balken während einer Runde weiter. */
const TAKT_MS = 5_000
/** So viele Runden bleiben als Grundlage, die ältesten fallen heraus. */
const MERKEN = 400
/** Die Aufgabenliste der App. */
const LISTE = 'mcp__ccd_turn__update_plan'

type Lauf = {
  beginn: number
  lage: Lage
  /** Schritte der Aufgabenliste, erledigte und alle. */
  erledigt: number
  alle: number
  hatText: boolean
  /** Erste angesagte Gesamtdauer in s, 0 = keine. Aus ihr wird gelernt. */
  ersteAnsage: number
  /** Claude hat eine Frage gestellt. Von da an steht die Uhr bis zur Antwort. */
  wartetSeit: number | null
  vonMensch: boolean
  /** Höchster Füllstand bisher: Der Balken läuft nur bei einer neuen Schätzung zurück. */
  anteil: number
}
type Stand = Omit<Zeile, 'vorher'>

const zeile = atom({ plugin: 'zeitanzeige', key: 'zeile' } as const, null)
const aus = atom({ plugin: 'zeitanzeige', key: 'aus' } as const, false)

let runden: readonly Runde[] = STARTWERTE
let lauf: Lauf | null = null
let takt: Timer | null = null
let schluss: Stand | null = null
let gezeigt: string | null = null
let vonMensch = false

/** Laufzeit in s, ohne das Warten auf Antworten. */
const laufzeit = ({ beginn, wartetSeit }: Lauf, jetzt: number): number =>
  ((wartetSeit ?? jetzt) - beginn) / 1000

function stand(jetzt: number): Stand | null {
  if (lauf === null) return schluss
  if (lauf.wartetSeit !== null) {
    return { art: 'wartet', links: 'Wartet auf deine Antwort', rechts: '', anteil: lauf.anteil }
  }
  const sekunden = laufzeit(lauf, jetzt)
  const erwartung = erwarte(runden, sekunden, lauf.lage)
  if (erwartung) {
    lauf.anteil = Math.max(lauf.anteil, Math.round((sekunden / erwartung[1]) * 1000) / 1000)
  }
  return {
    art: 'läuft',
    links: laufText(sekunden),
    rechts: restText(erwartung, sekunden),
    anteil: lauf.anteil,
  }
}

/** Nach dem Nachladen des Mods: Fertiges bleibt stehen, eine Uhr ohne Runde verschwindet. */
const uebernimm = (alt: Zeile | null): Zeile | null =>
  alt?.art === 'läuft' || alt?.art === 'wartet' ? null : alt

/** Gespeichertes nur übernehmen, wenn es die erwartete Form hat. */
const lies = (wert: unknown): readonly Runde[] =>
  Array.isArray(wert) &&
  wert.length > 0 &&
  wert.every(r => Array.isArray(r) && r.length === 5 && r.every(z => Number.isFinite(z)))
    ? (wert as Runde[])
    : STARTWERTE

async function zeige($: EngineInterface): Promise<void> {
  const jetzt = await $.clock.now()
  const text = JSON.stringify(stand(jetzt))
  if (text === gezeigt) return
  gezeigt = text
  // Erst beim Schreiben ausgewertet: So überschreibt ein später Takt nie das Ende der Runde.
  await update($, zeile, alt => {
    const neu = stand(jetzt)
    const beginnt = neu?.art === 'läuft' && (alt?.art === 'fertig' || alt?.art === 'beendet')
    return neu && { ...neu, vorher: beginnt ? 0 : (alt?.anteil ?? 0) }
  })
}

async function lade($: EngineInterface): Promise<void> {
  runden = lies(await $.store.get('verlauf'))
  const istAus = (await $.store.get('aus')) === true
  if (istAus !== (await read($, aus))) await update($, aus, () => istAus)
}

/** Mehrere Chats teilen sich den Speicher, deshalb nur schreiben, wenn niemand dazwischenkam. */
async function merke($: EngineInterface, runde: Runde): Promise<void> {
  for (let versuch = 0; versuch < 5; versuch += 1) {
    const { value, version } = await $.store.get('verlauf', { isVersioned: true })
    const neu = [...lies(value), runde].slice(-MERKEN)
    const { isSet } = await $.store.set('verlauf', neu, { ifVersion: version })
    if (isSet) {
      runden = neu
      return
    }
  }
}

/** Ein Zwischentext von Claude: Nennt er eine Zeit, wird danach neu geschätzt. */
async function hoere($: EngineInterface, dieser: Lauf, text: string): Promise<void> {
  const zeit = ansage(text, dieser.hatText)
  dieser.hatText = true
  if (zeit === null) return
  const bisher = laufzeit(dieser, await $.clock.now())
  const [von, bis] = [bisher + zeit[0], bisher + zeit[1]]
  dieser.ersteAnsage ||= Math.round(Math.sqrt(von * bis))
  // Die Ansage ist jünger als die zuletzt erledigten Schritte und kennt sie schon.
  dieser.lage = { ...dieser.lage, ansage: [von, bis], fortschritt: null }
  dieser.anteil = 0
  await zeige($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'zeitanzeige',
      description: 'Zeitanzeige über dem Eingabefeld aus- oder einblenden, gilt für alle Chats',
      immediate: true,
    })
    // Nach einem Lernlauf stecken die gemerkten Runden schon in den neuen Startwerten.
    if (STAND !== '' && (await $.store.get('stand')) !== STAND) {
      await $.store.delete('verlauf')
      await $.store.set('stand', STAND)
    }
    await lade($)
    if (lauf === null) await update($, zeile, uebernimm)
    return next(e)
  })

  on('prompt.submit', ($, e, next) => {
    // Nachrichten in eine laufende Runde hinein beginnen keine neue.
    if (e.turnId === undefined) {
      vonMensch = e.origin.kind === 'composer' || e.origin.kind === 'bridge' || e.origin.kind === 'sdk'
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    lauf = {
      beginn: await $.clock.now(),
      // Die Denkstufe nennt gleich darauf der erste Schritt.
      lage: { stufe: 2, zeichen: e.text.length, schritte: 0, ansage: null, fortschritt: null },
      erledigt: 0,
      alle: 0,
      hatText: false,
      ersteAnsage: 0,
      wartetSeit: null,
      vonMensch,
      anteil: 0,
    }
    vonMensch = false
    takt?.cancel()
    takt = $.clock.every(TAKT_MS, () => {
      void zeige($)
    })
    await lade($)
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const dieser = e.agentId === undefined ? lauf : null
    if (dieser === null) return yield* next(e)
    const stufe = STUFEN.findIndex(s => s === e.effort)
    if (stufe >= 0) dieser.lage = { ...dieser.lage, stufe }
    await zeige($)
    let text = ''
    const antwort = next(e)
    for await (const teil of antwort) {
      if (teil.kind === 'text') text += teil.text
      // Nach dem Text folgt ein Werkzeug: ein Zwischentext, nicht die Antwort.
      if (teil.kind === 'tool' && text) {
        await hoere($, dieser, text)
        text = ''
      }
      yield teil
    }
    return antwort.result
  })

  on('tool.call', { tool: LISTE }, async ($, e, next) => {
    const dieser = e.agentId === undefined ? lauf : null
    if (dieser === null) return next(e)
    const davor = dieser.erledigt / dieser.alle
    if (Array.isArray(e.items) && e.items.length > 0) {
      dieser.alle = e.items.length
      dieser.erledigt = e.items.filter(i => i.status === 'completed').length
      if (dieser.lage.schritte === 0) {
        dieser.lage = { ...dieser.lage, schritte: dieser.alle }
        dieser.anteil = 0
      }
    } else if (e.advance === true) {
      dieser.erledigt = Math.min(dieser.alle, dieser.erledigt + 1)
    } else if (Array.isArray(e.done)) {
      dieser.erledigt = Math.min(dieser.alle, Math.max(dieser.erledigt, ...e.done))
    }
    const anteil = dieser.erledigt / dieser.alle
    if (anteil > 0 && anteil !== davor) {
      const nach = laufzeit(dieser, await $.clock.now())
      dieser.lage = { ...dieser.lage, fortschritt: [anteil, nach] }
    }
    await zeige($)
    return next(e)
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const dieser = e.agentId === undefined ? lauf : null
    if (dieser === null) return next(e)
    const seit = await $.clock.now()
    dieser.wartetSeit = seit
    await zeige($)
    try {
      return await next(e)
    } finally {
      dieser.beginn += (await $.clock.now()) - seit
      dieser.wartetSeit = null
      await zeige($)
    }
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined || lauf === null) return next(e)
    const ende = lauf
    const sekunden = Math.round(laufzeit(ende, await $.clock.now()))
    takt?.cancel()
    takt = null
    lauf = null
    const istFertig = e.reason === 'answer'
    schluss = {
      art: istFertig ? 'fertig' : 'beendet',
      links: (istFertig ? 'Fertig nach ' : 'Beendet nach ') + dauerText(sekunden),
      rechts: '',
      anteil: istFertig ? 1 : ende.anteil,
    }
    await zeige($)
    const { stufe, zeichen, schritte } = ende.lage
    // Abgebrochene zählen nur, wenn sie schon länger liefen als erwartet: Sonst fehlen gerade die längsten.
    const erwartung = erwarte(runden, 0, { ...ende.lage, ansage: null, fortschritt: null })
    if (ende.vonMensch && (istFertig || sekunden > (erwartung?.[1] ?? 0))) {
      await merke($, [sekunden, stufe, zeichen, schritte, istFertig ? ende.ersteAnsage : 0])
    }
    return next(e)
  })

  on('command.run', { command: 'zeitanzeige' }, async $ => {
    // Aus dem Speicher statt aus der Sitzung gelesen: /clear setzt die Sitzungswerte zurück.
    const istAus = (await $.store.get('aus')) !== true
    await $.store.set('aus', istAus)
    await update($, aus, () => istAus)
    return {
      text: istAus
        ? 'Zeitanzeige ist in allen Chats aus. /zeitanzeige holt sie zurück.'
        : 'Zeitanzeige ist in allen Chats wieder an.',
      isTextDisplayOnly: true,
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const z = await read($, zeile)
    if (z === null || e.props.hasSurvey || (await read($, aus))) return next(e)
    if (e.surface !== 'desktop') {
      const { Progress } = $.ui.resolve(e)
      return <Progress label={z.links} value={z.anteil} {...(z.rechts ? { valueText: z.rechts } : {})} />
    }
    const { Box, Svg, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap="xs" width="100%">
        <Box justifyContent="space-between" alignItems="center" columnGap="sm" flexWrap="wrap">
          <Text weight="medium" tabular>
            {z.links}
          </Text>
          <Text size="footnote" dimColor tabular>
            {z.rechts}
          </Text>
        </Box>
        <Svg source={balken(z)} alt={`Fortschritt etwa ${Math.round(z.anteil * 100)} Prozent`} height={HOEHE} />
      </Box>
    )
  })
}
