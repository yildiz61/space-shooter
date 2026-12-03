import { describe, expect, it } from 'vitest';
import workflow from '../.github/workflows/deploy-pages.yml?raw';
import readme from '../README.md?raw';
import playtest from '../scripts/playtest.mjs?raw';
import { WEAPONS } from '../src/data/weapons';

/** Deployment and tooling seams that are easy to break silently (no build or game code runs these). */

describe('GitHub Pages workflow', () => {
  it('never cancels a running deployment halfway', () => {
    const block = /concurrency:\s*\n((?:[ \t]+.*\n)+)/.exec(workflow)?.[1] ?? '';
    expect(block).toMatch(/group:\s*pages/);
    expect(block).toMatch(/cancel-in-progress:\s*false/);
  });

  it('deploys the branches and manual runs the README names', () => {
    const branches = /branches:\s*\[([^\]]*)\]/.exec(workflow)?.[1].split(',').map((b) => b.trim()) ?? [];
    expect(branches.length).toBeGreaterThan(0);
    expect(workflow).toMatch(/workflow_dispatch/);
    const deploy = readme.slice(readme.indexOf('## Deployment'));
    for (const b of branches) expect(deploy).toContain(`\`${b}\``);
    expect(deploy).toContain('workflow_dispatch');
  });

  it('README links the live Pages site', () => {
    expect(readme).toContain('https://yildiz61.github.io/space-shooter/');
  });
});

describe('playtest bot', () => {
  it('knows every weapon id for WEAPON=<id><level>', () => {
    const ids = /const WEAPON_IDS = \[([^\]]*)\]/.exec(playtest)?.[1].match(/'([a-z]+)'/g)?.map((s) => s.slice(1, -1)) ?? [];
    expect(ids.sort()).toEqual(Object.keys(WEAPONS).sort());
  });

  it('documents that the debug hashes start with Hum I, level 1 and no perks', () => {
    const header = playtest.slice(0, playtest.indexOf('import '));
    for (const k of ['WEAPON=', 'LEVEL=', 'PERKS=', 'Hum I, level 1, no perks']) expect(header).toContain(k);
  });
});
