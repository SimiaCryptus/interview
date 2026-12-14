import { expect, test } from '@playwright/test';
import {
  defineEpisode,
  demoClick,
  installDemoCursor,
} from '../fixtures/demoHarness.ts';

const NARRATION = {
  load: 'Load the built-in Web Platform quiz to rehearse technical knowledge with live per-question countdown timers.',
  feedback:
    'Selecting an answer in quiz mode can reveal immediate explanations while tracking response time and revisions.',
  multi:
    'Multi-select quiz questions enforce maximum selection bounds and grade exact option sets.',
  score:
    'At the end, review your graded percentage score and copy the full timed JSON or Markdown breakdown.',
} as const;

defineEpisode(
  test,
  {
    slug: '02-timed-knowledge-quiz',
    title: 'Timed Knowledge Quiz & Grading',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl }) => {
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await installDemoCursor(page);

    demo.startSection('Load Timed Quiz Sample');
    await narrator.speakDuring(page, NARRATION.load, async () => {
      await demoClick(page, page.locator('#open-loader-btn'));
      await demoClick(page, page.getByRole('button', { name: /Web Platform & Browser Internals Quiz/i }));
    });
    await expect(page.locator('.interview-title')).toContainText('Web Platform');
    await demo.capture(page, '01-quiz-start', 'Timed quiz question with live countdown badge');
    demo.endSection('passed');

    demo.startSection('Answer with Immediate Explanation');
    await narrator.speakDuring(page, NARRATION.feedback, async () => {
      await demoClick(page, page.getByRole('radio', { name: /transform and opacity/i }));
      await expect(page.locator('.explanation-box')).toBeVisible();
    });
    await demo.capture(page, '02-immediate-explanation', 'Immediate explanation shown after selecting the right answer');
    demo.endSection('passed');

    demo.startSection('Complete Multi-Select & View Scorecard');
    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await narrator.speakDuring(page, NARRATION.multi, async () => {
      await demoClick(page, page.getByRole('checkbox', { name: /never sent to the HTTP server/i }));
      await demoClick(page, page.getByRole('checkbox', { name: /compressed client-side state/i }));
    });
    await demo.capture(page, '03-quiz-multi', 'Multi-select question with max 2 selections');

    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await demoClick(page, page.getByRole('radio', { name: /monotonic/i }));
    await demoClick(page, page.getByRole('button', { name: /Finish & Export/i }));

    await expect(page.locator('.results-badge')).toContainText('100%');
    await narrator.say(page, NARRATION.score);
    await demo.capture(page, '04-quiz-scorecard', '100% graded quiz scorecard and export preview');
    demo.endSection('passed');
  }
);
