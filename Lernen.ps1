<#
Lernt aus den eigenen Claude-Code-Chats, wie lange Runden wirklich dauern, und schreibt daraus zeitanzeige\hooks\startwerte.ts.

  powershell -NoProfile -ExecutionPolicy Bypass -File Lernen.ps1               liest die letzten 300 Sessions und schreibt
  ... -Trocken                                                                 rechnet und zeigt nur, schreibt nichts
  ... -Sitzungen 300 -Mod <Ordner zeitanzeige> -Chats <Ordner projects>

Alles läuft auf diesem PC. Die Chats werden nur gelesen, gespeichert werden ausschließlich Zahlen, kein Chattext.
#>
param([int]$Sitzungen = 300, [string]$Mod, [string]$Chats, [switch]$Trocken)
$ErrorActionPreference = 'Stop'; try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
if (-not $Mod) { $Mod = Join-Path $PSScriptRoot 'zeitanzeige' }; if (-not $Chats) { $Chats = Join-Path $(if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { "$env:USERPROFILE\.claude" }) 'projects' }
$ziel = Join-Path $Mod 'hooks\startwerte.ts'; if (-not (Test-Path -LiteralPath $ziel)) { "FEHLT $ziel, bitte mit -Mod den Ordner zeitanzeige angeben"; exit 1 }
if (-not (Test-Path -LiteralPath $Chats)) { "FEHLT Keine Chats unter $Chats"; exit 1 }
Add-Type -ReferencedAssemblies System.Web.Extensions, System.Core -TypeDefinition @'
using System; using System.Collections; using System.Collections.Generic; using System.Globalization; using System.IO; using System.Linq; using System.Text; using System.Text.RegularExpressions; using System.Web.Script.Serialization;
public class Runde { public DateTime Start, Ende; public double Warten; public string Stufe; public object Zug; public int Zeichen, Schritte; public bool Abbruch; public string Text; public double TextNach, ArbeitBis = -1; public int[] W; }
public static class Lerner {
  static readonly string[] Stufen = { "low", "medium", "high", "xhigh", "max" };
  static readonly Dictionary<string, double> Worte = new Dictionary<string, double> { {"ein",1},{"eine",1},{"einen",1},{"einer",1},{"zwei",2},{"drei",3},{"vier",4},{"fünf",5},{"sechs",6},{"sieben",7},{"acht",8},{"neun",9},{"zehn",10},{"zwölf",12},{"fünfzehn",15},{"zwanzig",20},{"dreißig",30},{"vierzig",40},{"viertel",.25},{"halbe",.5},{"halben",.5},{"dreiviertel",.75},{"anderthalb",1.5},{"eineinhalb",1.5},{"zweieinhalb",2.5} };
  static readonly string Zahl = "(\\d+(?:[.,]\\d+)?|" + string.Join("|", Worte.Keys.ToArray()) + ")", Einheit = "(sekunden?|minuten?|min|stunden?|std)";
  static readonly Regex Zeit = new Regex("(?<![\\p{L}\\d.,])" + Zahl + "\\s*" + Einheit + "?\\s*(?:(?:bis|oder|-|–)\\s*(?:zu\\s*)?" + Zahl + "\\s*)?" + Einheit + "(?![\\p{L}\\d])");
  static double Sek(string z, string e) { double w; if (!Worte.TryGetValue(z, out w)) w = double.Parse(z.Replace(',', '.'), CultureInfo.InvariantCulture); return w * (e.StartsWith("st") ? 3600 : e.StartsWith("m") ? 60 : 1); }
  // Dieselben Regeln wie ansage() in hooks/ansage.ts für den ersten Text einer Runde
  public static double[] Ansage(string text) {
    string g = Regex.Replace(text.ToLowerInvariant(), "[*_\x60]", ""); g = Regex.Replace(g, "\\bca\\.?(?=\\s)", "circa"); g = Regex.Replace(g, "(?:ein paar|wenige) minuten", "2 bis 5 minuten"); g = Regex.Replace(g, "(viertel)(stunde)", "$1 $2");
    g = Regex.Replace(g, "(?<!\\p{L})(?:gute?[nrs]?|knappe?[nrs]?|ganze?[nrs]?|kleine?[nrs]?)\\s+", ""); g = Regex.Replace(g, "(?<!\\p{L})eine[rn]?\\s+(?=(?:halbe|viertel|dreiviertel))", "");
    foreach (string satz in Regex.Split(g, "(?<=[.!?:])\\s+|\\n+")) { var m = Zeit.Match(satz); if (!m.Success || !Regex.IsMatch(satz, "dauer[nt]|rechne|brauche|schätz|voraussichtlich|fertig|noch")) continue;
      string e = m.Groups[4].Value; double von = Sek(m.Groups[1].Value, m.Groups[2].Success ? m.Groups[2].Value : e), bis = m.Groups[3].Success ? Sek(m.Groups[3].Value, e) : von; if (von >= 5 && bis >= von && bis <= 36000) return new[] { von, bis }; }
    return null;
  }
  static object H(object o, string k) { var d = o as Dictionary<string, object>; object v; return d != null && d.TryGetValue(k, out v) ? v : null; }
  static string T(object o, string k) { return H(o, k) as string; }
  static IEnumerable<object> L(object o) { var a = o as IEnumerable; return a == null || o is string || o is IDictionary ? new object[0] : a.Cast<object>(); }
  static bool Ja(object o, string k) { return true.Equals(H(o, k)); }
  // Schritte einer Liste, die in einem Skript steht: gezählt nach content, sonst nach Texten in der ersten Klammer
  static int Punkte(string s) {
    if (!s.Contains("items")) return 0; int n = Regex.Matches(s, "content\\s*:").Count;
    foreach (string wo in new[] { "items\\s*:\\s*\\[([\\s\\S]*?)\\]\\s*[,}]", "=\\s*\\[([\\s\\S]*?)\\];" }) if (n < 2) { var m = Regex.Match(s, wo); if (m.Success) n = Math.Max(n, Regex.Matches(m.Groups[1].Value, "(['\"\x60])(?:(?!\\1)[\\s\\S])+?\\1").Count); }
    return Math.Min(n, 15);
  }

  static void Werkzeug(Runde r, object b, double nach, DateTime ts, Dictionary<string, DateTime> fragen) {
    string name = T(b, "name") ?? "", id = T(b, "id"); var ein = H(b, "input"); r.ArbeitBis = Math.Max(r.ArbeitBis, nach);
    if (id != null && (name == "AskUserQuestion" || name == "ExitPlanMode")) fragen[id] = ts;
    if (r.Schritte == 0) { if (name.EndsWith("update_plan")) r.Schritte = L(H(ein, "items")).Count(); else if (name == "REPL") { string c = T(ein, "code") ?? ""; if (c.Contains("update_plan")) r.Schritte = Punkte(c); } }
  }
  public static int Kaputt;
  public static List<Runde> Lies(string datei) {
    var fertig = new List<Runde>(); Runde r = null; var fragen = new Dictionary<string, DateTime>(); var js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 500 };
    Action zu = () => { if (r != null && r.Ende > r.Start) fertig.Add(r); r = null; };
    // Zeile für Zeile, ein Verlauf kann über 500 MB groß sein. Mitlesen erlaubt, der Chat darf offen sein
    using (var f = new StreamReader(new FileStream(datei, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete), Encoding.UTF8)) for (string z; (z = f.ReadLine()) != null; ) {
      if (!z.Contains("\"type\":\"user\"") && !z.Contains("\"type\":\"assistant\"") && !z.Contains("\"type\":\"host-row\"")) continue;
      if (fragen.Count == 0 && z.Contains("\"type\":\"tool_result\"")) continue;
      object o; try { o = js.DeserializeObject(z); } catch { Kaputt++; continue; }
      DateTime ts; if (Ja(o, "isSidechain") || !DateTime.TryParse(T(o, "timestamp"), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out ts)) continue;
      string typ = T(o, "type"); var nachricht = H(o, "message"); object inhalt = H(nachricht, "content");
      if (typ == "user" && nachricht != null) {
        var antworten = L(inhalt).Where(x => T(x, "type") == "tool_result").ToList();
        if (antworten.Count > 0) { foreach (var x in antworten) { DateTime seit; string id = T(x, "tool_use_id"); if (id != null && fragen.TryGetValue(id, out seit)) { fragen.Remove(id); if (r != null) r.Warten += (ts - seit).TotalSeconds; } } continue; }
        string t = inhalt as string ?? string.Join(" ", L(inhalt).Where(x => T(x, "type") == "text").Select(x => T(x, "text")).ToArray());
        if (t.StartsWith("[Request interrupted")) { if (r != null) { r.Abbruch = true; if (ts > r.Ende) r.Ende = ts; } zu(); continue; }
        var herkunft = H(o, "origin"); string art = T(herkunft, "kind"); if (Ja(o, "isMeta") && !(herkunft != null && art != "human")) continue; if (Ja(o, "isCompactSummary")) continue;
        string quelle = T(o, "promptSource"); bool mensch = herkunft != null ? art == "human" : quelle == "sdk" || (string.IsNullOrEmpty(quelle) && !Ja(o, "isMeta") && !Regex.IsMatch(t, "^<(command|local|task|system)"));
        object zug = H(H(o, "turnPosition"), "turnIndex"); if (r != null && mensch && zug != null && zug.Equals(r.Zug)) continue;      // in die laufende Runde hinein geschrieben
        zu(); fragen.Clear(); if (mensch) r = new Runde { Start = ts, Ende = ts, Zug = zug, Zeichen = t.Length };
      } else if (typ == "assistant" && r != null && nachricht != null) {
        if ((T(nachricht, "model") ?? "").Contains("synthetic")) continue; r.Ende = ts; double nach = (ts - r.Start).TotalSeconds; if (r.Stufe == null) r.Stufe = T(o, "perTurnEffort") ?? T(o, "effort");
        foreach (var b in L(inhalt)) { string a = T(b, "type"); if (a == "text" && r.Text == null && !string.IsNullOrWhiteSpace(T(b, "text"))) { r.Text = T(b, "text"); if (r.Text.Length > 700) r.Text = r.Text.Substring(0, 700); r.TextNach = nach; } if (a == "tool_use") Werkzeug(r, b, nach, ts, fragen); }
      } else if (typ == "host-row" && r != null) {
        var b = H(o, "block"); if (T(b, "type") == "tool_use") Werkzeug(r, b, (ts - r.Start).TotalSeconds, ts, fragen);
        else if (T(b, "type") == "tool_result") { DateTime seit; string id = T(b, "tool_use_id"); if (id != null && fragen.TryGetValue(id, out seit)) { fragen.Remove(id); r.Warten += (ts - seit).TotalSeconds; } }
      }
    }
    zu(); return fertig;
  }
  // Nur Zahlen bleiben: Dauer, Denkstufe, Zeichen, Schritte, Ansage
  public static List<Runde> Ordne(IEnumerable<Runde> alle, out int ohneStufe) {
    var l = alle.GroupBy(r => r.Start).Select(g => g.OrderByDescending(r => r.Ende).First()).Where(r => !r.Abbruch && (DateTime.UtcNow - r.Ende).TotalMinutes > 15).OrderBy(r => r.Start).ToList();
    var mit = l.Where(r => Array.IndexOf(Stufen, r.Stufe) >= 0).ToList(); ohneStufe = l.Count - mit.Count; if (mit.Count >= 150) l = mit;
    foreach (var r in l) { double a = 0; if (r.Text != null && r.TextNach < r.ArbeitBis) { var z = Ansage(r.Text); if (z != null) a = Math.Round(Math.Sqrt((r.TextNach + z[0]) * (r.TextNach + z[1]))); }
      int s = Array.IndexOf(Stufen, r.Stufe); r.W = new[] { (int)Math.Round(Math.Max(3, (r.Ende - r.Start).TotalSeconds - r.Warten)), s < 0 ? 2 : s, r.Zeichen, r.Schritte, (int)a }; r.Text = null; }
    return l;
  }
  // ---------- Rechnung wie in hooks/schaetzung.ts ----------
  public static double[] Ohne = { 5.08, .49, .83, .32 }, Mit = { 5.24, .36, .23, -.56, .61, 1.02, .1 };
  static double[] Merkmale(int[] w, bool liste) { double l = Math.Log(Math.Min(3000, Math.Max(80, w[2]))) - 5.5, m = w[1] == 4 ? 1 : 0; return liste ? new[] { 1, w[1] - 2, m, w[3] <= 3 ? 1 : 0, w[3] == 5 ? 1 : 0, w[3] >= 6 ? 1 : 0, l } : new[] { 1, w[1] - 2, m, l }; }
  static double Grund(int[] w, bool liste, double[] o, double[] m) { var x = Merkmale(w, liste); var b = liste ? m : o; double s = 0; for (int i = 0; i < x.Length; i++) s += x[i] * b[i]; return s; }
  static double Ziel(int[] w) { return Math.Log(Math.Max(5, w[0])); }
  static double Schaetze(List<int[]> l, int bis, int[] w, double[] o, double[] m) {
    bool liste = w[3] > 0; int ab = Math.Max(0, bis - 400), n = bis - ab; double g = 6, s = 0; double[] naehe = { 1, .2, .03, 0, 0 };
    for (int i = ab; i < bis; i++) { if (liste && l[i][3] == 0) continue; double q = naehe[Math.Abs(l[i][1] - w[1])] * Math.Pow(.5, (n - (i - ab)) / 150.0); g += q; s += q * (Ziel(l[i]) - Grund(l[i], liste, o, m)); }
    return Grund(w, liste, o, m) + s / g;
  }
  // Kleinste Quadrate, zu den Grundwerten ab Werk hingezogen: Wenige Runden ändern wenig
  public static double[] Passe(List<int[]> l, bool liste) {
    var b0 = liste ? Mit : Ohne; int k = b0.Length; var a = new double[k, k + 1]; for (int i = 0; i < k; i++) a[i, i] = i == 0 ? 3 : 15;
    foreach (var w in l) { if (liste != w[3] > 0) continue; var x = Merkmale(w, liste); double r = Ziel(w) - Grund(w, liste, Ohne, Mit); for (int i = 0; i < k; i++) { for (int j = 0; j < k; j++) a[i, j] += x[i] * x[j]; a[i, k] += x[i] * r; } }
    for (int i = 0; i < k; i++) { double p = a[i, i]; for (int j = i; j <= k; j++) a[i, j] /= p; for (int z = 0; z < k; z++) if (z != i) { double f = a[z, i]; for (int j = i; j <= k; j++) a[z, j] -= f * a[i, j]; } }
    var neu = new double[k]; for (int i = 0; i < k; i++) neu[i] = Math.Round(b0[i] + a[i, k], 3); return neu;
  }
  static double Mitte(IEnumerable<double> x) { var s = x.OrderBy(v => v).ToList(); return s[s.Count / 2]; }
  // Probe an den jüngsten 30 Prozent, die Rechnung kennt dabei nur Früheres: ab Werk, mit eigenen Runden, dazu eigene Grundwerte. Mittlere Abweichung als Faktor
  public static double[] Pruefe(List<int[]> l) {
    int ab = l.Count * 7 / 10; var frueh = l.Take(ab).ToList(); double[] o = Passe(frueh, false), m = Passe(frueh, true); var leer = new List<int[]>(); var e = new[] { new List<double>(), new List<double>(), new List<double>() };
    for (int i = ab; i < l.Count; i++) { double y = Ziel(l[i]); e[0].Add(Math.Abs(y - Schaetze(leer, 0, l[i], Ohne, Mit))); e[1].Add(Math.Abs(y - Schaetze(l, i, l[i], Ohne, Mit))); e[2].Add(Math.Abs(y - Schaetze(l, i, l[i], o, m))); }
    return e.Select(x => Math.Exp(Mitte(x))).ToArray();
  }
}
'@
# Neueste zuerst. Unterordner und agent-Dateien gehören zu Subagenten, nicht zu eigenen Nachrichten
$dateien = @(Get-ChildItem -LiteralPath $Chats -Directory | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Filter *.jsonl -File } | Where-Object { $_.Name -notlike 'agent-*' } | Sort-Object LastWriteTime -Descending | Select-Object -First $Sitzungen)
$alle = New-Object 'System.Collections.Generic.List[Runde]'
foreach ($d in $dateien) { try { $alle.AddRange([Lerner]::Lies($d.FullName)) } catch { "HINWEIS Nicht lesbar: $($d.Name), $($_.Exception.Message)" } }
$ohne = 0; $r = [Lerner]::Ordne($alle, [ref]$ohne); $n = $r.Count
"Gelesen: $($dateien.Count) Sessions, $n auswertbare Runden auf eigene Nachrichten, $([Lerner]::Kaputt) unlesbare Zeilen"
if ($n -eq 0) { 'HINWEIS Keine auswertbaren Runden. Die Grundwerte ab Werk bleiben, der Balken lernt ab jetzt mit.'; exit 0 }
$w = New-Object 'System.Collections.Generic.List[int[]]'; foreach ($x in $r) { $w.Add($x.W) }
"Zeitraum: $($r[0].Start.ToLocalTime().ToString('dd.MM.yyyy')) bis $($r[$n - 1].Start.ToLocalTime().ToString('dd.MM.yyyy')), mit Aufgabenliste $(@($w | Where-Object { $_[3] }).Count), mit Zeitansage $(@($w | Where-Object { $_[4] }).Count), ohne bekannte Denkstufe $ohne"
function Spanne([string]$name, $l) { $s = @($l | Where-Object { $null -ne $_ } | ForEach-Object { $_[0] } | Sort-Object); if ($s.Count -ge 8) { '  {0,-30} {1,4} Runden, die mittlere Hälfte {2:0.0} bis {3:0.0} min' -f $name, $s.Count, ($s[[int]($s.Count * .25)] / 60), ($s[[int]($s.Count * .75)] / 60) } }
'So lange dauern die Runden hier:'
$stufen = 'low', 'medium', 'high', 'xhigh', 'max'; foreach ($k in 0..4) { Spanne "Denkstufe $($stufen[$k])" ($w | Where-Object { $_[1] -eq $k }) }
Spanne 'klein (Liste bis 3 Schritte)' ($w | Where-Object { $_[3] -ge 1 -and $_[3] -le 3 }); Spanne 'mittel (4 bis 5 Schritte)' ($w | Where-Object { $_[3] -ge 4 -and $_[3] -le 5 }); Spanne 'groß (ab 6 Schritten)' ($w | Where-Object { $_[3] -ge 6 })
$o = [Lerner]::Ohne; $m = [Lerner]::Mit
if ($n -ge 60) {
  $p = [Lerner]::Pruefe($w); 'Probe an den jüngsten 30 Prozent, mittlere Abweichung direkt nach dem Start: ab Werk {0:0.00}-fach, mit eigenen Runden {1:0.00}-fach, dazu eigene Grundwerte {2:0.00}-fach' -f $p[0], $p[1], $p[2]
  if ($p[2] -lt $p[1]) { $o = [Lerner]::Passe($w, $false); $m = [Lerner]::Passe($w, $true); 'OK Eigene Grundwerte sind besser und werden benutzt' } else { 'OK Die Grundwerte ab Werk bleiben, die eigenen Runden zählen trotzdem' }
} else { 'HINWEIS Unter 60 Runden, die Grundwerte ab Werk bleiben. In ein paar Wochen noch einmal lernen lassen.' }
$inv = [Globalization.CultureInfo]::InvariantCulture; $satz = { param($z) ($z | ForEach-Object { ([double]$_).ToString($inv) }) -join ', ' }
$letzte = @($w | Select-Object -Last 400); $zeilen = for ($k = 0; $k -lt $letzte.Count; $k += 8) { '  ' + (($letzte[$k..([Math]::Min($k + 7, $letzte.Count - 1))] | ForEach-Object { '[' + ($_ -join ', ') + '],' }) -join ' ') }
$text = @(
  "// Gelernt am $(Get-Date -Format 'dd.MM.yyyy') aus $($dateien.Count) Sessions mit $n Runden, geschrieben von Lernen.ps1."
  "import type { Runde } from './schaetzung'", ''
  '/** Kennung des letzten Lernlaufs. Ändert sie sich, gelten die Startwerte statt der bisher gemerkten Runden. */'
  "export const STAND: string = '$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')'", ''
  '/** Logarithmus der Dauer in s: Start, je Denkstufe, höchste Stufe extra, Listenlänge, Länge der Nachricht. */'
  'export const GRUND = {', "  ohneListe: [$(& $satz $o)],", "  mitListe: [$(& $satz $m)],", '} as const', ''
  '/** Je Runde nur Zahlen: Dauer in s, Denkstufe, Zeichen der Nachricht, Schritte der Liste, Ansage in s. */'
  'export const STARTWERTE: readonly Runde[] = ['; $zeilen; ']'; ''
) -join [string][char]10
if ($Trocken) { 'Nur gerechnet, nichts geschrieben.' } else { [IO.File]::WriteAllText($ziel, $text, (New-Object Text.UTF8Encoding $false)); "OK Geschrieben: $ziel, die letzten $($letzte.Count) Runden" }
