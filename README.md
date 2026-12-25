# Fortschrittsbalken für Claude Code

**Zeigt über dem Eingabefeld, wie lange Claude schon arbeitet und wie lange es voraussichtlich noch dauert.** Die Schätzung lernt aus den eigenen Chats.

*English: A progress bar with a time estimate for the Code tab of the Claude desktop app. It learns from your own past sessions, locally. It currently reads German time announcements only, see FÜR CLAUDE.md for adding other languages.*

![Der Balken in drei Zuständen](bilder/balken.png)

## Einrichten mit Claude

Diesen Text in Claude Code oder in den Bereich „Code“ der Claude-App einfügen, den Rest macht Claude:

```text
Ich möchte einen Fortschrittsbalken für Claude Code einrichten. Er zeigt über dem Eingabefeld, wie lange du für eine Aufgabe voraussichtlich noch brauchst. Er liegt hier: https://github.com/Ryker004/claude-fortschrittsbalken
Lade die ZIP-Datei der neuesten Version unter „Releases“ in meine Downloads und entpack sie dort.

Richte ihn bitte komplett für mich ein:

1. Lies die Datei „FÜR CLAUDE.md“ in dem Ordner. Schau in die Skripte, ob sie wirklich nur das tun, was dort steht, und sag mir in zwei, drei Sätzen, was auf meinem PC verändert wird.
2. Werte mit dem Skript „Lernen.ps1“ meine letzten 300 Sessions aus und lerne daraus, wie lange meine Aufgaben wirklich dauern. Die Schätzung soll zu mir passen und nicht zu jemand anderem.
3. Sag mir kurz, was dabei herauskam: wie lange kleine, mittlere und große Aufgaben bei mir dauern und wie genau die Schätzung ist.
4. Bau den Balken ein. Zeig mir den Absatz für meine CLAUDE.md, damit du mir ab jetzt vor größeren Aufgaben eine Zeit nennst, und trag ihn nach meinem Ja ein.
5. Prüf, ob alles läuft, und sag mir, was ich selbst anklicken muss.

Ich kann nicht programmieren, also erklär es einfach und übernimm die Technik. Meine Chats bleiben auf meinem PC. Frag mich, bevor du etwas überschreibst, das schon da ist.
```

## So kommt die Schätzung zustande

1. **Erfahrung:** `Lernen.ps1` wertet die letzten 300 Sessions auf dem eigenen PC aus. Gespeichert werden nur Zahlen, kein Text.
2. **Zeitansage:** Nennt Claude vor einer größeren Aufgabe selbst eine Zeit, liest der Balken sie mit. Das macht am meisten aus.
3. **Erledigte Schritte:** Hakt Claude seine Aufgabenliste ab, wird die Schätzung schärfer.

**Ehrlich gesagt:** Es bleibt eine Schätzung. An 832 echten Runden lag sie im mittleren Fall direkt nach dem Start etwa um das 1,9-Fache daneben, mit Zeitansage nach einer Minute um das 1,4-Fache.

## Was drin ist

| Datei | Wofür |
|---|---|
| [FÜR CLAUDE.md](FÜR%20CLAUDE.md) | Anleitung, nach der Claude alles einrichtet |
| [Lernen.ps1](Lernen.ps1) | wertet die eigenen Chats aus, für Windows |
| [zeitanzeige](zeitanzeige) | der Balken selbst, mit [eigener Anleitung](zeitanzeige/LIESMICH.md) und 46 Tests |

Der Balken kostet keine Tokens, weil er kein Modell fragt. Er nutzt eine junge Schnittstelle von Claude Code und kann nach einem Update eine Anpassung brauchen. Das Projekt stammt nicht von Anthropic.

## Lizenz

[MIT-Lizenz](LICENSE): benutzen, ändern und weitergeben ist erlaubt.
