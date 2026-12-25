# Fortschrittsbalken einrichten, Anleitung für Claude

Der Nutzer hat dieses Paket von GitHub. Es ist ein Mod für Claude Code (Desktop-App, Bereich „Code“): Über dem Eingabefeld zeigt ein Balken, wie lange die laufende Runde schon dauert und wie lange sie voraussichtlich noch braucht. Der Nutzer kann vermutlich nicht programmieren: Technik übernehmen, kurz und ohne Fachsprache erklären.

**Der Kern der Aufgabe:** Der Balken soll zu **diesem** Nutzer passen. Deshalb wertest du seine letzten 300 Sessions aus, bevor du ihn einbaust.

## Was auf dem PC verändert wird

- Neuer Ordner `%USERPROFILE%\.claude\skills\zeitanzeige`
- Auf sein Ja ein Absatz in `%USERPROFILE%\.claude\CLAUDE.md`
- Gelernte Runden als Zahlen unter `%USERPROFILE%\.claude\plugins\store`

Es werden keine Administratorrechte gebraucht, nichts wird aus dem Netz geladen und nichts verschickt. Der Balken fragt kein Modell und kostet keine Tokens.

## Ablauf

1. **Lesen.** `Lernen.ps1` und `zeitanzeige\hooks` durchsehen. Passt etwas nicht zu dieser Anleitung, aufhören und dem Nutzer sagen, was.
2. **Fassung prüfen.** Die `claude.exe` der Desktop-App liegt meist unter `%APPDATA%\Claude\claude-code\<Version>`, eventuell einen Ordner tiefer. Kennt sie `plugin test` nicht, muss die App erst aktualisiert werden. Dann im Paketordner:
   - `claude plugin validate zeitanzeige` muss mit „Validation passed“ enden, Warnungen sind in Ordnung.
   - `claude plugin test zeitanzeige` muss 46 bestandene Tests zeigen.
3. **Lernen.** Erst ohne Schreiben, dann richtig:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "<Paketordner>\Lernen.ps1" -Trocken
   powershell -NoProfile -ExecutionPolicy Bypass -File "<Paketordner>\Lernen.ps1"
   ```

   Das Skript nimmt die 300 neuesten Sessions aus `%USERPROFILE%\.claude\projects`. Sind es weniger, nimmt es alle. Es misst Dauer, Denkstufe, Länge der Nachricht, Länge der Aufgabenliste und angesagte Zeit, passt die Rechnung an und prüft sie an den jüngsten Runden. **Lies die Chats nicht selbst durch,** das kostet viele Tokens und bringt nichts zusätzlich.
4. **Ergebnis einordnen.** Sag dem Nutzer, wie viele Sessions und Runden es waren, wie lange seine kleinen, mittleren und großen Aufgaben dauern und wie genau die Probe war. Ehrlich bleiben: Die Dauer lässt sich nur ungefähr vorhersagen.
   - **Unter 60 Runden:** Die Grundwerte ab Werk bleiben, der Balken lernt mit jeder Runde dazu. Einen neuen Lernlauf in ein paar Wochen empfehlen.
   - **Null Runden trotz vieler Sessions:** Vermutlich hat sich das Format der Chatdateien geändert. Eine Datei ansehen und `Lies` in `Lernen.ps1` anpassen, statt Werte zu erfinden.
5. **Einbauen.** Den Ordner `zeitanzeige` nach `%USERPROFILE%\.claude\skills\zeitanzeige` kopieren. Liegt dort schon einer, vorher fragen und sichern. Danach muss `claude plugin list` den Eintrag `zeitanzeige@skills-dir` in Version 1.3.0 als geladen zeigen.
6. **Zeitansage einrichten.** Das ist der **wichtigste Hinweis für den Balken**, ohne sie bleibt die Spanne breit. Dem Nutzer den Absatz unten mit seinen eigenen Zahlen aus Schritt 3 zeigen und nach seinem Ja in `%USERPROFILE%\.claude\CLAUDE.md` ergänzen. Vorhandenes bleibt stehen, vorher eine Kopie anlegen.
7. **Ansehen.** Den Nutzer die App neu starten und in einem neuen Chat eine kleine Aufgabe stellen lassen. Über dem Eingabefeld muss der Balken erscheinen. `/zeitanzeige` blendet ihn aus und wieder ein.

## Absatz für die CLAUDE.md

Die Zahlen in spitzen Klammern durch seine eigenen ersetzen, gerundet auf ganze Minuten:

```markdown
- Dauert etwas voraussichtlich länger als zwei Minuten, das vor dem ersten Werkzeug sagen, in der Form „Das dauert etwa 10 bis 15 Minuten“: Der Fortschrittsbalken liest mit. Gemessen an <Zahl> eigenen Runden: kleine Aufgabe <a bis b> Minuten, mittlere <c bis d>, große <e bis f>, auf Denkstufe Maximal <g bis h>. Wird es deutlich länger, neu ansagen („noch etwa 20 Minuten“).
```

Fehlt eine Größe in der Ausgabe von `Lernen.ps1`, gab es dafür unter 8 Runden. Dann weglassen.

## Worauf es ankommt

- **Sprache:** Der Balken versteht Zeitansagen auf Deutsch. Arbeitet der Nutzer auf Englisch, `hooks\ansage.ts` und die gleichen Regeln in `Lernen.ps1` (`Ansage`) ergänzen, dazu Tests.
- **Später neu lernen:** `Lernen.ps1 -Mod "%USERPROFILE%\.claude\skills\zeitanzeige"`. Die neuen Startwerte ersetzen dann die bisher gemerkten Runden, die stecken ja schon in den Chats.
- **Wartezeit zählt nicht:** Solange Claude auf eine Antwort auf eine Rückfrage wartet, steht die Uhr.
- **Kein Balken zu sehen?** `claude plugin list` ansehen, App neu starten, prüfen, ob `/zeitanzeige` ihn ausgeblendet hat.
- **Entfernen:** Ordner `zeitanzeige` aus `.claude\skills` nehmen und den Absatz aus der `CLAUDE.md` löschen.
