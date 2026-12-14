import { expect, test } from '@playwright/test';
import {
  defineEpisode,
  demoClick,
  demoSelect,
  installDemoCursor,
} from '../fixtures/demoHarness.ts';

const NARRATION = {
  intro:
    'Cognotik Interview ships as a reusable Shadow DOM Web Component that embeds cleanly on any third-party page.',
  multi:
    'Two independent instances run side-by-side without state collisions, emitting live JSON events back to the host page.',
  theme:
    'Switching the host theme attribute synchronizes ThemeCAD tokens across every embedded instance instantly.',
} as const;

defineEpisode(
  test,
  {
    slug: '05-embeddable-component',
    title: 'Embeddable Web Component & Host Theme Sync',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl }) => {
    const embedUrl = `${appUrl.replace(/\/$/, '')}/examples/embed.html`;
    await page.goto(embedUrl, { waitUntil: 'networkidle' });
    await installDemoCursor(page);

    demo.startSection('Load Multi-Instance Host Page');
    await expect(page.locator('#widget-decision')).toBeVisible();
    await expect(page.locator('#widget-poll')).toBeVisible();
    await narrator.say(page, NARRATION.intro);
    await demo.capture(page, '01-embed-initial', 'Two isolated <cognotik-interview> instances on one host page');
    demo.endSection('passed');

    demo.startSection('Interact Independently & Observe Live Host State');
    await narrator.speakDuring(page, NARRATION.multi, async () => {
      await demoClick(page, page.locator('#widget-decision').getByRole('radio', { name: /Strong ACID/i }));
      await demoClick(page, page.locator('#widget-poll').getByRole('radio', { name: /farmers market/i }));
    });
    await expect(page.locator('#out-decision')).toContainText('strong');
    await expect(page.locator('#out-poll')).toContainText('market');
    await demo.capture(page, '02-embed-events', 'Independent host event readouts updated live');
    demo.endSection('passed');

    demo.startSection('Synchronize Host Theme');
    await narrator.speakDuring(page, NARRATION.theme, async () => {
      await demoSelect(page, page.locator('#host-theme'), 'light');
    });
    await expect(page.locator('#widget-decision')).toHaveAttribute('theme', 'light');
    await demo.capture(page, '03-embed-light-theme', 'Host theme switch synced across both embedded components');
    demo.endSection('passed');
  }
);
