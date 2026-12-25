# Zeitanzeige

Kleine Erweiterung für den Code-Tab von Claude. Über dem Eingabefeld zeigt ein Fortschrittsbalken während jeder Runde, wie lange sie läuft und wie lange sie noch dauert. Danach steht dort die Dauer der letzten Runde. Es wird kein Modell gefragt, deshalb kostet die Anzeige keine Tokens.

## Was der Balken zeigt

| Balken | Bedeutung |
|---|---|
| orange | Die Runde läuft. Der Füllstand ist die bisherige Zeit gemessen an der erwarteten Gesamtdauer. |
| blass orange | Claude wartet auf eine Antwort. So lange steht die Uhr. |
| grün und voll | Die Runde ist fertig. |
| grau | Die Runde wurde abgebrochen, der Balken bleibt an der letzten Stelle stehen. |

- Er rückt alle 5 Sekunden weiter. Zurück läuft er nur, wenn die Aufgabenliste oder eine neue Zeitansage die Schätzung ändert.
- „noch etwa“ steht vor einer schmalen Spanne, „meist noch“ vor einer breiten.
- **Er misst Zeit, nicht erledigte Arbeit.** Läuft eine Runde länger als gedacht, wächst auch die erwartete Gesamtdauer. Beim Fertigwerden ist er deshalb selten ganz voll und springt dann auf Grün.

## Bedienung

- `/zeitanzeige` im Eingabefeld blendet sie in allen Chats aus oder wieder ein. Andere offene Chats ziehen mit der nächsten Nachricht nach.
- Ganz abschalten: diesen Ordner aus `.claude\skills` herausnehmen oder in `.claude\settings.json` unter `enabledPlugins` den Eintrag `"zeitanzeige@skills-dir": false` setzen.

## Woher die Schätzung kommt

Drei Hinweise, vom frühesten zum schärfsten:

1. **Erfahrung, ab der ersten Sekunde:** Denkstufe, Länge der Nachricht und Länge der Aufgabenliste. Jede Denkstufe dauert etwa anderthalbmal so lange wie die darunter, Maximal noch einmal doppelt so lange.
2. **Zeitansage:** Nennt Claude vor dem ersten Werkzeug eine Zeit („Das dauert etwa 30 bis 45 Minuten“), gilt sie sofort, berichtigt um die übliche Abweichung früherer Ansagen. Später zählt nur, was die restliche Arbeit meint („noch etwa 20 Minuten“). Damit das zuverlässig kommt, steht die Ansage als Vorliebe in der `CLAUDE.md`.
3. **Erledigte Schritte:** Ist mindestens ein Drittel der Liste abgehakt, zählt mit, wie lange das gedauert hat.

- **Grundlage:** `Lernen.ps1` aus dem Paket wertet die letzten 300 eigenen Sessions aus und schreibt die Startwerte nach `hooks/startwerte.ts`. Danach kommt jede fertige Runde auf eine eigene Nachricht dazu, behalten werden die letzten 400. Abgebrochene zählen nur, wenn sie schon länger liefen als erwartet. Gespeichert werden nur Zahlen, kein Text.
- **Spanne:** Etwa jede zweite Runde endet darin. Läuft eine länger als 99 Prozent der ähnlichen, steht dort „so lange dauert es selten“.
- **Grenze:** Den Inhalt der Aufgabe kennt nur die Zeitansage. Bleibt sie aus, ist die Spanne breit.

Rückwirkend geprüft an 832 Runden des Autors: Im mittleren Fall liegt die Schätzung direkt nach dem Start etwa um das 1,9-Fache daneben, mit Zeitansage nach einer Minute um das 1,4-Fache. Die Ansage hilft also am meisten.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `hooks/register.tsx` | hört auf Beginn, Zwischentexte, Schritte und Ende der Runde, zeichnet die Anzeige, merkt sich Dauern |
| `hooks/ansage.ts` | liest Zeitansagen aus Zwischentexten |
| `hooks/schaetzung.ts` | reine Rechnung |
| `hooks/texte.ts` | was links und rechts über dem Balken steht |
| `hooks/balken.ts` | der Balken als Zeichnung, Farben und Höhe |
| `hooks/startwerte.ts` | Startwerte, geschrieben von `Lernen.ps1` |
| `types/index.d.ts` | was die Anzeige sich je Chat merkt |
| `tests/` | 46 Tests |

Gelernte Runden liegen als JSON unter `.claude\plugins\store`. Prüfen nach Änderungen: `claude plugin validate <Ordner>` und `claude plugin test <Ordner>`. Änderungen hier laden laufende Chats von selbst nach.
