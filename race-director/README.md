# RACE CONTROL – Rennleiter-Simulation

Ein Browser-Spiel, in dem du die **Rennleitung** einer professionellen Formel-Meisterschaft übernimmst.
Du fährst nicht selbst – du organisierst und kontrollierst das komplette Rennwochenende: Flaggen, Safety Car,
Vorfälle, Stewards, Boxengasse, Wetter. Die Rennsimulation läuft im Hintergrund unabhängig weiter,
und jede deiner Entscheidungen (oder Nicht-Entscheidungen) hat Konsequenzen.

Alle Teams, Fahrer und Strecken sind fiktiv.

## Starten

Voraussetzung: Node.js 18+.

```bash
cd race-director
npm install
npm run dev          # Entwicklungsserver: http://localhost:5173
```

Produktions-Build:

```bash
npm run build        # erzeugt dist/
npm run preview      # liefert dist/ lokal aus
```

`dist/` verwendet relative Pfade und kann auf jedem statischen Webserver gehostet werden.

Headless-Simulationstest (ohne Browser, druckt Ergebnisse und Statistiken):

```bash
npm run simtest -- lago dynamic assist Q1,Q2,Q3,RACE
# Argumente: Strecke (lago|hafen|sahra|bergpark|ardennes), Wetter (dynamic|dry|wet|mixed),
#            assist|noassist, Sessions
```

## Spielablauf

**Hauptmenü:** Neues Rennwochenende · Karriere · Freies Rennwochenende · Meisterschaft · Rennarchiv · Statistiken · Einstellungen.

**Rennwochenende:** FP1, FP2, FP3, Q1, Q2, Q3 und Rennen (Format einstellbar). Jede Session hat eine eigene Zeitsteuerung
und wird von dir gestartet, pausiert und beendet. Im Qualifying scheiden nach Q1 und Q2 jeweils fünf Fahrer aus,
das Ergebnis (inkl. Startplatzstrafen) bildet die Startaufstellung.

**Race Control (Hauptbereich):**
- Rennsteuerung: Formationsrunde, Startampel, Start abbrechen, pausieren/fortsetzen, beenden, Rennabbruch,
  Neustart (stehend oder hinter dem Safety Car), Rundenanzahl, maximale Renndauer, Zielflagge.
- Neutralisierung: Safety Car (einsetzen, „in this lap“, Überrundete vorbeilassen), Virtual Safety Car,
  Full Course Yellow, rote Flagge.
- Flaggen: Grün, Gelb, Doppelt Gelb, Weiß (pro Marshal-Sektor), Rot, Blau, Schwarz-Weiß, Schwarz, Schwarz-Orange (pro Fahrer), Zielflagge.
- Gefahrenstellen mit erforderlicher Absicherung, Bergung und Medical Car.

**Weitere Ansichten:** Live-Timing, interaktive Streckenkarte (12 einzeln steuerbare Marshal-Sektoren),
Stewards (Untersuchung, Wiederholung, Telemetrie, Beweise, Anhörung, Entscheidung, direkte Strafen),
Funk (Streckenposten, Stewards, Teams, Sicherheitsdienst, Medizin, Technik, Wetter, Boxengasse – mit Aktionsknöpfen),
Boxengasse (Sperrung, Ausfahrt-Ampel, Speed-Limit, Speed-Trap, Stopps), Wetter (Prognose, Nässe, Reifenwahl),
Protokoll (chronologisch, filterbar, Export als .txt).

**Steuerung:** Leertaste = Pause/Fortsetzen · Klick auf Streckenabschnitt = Sektorflaggen & Bergung ·
Klick auf Fahrzeug/Timing-Zeile = Fahrerdetails & Fahrerflaggen.

## Was simuliert wird

- Geschwindigkeitsprofil je Strecke (Kurvenradien, Beschleunigung, Bremsen), Fahrzeug- und Fahrerstärke,
  Reifenabbau, Kraftstoff, Schäden, Tagesform.
- Überholen, Verteidigen, Windschatten-Zonen, Blaue Flaggen, Fehler, Dreher, Track-Limits, Kollisionen,
  Massenunfälle, Motor-/Technikdefekte, Reifenschäden, Trümmerteile, Ölspuren.
- Team-Strategien (aggressiv/ausgewogen/konservativ): Boxenstopps, Reifenwahl, Reaktion auf Wetter und Neutralisierungen.
- Boxengasse mit Speed-Limit, Unsafe Release, Strafen-Abwicklung (5 s/10 s beim Stopp, Drive-Through, Stop-and-Go).
- Dynamisches Wetter (sonnig → Gewitter) mit Einfluss auf Grip, Tempo, Unfallrisiko und Strategie.
- Konsequenzen: ungesicherte Gefahrenstellen verursachen Folgeunfälle, ignorierte Vorfälle machen das Feld aggressiver,
  nicht hereingeholte Autos mit losen Teilen verlieren Trümmer, unberechtigte Strafen führen zu Einsprüchen.

## Bewertung & Karriere

Nach jeder Session wird bewertet: Reaktionszeit, Sicherheit, Regelkonformität, Entscheidungsqualität,
Umgang mit Unfällen, Kommunikation, Zeitmanagement. In der Karriere steigst du vom
*Junior Race Director* bis zum *International Race Director* auf – mit steigenden Anforderungen.
Schwache Leistungen führen zu Verwarnungen, Degradierung oder Entlassung.

Alle Spielstände (laufendes Wochenende, Karriere, Meisterschaft, Archiv, Statistiken, Einstellungen) werden im
LocalStorage des Browsers gespeichert und können in den Einstellungen exportiert/importiert werden.

## Technik

React 18 · TypeScript · Vite · Tailwind CSS · Lucide Icons. Die Simulation (`src/sim/`) ist UI-unabhängig
und läuft mit festem Zeitschritt (0,1 s) bei 1×–32× Simulationsgeschwindigkeit.

```
src/
  sim/        Simulation: engine, session, track, weather, incidents, results, scoring, assist, weekend
  data/       Teams, Fahrer, Strecken
  store/      Spielzustand, Karriere, Persistenz (LocalStorage)
  rc/         Race-Control-Komponenten (Karte, Timing, Steuerung, Stewards, Funk, Boxengasse, Wetter, Protokoll)
  screens/    Hauptmenü, Setup, Race Control, Karriere, Meisterschaft, Archiv, Statistiken, Einstellungen, Auswertung
  components/ UI-Bausteine
scripts/simtest.ts   Headless-Simulationstest
```
