import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { ansage } from '../hooks/ansage'
import { balken } from '../hooks/balken'
import { erwarte } from '../hooks/schaetzung'
import type { Lage, Runde } from '../hooks/schaetzung'
import { STAND, STARTWERTE } from '../hooks/startwerte'
import { dauerText, laufText, minuten, restText } from '../hooks/texte'

const START = 1_800_000_000_000
const MINUTE = 60_000
const LISTE = 'mcp__ccd_turn__update_plan'
const FLAECHEN = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const SPANNE = /(?:meist noch|noch etwa) (\d+) bis (\d+) min$/

const band = (extra: object = {}) =>
  ({
    plugin: 'zeitanzeige',
    component: 'AbovePrompt',
    requestId: 'band',
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: true,
      maxRows: 10,
      bodyColumns: 80,
      scroll: { offset: 0, bodyRows: 10 },
      view: {},
      ...extra,
    },
  }) as const

/** Was Claude in der nächsten Anfrage sagt und ob danach ein Werkzeug folgt. */
let claude = { text: '', nutztWerkzeug: true }

/** Die App darunter: Uhr, Speicher, Claude und die Ereignisse, auf die die Anzeige hört. */
function app(on: On, speicher: Record<string, unknown> = {}, dazwischen?: () => Runde[]) {
  const gemerkt: Record<string, unknown> = { ...speicher }
  const stand: Record<string, number> = {}
  let stoerung = dazwischen
  on('store.get', (_, e) =>
    e.isVersioned
      ? { value: gemerkt[e.key], version: stand[e.key] ?? 0 }
      : { value: gemerkt[e.key] },
  )
  on('store.delete', (_, e) => {
    delete gemerkt[e.key]
    return { value: undefined }
  })
  on('store.set', (_, e) => {
    if (stoerung && e.key === 'verlauf') {
      // Ein anderer Chat schreibt genau zwischen Lesen und Schreiben.
      gemerkt.verlauf = stoerung()
      stand.verlauf = (stand.verlauf ?? 0) + 1
      stoerung = undefined
    }
    const version = stand[e.key] ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== version) return { value: { isSet: false, version } }
    gemerkt[e.key] = e.value
    stand[e.key] = version + 1
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: version + 1 } }
  })
  const uhr = mock.clock(on, { now: START })
  let antworte = () => {}
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'zeitanzeige' } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    const { text, nutztWerkzeug } = claude
    // In Stücken, wie der Text wirklich ankommt.
    for (const stueck of text.match(/[^]{1,9}/g) ?? []) yield { kind: 'text', index: 0, text: stueck }
    if (nutztWerkzeug) yield { kind: 'tool', index: 1, id: 'w1', name: 'REPL' }
    return { turnId: e.turnId, index: e.index, answer: text, toolUses: [], stopReason: null, usage: null }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', async (_, e) => {
    if (e.tool === 'AskUserQuestion') await new Promise<void>(fertig => (antworte = fertig))
    return { result: {} }
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>app</Text>
  })
  return { uhr, gemerkt, antworte: () => antworte() }
}

type Element = { type: string; text: string; props: Record<string, unknown> }
type Flaeche = { findAll: (suche: object) => Promise<Element[]>; find: (suche: object) => Promise<Element | undefined> }

/** Alle Wörter der Anzeige, sonst „app“. Am Handy steckt der Balken samt Text in einem Element. */
async function worte(ui: unknown): Promise<string> {
  const f = ui as Flaeche
  const texte = (await f.findAll({ type: 'Text' })).map(t => t.text)
  const balken = (await f.findAll({ type: 'Progress' })).map(b => b.props.label + ' ' + (b.props.valueText ?? ''))
  // Das Band stapelt die Zeilen aller Mods, die der Test-App steht immer mit darin.
  const eigene = [...texte, ...balken].filter(t => t !== 'app')
  return eigene.join(' ').replace(/\s+/g, ' ').trim() || 'app'
}

/** Die angezeigte Restzeit in Minuten, von und bis. */
async function rest(ui: unknown): Promise<[number, number]> {
  const text = await worte(ui)
  const treffer = SPANNE.exec(text)
  if (!treffer) throw new Error('keine Spanne: ' + text)
  return [Number(treffer[1]), Number(treffer[2])]
}

/** Füllstand und voriger Füllstand in Prozent, wie sie gezeichnet werden. */
async function stand(ui: unknown): Promise<[number, number]> {
  const bild = String((await (ui as Flaeche).find({ type: 'Svg' }))?.props.source)
  const zahl = (muster: RegExp) => Number(muster.exec(bild)?.[1])
  return [zahl(/class="voll" width="([\d.]+)%"/), zahl(/from\{width:([\d.]+)%/)]
}

const oeffne = ($: Engine) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

/** Eine Anfrage an Claude. Gibt zurück, was am anderen Ende ankommt. */
async function sagt($: Engine, text: string, nutztWerkzeug = true, effort: 'low' | 'max' = 'max', agentId?: string) {
  claude = { text, nutztWerkzeug }
  const strom = $.turn.step({
    turnId: 't1',
    index: 0,
    model: 'claude-opus-5-6',
    messageCount: 1,
    effort,
    ...(agentId === undefined ? {} : { agentId }),
  })
  const teile: { kind: string; text?: string }[] = []
  let teil = await strom.next()
  while (!teil.done) {
    teile.push(teil.value)
    teil = await strom.next()
  }
  return { text: teile.map(t => t.text ?? '').join(''), arten: teile.map(t => t.kind), ergebnis: teil.value }
}

async function schicke(
  $: Engine,
  turnId: string,
  kind: 'sdk' | 'composer' | 'task-notification' = 'sdk',
  effort: 'low' | 'max' = 'max',
) {
  await $.prompt.submit({ text: 'Hallo', wait: false, origin: { kind } })
  await $.turn.start({ text: 'Hallo', turnId })
  await sagt($, '', true, effort)
}

const ende = ($: Engine, turnId: string, reason: 'answer' | 'aborted' = 'answer') =>
  $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: reason === 'aborted', turnId, reason })

const plan = ($: Engine, n: number, erledigt = 0) =>
  $.tool.call({
    tool: LISTE,
    items: Array.from({ length: n }, (_, i) => ({ content: String(i), status: i < erledigt ? 'completed' : 'pending' })),
  })

describe('Anzeige', () => {
  for (const surface of FLAECHEN) {
    test('läuft mit und nennt das Ende: ' + surface, async ($, on) => {
      const { uhr } = app(on)
      await oeffne($)
      const ui = await $.ui.mount({ ...band(), surface })

      expect(await worte(ui)).toBe('app')
      await schicke($, 't1')
      expect(await worte(ui)).toMatch(/^Gerade gestartet/)
      expect(await worte(ui)).toMatch(SPANNE)

      await uhr.advance(12_000)
      await plan($, 5)
      await uhr.advance(3 * MINUTE)
      expect(await worte(ui)).toMatch(/^Läuft seit 3 min/)
      expect(await worte(ui)).toMatch(SPANNE)

      await ende($, 't1')
      expect(await worte(ui)).toMatch(/^Fertig nach 3 min/)
      // Der Takt steht: Auch später ändert sich nichts mehr.
      await uhr.advance(10 * MINUTE)
      expect(await worte(ui)).toMatch(/^Fertig nach 3 min/)
      await ui.unmount()
    })
  }

  test('der Balken wächst stetig, setzt mit der Liste neu an und endet voll', async ($, on) => {
    const { uhr } = app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1', 'sdk', 'low')
    await uhr.advance(MINUTE)
    const [ohneListe] = await stand(ui)
    await plan($, 6)
    let [zuletzt, davor] = await stand(ui)
    expect(zuletzt).toBeLessThan(ohneListe)
    expect(davor).toBe(ohneListe)

    for (let i = 0; i < 360; i += 1) {
      await uhr.advance(5_000)
      const [jetzt, vorher] = await stand(ui)
      expect(jetzt).toBeGreaterThanOrEqual(zuletzt)
      expect(jetzt).toBeLessThan(100)
      if (jetzt > zuletzt) expect(vorher).toBe(zuletzt)
      zuletzt = jetzt
    }
    expect(zuletzt).toBeGreaterThan(50)

    await ende($, 't1')
    expect(await stand(ui)).toEqual([100, zuletzt])
    // Die nächste Runde fängt vorne an, ohne den vollen Balken zurückzuspulen.
    await schicke($, 't2')
    expect(await stand(ui)).toEqual([1.2, 1.2])
    await ui.unmount()
  })

  test('ein Abbruch lässt den Balken stehen', async ($, on) => {
    const { uhr } = app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1')
    await uhr.advance(2 * MINUTE)
    const [davor] = await stand(ui)
    await ende($, 't1', 'aborted')
    expect(await worte(ui)).toBe('Beendet nach 2 min')
    expect((await stand(ui))[0]).toBe(davor)
    await ui.unmount()
  })

  for (const [art, danach] of [
    ['fertig', 'bleibt'],
    ['beendet', 'bleibt'],
    ['läuft', 'app'],
    ['wartet', 'app'],
  ] as const) {
    test('nach dem Nachladen: ' + art, async ($, on) => {
      app(on)
      let gespeichert: unknown = { art, links: 'bleibt', rechts: '', anteil: 0.5, vorher: 0.4 }
      on('state.get', { key: 'zeile' }, () => ({ value: { value: gespeichert, version: 1 } }) as never)
      on('state.set', { key: 'zeile' }, (_, e) => {
        gespeichert = e.value
        return { value: { isSet: true, version: 2 } } as never
      })
      await oeffne($)
      const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
      expect(await worte(ui)).toBe(danach)
      await ui.unmount()
    })
  }

  test('eine Umfrage der App hat Vorrang', async ($, on) => {
    app(on)
    await oeffne($)
    await schicke($, 't1')
    const ui = await $.ui.mount({ ...band({ hasSurvey: true }), surface: 'desktop' })
    expect(await worte(ui)).toBe('app')
    await ui.unmount()
  })

  test('Subagenten ändern die Zeile nicht', async ($, on) => {
    const { uhr, gemerkt } = app(on)
    await oeffne($)
    await schicke($, 't1')
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await uhr.advance(MINUTE)
    const vorher = await worte(ui)
    await $.turn.start({ text: '', turnId: 'a1', agentId: 'agent' })
    expect((await sagt($, 'Das dauert etwa 3 Stunden.', true, 'low', 'agent')).text).toBe('Das dauert etwa 3 Stunden.')
    expect(await worte(ui)).toBe(vorher)
    await uhr.advance(MINUTE)
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 'a1', agentId: 'agent', reason: 'answer' })
    expect(await worte(ui)).toMatch(/^Läuft seit 2 min/)
    expect(gemerkt.verlauf).toBeUndefined()
    await ui.unmount()
  })

  test('/zeitanzeige blendet aus und wieder ein', async ($, on) => {
    const { gemerkt } = app(on)
    await oeffne($)
    await schicke($, 't1')
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    const befehl = () => $.command.run({ command: 'zeitanzeige', args: '', presentation: 'inline' } as never)

    expect((await befehl()).text).toMatch(/aus\./)
    expect(await worte(ui)).toBe('app')
    expect(gemerkt.aus).toBe(true)
    expect((await befehl()).text).toMatch(/wieder an/)
    expect(await worte(ui)).toMatch(/^Gerade gestartet/)
    await ui.unmount()
  })
})

describe('Hinweise während der Runde', () => {
  test('die Denkstufe zählt ab der ersten Sekunde', async ($, on) => {
    app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1', 'sdk', 'low')
    // Zahlen hängen von den gelernten Runden ab, die Reihenfolge nicht.
    const lage = (stufe: number) => ({ stufe, zeichen: 5, schritte: 0, ansage: null, fortschritt: null })
    const soll = (stufe: number) => 'Gerade gestartet ' + restText(erwarte(STARTWERTE, 0, lage(stufe)), 0)
    expect(await worte(ui)).toBe(soll(0))
    await ende($, 't1')
    await schicke($, 't2', 'sdk', 'max')
    expect(await worte(ui)).not.toBe(soll(0))
    expect(await rest(ui)).toBeDefined()
    await ui.unmount()
  })

  test('Claudes Zeitansage gilt sofort und kommt unverändert durch', async ($, on) => {
    const { uhr } = app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1')
    await uhr.advance(10_000)
    const satz = 'Das wird größer, ich rechne mit **30 bis 45 Minuten**. Zuerst schaue ich nach.'
    const { text, arten, ergebnis } = await sagt($, satz)
    expect(text).toBe(satz)
    expect(arten[arten.length - 1]).toBe('tool')
    expect(ergebnis.answer).toBe(satz)
    const [von, bis] = await rest(ui)
    expect(von).toBeGreaterThanOrEqual(20)
    expect(bis).toBeLessThanOrEqual(50)

    // Später zählt nur, was die restliche Arbeit meint, und das darf den Balken zurücksetzen.
    await uhr.advance(20 * MINUTE)
    const [davor] = await stand(ui)
    const vorher = await worte(ui)
    await sagt($, 'Jetzt der Test, das dauert etwa eine Minute.')
    expect(await worte(ui)).toBe(vorher)
    await sagt($, 'Das wird größer als gedacht: noch rund 60 bis 90 Minuten.')
    expect((await rest(ui))[0]).toBeGreaterThanOrEqual(40)
    expect((await stand(ui))[0]).toBeLessThan(davor)
    await ui.unmount()
  })

  test('eine Zeit in der Schlussantwort ändert nichts', async ($, on) => {
    app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1')
    const vorher = await worte(ui)
    await sagt($, 'Fertig. Das Laden dauert bei dir noch etwa 3 Stunden.', false)
    expect(await worte(ui)).toBe(vorher)
    await ui.unmount()
  })

  test('erledigte Schritte rücken das Ende näher', async ($, on) => {
    const { uhr } = app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    const nach10 = async (turnId: string, melde: () => Promise<unknown>) => {
      await schicke($, turnId)
      await plan($, 6)
      await uhr.advance(10 * MINUTE)
      await melde()
      const [, bis] = await rest(ui)
      await ende($, turnId, 'aborted')
      return bis
    }
    const ohne = await nach10('t1', async () => {})
    const ganzeListe = await nach10('t2', () => plan($, 6, 5))
    const nummern = await nach10('t3', () => $.tool.call({ tool: LISTE, done: [1, 2, 3, 4, 5] }))
    const einzeln = await nach10('t4', async () => {
      for (let i = 0; i < 5; i += 1) await $.tool.call({ tool: LISTE, advance: true })
    })
    expect(ganzeListe).toBeLessThan(ohne / 2)
    expect([nummern, einzeln]).toEqual([ganzeListe, ganzeListe])
    await ui.unmount()
  })

  test('während einer Rückfrage steht die Uhr', async ($, on) => {
    const { uhr, gemerkt, antworte } = app(on)
    await oeffne($)
    const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
    await schicke($, 't1')
    await uhr.advance(MINUTE)
    const [davor] = await stand(ui)
    const frage = $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
    await uhr.advance(30 * MINUTE)
    expect(await worte(ui)).toBe('Wartet auf deine Antwort')
    expect((await stand(ui))[0]).toBe(davor)
    antworte()
    await frage
    expect(await worte(ui)).toMatch(/^Läuft seit 1 min/)
    await uhr.advance(MINUTE)
    await ende($, 't1')
    expect(await worte(ui)).toBe('Fertig nach 2 min')
    expect((gemerkt.verlauf as Runde[]).at(-1)?.[0]).toBe(120)
    await ui.unmount()
  })
})

describe('Lernen', () => {
  test('merkt sich fertige Runden auf eigene Nachrichten', async ($, on) => {
    const { uhr, gemerkt } = app(on)
    await oeffne($)
    await schicke($, 't1')
    await uhr.advance(20_000)
    await sagt($, 'Das dauert etwa 5 bis 10 Minuten.')
    await plan($, 4)
    await uhr.advance(100_000)
    await sagt($, 'Noch etwa 20 Minuten.')
    await plan($, 6)
    await ende($, 't1')
    const runden = gemerkt.verlauf as Runde[]
    expect(runden.length).toBe(Math.min(400, STARTWERTE.length + 1))
    // Dauer, höchste Denkstufe, „Hallo“, erste Liste, Mitte der ersten Ansage ab Beginn.
    expect(runden.at(-1)).toEqual([120, 4, 5, 4, Math.round(Math.sqrt(320 * 620))])
  })

  test('kurze Abbrüche und Hintergrundmeldungen zählen nicht, lange Abbrüche schon', async ($, on) => {
    const { uhr, gemerkt } = app(on)
    await oeffne($)
    await schicke($, 't1')
    await uhr.advance(MINUTE)
    await ende($, 't1', 'aborted')
    await schicke($, 't2', 'task-notification', 'low')
    await uhr.advance(20 * MINUTE)
    await ende($, 't2')
    expect(gemerkt.verlauf).toBeUndefined()
    await schicke($, 't3', 'sdk', 'low')
    await uhr.advance(20 * MINUTE)
    await ende($, 't3', 'aborted')
    expect((gemerkt.verlauf as Runde[]).at(-1)).toEqual([1200, 0, 5, 0, 0])
  })

  test('nach einem Lernlauf gelten die neuen Startwerte, sonst bleibt Gemerktes', async ($, on) => {
    const { gemerkt } = app(on, { verlauf: [[77, 0, 9, 0, 0]], stand: 'alt' })
    await oeffne($)
    if (STAND === '') {
      expect(gemerkt.verlauf).toEqual([[77, 0, 9, 0, 0]])
    } else {
      expect(gemerkt.verlauf).toBeUndefined()
      expect(gemerkt.stand).toBe(STAND)
    }
  })

  test('hält höchstens 400 Runden', async ($, on) => {
    const voll = Array.from({ length: 400 }, () => [60, 0, 5, 0, 0])
    const { uhr, gemerkt } = app(on, { verlauf: voll })
    await oeffne($)
    await schicke($, 't1')
    await uhr.advance(30_000)
    await ende($, 't1')
    const runden = gemerkt.verlauf as Runde[]
    expect(runden.length).toBe(400)
    expect(runden[399]).toEqual([30, 4, 5, 0, 0])
  })

  test('zwei Chats zugleich: Keine Runde geht verloren', async ($, on) => {
    const { uhr, gemerkt } = app(on, {}, () => [[77, 0, 9, 0, 0]])
    await oeffne($)
    await schicke($, 't1')
    await uhr.advance(30_000)
    await ende($, 't1')
    expect(gemerkt.verlauf).toEqual([[77, 0, 9, 0, 0], [30, 4, 5, 0, 0]])
  })

  for (const kaputt of [[{ dauer: 5 }], [[60, 0, 0]], [[60, 0, 0, 0, null]], [], 'x']) {
    test('unbrauchbarer Speicher, es gelten die Startwerte: ' + JSON.stringify(kaputt), async ($, on) => {
      app(on, { verlauf: kaputt })
      await oeffne($)
      await schicke($, 't1')
      const ui = await $.ui.mount({ ...band(), surface: 'desktop' })
      const lage = { stufe: 4, zeichen: 5, schritte: 0, ansage: null, fortschritt: null }
      expect(await worte(ui)).toBe('Gerade gestartet ' + restText(erwarte(STARTWERTE, 0, lage), 0))
      await ui.unmount()
    })
  }
})

describe('Rechnung', () => {
  const lage = (mehr: Partial<Lage> = {}): Lage => ({
    stufe: 3, zeichen: 300, schritte: 0, ansage: null, fortschritt: null, ...mehr,
  })
  const sicher = (runden: readonly Runde[], s: number, l: Lage) => {
    const e = erwarte(runden, s, l)
    if (e === null) throw new Error('keine Erwartung')
    return e
  }

  test('die Spanne umschließt die Mitte und liegt immer in der Zukunft', async () => {
    for (const stufe of [0, 1, 2, 3, 4]) {
      for (const schritte of [0, 3, 4, 5, 6]) {
        for (const s of [0, 20, 60]) {
          for (const ansage of [null, [600, 600], [600, 900]] as const) {
            for (const fortschritt of [null, [0.5, 20], [1, 20]] as const) {
              const [frueh, mitte, spaet] = sicher(STARTWERTE, s, lage({ stufe, schritte, ansage, fortschritt }))
              expect(s).toBeLessThan(frueh)
              expect(frueh).toBeLessThan(mitte)
              expect(mitte).toBeLessThan(spaet)
            }
          }
        }
      }
    }
    expect(erwarte(STARTWERTE, 24 * 3600, lage())).toBe(null)
  })

  test('höhere Denkstufe und längere Liste dauern länger', async () => {
    const mitte = (l: Partial<Lage>) => sicher(STARTWERTE, 0, lage(l))[1]
    for (const schritte of [0, 4, 6]) {
      for (const stufe of [0, 1, 2, 3]) expect(mitte({ stufe, schritte })).toBeLessThan(mitte({ stufe: stufe + 1, schritte }))
    }
    expect(mitte({ schritte: 3 })).toBeLessThan(mitte({ schritte: 6 }))
  })

  test('lernt aus Runden derselben Denkstufe', async () => {
    const lang: Runde[] = Array.from({ length: 30 }, () => [7200, 4, 300, 0, 0])
    const gelernt = [...STARTWERTE, ...lang]
    const mitte = (r: readonly Runde[], stufe: number) => sicher(r, 0, lage({ stufe }))[1]
    expect(mitte(gelernt, 4)).toBeGreaterThan(1.5 * mitte(STARTWERTE, 4))
    expect(mitte(gelernt, 0)).toBeLessThan(1.1 * mitte(STARTWERTE, 0))
  })

  test('eine Ansage macht die Spanne schmal und wird nach Erfahrung berichtigt', async () => {
    const ansage = [1800, 2700] as const
    const [frueh, , spaet] = sicher(STARTWERTE, 20, lage({ ansage }))
    const [f, , s] = sicher(STARTWERTE, 20, lage())
    expect(spaet / frueh).toBeLessThan(2.2)
    expect(s / f).toBeGreaterThan(3)
    // Wer immer das Doppelte braucht, dem wird aufgeschlagen.
    const zuKnapp: Runde[] = Array.from({ length: 40 }, () => [1200, 3, 300, 0, 600])
    expect(sicher([...STARTWERTE, ...zuKnapp], 20, lage({ ansage }))[1]).toBeGreaterThan(1.4 * Math.sqrt(1800 * 2700))
  })

  test('Texte und Rundung', async () => {
    expect(restText(null, 0)).toBe('so lange dauert es selten')
    expect(restText([65, 70, 80], 60)).toBe('gleich fertig')
    expect(restText([65, 150, 260], 60)).toBe('noch bis zu 3 min')
    expect(restText([230, 240, 250], 60)).toBe('noch etwa 3 min')
    expect(restText([360, 500, 660], 60)).toBe('noch etwa 5 bis 10 min')
    expect(restText([180, 400, 820], 60)).toBe('meist noch 2 bis 15 min')
    expect([0, 9, 10, 59, 60, 200].map(laufText)).toEqual([
      'Gerade gestartet', 'Gerade gestartet', 'Läuft seit 10 s', 'Läuft seit 50 s', 'Läuft seit 1 min', 'Läuft seit 3 min',
    ])
    expect([20, 569, 571, 3440, 3460, 5700].map(minuten)).toEqual([0, 9, 10, 55, 60, 100])
    expect([0, 59, 60, 3599, 3600, 3700].map(dauerText)).toEqual(['0 s', '59 s', '1 min', '59 min', '1 h', '1 h 1 min'])
  })

  test('die Zeichnung ist in sich geschlossen und bleibt in ihren Grenzen', async () => {
    for (const art of ['läuft', 'wartet', 'fertig', 'beendet'] as const) {
      const bild = balken({ art, anteil: 7, vorher: -3 })
      expect(bild).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>.*<\/svg>$/)
      expect(bild).toMatch(/class="voll" width="100\.0%"/)
      expect(bild).toMatch(/from\{width:1\.2%\}/)
      expect(bild).not.toMatch(/NaN|undefined|data:/)
    }
  })
})

describe('Zeitansagen lesen', () => {
  for (const [satz, von, bis] of [
    ['Das dauert etwa 10 bis 15 Minuten.', 10, 15],
    ['Ich rechne mit **30 bis 45 Minuten**. Zuerst schaue ich nach.', 30, 45],
    ['Das dauert 10–20 min, die Festplatte bremst.', 10, 20],
    ['Ich rechne mit **rund anderthalb Stunden** und melde mich.', 90, 90],
    ['Das dauert eine gute halbe Stunde.', 30, 30],
    ['Ich brauche dafür etwa eine Dreiviertelstunde.', 45, 45],
    ['Rechne mit 30 Minuten bis eine Stunde.', 30, 60],
    ['Das dauert 1,5 bis 2 Stunden.', 90, 120],
    ['Das dauert ca. 5 Minuten.', 5, 5],
    ['Das dauert nur ein paar Minuten.', 2, 5],
  ] as const) {
    test(satz, async () => expect(ansage(satz, false)).toEqual([von * 60, bis * 60]))
  }

  test('was keine Ansage ist', async () => {
    for (const satz of [
      'Ich schaue zuerst nach.',
      'Der Test läuft alle 5 Minuten.',
      'Danach bitte 10 bis 20 Minuten nicht spielen.',
      'In Schritt 12 dauert es länger.',
      'Das Laden dauert 30 Stunden.',
    ]) expect(ansage(satz, false)).toBe(null)
  })

  test('später zählt nur die restliche Arbeit', async () => {
    expect(ansage('Es dauert länger als gedacht, noch etwa 20 Minuten.', true)).toEqual([1200, 1200])
    expect(ansage('Ich rechne jetzt mit einer Stunde.', true)).toEqual([3600, 3600])
    expect(ansage('Ich starte neu, das dauert etwa eine Minute.', true)).toBe(null)
    expect(ansage('Das prüfe ich noch nach: Die Karte nennt 12 Stunden mit Regen.', true)).toBe(null)
  })
})
