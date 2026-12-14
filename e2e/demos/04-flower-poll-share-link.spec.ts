import { expect, test } from '@playwright/test';
import {
  defineEpisode,
  demoClick,
  installDemoCursor,
} from '../fixtures/demoHarness.ts';

const NARRATION = {
  load: 'Cognotik Interview also powers lightweight entertainment polls with weighted trait scoring.',
  answer:
    'Each option contributes weights to multiple botanical archetypes while auto-saving your progress locally.',
  result:
    'When finished, the scoring engine deterministically ranks your archetype and lets you share the poll via a compressed URL hash.',
} as const;

defineEpisode(
  test,
  {
    slug: '04-flower-poll-share-link',
    title: 'Botanical Personality Poll & Shareable Link',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl }) => {
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await installDemoCursor(page);

    demo.startSection('Load Flower Personality Poll');
    await narrator.speakDuring(page, NARRATION.load, async () => {
      await demoClick(page, page.locator('#open-loader-btn'));
      await demoClick(page, page.getByRole('button', { name: /What Type of Flower Are You/i }));
    });
    await expect(page.locator('.interview-title')).toContainText('What Type of Flower Are You');
    await demo.capture(page, '01-poll-start', 'Botanical personality poll first question');
    demo.endSection('passed');

    demo.startSection('Complete Weighted Poll Questions');
    await narrator.speakDuring(page, NARRATION.answer, async () => {
      await demoClick(page, page.getByRole('radio', { name: /creative side-project/i }));
      await demoClick(page, page.getByRole('button', { name: /Next/i }));
      await demoClick(page, page.getByRole('radio', { name: /Trace the exact root cause/i }));
      await demoClick(page, page.getByRole('button', { name: /Next/i }));
      await demoClick(page, page.getByRole('radio', { name: /Dark minimalist desk/i }));
      await demoClick(page, page.getByRole('button', { name: /Next/i }));
      await demoClick(page, page.getByRole('checkbox', { name: /Meticulous & Reflective/i }));
      await demoClick(page, page.getByRole('button', { name: /Finish & Export/i }));
    });
    demo.endSection('passed');

    demo.startSection('Inspect Winning Archetype Result');
    await expect(page.locator('.results-hero')).toContainText('Midnight Orchid');
    await narrator.say(page, NARRATION.result);
    await demo.capture(page, '02-poll-result', 'Midnight Orchid archetype result card and shareable summary');
    demo.endSection('passed');
  }
);
