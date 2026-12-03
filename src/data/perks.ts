import type { PerkDef } from './types';

/** DESIGN.md §9 — listener-mail perks. Effects are read through RunState getters. */
export const PERKS: PerkDef[] = [
  {
    id: 'warm_tubes',
    name: { de: 'Warme Röhren', en: 'Warm Tubes' },
    desc: [{ de: '+10 % Schaden', en: '+10% damage' }, { de: '+20 % Schaden', en: '+20% damage' }, { de: '+30 % Schaden', en: '+30% damage' }],
    maxStacks: 3,
    icon: 'icon_tube',
  },
  {
    id: 'steady_hands',
    name: { de: 'Ruhige Hände', en: 'Steady Hands' },
    desc: [{ de: '+8 % Feuerrate', en: '+8% fire rate' }, { de: '+16 % Feuerrate', en: '+16% fire rate' }, { de: '+24 % Feuerrate', en: '+24% fire rate' }],
    maxStacks: 3,
    icon: 'icon_hands',
  },
  {
    id: 'big_antenna',
    name: { de: 'Große Antenne', en: 'Big Antenna' },
    desc: [
      { de: 'Magnet und Empfangskegel größer', en: 'Bigger magnet and reception cone' },
      { de: 'Magnet und Kegel noch größer', en: 'Even bigger magnet and cone' },
      { de: 'Riesiger Empfang', en: 'Huge reception' },
    ],
    maxStacks: 3,
    icon: 'icon_antenna',
  },
  {
    id: 'long_refrain',
    name: { de: 'Langer Refrain', en: 'Long Refrain' },
    desc: [{ de: 'Harmonie hält länger, Stufen früher', en: 'Harmony lasts longer, tiers sooner' }, { de: 'Harmonie noch länger', en: 'Harmony even longer' }],
    maxStacks: 2,
    icon: 'icon_note',
  },
  {
    id: 'spare_tape',
    name: { de: 'Ersatzband', en: 'Spare Tape' },
    desc: [{ de: '+1 max. Signal und +1 Signal', en: '+1 max signal and +1 signal' }, { de: 'Noch ein Ersatzband', en: 'Another spare tape' }],
    maxStacks: 2,
    icon: 'icon_tape',
  },
  {
    id: 'lingering_lullaby',
    name: { de: 'Nachklang', en: 'Lingering Lullaby' },
    desc: [{ de: 'Bis zu 4 Schlaflieder, längere Schläfrigkeit', en: 'Up to 4 lullabies, longer drowsiness' }],
    maxStacks: 1,
    icon: 'icon_moon',
  },
  {
    id: 'paper_moon',
    name: { de: 'Papiermond', en: 'Paper Moon' },
    desc: [{ de: 'Kleinere Hitbox, immer sichtbar', en: 'Smaller hitbox, always visible' }],
    maxStacks: 1,
    icon: 'icon_paper',
  },
  {
    id: 'encore_note',
    name: { de: 'Zugabe-Note', en: 'Encore Note' },
    desc: [{ de: 'Jede 8. Salve: zielsuchende Note', en: 'Every 8th volley: a homing note' }, { de: 'Jede 5. Salve', en: 'Every 5th volley' }],
    maxStacks: 2,
    icon: 'icon_encore',
  },
  {
    id: 'noise_reduction',
    name: { de: 'Rauschunterdrückung', en: 'Noise Reduction' },
    desc: [{ de: 'Ruhige Aura um das Schiff', en: 'A calming aura around the ship' }, { de: 'Größere, stärkere Aura', en: 'Bigger, stronger aura' }],
    maxStacks: 2,
    icon: 'icon_aura',
  },
  {
    id: 'second_verse',
    name: { de: 'Zweite Strophe', en: 'Second Verse' },
    desc: [{ de: 'Mixtapes öffnen nach 2 Treffern', en: 'Mixtapes open after 2 hits' }, { de: 'Mixtapes kommen öfter', en: 'Mixtapes come more often' }],
    maxStacks: 2,
    icon: 'icon_cassette',
  },
  {
    id: 'constellation_sense',
    name: { de: 'Sternbild-Sinn', en: 'Constellation Sense' },
    desc: [{ de: 'Wünschlinge bleiben länger, Sternschnuppe langsamer', en: 'Wishlings linger, shooting star slower' }],
    maxStacks: 1,
    icon: 'icon_star',
  },
  {
    id: 'little_moon',
    name: { de: 'Kleiner Mond', en: 'Little Moon' },
    desc: [{ de: 'Ein Mond fängt Kugeln (lädt 4 s)', en: 'A moon catches bullets (4 s recharge)' }, { de: 'Lädt in 2,5 s', en: 'Recharges in 2.5 s' }],
    maxStacks: 2,
    icon: 'icon_littlemoon',
    unlock: 'little_moon',
  },
];

export const PERK_BY_ID: Record<string, PerkDef> = Object.fromEntries(PERKS.map((p) => [p.id, p]));
