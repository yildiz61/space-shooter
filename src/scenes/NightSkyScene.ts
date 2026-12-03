import Phaser from 'phaser';
import { BaseScene } from './BaseScene';
import { GAME_W } from '../config';
import { t, tr } from '../core/i18n';
import { save, reachFor, reachProgress, REACH_UNLOCKS, type ConstellationId, type MidStarId } from '../core/save';
import { Background } from '../gfx/Background';
import { PostFx } from '../gfx/postfx';
import { CONSTELLATIONS } from '../data/constellations';
import { BOSSES } from '../data/bosses';
import type { Bilingual } from '../data/types';
import type { StringKey } from '../data/strings';
import { ScrollView } from '../ui/ScrollView';
import { RichText, uiPx } from '../ui/RichText';
import { PALETTE, THEME, hex, textStyle } from '../theme/theme';

export interface NightSkyData {
  returnTo?: 'Title';
}

const ORDER: ConstellationId[] = ['crescent', 'reel', 'clock', 'sleeper'];
const MIDS: MidStarId[] = ['squeaky_dish', 'drizzle', 'moka', 'earworm'];
/** Names for mid-bosses whose data module may not be loaded yet (the B2 tape is still being recorded). */
const MID_FALLBACK: Record<MidStarId, Bilingual> = {
  squeaky_dish: { de: 'Quietschschüssel', en: 'Squeaky Dish' },
  drizzle: { de: 'Nieselwolke', en: 'Drizzle' },
  moka: { de: 'Mokka', en: 'Moka' },
  earworm: { de: 'Ohrwurm', en: 'Earworm' },
};
const VIEW = { x: 16, y: 52, w: 328, h: 536 };

/**
 * "Nachthimmel / Night Sky" (DESIGN.md §3 "Logbuch", §9): the persistent sky every night adds to.
 * The four boss constellations (earned ones in gold; complete 6/6 ones with a gold frame and white
 * glints), the mid-boss stars, and the station's reach: rank, a bar toward the next one and what each
 * rank brings. Pictures only: no scores, no times, no rankings.
 */
export class NightSkyScene extends BaseScene {
  private bg!: Background;
  private view!: ScrollView;
  private leaving = false;

  constructor() {
    super('NightSky');
  }

  create(_data: NightSkyData = {}): void {
    this.initBase();
    this.leaving = false;
    this.bg = new Background(this, { kind: 'title' });
    new PostFx(this);

    this.add.text(GAME_W / 2, 26, t('menu_sky'), textStyle('heading')).setOrigin(0.5).setDepth(10);
    this.view = new ScrollView(this, VIEW);
    const c = this.view.content;
    let y = 4;
    y = this.drawConstellations(c, y);
    y = this.drawMidStars(c, y + 18);
    y = this.drawReach(c, y + 22);

    const back = this.add.text(GAME_W / 2, 614, t('opt_back'), textStyle('menu', { color: hex(PALETTE.seaGlass) })).setOrigin(0.5).setDepth(10);
    back.setInteractive({ useHandCursor: true }).on('pointerup', () => this.leave());
    this.add.image(Math.round(back.x - back.width / 2 - 12), 614, 'ui_cursor').setDepth(10);

    this.view.finalize(y + 12);
    this.input.keyboard?.on('keydown-PAGE_DOWN', () => this.view.scrollBy(VIEW.h * 0.8));
    this.input.keyboard?.on('keydown-PAGE_UP', () => this.view.scrollBy(-VIEW.h * 0.8));
    this.fadeIn(400);
    this.view.fadeIn(400);
    (window as unknown as { __ok: string }).__ok = 'nightsky';
  }

  // ================================================================== sections

  /** 2×2 constellation cards. */
  private drawConstellations(c: Phaser.GameObjects.Container, y0: number): number {
    const cardW = 156;
    const cardH = 150;
    const g = this.add.graphics();
    c.add(g);
    ORDER.forEach((id, i) => {
      const rec = save.data.sky.constellations[id];
      const def = CONSTELLATIONS[id];
      const cx = (i % 2) * (cardW + 16) + cardW / 2;
      const top = y0 + Math.floor(i / 2) * (cardH + 10);
      // a small window of night per constellation
      const win = { x: cx - cardW / 2, y: top, w: cardW, h: cardH - 30 };
      g.fillStyle(PALETTE.ink, 0.55).fillRect(win.x, win.y, win.w, win.h);
      g.lineStyle(1, PALETTE.smoke, 0.5).strokeRect(win.x + 0.5, win.y + 0.5, win.w - 1, win.h - 1);
      const box = 92;
      const bx = Math.round(cx - box / 2);
      const by = Math.round(win.y + (win.h - box) / 2);
      const pts = def.nodes.map(([nx, ny]) => ({ x: Math.round(bx + (nx / 100) * box), y: Math.round(by + (ny / 100) * box) }));
      if (!rec.earned) {
        // still dark: the faint smoke pre-sketch (§5), nodes as 2 px dots, no name
        g.lineStyle(1, PALETTE.smoke, 0.22);
        for (const [a, b] of def.edges) g.lineBetween(pts[a].x, pts[a].y, pts[b].x, pts[b].y);
        g.fillStyle(PALETTE.smoke, 0.5);
        for (const p of pts) g.fillRect(p.x, p.y, 2, 2);
        c.add(this.add.text(cx, win.y + win.h + 14, t('sky_still_dark'), textStyle('small', { fontSize: uiPx(16), color: hex(PALETTE.smoke) })).setOrigin(0.5));
        return;
      }
      // earned: gold threads; the brightest nights' nodes stay lit, the rest dimmed (§5)
      const lit = (k: number) => rec.gold || !!(rec.nodes & (1 << k));
      for (const [a, b] of def.edges) {
        const on = lit(a) && lit(b);
        g.lineStyle(1, on ? PALETTE.starGold : PALETTE.smoke, on ? (rec.gold ? 0.9 : 0.6) : 0.3);
        g.lineBetween(pts[a].x, pts[a].y, pts[b].x, pts[b].y);
      }
      pts.forEach((p, k) => {
        if (lit(k)) {
          if (rec.gold) c.add(this.add.image(p.x + 1, p.y + 1, 'glow16').setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD));
          c.add(this.add.image(p.x + 1, p.y + 1, 'node_lit'));
        } else {
          g.fillStyle(PALETTE.smoke, 0.6).fillRect(p.x, p.y, 2, 2);
        }
      });
      if (rec.gold) {
        // §5 "Ein Goldrahmen im Nachthimmel": a complete constellation gets a gold frame with white glints
        g.lineStyle(1, PALETTE.starGold, 0.85).strokeRect(win.x + 2.5, win.y + 2.5, win.w - 5, win.h - 5);
        g.fillStyle(PALETTE.starWhite, 1);
        for (const [gx, gy] of [[win.x + 2, win.y + 2], [win.x + win.w - 3, win.y + 2], [win.x + 2, win.y + win.h - 3], [win.x + win.w - 3, win.y + win.h - 3]]) g.fillRect(gx, gy, 1, 1);
      }
      c.add(this.add.text(cx, win.y + win.h + 14, tr(def.name), textStyle('body', { fontSize: uiPx(16) })).setOrigin(0.5));
    });
    return y0 + 2 * cardH + 10;
  }

  /** The mid-boss stars: single points that each night of minor interference left behind. */
  private drawMidStars(c: Phaser.GameObjects.Container, y0: number): number {
    const px = uiPx(16);
    c.add(this.add.text(0, y0, t('sky_minor'), textStyle('label', { color: hex(PALETTE.staticLilac) })).setOrigin(0, 0.5));
    let y = y0 + 26;
    const rowH = px + 10;
    const twoCols = px <= 16;
    MIDS.forEach((id, i) => {
      const earned = save.data.sky.midStars[id];
      const col = twoCols ? i % 2 : 0;
      const row = twoCols ? Math.floor(i / 2) : i;
      const x = col * 168;
      const yy = y + row * rowH;
      if (earned) {
        c.add(this.add.image(x + 8, yy, 'glow16').setAlpha(0.4).setBlendMode(Phaser.BlendModes.ADD));
        c.add(this.add.image(x + 8, yy + 1, 'icon_star'));
      } else {
        c.add(this.add.rectangle(x + 8, yy, 2, 2, PALETTE.smoke, 0.7));
      }
      const name = earned ? tr(BOSSES[id]?.name ?? MID_FALLBACK[id]) : '· · ·';
      c.add(this.add.text(x + 22, yy, name, textStyle(earned ? 'body' : 'small', { fontSize: px, color: earned ? THEME.css.text : THEME.css.textDisabled })).setOrigin(0, 0.5));
    });
    y += (twoCols ? 2 : 4) * rowH;
    return y;
  }

  /** Reach rank, a bar toward the next rank (no number), and what every rank brings. */
  private drawReach(c: Phaser.GameObjects.Container, y0: number): number {
    const px = uiPx(16);
    const life = save.data.meta.lifetimeStarlight;
    const rank = Math.max(save.data.meta.reach, reachFor(life));
    const prog = reachProgress(life);
    c.add(this.add.image(8, y0, 'icon_antenna').setScale(2));
    c.add(this.add.text(26, y0, t('sky_reach', { n: rank }), textStyle('heading', { fontSize: 24 })).setOrigin(0, 0.5));
    let y = y0 + 24;
    // the bar: sea-glass on velvet, like the XP bar
    const g = this.add.graphics();
    c.add(g);
    const barW = VIEW.w - 8;
    g.fillStyle(PALETTE.velvet, 1).fillRect(0, y, barW, 4);
    g.fillStyle(PALETTE.seaGlass, 1).fillRect(0, y, Math.round(barW * Phaser.Math.Clamp(prog, 0, 1)), 4);
    y += 18;
    const sub = new RichText(this, 0, y, t('sky_reach_sub'), textStyle('small', { fontSize: px }), { wrapWidth: VIEW.w - 8 });
    c.add(sub);
    y += sub.textHeight + 16;
    c.add(this.add.text(0, y, t('sky_unlocks'), textStyle('label')).setOrigin(0, 0.5));
    y += 24;
    for (const r of Object.keys(REACH_UNLOCKS).map(Number).sort((a, b) => a - b)) {
      const got = rank >= r;
      const line = `${t('sky_reach', { n: r })}: ${t(`reach_unlock_${r}` as StringKey)}`;
      const txt = new RichText(this, 22, y, line, textStyle(got ? 'body' : 'small', { fontSize: px, color: got ? THEME.css.text : THEME.css.textDisabled }), { wrapWidth: VIEW.w - 30 });
      c.add(txt);
      if (got) c.add(this.add.image(8, y + Math.round(px / 2), 'icon_check'));
      else c.add(this.add.rectangle(8, y + Math.round(px / 2), 3, 3, PALETTE.smoke, 0.8));
      y += txt.textHeight + 6;
    }
    return y;
  }

  // ================================================================== flow

  private leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.view.fadeOut(380);
    this.fadeTo(() => this.scene.start('Title', { focus: 'NightSky' }));
  }

  override update(_time: number, dtMs: number): void {
    this.inputCtl.update();
    this.bg.update(Math.min(dtMs, 50) / 1000);
    if (this.leaving) return;
    for (const a of this.inputCtl.consumeMenu()) {
      if (a === 'up') this.view.scrollBy(-48);
      else if (a === 'down') this.view.scrollBy(48);
      else if (a === 'back' || a === 'confirm') this.leave();
    }
    if (this.inputCtl.consumePause()) this.leave();
  }
}
