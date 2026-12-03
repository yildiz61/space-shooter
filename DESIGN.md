# STARHUSH FM
*Ein gemütliches Lofi-Arcade-Spiel · auf UKW 88,0* (EN: *a cozy lofi arcade broadcast · 88.0 FM*)

Finales Game-Design-Dokument v1.0. Das Rückgrat ist das Konzept „radio“. Dazu kommen die besten Ideen aus „stargazer“ und „dreamcafe“, und alle `must_fix`-Punkte der Jury sind eingearbeitet. Code-Bezeichner bleiben englisch (`snake_case`-IDs, `camelCase`-Token).

## 0. Leitplanken (verbindlich)

1. **Eine Fiktion:** Ein kleiner Nachtsender spielt in einer Nacht eine Kassette ab. UI, Übergänge und Audio kommen nur aus der Welt von Radio und Kassette. Tee, Tassen und Pflanzen sind reine Kulisse. Es gibt kein VHS, kein Café und keinen Moderator mit Kopfhörern.
2. **Ein Sternsystem:** eine Währung (*Sternenlicht*), drei Pickup-Größen, eine Bombe (*Schlaflied*) und ein Ziel pro Stage (ein Sternbild mit 6 Knoten).
3. **Ruhe vor Reiz:** Die Bullet-Budgets werden per Test geprüft. Es gibt keine Blitze. Der Arcade-Biss bleibt: Ein Treffer kostet Signal und eine Waffenstufe.
4. **Keine Punkte:** kein Score, kein Zähler, keine Rangliste, auch nicht versteckt. Rückblicke bestehen aus Bildern.
5. **Alles aus Code:** Texturen erzeugt die `TextureFactory` beim Boot, Klang kommt aus Tone.js. Es gibt **keine neuen npm-Abhängigkeiten**: Noise ist Value-Noise, Musiktheorie liefert `src/audio/theory.ts`, Zufall liefert `src/core/rng.ts`.
6. **Wortschatz:** niemals „töten“, „zerstören“ oder „kill“. Gegner werden **beruhigt** (`calm()`, `onCalmed`), Bosse **schlafen ein**.

## 1. Titel, Logline, Erzählrahmen

**Titel:** STARHUSH FM. Deutsche Sender tragen oft englische Namen. Die Frequenz wird lokalisiert: DE „UKW 88,0“, EN „88.0 FM“. Slogan: „Rauschfrei bis zum Morgen.“ / „Static-free till sunrise.“

**Logline:** Du fliegst das *Nachtlicht*, das kleine Relaisschiff eines Nachtsenders, durch einen Himmel, der nicht einschlafen kann. Du spielst dem Rauschen ruhige Töne vor und fängst die Sterne auf, die es loslässt. Jeder gefangene Stern spielt die nächste Note des Nachtlieds.

- **Der Sender:** Auf einem kieselgroßen Mond am Rand der Nacht steht eine Funkhütte mit Antennenmast. Jede Nacht sendet STARHUSH FM ein leises Lied, damit der Himmel schlafen kann. Einen Moderator sieht man nicht, nur das warme Hüttenfenster und die Lampe „AUF SENDUNG“ / „ON AIR“.
- **Der „Feind“:** Heute Nacht ist der Himmel übermüdet. Seine Unruhe ist zu **Rauschen** geworden (*das Rauschen* / *the Static*): Kritzelwesen aus verhedderten Linien. Sie klammern sich an die Sterne wie an Wärmflaschen, und jeder umklammerte Stern verstummt. Böse sind sie nicht, nur müde wie ein Kopf um drei Uhr nachts.
- **Warum wir schießen:** Die Schüsse des Nachtlichts sind Töne auf der Senderfrequenz. Sie *stimmen ein*, statt zu verletzen. Ein eingestimmtes Wesen gähnt, entwirrt sich, lässt seine Sterne los und treibt mit geschlossenen Augen davon.
- **Sterne sind das Signal:** Gefangene Sterne spielen die Melodie und speisen den Sender. Sterne, die du nicht fängst, schweben heim und bleiben als stille Punkte am Himmel. Nichts geht verloren.
- **Bosse** sind alltägliche Schlafräuber: eine Leuchtreklame, ein Bandsalat, ein Wecker, ein Ohrwurm. Beruhigt steigen sie als Sternbild auf. Der Titelhimmel füllt sich so über viele Nächte und ersetzt jede Punktzahl.
- **Struktur:** Ein Durchgang ist eine Kassette. Auf Seite A liegen A1 und A2, dann wird die Kassette umgedreht, auf Seite B folgen B1 und B2. Im Morgengrauen kommt der **Sendeschluss** (*Sign-off*): Die Lampe „AUF SENDUNG“ erlischt, das Hüttenfenster wird dunkel.
- **Wortlos spielbar:** Das Intro besteht aus 3 Standbildern zu je 3 s und lässt sich überspringen:
  1. Hütte, Mast und ein voller Sternenhimmel.
  2. Kritzelwesen kriechen heran und umklammern Sterne, die verblassen.
  3. Eine Luke öffnet sich, das Nachtlicht startet, „AUF SENDUNG“ leuchtet auf.

  Danach erzählen Stage-Karten, „Gute Nacht“-Karten und das Morgengrauen den Rest.

## 2. Art Direction

**Auflösung und Rendering**
- Intern rendert das Spiel **360×640** im Hochformat (9:16), wie `GAME_W`/`GAME_H` im Scaffold. 1 Art-Pixel = 1 Spielpixel.
- Phaser-Einstellungen: `pixelArt: true`, `roundPixels: true`, `Scale.FIT`, `autoCenter: CENTER_BOTH`.
- Die Option „Ganzzahlige Skalierung“ rundet die Skalierung ab und füllt den Rest mit Letterbox.
- Text wird mit `resolution: 3` gerendert. So bleibt er auch bei nicht ganzzahliger Skalierung scharf.
- **Letterbox** auf breiten Bildschirmen: CSS-Fläche in `midnight` mit 4×4-Bayer-Dither nach `ink`, darüber eine angedeutete Senderskala (alle 24 px ein Strich in `smoke` bei 12 %).
- **Querformat auf dem Handy:** Hinweis „Bitte hochkant halten“ / „Please rotate“, das Spiel pausiert.

| Objekt | Größe (px) |
|---|---|
| Spielerschiff „Nachtlicht“ | 16×16 |
| Gegner | 10–28 |
| Mid-Bosse | 40–64 |
| Stage-Bosse | 112–144 |
| Pickups | 5 / 7 / 11 |

**TextureFactory** (läuft einmal beim Boot)
- **Pixel-Sprites** entstehen aus ASCII-Rastern, ein Zeichen pro Palettentoken.
- **Rauschen-Gegner** sind ein geseedeter Random-Walk um eine Grundform (Kreis, Box oder Ring) aus 1-px-Linien. Gebacken werden **3 Boil-Frames, abgespielt mit 4 fps**, Jitter höchstens 1 px. Bei reduzierter Bewegung bleibt ein einziger Frame stehen.
- **Glows** sind radiale Verläufe in 6 Alpha-Stufen (gebändert, das wirkt lofi), in 8, 16, 32 und 96 px.
- **Nebel** ist Value-Noise-fBm mit 4 Oktaven und 4×4-Bayer-Dither, als Kachel von 360×1280 px.

### Palette „Midnight Cassette“

Die 16 Token stehen in Abschnitt 14 mit HEX-Wert und Rolle.

**Farbgesetze**
1. **Rose verletzt:** nur gegnerische Kugeln. **Gold ist ein Stern:** nur sammelbare Sterne und Sternbilder. **Bernstein und Creme gehören dir:** Schüsse, Cockpit. **Pfirsich ist ein Geschenk:** Mixtapes, Abzeichen, Postkarten, Tee.
2. Gold erscheint nie auf Spielerschüssen und nie als UI-Auswahlfarbe. Ausgewähltes in der UI ist `seaGlass`.
3. Stages tönen nur die Ebenen L0 und L3 (Himmel und Nebel) um. Hintergründe bleiben bei höchstens 30 % HSL-Helligkeit. Einzige Ausnahme ist das Morgengrauen, das über mindestens 3 s einblendet.
4. Gegnerische Kugeln haben einen `roseStatic`-Körper, einen `cream`-Kern und eine 1 px breite `ink`-Kontur. Sie sind die einzigen runden Objekte mit hellem Kern und dunklem Rand. Rose auf `midnight` hat ein Kontrastverhältnis von 6,9:1.
5. Spielerschüsse sind länglich, haben 75 % Alpha und keine Kontur und liegen **unter** den gegnerischen Kugeln (DEPTH 40 < 60).

**Formsprache**
- **Nur Sterne sind spitz.** Alles andere ist rund, oval oder abgerundet eckig. So erkennt man Pickups auch ohne Farbe.
- **Nachtlicht (Spieler):**
  - Rumpf: ein `seaGlass`-Tropfen mit abgerundeter Spitze, 1 px `ink`-Kontur, Unterseite in `deepTeal`.
  - Cockpit: 4×3 px in `lampAmber` mit einem Glanzpixel in `cream`.
  - Antrieb: zwei runde Lautsprechermembranen (4×4, Ring in `deepTeal`, Mitte in `smoke`). Ihr Abgasschein atmet mit 1 Hz (Alpha 0,5–0,8).
  - Antennenspitze: atmet mit 0,5 Hz.
  - Hitbox: Radius 3 px, beim Lauschen als `cream`-Punkt mit `ink`-Ring sichtbar.
- **Das Rauschen (Gegner):** Kritzelformen in `staticLilac` mit halb geschlossenen Augen aus `ink` (je zwei 2×1-Pixel-Schrägen). Keine Zähne, keine Stacheln. **Beim Beruhigen** werden die Augen zu Bögen, die Linien glätten sich in 0,3 s, das Wesen blendet in 0,4 s aus und gibt höchstens 8 lila Partikel ab.
- **Bosse** sind Alltagsgegenstände aus Rechtecken, Bögen und Kreisen. Augen, Zeiger und Spulen sind eigene Images und werden per Tween bewegt. Jeder Boss trägt ein **Kritzel-Overlay, dessen Alpha den verbleibenden HP in Prozent entspricht**. Je ruhiger der Boss, desto schärfer wird er.
- **Gegnerische Kugeln** gibt es in vier Formen, jede mit eigenem Tempobereich. Die Hitbox ist 65 % der gezeichneten Größe.

  | Form | Größe | Tempo |
  |---|---|---|
  | `big` | Ø 12 | 55–70 px/s |
  | `orb` | Ø 8 | 60–100 px/s |
  | `petal` | 10×6, längs zur Flugrichtung | 85–130 px/s |
  | `ring` | Ø 10, hohl | nur für Countdown-Blasen |
- **Spielerschüsse** sind Striche, Notenköpfe mit Hals, Sonarbögen, breite Pulse oder ein Strahl. Sie sind nie rund mit Kontur.
- **Geschenke sind eckig:** Mixtape (Rechteck), Abzeichen (abgerundetes Quadrat), Tee (Tasse auf quadratischem Schild).

**Licht**
- Es gibt keine dynamischen Lichter, nur vorgebackene additive Glows:
  - 8 px unter Spielerschüssen
  - 16 px unter Sternen
  - 32 px um das Cockpit
  - ein Lampenkegel von 96 px in `lampAmber` bei 8 % unter dem Schiff
- Gegnerische Kugeln glühen nie.
- Glows atmen (±0,06 Alpha bei 0,5 Hz) und blitzen nie auf.

**Post-Processing „TapeDeck“** (jede Zeile einzeln schaltbar)

| Effekt | Aus (Standard Mobil) | Weich (Standard Desktop) | Arcade-Röhre |
|---|---|---|---|
| Warmton (ColorMatrix: Sepia / Sättigung) | – | 0,06 / −0,06 | 0,08 / −0,08 |
| Vignette (Phaser-4-Filter) | – | 0,20 | 0,30 |
| Filmkorn (4 Kacheln 128², 12 fps) | – | 2 % | 4 % |
| Scanlines (CSS-Overlay in Geräteauflösung, kein Moiré) | – | – | 8 % |
| Bloom (nur Ebene Spielerschüsse + Sterne, Schwelle 0,78) | – | – | 0,35 |
| Bildwackeln (±0,5 px bei 0,25 Hz) | – | – | an |

Mit reduzierter Bewegung steht das Korn still, das Bild wackelt nicht, und der Boil ist eingefroren.

**Parallax**

| Ebene | Inhalt | px/s | Alpha |
|---|---|---|---|
| L0 | Himmelsverlauf aus 8 Dither-Bändern, pro Stage getönt | 0 | 1 |
| L1 | **Himmelskarte** (RenderTexture): festgesteckte Sterne, Stage-Sternbild, Sternbilder früherer Bosse | 0 | 0,3–0,4 |
| L2 | 140 ferne 1-px-Punkte, funkeln mit 0,3 Hz | 4 | 0,6 |
| L3 | Nebel, pro Stage getönt | 10 | 0,5 |
| L4 | 2-px-Punkte | 22 | 0,6 |
| L5 | Signatur-Kulisse der Stage, höchstens 2 Objekte gleichzeitig | 40 | 0,3 |
| FX | Niesel oder Dampf | ≤ 60 | ≤ 0,15 |

Hintergrundsterne sind immer Punkte und nie spitz.

**Wie „Lofi“ aussieht:**
- gedämpfte Sättigung und gebänderte Dither-Verläufe
- Kritzel-Boil mit 4 fps, Deko animiert „auf Zweien“ mit 8 fps
- warmes Filmkorn
- Stage-Karten im Stil einer J-Card, Band-Wischblenden
- leicht zitternde Sternbild-Fäden (±0,5 px, mit 4 fps neu gezeichnet)

Nichts bewegt sich schneller als nötig.

## 3. Typografie & UI

**Schriften.** Alle vier sind bereits installiert und auf ä ö ü Ä Ö Ü ß geprüft. Zusätzlich muss `@fontsource/pixelify-sans/latin-700.css` importiert werden.

| Einsatz | Schrift | Größen |
|---|---|---|
| Display: Logo, Stage-Karten, Bossnamen, Postkartentitel | `pixelify-sans` 700 | 16 / 24 / 32 px |
| Text: Menüs, Perks, Begleitheft, HUD-Zahlen, Uhr | `vt323` | 16 / 24 px (Großer Text: 24 / 32) |
| Buchstaben auf Abzeichen, „ZUGABE!“ | `press-start-2p` | 8 / 16 px |
| Labels („LV“, Reiter) | `silkscreen` | 16 px |

- **Spielrelevanter Text ist nie kleiner als 16 px.** Die einzige 8-px-Schrift sitzt auf dem Abzeichen und wird dort in die Textur gebacken.
- **Sonderzeichen:** ♪ ▶ ◀ ★ → fehlen in allen vier Schriften. Sie sind deshalb Icons in 8×8 oder 12×12 und werden in i18n-Strings als `{icon:note}`, `{icon:play}` usw. eingebettet.
- **Satz:** ganzzahlige Positionen und 1 px Schatten in `ink`.
- **Textfarben:** Text `cream`, Sekundärtext `cream` bei 70 %, Auswahl `seaGlass`, Deaktiviertes `smoke`.

**HUD**
- Alle HUD-Elemente haben höchstens 70 % Alpha.
- Elemente, die näher als 48 px am Schiff liegen, blenden auf 35 %.
- Es sind höchstens 2 Meldungen gleichzeitig sichtbar (Mitte, y 260), jede mindestens 2 s.

| Position (x, y) | Element |
|---|---|
| (8, 8) | **Signal**: 3–6 Empfangsbalken, je 4 px breit und 4–14 px hoch; voll in `sage`, leer als `smoke`-Kontur |
| (8, 26) | Mini-Sternbild 44×18: 6 Knoten als 2-px-Punkte in `smoke`; entzündete Knoten 3×3 in `starGold`, Fäden 1 px Gold bei 60 % |
| (180, 6), zentriert | Senderuhr „A1 · 23:42“ (`vt323` 16 px). Sie zeigt die Uhrzeit der Nacht, keinen Zähler. |
| (316, 0) | Knopf „Teepause“, Trefferfläche 44×44, Tassen-Icon 12×12 |
| y 40, nur im Bosskampf | „Unruhe“-Leiste 200×4 in `staticLilac`, leert sich mit den HP. Links davon ein Mond, der von Neu- zu Vollmond zunimmt (8 Stufen). Der Bossname steht 2,5 s darunter. |
| (8, 616) | Waffen-Abzeichen 16×16 mit 3 Stufen-Pips (4×4) |
| (60–264, 614–626) | „LV 7“ und die XP-Leiste (168×4, `seaGlass` auf `velvet`) |
| (270, 614) | Harmonie „{icon:note} ×1,25“, erst ab einer Kette von 10 |
| (300–352, 616) | 3 Monde (Schlaflieder). Ein 1-px-Ring um den nächsten Mond zeigt, wie weit er geladen ist. |
| Touch (8, 552) | Schalter „Lauschen“, 48×48, Antennen-Icon |
| Touch (296, 548) | Knopf „Schlaflied“, 56×56, Mond mit Anzahl |

**Menüs**
- **Panels** sind ein 9-Slice aus Code: Füllung `velvet` bei 90 %, 1 px Innenrand in `smoke`, 1 px Außenrand in `ink`, gekerbte Ecken von 2 px, dazu 1 % Papiersprenkel.
- **Titelbild:**
  - Oben stehen die Funkhütte und ihr Mast auf dem Kieselmond, unter einem Himmel mit allen bisher verdienten Sternbildern.
  - Darunter das Logo (`pixelify-sans` 32 px).
  - Darunter eine **Senderskala** (300×24, Zahlen 88–108). Jeder Menüpunkt ist ein „Sender“: Die Nadel in `seaGlass` gleitet in 0,3 s zum gewählten Eintrag, begleitet von leisem Rauschen bei −36 dB.
- **Cursor:** ein rundes Senderlämpchen in `seaGlass` mit Unterstreichung.

| Bildschirm | DE | EN |
|---|---|---|
| Start | Taste drücken zum Einschalten | Press any key to tune in |
| Hauptmenü | Kassette abspielen · Weiterhören · Nachthimmel · Regler · Begleitheft | Play Tape · Resume Tape · Night Sky · Knobs · Liner Notes |
| Pause | Teepause: Weiter · Regler · Zurückspulen · Auswerfen | Tea Break: Resume · Knobs · Rewind · Eject |
| Signal leer | Bandende → Zurückspulen / Auswerfen | Tape's End → Rewind / Eject |
| Level-up | Hörerpost · „Sender wechseln“ | Listener Mail · "Change Station" |
| Mid-Boss / Boss | Kleine Störung voraus / Störung voraus | Minor interference ahead / Interference ahead |
| Beruhigt | Gute Nacht, {name}. | Good night, {name}. |
| Stage-Karte | SEITE A · TITEL 1 / Einschalten / {icon:note} 74 BPM · 23:00 | SIDE A · TRACK 1 / Tuning In / … |
| Ende | Sendeschluss | Sign-off |

**Sprache:** automatisch Deutsch, wenn `navigator.language` mit `de` beginnt, sonst Englisch. Umschaltbar unter „Regler“. Die Texte liegen in `src/i18n/de.json` und `src/i18n/en.json`.

**Level-up „Hörerpost“**
1. Standardmäßig wartet die Hörerpost bis zur nächsten **Atempause**. Das ist der erste Moment, in dem keine gegnerische Kugel im Umkreis von 120 px ist und kein Bossmuster läuft (die Atempause zwischen Bossphasen zählt mit). Nach spätestens 8 s genügt ein Moment ohne Kugel im Umkreis von 80 px. Bis dahin leuchtet ein Postkarten-Icon neben „LV“. Per Option erscheint die Hörerpost sofort.
2. 0,4 s Bandstopp: `timeScale` sinkt auf 0, die Musik leiert herunter.
3. Drei **Hörerpostkarten** gleiten in 300 ms über eine Abdunklung aus `ink`-Dither bei 60 % herauf, jeweils 80 ms versetzt.
   - Querformat-Postkarten 300×104 px (300×128 mit „Großer Text“), untereinander gestapelt, damit 16/24-px-Fähigkeitstext immer passt; `cream` mit Rand in `peach`. Bei reduzierter Bewegung blenden sie in 300 ms ohne Bewegung ein.
   - Jede Karte zeigt ein Icon (16 px), eine Briefmarke mit Sternstempel, Name, Effekt und Rang-Pips.
4. Danach sind **Eingaben 500 ms gesperrt**, damit ein gehaltener Feuerknopf keine Karte wählt.
5. Die gewählte Karte wird mit einem Poststempel-„Plopp“ nach oben verschickt. Danach folgt **1 s Unverwundbarkeit**.
6. Einmal pro Stage darf man mit „Sender wechseln“ neu ziehen.

**Übergänge**
- Band-Wischblende: 0,8 s, Phaser-4-`Wipe`-Filter mit 6-px-Streifenmuster.
- „Kassette umdrehen“ zwischen A2 und B1: 1,6 s (auswerfen, drehen, Klick).
- Stage-Karte im J-Card-Stil: 2,5 s.
- Bei reduzierter Bewegung ersetzt eine 300-ms-Überblendung alle Animationen.
- Es gibt nie eine Weißblende.

**Icons:** 12×12 px aus ASCII-Rastern: Signal, Mond, Stern, Note, Tasse, Postkarte, Kassette, Antenne, Spule, Skala, Haken, Play.

**Benennung** (alles aus der Radiowelt):

| Spielbegriff | Name im Spiel |
|---|---|
| Stage | Titel der Kassette |
| Optionen | Regler |
| Logbuch | Nachthimmel |
| Credits | Begleitheft |
| Meta-Rang | Reichweite |
| Lebenspunkte | Signal |

## 4. Audio (Tone.js)

**Grundlagen**
- **Start und Pause:**
  - Das Audio startet beim ersten Input mit `Tone.start()`.
  - Bei `blur` oder `visibilitychange` wird der Audio-Kontext angehalten. Weiter geht es nur über das Menü „Teepause“.
  - Im Begleitheft steht der Hinweis, dass der Stummschalter von iOS auch Web Audio stummschaltet.
- **Kein Node zur Laufzeit:** Alle Synths, Effekte und der eine geteilte Hall entstehen **einmal beim Boot**.
- **Swing:** `Transport.swing = 0.25` mit `swingSubdivision = "8n"`. Humanize: Einsätze ±8 ms, Velocity ±12 %.
- **Tempo:** Menü 64, A1 74, A2 70, B1 80, B2 74 BPM. Bosse spielen 6 BPM schneller, mit einer Rampe über 2 Takte.
- **Tonhöhen:** Akkordtöne und Pentatonik-Stufen für alle tonalen SFX liefert `src/audio/theory.ts`.

**Signalkette**
```
keys(PolySynth FM, maxPolyphony 6) → Tremolo 4 Hz/0,2 → keysLPF ─┐
bass ────────────────────────────────────────────────────────────┤
drums → drumBus (LPF 6 kHz, optional BitCrusher 10 bit 15 % „Staub“) ┤→ musicBus (Vibrato 0,4 Hz/0,03 „Bandleiern“ → LPF) → −12 dB
pad → Hall-Send 45 %;  starBell(Lead) → FeedbackDelay "8n." 15 % ─┘
sfx → sfxBus (LPF 5 kHz) → −14 dB      ambience → −26 dB
Summe → Compressor (−18 dB, 3:1) → HP 40 Hz → Limiter −3 dB
sharedReverb: Tone.Reverb decay 3,5 s, einmal generiert (Sends: Pad 45 %, Lead 15 %, Keys 10 %)
```

**Instrumente**

| Rolle | Rezept | Pegel |
|---|---|---|
| Rhodes | `FMSynth` harmonicity 3, modulationIndex 1,8, Hüllkurve a 0,005 / d 1,4 / s 0,25 / r 1,6 | −14 dB |
| Bass | `MonoSynth` Sinus, Filter 380 Hz, Portamento 0,03 | −16 dB |
| Kick | `MembraneSynth` auf C2, pitchDecay 0,04, octaves 4 | −18 dB |
| Besen-Snare | `NoiseSynth` pink, decay 0,14, Bandpass 1,8 kHz | −22 dB |
| Hi-Hat | `NoiseSynth` weiß, decay 0,03, Hochpass 7 kHz, fällt zu 10 % zufällig aus | −28 dB |
| Boss-Pad | `PolySynth(AMSynth)` maxPolyphony 4, a 1,5 / r 3 | −22 dB |
| Sternglocke (Lead) | `FMSynth` harmonicity 3,01, modulationIndex 10, decay 0,9 | −20 dB |
| Spieluhr | Sternglocke eine Oktave höher (+12), modulationIndex 6 | −18 dB |
| Bandrauschen | `Noise` pink, Tiefpass 5 kHz | −42 dB |
| Senderrauschen | `Noise` braun, Bandpass 1,2 kHz. Der Pegel folgt der Gegnerzahl auf dem Bild (−44 bis −36 dB, Rampe 1 s) und ist im Morgengrauen bei 0. | variabel |

**Drums** (16 Schritte, Scaffold-Format): `kick x.....x...x.....` · `snare ....x.......x..o` · `hat x.x.x.x.x.x.x.x.`

**Akkordfolgen.** Ein Akkord pro Takt, in der Boss-Variante zwei Takte pro Akkord. Angegeben ist das Keys-Voicing, dahinter nach `|` die Bassnote.

| Folge | Tonart | Akkorde und Voicings |
|---|---|---|
| Menü (64) | C | Cmaj9 `E3 G3 B3 D4`\|C2 – Am11 `G3 C4 D4 E4`\|A2 |
| A1 | C | Fmaj9 `A3 C4 E4 G4`\|F2 – Em7 `G3 B3 D4 E4`\|E2 – Dm9 `F3 A3 C4 E4`\|D2 – Cmaj9 `E3 G3 B3 D4`\|C2 |
| A1 Boss | a | Am9 `C4 E4 G4 B4`\|A2 – Fmaj7 `E3 A3 C4 F4`\|F2 – Dm9 `F3 A3 C4 E4`\|D2 – E7sus4 `D3 A3 B3 E4`\|E2 |
| A2 | G | Am9 `G3 B3 C4 E4`\|A2 – D9 `F#3 A3 C4 E4`\|D2 – Gmaj9 `F#3 A3 B3 D4`\|G2 – Cmaj7(#11) `E3 G3 B3 F#4`\|C2 |
| A2 Boss | e | Em9 `G3 B3 D4 F#4`\|E2 – Cmaj9 `E3 G3 B3 D4`\|C2 – Am9 `G3 B3 C4 E4`\|A2 – B7sus4 `E3 A3 B3 F#4`\|B2 |
| B1 | E♭ | E♭maj9 `G3 Bb3 D4 F4`\|Eb2 – Cm9 `Eb3 G3 Bb3 D4`\|C2 – A♭maj9 `C4 Eb4 G4 Bb4`\|Ab2 – B♭13sus4 `Ab3 C4 Eb4 G4`\|Bb2 |
| B1 Boss | c | Cm9 `Eb3 G3 Bb3 D4`\|C2 – A♭maj7 `G3 C4 Eb4 G4`\|Ab2 – Fm9 `Ab3 C4 Eb4 G4`\|F2 – G7sus4 `F3 C4 D4 G4`\|G2 |
| B2 | d | Dm9 `F3 A3 C4 E4`\|D2 – B♭maj9 `D3 F3 A3 C4`\|Bb2 – Gm9 `Bb3 D4 F4 A4`\|G2 – A7(♭13) `G3 C#4 F4`\|A2 |
| B2 Boss | d | Dm9 – Gm9 (wie oben) – E♭maj7 `D3 G3 Bb3 D4`\|Eb2 – A7sus4 `D4 E4 G4`\|A2 |
| Morgengrauen (rubato) | D | Dmaj9 `F#3 A3 C#4 E4`\|D2 – Gmaj7/D `F#3 G3 B3 D4`\|D2 |

**Stage-Melodien** (die Lead-Stimme, die von den Sternen gespielt wird). Jede Melodie hat 16 Töne. Note = `scaleNote(root, scale, 4, Stufe)`. Die Pentatonik passt auch über die jeweilige Boss-Folge, weil die Vorzeichen gleich bleiben.

| Stage | Skala | Stufen |
|---|---|---|
| A1 | C `majorPentatonic` | 2 3 4 3 5 4 3 2 1 2 3 1 0 1 2 0 |
| A2 | G `majorPentatonic` | 4 3 2 3 1 2 0 1 4 5 4 3 2 1 2 0 |
| B1 | Eb `majorPentatonic` | 0 2 3 4 3 2 3 5 4 3 2 1 2 3 1 0 |
| B2 | D `minorPentatonic` | 3 2 1 0 1 3 4 3 5 4 3 1 2 1 0 0 |

**Adaptive Musik.** Jeder Wechsel setzt auf der nächsten Eins ein (`"@1m"`) und blendet über einen Takt über. Höchstens alle 2 Takte ist ein Wechsel erlaubt.

| Schicht | Inhalt | Spielt, wenn |
|---|---|---|
| M0 | Keys und Bandrauschen | immer |
| M1 | Kick und Hi-Hats | Gegner auf dem Bild sind |
| M2 | Snare und Bass | Wellen laufen oder ein Boss da ist |
| M3 | Lead | **nur durch Stern-Pickups** (§5) |

| Spielsituation | Reaktion der Musik |
|---|---|
| Mid-Boss | Drums im Halftime, `keysLPF` +1 kHz |
| Boss | Boss-Folge plus Pad. P2 bringt Hats in Sechzehnteln dazu, P3 Bass-Oktaven. |
| Boss beruhigt | Nur ein Tonika-Akkord auf dem Rhodes bleibt (2 Takte), dann ein Spieluhr-Arpeggio über dem Sternenregen. |
| Himmel öffnet sich | `keysLPF` = Song-Helligkeit + 4 Hz pro befreitem Stern, höchstens +800 Hz, Reset pro Stage |
| Nur noch 1 Signal | Der LPF des Musikbusses gleitet in 2 s auf 1,2 kHz, wie ein Radio im Nebenzimmer. Kein Alarm, die SFX bleiben klar. |
| Treffer | LPF des Musikbusses 1,2 s lang auf 1,2 kHz, Vibrato-Tiefe kurz 0,08 |
| Level-up oder Teepause (Bandstopp) | Detune aller Synths auf −1200 Cent, LPF auf 300 Hz, Gain auf 0, alles in 0,4 s; dann `Transport.pause()`. Zurück mit der umgekehrten Rampe. |
| Schlaflied | Musik 1,5 s lang −4 dB, Spieluhr-Arpeggio |
| Finale, Phase 3 | Das Muster läuft auf einem festen Spieltakt von 0,75 s (80 BPM). Der AudioDirector startet die Boss-Schleife auf der nächsten Eins. Die Spiellogik liest **nie** die Audio-Uhr. |

**SFX.** Alle SFX sind kurz und weich und auf den aktuellen Akkord gestimmt.

| Event | Klang | Pegel | Limit |
|---|---|---|---|
| Spielerschuss | gedämpfter Filz-„tk“ (Rauschen 20 ms, Tiefpass 1,2 kHz); standardmäßig an | −32 dB | ≤ 6/s |
| Treffer am Gegner | Membran-„tok“ auf der Quinte des Akkords | −28 dB | ≤ 12/s |
| Gegner beruhigt | `PluckSynth` auf einem Akkordton (1, 3, 5 oder 9); große Gegner gähnen zusätzlich (FM-Glide von der Terz zum Grundton, 250 ms) | −20 dB | ≤ 8/s |
| Stern gefangen | nächster Melodieton; ein Stern (Wert 5) spielt zusätzlich die Quinte | −22 dB | Abstand ≥ 45 ms |
| Knoten entzündet | Arpeggio Grundton, Quinte, None | −16 dB | – |
| Sternbild vollständig | volles Arpeggio, Pad schwillt bis zur nächsten Eins an | −14 dB | – |
| Mixtape getroffen / öffnet | Holz-„tok“ / „Plopp“ mit Dur-Dreiklang | −22 / −16 dB | – |
| Abzeichen gegriffen | Tasten-„Ka-chunk“ und eine Quinte; bei ZUGABE ein steigender Lauf aus 5 Tönen | −14 dB | – |
| Spieler getroffen | Sinus gleitet eine Oktave abwärts (0,4 s), kein Rauschstoß | −14 dB | – |
| Schlaflied | rückwärts gespieltes Anschwellen, das in einen maj9-Akkord aufgeht | −12 dB | – |
| Level-up | Celesta 1–3–5, danach Bandstopp | −14 dB | – |
| Boss-Telegraph | Pad schwillt 0,6 s an, nie eine Sirene | −24 dB | – |
| Phasenwechsel | tiefe FM-Glocke | −16 dB | – |
| Wünschling kommt | „Ding“ der Sternglocke, Oktave 6 | −18 dB | – |

**Stern-Töne:** Sie klingen sofort. Nur wenn die nächste Sechzehntel höchstens 40 ms entfernt ist, rasten sie dort ein. Weitere Töne warten in einer Schlange mit höchstens 4 Plätzen. Was darüber hinausgeht, wird lautlos verschmolzen.

**Lautheitsregeln**
- **Busse:** Musik −12 dB, SFX −14 dB, Ambience −26 dB.
- **Spitzen:** höchstens −3 dBFS.
- **Stimmen:** höchstens 8 SFX gleichzeitig, davon höchstens 3 derselben Art. Ist das Limit erreicht, wird die älteste Stimme ersetzt.
- **Wiederholungen:** Derselbe SFX innerhalb von 50 ms wird mit dem vorigen verschmolzen.
- **Tiefen:** Unter 60 Hz liegt nichts über −18 dB.
- **Klangverfremdung** (BitCrusher, Bandleiern, LPF-Absenkungen) wirkt **nur auf den Musikbus**, nie auf die SFX.

## 5. Sterne: das Herz des Spiels

Sterne sind gleichzeitig **Erfahrung, Bombenladung, Melodie und Sammlung**. Das alles läuft über **eine** Währung und **drei** Pickups.

**Die zwei Ressourcen**
- **Sternenlicht / Starlight:** der Wert jedes gefangenen Sterns. 1 Sternenlicht ist 1 XP. Es füllt außerdem den Schlaflied-Messer: alle **240** Sternenlicht gibt es +1 Schlaflied.
- **Schlaflied / Lullaby:** die Bombe. Man startet mit 1 und hält höchstens 3 (mit Perk 4).

**Die drei Pickups**

| Pickup DE / EN | Form | Wert | Quelle |
|---|---|---|---|
| Sternstaub / Stardust | Vierzack 5×5, `starGold` | 1 | normale Gegner (1–6), umgewandelte Kugeln |
| Stern / Star | Fünfzack 7×7, `starGold` mit Funkelpixel in `starWhite` | 5 | zähe Gegner, Mixtapes, Mid-Boss, Sternenregen; auch durch Zusammenführen, wenn mehr als 60 Sterne auf dem Bild sind |
| Wunschstern / Wish Star | Achtzack 11×11 mit 32-px-Halo | 10 + 1 Sternbild-Knoten | Wünschlinge, Sternschnuppe, Mid-Boss, Boss |

**Sterne steigen heim**
- Freigesetzte Sterne platzen mit 40–80 px/s heraus und werden in 0,5 s auf 0 abgebremst.
- Danach **steigen** sie: Sternstaub mit 16 px/s, Stern mit 14 px/s, Wunschstern mit 10 px/s, dazu ein Schaukeln von ±6 px bei 0,5 Hz.
- Kugeln fallen, Sterne steigen. Wer Sterne will, muss unter sie fliegen und damit Richtung Gegner. Das ist das Arcade-Risiko, aber ohne Zeitdruck.
- Sind mehr als 60 Sterne auf dem Bild (`MAX_STARS`), wandert neuer Wert in den nächsten vorhandenen Stern.

**Sammeln: Lauschen / Listen**
- **Magnet:** Grundradius 36 px, Zug 260 px/s.
- **Lauschen** (Fokus-Taste halten oder Touch-Schalter):
  - Das Schiff fliegt mit 50 % Tempo (85 px/s) und feuert mit 50 % Rate (Chor: volle Rate, der Fächer schließt sich auf ein Viertel). Die Hitbox wird sichtbar.
  - Die Antenne öffnet einen **Empfangskegel** nach oben: ±16°, 240 px lang, dazu 64 px Radius rund ums Schiff.
  - Sterne im Kegel gleiten mit 220 px/s heran.
  - Der Kegel ist als Fächer in `lampAmber` bei 6 % sichtbar.
- **Stille Hände / Quiet Hands:** Wer 0,8 s nicht feuert, öffnet denselben Kegel, aber ohne Verlangsamung. Das hilft bei Autofeuer per Toggle und auf Touch-Geräten (Finger heben).
- **Es gibt nie einen Magneten über den ganzen Bildschirm.** Einzige Ausnahme: Der Sternenregen nach einem Boss wird automatisch eingesammelt.
- Die **Sternschnuppe** zieht weder Kegel noch Magnet an. Man muss sie berühren (Radius 14 px).

**Harmonie: Du spielst die Melodie**
- Die Begleitung jeder Stage lässt die Lead-Stimme weg. **Jeder gefangene Stern spielt den nächsten Ton** der 16-Ton-Melodie (§4).
- Der Melodie-Index läuft die ganze Stage weiter und wird **nie zurückgesetzt**. Es gibt keinen hörbaren Fehler.
- **Kette:** Jeder Pickup zählt +1, auch ein Stern zählt nur 1. Das Fenster ist 1,5 s lang. Danach zerfällt die Kette lautlos um 5 pro 0,5 s.
- **Multiplikator auf Sternenlicht:** ab einer Kette von 10 ×1,25, ab 25 ×1,5 (Maximum). Der Multiplikator erscheint erst ab einer Kette von 10 im HUD.

**Nichts geht verloren: die Himmelskarte**
- Ein Stern, der 8 s lang nicht gefangen wird oder y < 32 erreicht, wird **festgesteckt**. Er schrumpft zu einem Quadrat von 2×2 px in `starWhite` mit **30 % Alpha** auf Ebene L1. Er glüht nicht und ist nicht spitz, damit man ihn nie für ein Pickup hält.
- Pro Stage werden höchstens 200 Sterne festgesteckt. Weitere blenden einfach aus.
- Jeder befreite Stern, ob gefangen oder festgesteckt, öffnet den Keys-Filter um 4 Hz. Wird der Himmel voller, klingt die Musik heller.
- Die Rückblick-Postkarte am Ende der Stage zeigt diesen Himmel als Bild.

**Sternbild: das Ziel jeder Stage.** Jede Stage hat ein Sternbild mit 6 Knoten. Es ist die Figur ihres Stage-Bosses und schwach in L1 vorgezeichnet: Knoten als 2-px-Punkte in `smoke` bei 30 %, gepunktete Hilfslinien bei 15 %. Jeder **Wunschstern** entzündet einen Knoten. Dann zieht sich in 300 ms ein Goldfaden, und ein Arpeggio erklingt.

| Knoten | Quelle | Regel |
|---|---|---|
| 1–3 | **Wünschlinge** (3 pro Stage, bei etwa 25 %, 55 % und 85 % der Wellenzeit) | Sie feuern nie. 1 s vorher ertönen ein „Ding“ und ein abgerundeter Pfeil am Bildrand. Nach 9 s fliehen sie. |
| 4 | **Sternschnuppe** (1 pro Stage, in Wellen II) | Eine gepunktete Bahn (`cream` 15 %) und ein Glissando kündigen sie 1,2 s vorher an. Sie quert die oberen 45 % des Bildes in 2,5 s (Gemütlich: 3,5 s). Verpasst man sie, wird sie als 3×3-Punkt festgesteckt. |
| 5 | **Mid-Boss** | nur, wenn er innerhalb von 45 s beruhigt wird (Gemütlich: 60 s); sonst gähnt er und treibt davon |
| 6 | **Stage-Boss** | immer, sobald er beruhigt ist |

**Sternbild vollständig (6/6):**
- +1 Schlaflied (bei vollem Vorrat stattdessen +60 Sternenlicht).
- +1 Signal (bei vollem Signal stattdessen +40 Sternenlicht).
- Ein Goldrahmen im Nachthimmel.
- Unvollständige Sternbilder werden ebenfalls gespeichert, fehlende Knoten gedimmt (als 6-Bit-Maske).
- Beruhigte Boss-Sternbilder hängen in allen späteren Stages auf L1 (40 % Alpha) und im Titelhimmel.

**Schlaflied / Lullaby (die Bombe)**
- Kostet 1 Ladung. Vom Schiff aus wächst in 1,0 s (`easeOutCubic`) ein Ring auf 420 px Radius: Rand 2 px in `cream` bei 25 %, Füllung bei 8 %.
- Jede gegnerische Kugel, die der Ring berührt, wird zu Sternstaub. So zahlt sich ein Schlaflied teilweise selbst zurück.
- **Gegner** erleiden 40 Schaden und sind 4 s **schläfrig**: Tempo und Feuerrate ×0,5.
- **Bosse** verlieren 2,5 % ihrer maximalen HP, ihre Muster laufen 3 s lang mit Rate ×0,7.
- Das Schiff ist 1,5 s unverwundbar. Abklingzeit 2 s. Ein Schlaflied öffnet Mixtapes sofort.
- **Schutzwunsch / Guardian Wish** (Option, standardmäßig nur in „Gemütlich“ an): Wird man mit mindestens einer Ladung getroffen, löst das Schlaflied automatisch aus und der Treffer zählt nicht.

**Ökonomie.** Das ist ein Datenziel, ein Test prüft es mit ±10 % Toleranz.

| Stage | Basis-Sternwert | Erwartet (75 % gefangen, Kette Ø ×1,2, mit Umwandlungen) | Level am Ende | Schlaflieder aus dem Messer |
|---|---|---|---|---|
| A1 | 330 | ≈ 390 | 5 | ≈ 1,6 |
| A2 | 460 | ≈ 540 | 7 | ≈ 2,3 |
| B1 | 506 | ≈ 600 | 9 | ≈ 2,5 |
| B2 | 557 | ≈ 645 | 10 | ≈ 2,7 |

Der Basis-Sternwert ist alles, was die Daten einer Stage freigeben, wenn jeder Gegner beruhigt und nichts verpasst wird: Wellen-Drops (mit der Stage skaliert, §7), drei Wünschlinge, die Sternschnuppe, Mid-Boss, Boss und der Partner des Doppel-Mixtapes (5 Sternstaub). Dazu kommen je nach Spiel etwa 100–160 umgewandelte Kugeln pro Stage (Schlaflieder, beruhigte Bosse); „Erwartet“ rechnet sie mit ein (`tests/economy.test.ts`).

Mit dem Bonus für ein vollständiges Sternbild ergibt das **etwa 2–4 Schlaflieder pro Stage** bei höchstens 3 gleichzeitig.

## 6. Waffen

### Mixtape (der Träger)

| Aspekt | Wert |
|---|---|
| Aussehen | Kassette 20×14 in `peach` mit Papierflügeln in `cream` (flattern mit 4 fps; bei reduzierter Bewegung starr). Auf dem J-Card-Etikett sind die Buchstaben als Wasserzeichen sichtbar (`cream` 40 %), man sieht also vor dem Öffnen, was drin ist. |
| Flug | Kommt von links oder rechts auf y 80–200 und quert mit 42 px/s (etwa 9 s), wippt dabei ±14 px mit 2,4 s Periode. Feuert nie und verursacht keinen Kontaktschaden. |
| Takt | Das erste Mixtape kommt bei 0:20 jeder Stage, danach alle 38 ± 6 s (geseedet). Es ist immer höchstens eines auf dem Bild. Garantiert eines 6 s vor jedem Mid-Boss. In der Atempause vor dem Boss kommt das **Doppel-Mixtape**. |
| Öffnen | **3 Treffer**, egal wie stark (die Orgel zählt 1 Treffer pro 0,25 s; ein Schlaflied öffnet sofort). Jeder Treffer lässt es ±6° wackeln. |
| Inhalt | 85 %: ein Abzeichen. 15 %: eine **Tasse Tee** (+1 Signal), falls das Signal nicht voll ist, sonst ein Stern. |

**Abzeichen**
- Ein 16×16-Quadrat in `peach` mit `ink`-Kontur und einem Buchstaben in `cream` (`press-start-2p` 8 px).
- Es hüpft 24 px hoch und fällt dann mit höchstens 35 px/s. Dabei schwingt es ±10 px und prallt an den Seitenwänden ab.
- Lebensdauer 10 s. In den letzten 3 s pulsiert es mit 1 Hz zwischen 0,7 und 1,0 Alpha (kein Blinken).
- Greifradius 14 px. **Kein Magnet**: Geschenke fallen dir entgegen, man muss sie selbst greifen.
- **Abstimmen:** Ein Einzel-Abzeichen wechselt **alle 1,6 s zwischen zwei Buchstaben**, dabei schwingt eine kleine Skalennadel in 0,3 s mit. Den Buchstaben wählst du über den Moment, in dem du zugreifst. Ist deine Waffe unter Stufe 3, ist mit 50 % Wahrscheinlichkeit einer der beiden Buchstaben dein aktueller.
- **Doppel-Mixtape vor dem Boss:** Zwei Mixtapes kommen gleichzeitig, eines von links (y 120), eines von rechts (y 160).
  - Das linke trägt fest deinen aktuellen Buchstaben (mit dem Standardschuss: einen zufälligen).
  - Das rechte trägt fest einen anderen Buchstaben.
  - Greifst du eines, zerfällt das andere in 5 Sternstaub.
- **Das erste Mixtape eines Durchgangs** wechselt immer zwischen W und C.

**Buchstaben-Regeln**
- **Gleicher Buchstabe:** Die Waffe steigt eine Stufe, bis Stufe 3.
- **Gleicher Buchstabe auf Stufe 3: „ZUGABE!“ / "ENCORE!"** 12 Sterne fliegen automatisch zu dir (+60 Sternenlicht), dazu erklingt ein steigender Lauf aus 5 Tönen.
- **Anderer Buchstabe:** Du wechselst die Waffe. Die neue Waffe startet auf Stufe `max(1, Stufe − 1)`. Vom Standardschuss aus startet sie auf Stufe 1.
- **Treffer:** Du verlierst 1 Signal und **eine Waffenstufe**, aber nie den Buchstaben selbst.
  - Warst du auf Stufe 2 oder höher, fällt dein Abzeichen mit einem „+1“-Pip heraus (25 px/s, 5 s lang). Fängst du es, bekommst du die Stufe zurück.
  - Kugeln im Umkreis von 80 px werden zu Sternstaub.
  - Du bist 2,0 s unverwundbar, dargestellt durch gleichmäßige 55 % Alpha und einen 1-px-Ring in `seaGlass`. Das Schiff blinkt nie.

### Die Waffen

Alle Waffen kommen aus der Klang- und Radiowelt. Jeder Buchstabe gilt im Deutschen und Englischen gleich. Das Set W, C, E, B, O übernimmt bewusst keine klassischen Run-and-Gun-Buchstaben.

| Buchstabe | Waffe DE / EN | Rolle | Stufe 1 | Stufe 2 | Stufe 3 |
|---|---|---|---|---|---|
| – | **Summen / Hum** (Start) | Basis | 2 Striche ±5 px, 8 Salven/s, 4 Schaden, 420 px/s → **64 DPS** | – | – |
| **W** | **Welle / Wave** | Allrounder | 2 Noten auf gegenläufigen Sinusbahnen (Amplitude 16 px, Wellenlänge 96 px), 8/s, 6 Schaden → 96 (Einzelziel ≈ 90) | zusätzlich eine Mittelnote: 3 Noten, 8/s, 6 Schaden → 144 | 5 Noten (2 mit Amplitude 16, 2 mit 30, 1 mittig), 8/s, 5 Schaden → 200 (Einzelziel ≈ 160), 60 px breit |
| **C** | **Chor / Chorus** | Fächer gegen Gruppen | 3er-Fächer ±12°, 6/s, 6 Schaden → 108 | 5er ±22°, 6/s, 5 Schaden → 150 | 7er ±30°, 6/s, 4 Schaden → 168. **Der Fächer schließt sich beim Lauschen auf ein Viertel, bei voller Rate.** |
| **E** | **Echo / Echo** | Zielsuchend (hilft bei Barrierefreiheit) | 2 Pings alle 0,25 s (8/s), 11 Schaden → 88. Drehen 220°/s, 260 px/s, leben 2,5 s | 12/s, 10 Schaden → 120 | 16/s, 9 Schaden, durchschlägt 1 Ziel → 144 |
| **B** | **Bass / Bass** | Kurze Distanz, viel Kraft | Pulse 28 px breit, 4/s, 28 Schaden, Reichweite 190 px → 112 | 36 px, 4/s, 34 Schaden, 220 px → 136 | 44 px, 4,5/s, 40 Schaden, 250 px; jeder Puls verwandelt bis zu 2 Kugeln in Sternstaub → 180 |
| **O** | **Orgel / Organ** | Durchschlagender Strahl | 6 px breit, 20 Ticks/s à 5 Schaden → 100; trifft alles in der Linie; das Schiff ist beim Feuern 15 % langsamer | 10 px, 6 Schaden pro Tick → 120 | 14 px, 8 Schaden pro Tick → 160 |

**Balance-Regeln**
- In ihrer Rolle schlägt jede Waffe auf Stufe 1 den Standardschuss um mindestens 30 % (64 × 1,3 = 83).
- Auf Stufe 3 liegen die Werte zwischen 144 und 180 DPS:
  - Chor ist auf mittlere Distanz gegen ein einzelnes Ziel schwächer (≈ 85–150).
  - Bass ist nur aus der Nähe stark.
  - Echo trifft immer.
- Visuell sind alle Spielerschüsse Bernstein/Creme bei 75 %:
  - Summen: Striche 2×6
  - Welle: Notenköpfe mit Hals
  - Chor: schräge Striche
  - Echo: Sonarbögen 6×3
  - Bass: abgerundete Querpulse
  - Orgel: Strahl mit Kern aus `cream` und „Pfeifen“-Ticks alle 8 px
- Beim Lauschen gilt für die Orgel halber Schaden pro Tick.

## 7. Gegner: das Rauschen

**Regeln für alle Gegner**
- **Skalierung:** HP × (1 + 0,25 × Stage-Index), Drops × (1 + 0,25 × Stage-Index); der Mehrwert kommt als ganze Sterne (Wert 5), wo es geht. Der Index ist 0 für A1 und 3 für B2.
- **Telegraph:** mindestens 0,6 s vor jedem Schuss.
- **Feuersperren:** keine Schüsse in den ersten 0,8 s auf dem Bild und keine unterhalb von y 480. Gezielte Schüsse starten mindestens 110 px vom Spieler entfernt.
- **Anzahl:** höchstens 12 Gegner gleichzeitig (6, wenn ein Boss da ist), höchstens 3 feuernde Typen, höchstens 1 Rückkopplung und höchstens 2 Zischer.
- **Kugelbudget:** Die `budget`-Werte aller aktiven Gegner ergeben zusammen höchstens 36 Kugeln. Das prüft ein Test.

| ID | Name DE / EN | Aussehen | HP | Bewegung (`MoveSpec`) | Feuer | Drop | Budget |
|---|---|---|---|---|---|---|---|
| `fuzz` | Fussel / Fuzz | Kritzelknäuel, 10 px | 10 | 5er-Gruppen, `sine` 50 px/s, Amplitude 24, 0,5 Hz | A1–A2 keins. Ab B1 feuern 20 % einmal ein gezieltes `petal` mit 80 px/s, nachdem sich 0,6 s lang die Augen öffnen. | 2 Sternstaub | 1 |
| `buzzer` | Summer / Buzzer | Kritzelfliege, 12 px | 18 | 3er-Gruppen, `swoop` 90 px/s im Bogen oben quer | einmal ein gezieltes `petal` mit 90 px/s, nach 0,6 s Augenglühen | 3 | 1 |
| `crinkle` | Knitter / Crinkle | Bandschlange aus 5 Segmenten | 10 pro Segment | `sine` 45 px/s, Amplitude 40; die Segmente folgen im Abstand von 10 px | Der Schwanz feuert alle 3 s einen 3er-Fächer ±15° (`petal`, 80 px/s), nachdem er 0,6 s glüht. | 1 pro Segment, +1 Stern, wenn alle 5 beruhigt sind | 6 |
| `hisser` | Zischer / Hisser | kleines Kofferradio, 16 px | 40 | `hover`: hält 5 s auf y 120–200 | 2 Ringe aus je 8 `orb` mit 65 px/s, 2 s Abstand, der zweite um 22,5° gedreht. Vorher hellt sich der Lautsprecher 0,8 s auf. | 4 | 16 |
| `damper` | Dämpfer / Damper | Schaumstoffwolke mit Noppen, 30×20 | 50 | `drift` 25 px/s | alle 2,5 s 2 `petal` senkrecht nach unten (80 px/s), nachdem die Noppen 0,6 s glühen. **Summen und Orgel richten nur 50 % Schaden an** (Schaum schluckt Höhen), alle anderen Waffen 100 %. | 5 | 6 |
| `feedback` | Rückkopplung / Feedback | Ring mit kreisenden Punkten, 20 px | 60 | `hover`: hält 6 s | Spirale: 2 `orb` alle 0,3 s, je +20°, 70 px/s; 2,4 s an, 2,5 s Pause. Vorher drehen sich die Punkte 0,8 s lang hoch. | 5 + 1 Stern | 20 |
| `wide_eye` | Großauge / Wide Eye | schweres Augenlid, 28 px | 90 | `hover`: hält 6 s, treibt dann „z z“ nach oben weg | Die Lider öffnen sich 1,0 s, dann ein 5er-Fächer ±30° (`orb`, 75 px/s); zweimal mit 2 s Abstand. | 6 + 1 Stern | 10 |
| `wishling` | Wünschling / Wishling | schüchternes Kritzelwesen, das einen goldenen Wunschstern umarmt | 30 | `cross` 40 px/s auf y 90–220, ±8 px Wippen, flieht nach 9 s | **nie** | Wunschstern + 3 Sternstaub | 0 |

**Wellen pro Stage (Richtwert):** A1 ≈ 45 Gegner, A2 ≈ 55, B1 ≈ 60, B2 ≈ 50. In jedem 30-s-Fenster gibt es mindestens 4 s ohne gegnerisches Feuer.

## 8. Bosse

**Regeln für alle Bosse**
- **Ankündigung:** eine Karte „(Kleine) Störung voraus“ (2 s), dann 2 s Auftritt, in dem der Boss weder getroffen werden kann noch feuert.
- **Phasen:** Stage-Bosse wechseln bei 66 % und 33 %, Mid-Bosse bei 50 %. Jeder Phasenwechsel ist eine **Atempause von 1,5 s**, in der alle gegnerischen Kugeln zu Sternstaub werden. Höchstens 2 Muster laufen gleichzeitig.
- **Schläfrigkeit:** Nach 120 s (Finale: 150 s) wird der Boss schläfrig. Raten und Tempo sinken auf ×0,85, er nimmt +25 % Schaden.
- **Mid-Bosse:** Sie teilen sich ein gemeinsames Skelett (`MidBossBase`): 2 Phasen, Schwebeband y 90–140, Abgang nach 45 s. Ein beruhigter Mid-Boss gibt 8 Sterne und den Wunschstern (Knoten 5), bei Schaden zusätzlich eine Tasse Tee.
- **Beruhigung eines Stage-Bosses (6 s):**
  1. Der Boss gähnt.
  2. Das Kritzel-Overlay löst sich.
  3. Er schrumpft zu seinem Sternbild und steigt auf.
  4. Ein Sternenregen aus 16 Sternen (80 Sternenlicht) und der Wunschstern (Knoten 6) werden automatisch eingesammelt.
- **HP-Formel:** HP = erwartete effektive DPS × Zieldauer. Die effektive DPS ist die DPS der erwarteten Waffenstufe × Perk-Bonus × 0,7 Trefferquote.

  | Stelle | Effektive DPS |
  |---|---|
  | A1 Mid | 80 |
  | A1 Boss | 104 |
  | A2 Mid | 109 |
  | A2 Boss | 126 |
  | B1 Mid | 131 |
  | B1 Boss | 150 |
  | B2 Mid | 156 |
  | B2 Boss | 162 |

- **Peak:** Die angegebenen Peaks sind die meisten gleichzeitig lebenden Kugeln in einer 30-s-Simulation. Das Budget für Bosse liegt bei 56.

### A1, Mid-Boss: Quietschschüssel / Squeaky Dish (`squeaky_dish`)
**2400 HP, 48×40.** Eine Satellitenschüssel mit einem verschlafenen Auge und gestreiften Solarflügeln.
- **P1:** Pendelt auf y 110 zwischen x 90 und 270 (20 px/s, kurze Rast an den Enden). Alle 2,4 s glimmt die Schüssel 0,8 s, dann feuert sie einen gezielten 5er-Fächer ±20° (`orb`, 85 px/s). Peak 15.
- **P2 (unter 50 %):** Eine Rauschspirale, 3 s an und 2 s Pause. 2 Arme feuern je 1 `orb` alle 0,25 s, je +18°, mit 70 px/s. Sicher sind die 36°-Keile zwischen den Armen. Peak 28.
- **Beruhigt:** Die Schüssel kippt nach hinten wie ein Kopfkissen und gibt ihren Wunschstern frei.

### A1, Boss: Durchgehend geöffnet / Open All Night (`open_all_night`)
**7000 HP, 112×80.** Eine müde Mondsichel aus Neonröhren. Das Neon flackert mit höchstens 1 Hz zwischen Alpha 0,8 und 1,0.
- **P1 „Neonregen“:**
  - Es gibt 7 Spuren bei x = 36 + 48·i.
  - Alle 2,0 s werden 3 Spuren 1,0 s vorher markiert: 24 px breit, `telegraphCoral` bei 15 %.
  - Dann fällt in jeder markierten Spur eine Säule aus 3 `orb` (Abstand 20 px) mit 90 px/s.
  - Es werden nie 3 benachbarte Spuren gewählt. Peak 36.
- **P2 „Flimmerringe“ (unter 66 %):** Abwechselnd aus den beiden Hörnern (x 140 und 220, y 120) kommt alle 1,8 s ein Ring aus 16 `orb` mit 70 px/s. Eine Lücke von 3 Kugeln zeigt auf den Spieler. Peak 28.
- **P3 „Letzte Runde“ (unter 33 %):** Neonregen mit 2 Spuren. Dazu alle 2,4 s ein gezielter 3er-Fächer ±15° (`petal`, 95 px/s), nachdem eine Röhre 0,8 s glimmt. Peak 33.
- **Beruhigt:** Das Schild dreht sich auf ein warmes „Geschlossen“. Es wird zum Sternbild **Die Sichel / The Crescent**.

### A2, Mid-Boss: Nieselwolke / Drizzle (`drizzle`)
**3300 HP, 64×36.** Eine Wolke aus Kreisen mit hängenden Lidern. Ihr Regen ist Rauschen.
- **P1:** Folgt deinem x mit nur 25 px/s. Alle 0,5 s fallen 2 `petal` (x ±10) mit 85 px/s senkrecht. Wer aus ihrer Spalte tritt, ist sicher. Peak 26.
- **P2 „Sanfter Donner“ (unter 50 %):**
  - Alle 3,0 s werden zwei Spalten von 24 px 1,0 s vorher markiert, begleitet von leisem Grollen. Eine liegt auf deinem x, die andere mindestens 72 px daneben.
  - In jeder Spalte fallen dann 6 `orb` mit 110 px/s.
  - Der Niesel läuft mit halber Dichte weiter. Peak 31.
- **Beruhigt:** Sie wird zum Kissenwölkchen und weint ihren Wunschstern aus.

### A2, Boss: Bandsalat / Tape Tangle (`tape_tangle`)
**9500 HP, 120×80.** Eine riesige Kassette mit zwei Spulen und drei herausgequollenen Bandschlaufen (Bezier-Kurven).
- **P1 „Zwillingsspulen“:** Jede Spule (x 150 und 210, y 120) feuert einen Spiralarm, die beiden gegenläufig: 1 `orb` alle 0,2 s, je ±14°, mit 65 px/s. Alle 4 s pausieren sie 1 s. Die Arme verschränken sich zu rautenförmigen Lücken von etwa 40 px. Peak 42.
- **P2 „Loses Band“ (unter 66 %):**
  - Alle 3,5 s erscheint 1,0 s lang eine gepunktete Linie auf zufälligem y zwischen 280 und 460, mindestens 48 px von deinem y entfernt.
  - Dann fegt ein 6 px breites Band in 0,6 s über die volle Breite, bleibt 0,8 s und zieht sich in 0,4 s zurück. Kontakt zählt als Treffer.
  - Die Spulen feuern mit halber Rate weiter. Peak 24.
- **P3 „Zurückspulen“ (unter 33 %):**
  - Alle 2,4 s ein gezielter 12er-Fächer über 100° (`petal`, 100 px/s).
  - Die Kugeln bremsen in 1,2 s auf 0 ab (höchstens 90 px/s²), schweben 0,4 s und werden dabei hohl (`ring`).
  - Danach fliegen sie mit höchstens 70 px/s zum Boss zurück. Während sie schweben, weicht man zur Seite aus.
  - Die Spulen feuern mit Viertelrate. Peak ≤ 40.
- **Beruhigt:** Ein Bleistift spult das Band zurück. Sie wird zum Sternbild **Die Spule / The Reel**.

### B1, Mid-Boss: Mokka / Moka (`moka`)
**3900 HP, 40×56.** Eine achteckige Espressokanne mit Dampfkringeln.
- **P1 „Bohnen“:** Alle 2,0 s fliegen 6 `orb` im Bogen: Richtung aus vy −120 und vx ±20–80, Starttempo höchstens das Endtempo 110 px/s, Schwerkraft 90 px/s². Am höchsten Punkt sind die Bögen gut lesbar. Peak 18.
- **P2 „Pfeifen“ (unter 50 %):** Erst 1,0 s Pfeifen, dabei hellt der Dampf auf. Dann zwei Ringe aus 14 `orb` mit 80 px/s, 0,6 s nacheinander, der zweite um 12,9° versetzt. Das wiederholt sich alle 3,2 s. Peak 38.
- **Beruhigt:** Die Kanne **wird entkoffeiniert**. Ihre Farbe geht von dunkler Röstung zu Milchkaffee, der Dampf legt sich, sie gähnt und schenkt den Wunschstern aus.

### B1, Boss: Doppelglocke / Twin-Bell (`twin_bell`)
**11000 HP, 112×112.** Ein runder Wecker mit 12 Strichen, zwei Glocken, Hammer und Stummelbeinen. Er ist der einzige Uhr-Boss.
- **P1 „Uhrwerk“:** Der Stundenzeiger dreht mit 8°/s, der Minutenzeiger mit 30°/s. Nach 0,8 s Glimmen feuert jeder von seiner Spitze (r 40) alle 0,3 s einen `orb` mit 70 px/s. Die sicheren Sektoren drehen sich vorhersehbar mit. Peak 43.
- **P2 „Rrring!“ (unter 66 %):**
  - Alle 2,8 s wackelt der Hammer 1,0 s. Der Bildschirm wackelt nicht.
  - Dann zwei Ringe aus 16 `orb` mit 65 px/s, 0,6 s nacheinander. Jeder Ring hat eine Lücke von 4 Kugeln: Die erste zeigt auf dich, die zweite liegt 30° daneben.
  - Der Minutenzeiger feuert mit halber Rate weiter. Peak 44.
- **P3 „Schlummertaste“ (unter 33 %):**
  - Oben leuchtet die Schlummertaste mit `telegraphCoral`-Kontur. Sie ist ein Schwachpunkt und nimmt doppelten Schaden.
  - Alle 0,6 s ein gezieltes `petal` mit 95 px/s.
  - Alle 3 s ein Ring aus 12 Kugeln mit 60 px/s und einer gezielten 3er-Lücke. Peak 25.
- **Beruhigt:** Der Wecker nickt mitten im Klingeln ein. Er wird zum Sternbild **Die Uhr / The Clock**.

### B2, Mid-Boss: Ohrwurm / Earworm (`earworm`)
**5000 HP.** Ein Kopf (16 px) mit verschlafenem Gesicht und 6 Segmenten aus kleinen Schallplatten (je 14 px). Die Segmente nehmen nur 60 % Schaden. Wie das Lied, das nachts nicht aus dem Kopf geht, wiederholt sich sein Muster exakt.
- **P1 „Endlosschleife“:**
  - Er fliegt eine feste Acht mit 6 s Periode im oberen Drittel.
  - Alle 0,5 s glimmt das nächste Segment 0,6 s und feuert dann 2 `petal` (±10°) nach unten mit 80 px/s.
  - Alle 4 s feuert der Kopf einen gezielten 3er-Fächer ±12° (`orb`, 90 px/s).
  - Die ganze Schleife dauert genau 12 s und wiederholt sich identisch. Peak 34.
- **P2 „Hänger“ (unter 50 %):**
  - Alle 2,8 s eine Reihe aus 12 `orb` im 30-px-Raster mit 70 px/s. Sie hat eine Lücke von 80 px.
  - Die Lücke springt jedes Mal um genau 40 px nach links oder rechts. Die nächste Lücke ist 1,0 s vorher als Umriss in `cream` markiert.
  - In jeder dritten Reihe ist die mittlere Kugel eine `ring`-Blase mit Countdown-Ring. Sie platzt nach 1,2 s in 4 diagonale `orb` mit 60 px/s. Peak 29.
- **Beruhigt:** Die Platte springt nicht mehr, und sein Motiv aus 4 Tönen löst sich in die B2-Melodie auf.

### B2, Finale: Der schlaflose Himmel / The Sleepless Sky (`sleepless_sky`)
**14500 HP, 144×120.** Ein rundes Gesicht aus Bildrauschen (3 Noise-Frames bei 4 fps) mit riesigen, halb geschlossenen Augen. Vier „Kanalpunkte“ kreisen mit 20°/s auf Radius 90. Sie sind nur Emitter und haben keine eigenen HP.
- **P1 „Vier Kanäle“:** Jeder Kanalpunkt feuert alle 2 s ein gezieltes Paar (±6°, `petal`, 85 px/s), die vier um je 0,5 s versetzt. Dazu alle 3 s ein Ring aus 12 `orb` mit 60 px/s und einer gezielten 3er-Lücke. Peak 42.
- **P2 „Weißes Rauschen“ (unter 66 %):** Erst 4 s eine Spirale mit 3 Armen (3 `orb` alle 0,35 s, je +11°, 60 px/s). Dann 2 s „Atem“: ein Ring aus 20 `orb` mit 55 px/s und einer gezielten Lücke von 5 Kugeln. Peak 50.
- **P3 „Die letzte Stunde“ (unter 33 %):**
  - Das Muster folgt dem Takt (0,75 s pro Schlag). Auf Schlag 1 und 3 kommt abwechselnd aus den Augen ein 7er-Fächer ±36° (`orb`, 75 px/s), auf Schlag 2 und 4 ein gezieltes `petal` mit 95 px/s.
  - **Alle in diesem Durchgang verdienten Sternbilder** (Sichel, Spule, Uhr) leuchten auf L1 auf und schicken helfendes Sternenlicht: zielsuchende Noten in `cream` mit 8 Schaden, alle 2 s pro Sternbild, bei vollständigen (goldenen) jede Sekunde.
  - Der Himmel blendet Richtung Morgengrauen. Peak 36.
- **„Einnicken“ (ab 10 % HP):**
  - Alle Kugeln werden zu Sternstaub und automatisch eingesammelt. Der Boss greift nicht mehr an.
  - Seine Augen schließen sich über 15 s, und seine restlichen HP laufen in derselben Zeit ab. Deine Treffer spielen Glockentöne und beschleunigen das bis auf ×2.
  - Es spielt die Morgengrauen-Folge ohne Drums.
- **Beruhigt:** Das Rauschen klart zu einem Gesicht aus Sternen auf. Es wird zum Sternbild **Der Schläfer / The Sleeper**. Die Sonne geht auf, es folgt der Sendeschluss, und das Begleitheft rollt als Abspann.

## 9. Leveling & Persistenz

**XP-Kurve:** `xpToNext(L) = round(20 · L^1.35 + 10)`. Es gibt keine Levelobergrenze.

| Level-Wechsel | 1→2 | 2→3 | 3→4 | 4→5 | 5→6 | 6→7 | 7→8 | 8→9 | 9→10 | 10→11 | 11→12 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| XP für diesen Schritt | 30 | 61 | 98 | 140 | 186 | 235 | 287 | 341 | 398 | 458 | 519 |
| XP gesamt beim Erreichen des neuen Levels | 30 | 91 | 189 | 329 | 515 | 750 | 1037 | 1378 | 1776 | 2234 | 2753 |

Erwartet sind etwa 10 Level-ups pro Durchgang, also eines alle ~90 s (A1 dichter).

**Hörerpost (Level-up)**
- Jede Hörerpost zeigt 3 verschiedene Karten.
- Voll ausgebaute Perks fallen aus dem Pool. Perks, die man noch nicht gesehen hat, werden ×1,5 gewichtet.
- Ist das Signal nicht voll, ist eine der drei Karten mit 50 % Wahrscheinlichkeit eine **Tasse Tee** (+1 Signal, beliebig oft wählbar).
- Ist der Pool leer, gibt es die Karte **Sternschauer** (+60 Sternenlicht).

| ID | Perk DE / EN | Effekt pro Rang | Max |
|---|---|---|---|
| `warm_tubes` | Warme Röhren / Warm Tubes | +10 % Schaden | 3 |
| `steady_hands` | Ruhige Hände / Steady Hands | +8 % Feuerrate (Orgel: +8 % Schaden pro Tick) | 3 |
| `big_antenna` | Große Antenne / Big Antenna | Magnet +12 px, Empfangskegel +40 px lang und +4° breit | 3 |
| `long_refrain` | Langer Refrain / Long Refrain | Harmonie-Fenster +0,5 s, Schwellen −20 % (10/25 → 8/20 → 6/16) | 2 |
| `spare_tape` | Ersatzband / Spare Tape | +1 max. Signal und sofort +1 Signal (Obergrenze 6) | 2 |
| `lingering_lullaby` | Nachklang / Lingering Lullaby | bis zu 4 Schlaflieder, Schläfrigkeit +2 s | 1 |
| `paper_moon` | Papiermond / Paper Moon | Hitbox 3 → 2 px, immer sichtbar | 1 |
| `encore_note` | Zugabe-Note / Encore Note | Jede 8. Salve (Orgel: alle 2 s) feuert zusätzlich eine zielsuchende Note mit 12 Schaden. Rang 2: jede 5. Salve. | 2 |
| `noise_reduction` | Rauschunterdrückung / Noise Reduction | Aura: Gegner im Umkreis von 56 px nehmen 8 Schaden/s. Rang 2: 72 px und 14 Schaden/s. | 2 |
| `second_verse` | Zweite Strophe / Second Verse | Mixtapes öffnen schon nach 2 Treffern. Rang 2: Mixtape-Intervall 30 s statt 38 s. | 2 |
| `constellation_sense` | Sternbild-Sinn / Constellation Sense | Wünschlinge bleiben 50 % länger und bekommen einen Umriss in `cream`. Der Mid-Boss bleibt 15 s länger, die Sternschnuppe fliegt 30 % langsamer. | 1 |
| `little_moon` | Kleiner Mond / Little Moon | *Wird freigeschaltet, sobald man das erste Mal „Die Sichel“ verdient.* Ein Mond umkreist das Schiff (Radius 22, 1 Umdrehung/s) und verwandelt die erste Kugel, die er berührt, in Sternstaub. Danach lädt er 4 s nach, auf Rang 2 nur 2,5 s. | 2 |

**Ablauf eines Durchgangs**
1. Titel, beim ersten Durchgang dann das Intro.
2. A1, dann A2.
3. Die Kassette wird umgedreht.
4. B1, dann B2.
5. Sendeschluss, danach der Nachthimmel. Ein Durchgang dauert etwa 15–16 Minuten.

- **Was mitwandert:** Level, XP, Perks, Waffe, Signal und Schlaflieder bleiben von Stage zu Stage erhalten.
- **Stage geschafft:** +1 Signal.
- **Am Ende jeder Stage** kommt eine Rückblick-Postkarte. Sie zeigt das Sternbild mit den entzündeten Knoten, den festgesteckten Himmel als Miniatur und die Icons der gewählten Perks. Zahlen zeigt sie nicht.

**Signal und Schwierigkeit**

| Stufe | Signal | Regeln |
|---|---|---|
| Gemütlich / Cozy | 5 | Kugeltempo ×0,85, Feuerrate ×0,8, Telegraphe ×1,5, Mid-Boss bleibt 60 s, Schutzwunsch an |
| Lofi (Standard) | 3 | Basiswerte |
| Nachtschicht / Night Shift (ab Reichweite 5) | 2 | Tempo ×1,1 (höchstens 140 px/s), Dichte ×1,15 innerhalb der Budgets |

**Zurückspulen**
- **Checkpoints** liegen am Stage-Start, vor dem Mid-Boss und vor dem Boss.
- **Zurückspulen** ist unbegrenzt möglich:
  - Das Signal wird voll aufgefüllt.
  - Level, XP und Perks bleiben.
  - Waffe, Schlaflieder und Messer kehren auf den Stand des Checkpoints zurück.
- **Nach 2 Fehlversuchen am selben Checkpoint** fragt eine Postkarte: „Eine sanftere Nacht?“ / "A softer night?". Wer zustimmt, bekommt für diesen Abschnitt 25 % weniger Kugeln (Anzahl und Raten ×0,75).

**Speicherstand**
- Gespeichert wird in `localStorage["starhush.save.v1"]`, versioniert und in `try/catch`. Schlägt das fehl, bleibt der Stand im Speicher.
- Gespeichert wird an jedem Checkpoint, bei jeder geänderten Einstellung und bei `visibilitychange`.
- **Es gibt kein Feld für Punkte, Zeiten oder Ranglisten.**

```ts
interface SaveV1 {
  version: 1;
  settings: { lang: 'auto'|'de'|'en'; volumes: { master: number; music: number; sfx: number; ambience: number };
    tapeDeck: 'off'|'soft'|'arcade'; grain: boolean; bloom: boolean; scanlines: boolean; boil: boolean;
    reducedMotion: 'auto'|'on'|'off'; sway: boolean; bulletHue: 'rose'|'sky'|'cream'; hitbox: 'always'|'listen'|'never';
    autoFire: boolean; levelUpTiming: 'breather'|'now'; gameSpeed: 0.7|0.85|1; difficulty: 'cozy'|'lofi'|'nightshift';
    guardianWish: boolean; pauseOnBlur: boolean; integerScale: boolean; largeText: boolean; vibration: boolean;
    tapeWow: boolean; dust: boolean; mono: boolean; touchSensitivity: number; livery: 'standard'|'cream'|'deep' };
  meta: { lifetimeStarlight: number; reach: number; unlocks: string[] };
  // nodes: 6-bit mask of the lit nodes of the brightest night (not a count); nodeMask marks such saves,
  // an older save's node count n is read as the first n nodes
  sky: { stagesReached: number; nodeMask?: true; constellations: Record<'crescent'|'reel'|'clock'|'sleeper', { earned: boolean; gold: boolean; nodes: number }>;
         midStars: Record<'squeaky_dish'|'drizzle'|'moka'|'earworm', boolean> };
  resume: null | { stage: string; checkpoint: 'start'|'midboss'|'boss'; level: number; xp: number; perks: Record<string, number>;
    weapon: string; weaponLevel: 1|2|3; signal: number; maxSignal: number; lullabies: number; lullabyMeter: number;
    seed: number; rerollsLeft: number; failsAtCheckpoint: number;
    earned?: { id: string; gold: boolean }[]; pendingLevelUps?: number; constellationMask?: number };
}
```

**Reichweite (Meta-Fortschritt).** Für Rang n braucht man insgesamt `250 · n · (n − 1)` Sternenlicht über alle Durchgänge. Angezeigt werden nur „Reichweite 3“ und eine Leiste, keine Zahl.

| Rang | Sternenlicht gesamt | Freischaltung |
|---|---|---|
| 2 | 500 | Lackierung „Creme“ (Rumpf `cream`, Streifen `seaGlass`) |
| 3 | 1500 | Mixtape-Start: Durchgang mit W, C oder E auf Stufe 1 beginnen |
| 4 | 3000 | zweites Menülied („Mitternachtsfassung“) und eine Morgenhimmel-Variante des Titelbilds |
| 5 | 5000 | Schwierigkeit Nachtschicht und Lackierung „Tiefsee“ (Rumpf `deepTeal`) |
| 6 | 7500 | +1 „Sender wechseln“ pro Stage |

## 10. Stage-Liste

| ID | Name DE / EN | Uhrzeit | Dauer | Himmel L0 (oben → unten), Nebel L3 | Signatur | Gegner | Mid-Boss / Boss | Sternbild |
|---|---|---|---|---|---|---|---|---|
| `a1_tuning_in` | Einschalten / Tuning In | 23:00–00:00 | ≈ 3:30 | `#2B2150 → #161433`, Nebel `velvet` | **Funkmasten-Archipel:** Kieselmonde mit Antennenmasten. Ihre Positionslichter atmen auf jeder Eins (Alpha 0,4 → 0,8 in 0,5 s). | fuzz, buzzer, crinkle (2. Hälfte), wishling | squeaky_dish / open_all_night | Die Sichel |
| `a2_tape_nebula` | Bandnebel / Tape Nebula | 00:00–01:00 | ≈ 3:45 | `#1F3550 → #121C2E`, Nebel `deepTeal` 35 % | **Lose Tonbänder** treiben wie Seetang. Am Horizont drehen sich zwei riesige Spulen (2°/s). Dazu Nieselstreifen. | fuzz, buzzer, crinkle, hisser, damper | drizzle / tape_tangle | Die Spule |
| `b1_milky_way` | Milchstraße / Milky Way | 01:00–03:00 | ≈ 3:50 | `#3A2638 → #1A1222`, Nebel `#5A3A4E` | **Die Galaxie ist eine Spirale aus Milchschaum** (`cream` 12 %, dreht 1°/s). Unten ist der Rand einer riesigen Tasse zu sehen, Dampf steigt mit 20 px/s. | fuzz (feuert), buzzer, crinkle, hisser, damper, feedback | moka / twin_bell | Die Uhr |
| `b2_three_am` | Drei-Uhr-Rauschen / 3 A.M. Static | 03:00–05:30 | ≈ 4:05 | `#241A40 → #0D0B1E`, im Finale Morgengrauen `#F7A886 → #43306B` | **Schnee-Rauschen** (12 %, 4 fps) liegt über dem Himmel. Wo ein Stern festgesteckt oder ein Gegner beruhigt wird, entsteht ein Loch von 10 px. Am Ende verschwindet der Schnee ganz. | alle, dazu wide_eye | earworm / sleepless_sky | Der Schläfer |

**Ablauf je Stage** (Lofi)

| Abschnitt | A1 | A2 | B1 | B2 |
|---|---|---|---|---|
| Stage-Karte | 3 s | 3 s | 3 s | 3 s |
| Wellen I | 50 s | 55 s | 55 s | 45 s |
| garantiertes Mixtape, dann Mid-Boss (Ziel / Abgang) | 6 s + 30 / 45 s | 6 + 30 / 45 | 6 + 30 / 45 | 6 + 32 / 45 |
| Wellen II (mit Sternschnuppe bei 50 %) | 45 s | 50 s | 50 s | 40 s |
| Atempause mit Doppel-Mixtape | 4 s | 4 s | 4 s | 4 s |
| Boss (Ziel) | 65 s | 70 s | 75 s | 80 s + 15 s Einnicken |
| Beruhigung und Postkarte | 8 s | 8 s | 8 s | 20 s Morgengrauen und Sendeschluss |

Zusätzlich gilt in jeder Stage:
- Mixtapes kommen bei 0:20 und danach alle 38 ± 6 s.
- Wünschlinge erscheinen bei 25 %, 55 % und 85 % der Wellenzeit.
- In jedem 30-s-Fenster gibt es mindestens 4 s ohne gegnerisches Feuer.
- Die Schwierigkeit steigt nur über die Dichte und die Kombination der Muster. Die Tempo-Obergrenzen bleiben fest.

## 11. Ruhe-Regeln

**Harte Grenzen** (im Code durchgesetzt; Konstantennamen in Abschnitt 14)

| Bereich | Regel |
|---|---|
| Gegnerische Kugeln | **Budget** in Wellen 36, bei Bossen 56 (Gemütlich 28/44, Nachtschicht 40/64). Der **harte Pool** liegt bei 70: Emitter überspringen still, er ist nur Sicherheitsnetz. Ein Vitest simuliert jedes Muster 30 s headless und prüft, dass der Peak ≤ Budget bleibt. |
| Kugeltempo | 55–130 px/s (Nachtschicht 140), Beschleunigung ≤ 90 px/s². Kugeln werden 16 px außerhalb des Bildes entfernt. |
| Gegner | ≤ 12, mit Boss ≤ 6. Höchstens 3 feuernde Typen und 2 Bossmuster gleichzeitig. |
| Telegraphe | Gegner ≥ 0,6 s, Bosse ≥ 0,8 s, Linien, Spalten und Bänder ≥ 1,0 s (Gemütlich ×1,5) |
| Abstände | Gezielte Schüsse starten ≥ 110 px vom Spieler. Nichts erscheint näher als 96 px am Spieler. Kein Feuer in den ersten 0,8 s auf dem Bild oder unterhalb von y 480. |
| Atempausen | ≥ 4 s ohne Feuer pro 30 s, 1,5 s nach jeder Bossphase, 4 s vor jedem Boss |
| Partikel | ≤ 120 gleichzeitig, ≤ 12 pro Ereignis, Lebensdauer ≤ 0,8 s (reduzierte Bewegung: halbiert) |
| Spielerkugeln / Sterne / festgesteckte Sterne | ≤ 90 / ≤ 60 / ≤ 200 pro Stage, Alpha 0,30 |
| Blitze | **Nie bildschirmfüllend.** Treffer-Tönung `cream` 40 % für 60 ms, pro Gegner höchstens alle 120 ms. Leuchtdichte ändert sich nie mehr als 3-mal pro Sekunde um über 20 %. Nichts flackert schneller als 2 Hz. Overlays ≤ 0,25 Alpha. |
| Unverwundbarkeit | dauerhaft 55 % Alpha mit Ring, **nie blinkend** |
| Bildschirmwackeln | aus. Option „Sanftes Schwanken“: ≤ 0,004 (≈ 1,4 px) für 200 ms, nur bei Spielertreffer und Boss-Beruhigung. Bei reduzierter Bewegung immer 0. |
| Hit-Stop | 40 ms beim Beruhigen von Gegnern ab 40 HP, höchstens alle 250 ms |
| Hintergrund | ≤ 30 % Helligkeit, Ebenen ≤ 40 px/s, FX ≤ 60 px/s bei ≤ 15 % Alpha, Morgengrauen-Blende ≥ 3 s |
| Hitboxen | Spieler Radius 3 px (Papiermond: 2), gegnerische Kugeln 65 % der Zeichnung |
| Meldungen | ≤ 2 gleichzeitig, jede ≥ 2 s, kein Lauftext im Spiel |

**Barrierefreiheit und Regler** (EQ & Knobs)

- **Audio:** Lautstärke für Gesamt, Musik, SFX und Ambience. Schalter „Bandleiern“ und „Staub“ (BitCrusher), Mono-Option.
- **Bild:**
  - TapeDeck-Preset Aus / Weich / Arcade-Röhre (das ist der CRT-Filter).
  - Einzelschalter für Korn, Bloom, Scanlines und Boil.
  - „Großer Text“ (mindestens 24 px), ganzzahlige Skalierung.
- **Reduzierte Bewegung:** Automatisch über `prefers-reduced-motion`, oder fest An/Aus. Sie bewirkt:
  - kein Wackeln, Schaukeln, Funkeln oder Boil
  - Parallax der Ebenen L3–L5 auf 25 %, keine FX-Ebene
  - Überblendungen statt Wischblenden
  - Level-up friert sofort ein
- **Kugeln:**
  - Kugelfarbe wählbar: Rose, Himmelblau `#8FC8FF` oder Creme in Hochkontrast (Körper `cream`, 2 px Rand in `ink`).
  - Die Formen bleiben immer unterscheidbar: Gegnerschüsse rund oder oval mit dunklem Rand, Spielerschüsse länglich und halbtransparent, Sterne spitz, Geschenke eckig.
- **Hitbox anzeigen:** immer, beim Lauschen oder nie.
- **Autofeuer:** auf Touch standardmäßig an, auf Tastatur aus. Wenn an, schaltet die Feuertaste das Feuern um.
- **Ablauf:**
  - Hörerpost in der Atempause oder sofort.
  - Spieltempo 70 / 85 / 100 %.
  - Schwierigkeit und Schutzwunsch.
  - Pause bei Fokusverlust (Standard an): Das Spiel pausiert und der Audio-Kontext hält an.
- **Sonstiges:** Sprache, Touch-Empfindlichkeit 1,0–2,0, Vibration (Standard aus; an: 15 ms pro Treffer).

## 12. Steuerung

| Aktion | Tastatur | Gamepad | Touch |
|---|---|---|---|
| Bewegen (170 px/s) | Pfeiltasten / WASD | linker Stick (Deadzone 0,2) / D-Pad | Relatives Ziehen irgendwo im Spielfeld: Fingerweg × 1,25 (einstellbar 1,0–2,0), das Schiff liegt nie unter dem Finger. |
| Feuern | Leertaste / J / Z (halten, mit Autofeuer umschalten) | A / Kreuz, RT | automatisch, solange der Finger liegt |
| Lauschen (50 % Tempo und Feuer, Kegel, Hitbox) | Shift / L | RB / LB | Schalter 48 px unten links; Finger heben öffnet „Stille Hände“ |
| Schlaflied | X / K | B / Kreis | Knopf 56 px unten rechts |
| Teepause | Esc / P | Start | Knopf 44 px oben rechts |
| Hörerpost | ← → wählen, Feuer bestätigt, X zieht neu | Stick, A, Y | antippen = wählen, erneut tippen = bestätigen |
| Stumm | M | – | in der Teepause |

- Die Hinweise im Spiel folgen dem zuletzt benutzten Gerät; Gamepad-Symbole sind im Code gezeichnet.
- Hot-Plug von Gamepads wird unterstützt.
- Die Spielfläche hat `touch-action: none`.
- Im Titel gibt es einen Vollbild-Knopf (Fullscreen API, wo möglich mit Hochkant-Sperre).

## 13. Signature Moments

1. **„Gute Nacht.“** Der erste Boss ist beruhigt. Die Neonsichel dreht ihr Schild auf „Geschlossen“, die Musik schrumpft auf einen einzigen Rhodes-Akkord, Sterne regnen sanft, und der Mond steigt als Sternbild in den Himmel.
2. **Kugeln werden zum Lied.** Ein Schlaflied verwandelt einen Vorhang rosa Kugeln in Goldstaub. Du lauschst, die Sterne ziehen heran, und jeder spielt den nächsten Ton. Du hast gerade die Melodie des Tracks gespielt.
3. **Das Abstimm-Abzeichen.** Es springt zwischen **C** und **E**, die kleine Skalennadel schwingt. Du wartest auf deinen Buchstaben, greifst auf Stufe 3 zu, und es heißt „ZUGABE!“, begleitet von zwölf Sternen.
4. **Kassette umdrehen.** Nach A2 springt die Kassette heraus, dreht sich mit leisem Klacken um, und Seite B beginnt mit einem Leiern im Band und wärmeren Farben.
5. **Morgengrauen.** Deine Sternbilder schießen neben dir Sternenlicht, das Schnee-Rauschen hat Löcher überall dort, wo deine Sterne heimgekehrt sind, und der Schlaflose Himmel nickt 15 stille Sekunden lang ein. Dann erlischt die Lampe „AUF SENDUNG“. Im Titelbild hängen jetzt mehr Sterne als gestern.

## 14. Implementierungs-Tabellen

**Technik**
- **Pakete:** `phaser@4`, `tone`, `@fontsource/{pixelify-sans (latin-400, latin-700), vt323, silkscreen, press-start-2p}`. Es gibt keine weiteren Abhängigkeiten.
- **Build:** Vite mit `base: './'`, Deployment über den vorhandenen Workflow `deploy-pages.yml`.
- **Szenen:** Boot, Title, Game, HUD (parallel zu Game), ListenerMail, TeaBreak, NightSky, Knobs, SignOff.
- **Daten:**
  - `src/data/{weapons,enemies,bosses,perks}.ts` und `src/data/stages/*.ts`.
  - Alle Zahlen dieses Dokuments stehen in `src/tuning.ts`; die Ruhe-Grenzen ersetzen `LIMITS` in `src/config.ts`.
- **Anpassungen an den Scaffold-Typen:**
  - `WeaponPattern` erhält zusätzlich `'pulse'`.
  - `FireSpec.pattern` erhält zusätzlich `'spiral' | 'curtain' | 'column' | 'lob' | 'pop' | 'line'`.
  - `SpawnEvent`: aus `'heart'` wird `'tea'`; neu sind `'wishling'` und `'shootingStar'`.
- **Emitter-Primitive** (alle Muster entstehen aus diesen 9): `fan`, `ringGap`, `spiral`, `aimedBurst`, `curtainRow`, `laneColumn`, `lob`, `delayedPop`, `sweepLine`.
- **Pools** für Kugeln, Sterne und Partikel haben die Größe der Grenzen unten.
- **Zufall:** Jede Stage hat einen eigenen Seed (`Rng`, mulberry32).

**Palette-Token**

| Token | HEX | Rolle |
|---|---|---|
| `ink` | `#0D0B1E` | Konturen, tiefster Himmel, Textschatten |
| `midnight` | `#161433` | Himmel unten, Letterbox |
| `duskPlum` | `#2B2150` | Himmel oben (A1), ferner Nebel |
| `velvet` | `#43306B` | Nebel, UI-Panels (90 %), XP-Leistenspur |
| `smoke` | `#7C6E9E` | UI-Ränder, Deaktiviertes, Silhouetten (L5), Sternbild-Vorzeichnung |
| `staticLilac` | `#B7A3E0` | Körper des Rauschens, „Unruhe“-Leiste |
| `roseStatic` | `#F27BA0` | **ausschließlich** gegnerische Kugeln |
| `telegraphCoral` | `#FF8F7A` | Telegraphe (15–45 %), Schwachpunkte |
| `lampAmber` | `#F6B26B` | Spielerschüsse, Cockpit, Lampenkegel, Empfangskegel |
| `cream` | `#FBF0DA` | UI-Text, Kugelkerne, Treffer-Tönung, Schlaflied-Ring |
| `seaGlass` | `#86D1BE` | Spielerrumpf, XP-Leiste, UI-Auswahl, Skalennadel |
| `deepTeal` | `#2F6F7A` | Schattierung des Schiffs, nahe Kulisse |
| `starGold` | `#FFE29A` | **ausschließlich** Stern-Pickups und Sternbilder |
| `starWhite` | `#FFFBF0` | Funkelpixel, festgesteckte Sterne (30 %), goldene Sternbilder |
| `peach` | `#F7A886` | Geschenke: Mixtape, Abzeichen, Tee, Postkartenrand |
| `sage` | `#A9C98A` | Signal-Balken |
| *Stage-Token* | `bgA2Top #1F3550`, `bgA2Bottom #121C2E`, `bgB1Top #3A2638`, `bgB1Bottom #1A1222`, `bgB1Nebula #5A3A4E`, `bgB2Top #241A40`, `dawnTop #F7A886` | nur für L0 und L3 |
| *Kugelfarben-Option* | `bulletAltSky #8FC8FF` | ersetzt `roseStatic` auf Wunsch |

**Waffen**

| ID | Buchstabe | Name DE / EN | Muster | Schaden St. 1 / 2 / 3 | Rate St. 1 / 2 / 3 | Tempo |
|---|---|---|---|---|---|---|
| `hum` | – | Summen / Hum | `twin` (2 Striche) | 4 | 8 Salven/s | 420 px/s |
| `wave` | W | Welle / Wave | `wave` (2 / 3 / 5 Noten) | 6 / 6 / 5 | 8 / 8 / 8 Salven/s | 380 px/s |
| `chorus` | C | Chor / Chorus | `spread` (3 / 5 / 7, ±12° / ±22° / ±30°) | 6 / 5 / 4 | 6 / 6 / 6 Salven/s | 400 px/s |
| `echo` | E | Echo / Echo | `homing` (Drehen 220°/s) | 11 / 10 / 9 | 8 / 12 / 16 Pings/s | 260 px/s |
| `bass` | B | Bass / Bass | `pulse` (28 / 36 / 44 px, Reichweite 190 / 220 / 250) | 28 / 34 / 40 | 4 / 4 / 4,5 Pulse/s | 300 px/s |
| `organ` | O | Orgel / Organ | `beam` (6 / 10 / 14 px, trifft alles in der Linie) | 5 / 6 / 8 pro Tick | 20 Ticks/s | sofort |

**Gegner** (Basis-HP, skaliert mit × (1 + 0,25 × Stage-Index))

| ID | Name DE / EN | HP | Tempo | Bewegung | Feuer |
|---|---|---|---|---|---|
| `fuzz` | Fussel / Fuzz | 10 | 50 | `sine`, 5er-Gruppe | keins; ab B1 20 %: 1 gezieltes `petal`, 80 px/s |
| `buzzer` | Summer / Buzzer | 18 | 90 | `swoop`, 3er-Gruppe | 1 gezieltes `petal`, 90 px/s |
| `crinkle` | Knitter / Crinkle | 10 pro Segment (5 Segmente) | 45 | `sine`, Segmente folgen | 3er-Fächer ±15° alle 3 s, 80 px/s |
| `hisser` | Zischer / Hisser | 40 | 60 → 0 | `hover` 5 s | 2 Ringe aus 8 `orb`, 65 px/s |
| `damper` | Dämpfer / Damper | 50 | 25 | `drift` | 2 `petal` nach unten alle 2,5 s, 80 px/s; ½ Schaden von Summen und Orgel |
| `feedback` | Rückkopplung / Feedback | 60 | 60 → 0 | `hover` 6 s | Spirale 2 / 0,3 s, je +20°, 70 px/s, 2,4 s an / 2,5 s aus |
| `wide_eye` | Großauge / Wide Eye | 90 | 50 → 0 | `hover` 6 s | 2 Fächer à 5 ±30°, 75 px/s |
| `wishling` | Wünschling / Wishling | 30 | 40 | `cross`, flieht nach 9 s | nie |

**Bosse**

| ID | Stage | Typ | HP | Phasen |
|---|---|---|---|---|
| `squeaky_dish` | A1 | Mid | 2400 | P1 gezielter 5er-Fächer / P2 Spirale mit 2 Armen (3 s an, 2 s aus) |
| `open_all_night` | A1 | Stage | 7000 | P1 Neonregen (3 Spuren) / P2 Ringe aus 16 mit gezielter Lücke / P3 Regen (2 Spuren) und 3er-Fächer |
| `drizzle` | A2 | Mid | 3300 | P1 folgender Niesel / P2 markierte Donner-Spalten und halber Niesel |
| `tape_tangle` | A2 | Stage | 9500 | P1 gegenläufige Spulen-Spiralen / P2 fegendes Band und halbe Spulen / P3 Fächer, der stoppt und zurückkehrt |
| `moka` | B1 | Mid | 3900 | P1 Bohnen im Bogen / P2 doppelter Pfeif-Ring |
| `twin_bell` | B1 | Stage | 11000 | P1 feuernde Zeiger / P2 doppelte Ringe mit Lücke / P3 Schlummertaste (2× Schaden), gezielte Schüsse, Ringe |
| `earworm` | B2 | Mid | 5000 | P1 exakte 12-s-Schleife / P2 Reihen mit springender Lücke und Countdown-Blasen |
| `sleepless_sky` | B2 | Stage (Finale) | 14500 | P1 vier Kanäle / P2 Spirale mit 3 Armen und Atem-Ring / P3 Fächer im Takt und Sternbild-Hilfe / Einnicken ab 10 % |

**Perks** (Details in §9)

| ID | Name DE / EN | Effekt | Max |
|---|---|---|---|
| `warm_tubes` | Warme Röhren / Warm Tubes | +10 % Schaden | 3 |
| `steady_hands` | Ruhige Hände / Steady Hands | +8 % Feuerrate | 3 |
| `big_antenna` | Große Antenne / Big Antenna | Magnet +12 px, Kegel +40 px und +4° | 3 |
| `long_refrain` | Langer Refrain / Long Refrain | Fenster +0,5 s, Schwellen −20 % | 2 |
| `spare_tape` | Ersatzband / Spare Tape | +1 max. Signal und +1 Signal | 2 |
| `lingering_lullaby` | Nachklang / Lingering Lullaby | bis zu 4 Schlaflieder, Schläfrigkeit +2 s | 1 |
| `paper_moon` | Papiermond / Paper Moon | Hitbox 2 px, immer sichtbar | 1 |
| `encore_note` | Zugabe-Note / Encore Note | zielsuchende Note (12 Schaden) jede 8. / 5. Salve | 2 |
| `noise_reduction` | Rauschunterdrückung / Noise Reduction | Aura 56 px mit 8 Schaden/s; Rang 2: 72 px, 14 Schaden/s | 2 |
| `second_verse` | Zweite Strophe / Second Verse | Mixtape öffnet nach 2 Treffern; Rang 2: Intervall 30 s | 2 |
| `constellation_sense` | Sternbild-Sinn / Constellation Sense | Wünschlinge +50 %, Mid-Boss +15 s, Sternschnuppe −30 % Tempo | 1 |
| `little_moon` | Kleiner Mond / Little Moon | kreisender Mond wandelt eine Kugel um, lädt 4 s / 2,5 s | 2 |

**Stages**

| ID | Name DE / EN | Dauer | Farbwechsel (L0, L3) | Gegner | Mid-Boss | Boss |
|---|---|---|---|---|---|---|
| `a1_tuning_in` | Einschalten / Tuning In | ≈ 3:30 | `#2B2150→#161433`, Nebel `velvet` | fuzz, buzzer, crinkle, wishling | `squeaky_dish` | `open_all_night` |
| `a2_tape_nebula` | Bandnebel / Tape Nebula | ≈ 3:45 | `#1F3550→#121C2E`, Nebel `deepTeal` | fuzz, buzzer, crinkle, hisser, damper, wishling | `drizzle` | `tape_tangle` |
| `b1_milky_way` | Milchstraße / Milky Way | ≈ 3:50 | `#3A2638→#1A1222`, Nebel `#5A3A4E` | fuzz, buzzer, crinkle, hisser, damper, feedback, wishling | `moka` | `twin_bell` |
| `b2_three_am` | Drei-Uhr-Rauschen / 3 A.M. Static | ≈ 4:05 | `#241A40→#0D0B1E`, dann `#F7A886→#43306B` | alle 8 | `earworm` | `sleepless_sky` |

**XP-Kurve**
- `xpToNext(L) = round(20 · L^1.35 + 10)`, also `xpTotal(L) = Σ_{k=1}^{L−1} xpToNext(k)`.
- Wichtige Marken: Level 5 bei 329 XP, Level 10 bei 1776 XP.
- Schlaflied-Messer: alle 240 Sternenlicht. Reichweite: Rang n ab `250 · n · (n − 1)`.

**Ruhe-Grenzen** (`src/config.ts` → `LIMITS`)

| Konstante | Wert |
|---|---|
| `MAX_ENEMY_BULLETS` | 70 (harter Pool) |
| `BULLET_BUDGET_WAVES` | 36 (Gemütlich 28, Nachtschicht 40) |
| `BULLET_BUDGET_BOSS` | 56 (Gemütlich 44, Nachtschicht 64) |
| `ENEMY_BULLET_SPEED_MIN` / `_MAX` | 55 / 130 px/s (Nachtschicht 140) |
| `ENEMY_BULLET_ACCEL_MAX` | 90 px/s² |
| `MAX_ENEMIES` / `MAX_ENEMIES_WITH_BOSS` | 12 / 6 |
| `MAX_FIRING_TYPES` / `MAX_BOSS_PATTERNS` | 3 / 2 |
| `TELEGRAPH_MIN_MS` / `BOSS_TELEGRAPH_MS` / `LINE_TELEGRAPH_MS` | 600 / 800 / 1000 |
| `MIN_FIRE_DISTANCE` | 110 px |
| `SPAWN_SAFE_RADIUS` | 96 px |
| `NO_FIRE_ENTRY_MS` / `NO_FIRE_BELOW_Y` | 800 / 480 |
| `QUIET_MS_PER_30S` | 4000 |
| `PHASE_BREATH_MS` / `PRE_BOSS_BREATHER_MS` | 1500 / 4000 |
| `MAX_PARTICLES` / `MAX_PARTICLES_PER_BURST` / `PARTICLE_LIFETIME_MAX_MS` | 120 / 12 / 800 |
| `MAX_PLAYER_BULLETS` | 90 |
| `MAX_STARS` / `MAX_PINNED_STARS` / `PINNED_STAR_ALPHA` | 60 / 200 / 0.30 |
| `HIT_TINT_ALPHA` / `HIT_TINT_MS` / `HIT_TINT_GAP_MS` | 0.4 / 60 / 120 |
| `FLASH_MAX_ALPHA` / `FLASH_MIN_GAP_MS` | 0.25 / 1500 (nur Overlays, nie bildschirmfüllend weiß) |
| `MAX_LUMA_DELTA` / `MAX_LUMA_CHANGES_PER_S` / `MAX_FLICKER_HZ` | 0.2 / 3 / 2 |
| `SHAKE_MAX` / `SHAKE_MS` | 0.004 (Standard aus) / 200 |
| `HITSTOP_MS` | 40 |
| `INVULN_MS` / `LEVELUP_GRACE_MS` | 2000 / 1000 |
| `LEVELUP_WINDDOWN_MS` / `LEVELUP_INPUT_LOCK_MS` | 400 / 500 |
| `PLAYER_HITBOX_R` / `BULLET_HITBOX_SCALE` | 3 (Papiermond: 2) / 0.65 |
| `PLAYER_SPEED` / `LISTEN_SPEED` | 170 / 85 px/s |
| `BG_MAX_LIGHTNESS` / `BG_MAX_SCROLL` / `FX_MAX_ALPHA` | 0.30 / 60 px/s / 0.15 |
| `HUD_FADE_RADIUS` / `HUD_FADE_ALPHA` | 48 px / 0.35 |
| `MAX_MESSAGES` / `MESSAGE_MIN_MS` | 2 / 2000 |
| `SFX_MAX_VOICES` / `SFX_MAX_PER_KIND` / `SFX_MERGE_MS` / `PEAK_DBFS` | 8 / 3 / 50 / −3 |
| `NOTE_SNAP_MS` / `NOTE_MIN_GAP_MS` / `NOTE_QUEUE_MAX` | 40 / 45 / 4 |

**Bewusst nicht in v1** (später möglich): Stage-Auswahl mit Perk-Draft („Titelliste“), ein Wölkchen als Begleiter nach Drizzle, eine persönliche Run-Konstellation als Andenken, weitere Lackierungen, Gamepad-Vibration.
