# STARHUSH FM

*Rauschfrei bis zum Morgen. · Static-free till sunrise.*

Ein gemütlicher Lofi-Arcade-Shooter für den Browser. Du fliegst das *Nachtlicht*, das kleine Relaisschiff
eines Nachtsenders, durch einen Himmel, der nicht einschlafen kann. Deine Schüsse sind Töne: Sie beruhigen das
Rauschen, statt es zu zerstören. Die Sterne, die es loslässt, fängst du auf, und jeder gefangene Stern spielt
die nächste Note des Nachtlieds.

*A cozy lofi arcade shooter for the browser. Calm the tired Static with music, catch the stars it lets go,
and play the night's melody one star at a time.*

## Spielen

Die Seite läuft auf GitHub Pages: <https://yildiz61.github.io/space-shooter/>. Lokal:

```bash
npm ci
npm run dev        # http://localhost:5173
```

| Aktion | Tastatur | Gamepad | Touch |
|---|---|---|---|
| Bewegen | Pfeiltasten / WASD | linker Stick / D-Pad | irgendwo ziehen (relativ) |
| Feuern | Leertaste / J / Z | A, RT | automatisch, solange der Finger liegt |
| Lauschen (Empfangskegel) | Shift / L | RB / LB | Schalter unten links, oder Finger heben |
| Schlaflied | X / K | B | Knopf unten rechts |
| Teepause | Esc / P | Start | Tasse oben rechts |

## Worum es geht

- **Sterne sind alles:** Erfahrung, Schlaflied-Ladung, Melodie und Sammlung in einer Währung. Sterne steigen auf,
  wer sie will, fliegt unter sie und lauscht. Was du nicht fängst, bleibt als stiller Punkt am Himmel.
- **Mixtapes statt Power-ups:** Kleine Kassetten queren das Bild. Drei Treffer öffnen sie, heraus fällt ein
  Abzeichen mit Buchstaben (**W**elle, **C**hor, **E**cho, **B**ass, **O**rgel). Gleicher Buchstabe heißt eine
  Stufe höher, auf Stufe 3 gibt es eine „ZUGABE!“.
- **Hörerpost:** Bei jedem Level-up wählst du eine von drei Postkarten (Perks), immer in einer Atempause.
- **Bosse** sind Schlafräuber des Alltags. Beruhigt steigen sie als Sternbild auf. Dazwischen warten Mid-Bosse.
- **Ruhig by design:** feste Obergrenzen für Kugeln und Tempo, jede Attacke wird angekündigt, kein Blinken,
  keine Wackelkamera, regelmäßige stille Momente. Keine Highscores: Dein Fortschritt ist der Nachthimmel.

## Technik

- [Phaser 4](https://phaser.io) (WebGL), [Tone.js](https://tonejs.github.io) für prozedurale Musik und Klänge,
  Vite, TypeScript (strict), Vitest.
- Alle Grafiken und Klänge entstehen im Code, es gibt keine Bild- oder Audiodateien.
- Schriften: Pixelify Sans, VT323, Silkscreen, Press Start 2P (alle unter der SIL Open Font License, via Fontsource).
- Das vollständige Design steht in [`DESIGN.md`](DESIGN.md).

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # dist/ (base './', bereit für GitHub Pages)
node scripts/smoke.mjs                          # Headless-Smoke-Test des Builds
node scripts/playtest.mjs '#s0' 150 out/a1      # Bot-Playtest einer Stage (siehe Kopf der Datei)
```

Debug-Einstiege per URL-Hash: `#play`, `#s<n>`, `#s<n>-mid`, `#s<n>-boss` (n = 0 A1 … 3 B2). Sie starten
immer einen neuen Lauf mit Summen I, Level 1 und ohne Perks; für Balance-Tests setzt `playtest.mjs` per
`WEAPON=wave3 LEVEL=6 PERKS=warm_tubes:2` eine passende Ausrüstung. `CHIP=0.02` zieht dem aktiven Boss
zusätzlich 2 % seiner HP pro Sekunde ab, damit der einfache Bot auch Beruhigung, Finale und Sendeschluss erreicht.

## Deployment

`.github/workflows/deploy-pages.yml` baut, testet und veröffentlicht `dist/` auf GitHub Pages
(Repository-Einstellungen → Pages → Source: „GitHub Actions“). Jeder Push auf
`claude/arcade-space-shooter-game-l2ly1v` (oder `main`) und jeder manuelle Lauf (`workflow_dispatch`)
deployt automatisch.
