import { expect, test } from '@playwright/test';
import {
  defineEpisode,
  demoClick,
  demoType,
  installDemoCursor,
} from '../fixtures/demoHarness.ts';

const NARRATION = {
  intro:
    'Cognotik Interview turns agent-generated architecture decisions into a focused interactive review with pros, cons, and recommended defaults.',
  blind:
    'Toggle Blind Mode to hide agent recommendations and evaluate trade-offs without anchoring bias.',
  comment:
    'Select an alternative and attach per-option caveats so your agent knows exactly why you deviated.',
  multi:
    'Multi-select questions support non-exclusive capabilities alongside exclusive reset choices like None of the above.',
  exportAdr:
    'On completion, Cognotik Interview exports an ADR-ready Markdown record highlighting every deviation and rationale.',
} as const;

defineEpisode(
  test,
  {
    slug: '01-technical-decision-adr',
    title: 'Technical Decisions & ADR Export',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl }) => {
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await installDemoCursor(page);

    demo.startSection('Review Recommended Decision & Blind Mode');
    await expect(page.locator('.interview-title')).toContainText('Primary Datastore');
    await narrator.say(page, NARRATION.intro);
    await demo.capture(page, '01-decision-intro', 'Technical decision card with pros, cons, and recommendation');

    await narrator.speakDuring(page, NARRATION.blind, async () => {
      await demoClick(page, page.getByRole('button', { name: /Blind Mode/i }));
      await expect(page.getByText('★ Recommended')).toHaveCount(0);
    });
    await demo.capture(page, '02-blind-mode', 'Blind Mode hides recommendation badges to prevent anchoring');
    await demoClick(page, page.getByRole('button', { name: /Blind Mode On/i }));
    demo.endSection('passed');

    demo.startSection('Select Alternative & Add Per-Option Caveat');
    await narrator.speakDuring(page, NARRATION.comment, async () => {
      await demoClick(page, page.getByRole('radio', { name: /Eventual Consistency/i }));
      await demoClick(page, page.getByRole('button', { name: /Comment on Strong ACID/i }));
      await demoType(
        page,
        page.getByRole('textbox', { name: /Comment for Strong ACID/i }),
        '40-80ms cross-region RTT breaks our p99 checkout SLA.'
      );
    });
    await demo.capture(page, '03-option-comment', 'Selected alternative with inline per-option caveat');
    demo.endSection('passed');

    demo.startSection('Multi-Select Capabilities & Export ADR');
    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await narrator.speakDuring(page, NARRATION.multi, async () => {
      await demoClick(page, page.getByRole('checkbox', { name: /Point-in-time recovery/i }));
      await demoClick(page, page.getByRole('checkbox', { name: /Change Data Capture/i }));
    });
    await demo.capture(page, '04-multi-select', 'Non-exclusive multi-select operational capabilities');

    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await demoClick(page, page.getByRole('button', { name: /Finish & Export/i }));
    await expect(page.locator('.results-card .export-preview')).toContainText('# ADR: Primary Datastore');
    await expect(page.locator('.results-card .export-preview')).toContainText('40-80ms cross-region RTT');
    await narrator.say(page, NARRATION.exportAdr);
    await demo.capture(page, '05-adr-export', 'Ready-to-paste ADR Markdown with deviations and caveats');
    demo.endSection('passed');
  }
);
