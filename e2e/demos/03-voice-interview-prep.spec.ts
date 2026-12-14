import { expect, test } from '@playwright/test';
import {
  defineEpisode,
  demoClick,
  demoType,
  installDemoCursor,
} from '../fixtures/demoHarness.ts';

const NARRATION = {
  load: 'Interview Prep mode helps you rehearse system design and behavioral prompts with both text and speech controls.',
  speech:
    'Open the Speech Bar for chunked read-aloud synthesis, configurable playback speed, and hands-free voice commands.',
  rubric:
    'Draft or dictate your answer under realistic timing, then reveal the self-check rubric to critique your coverage.',
  complete:
    'Rate your confidence and export the timed interview transcript straight back to your coaching agent.',
} as const;

defineEpisode(
  test,
  {
    slug: '03-voice-interview-prep',
    title: 'Interview Prep, Speech Controls & Rubric',
    narrationLines: Object.values(NARRATION),
  },
  async ({ page, demo, narrator, appUrl }) => {
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await installDemoCursor(page);

    demo.startSection('Load Mock Interview & Open Speech Bar');
    await narrator.speakDuring(page, NARRATION.load, async () => {
      await demoClick(page, page.locator('#open-loader-btn'));
      await demoClick(page, page.getByRole('button', { name: /Staff Engineer System Design Rehearsal/i }));
    });
    await expect(page.locator('.interview-title')).toContainText('System Design Rehearsal');

    await narrator.speakDuring(page, NARRATION.speech, async () => {
      await demoClick(page, page.getByRole('button', { name: /Speech/i }));
      await expect(page.locator('[data-role="speech-bar"]')).toBeVisible();
    });
    await demo.capture(page, '01-speech-bar', 'Speech bar with TTS read-aloud, rate selector, and voice command controls');
    demo.endSection('passed');

    demo.startSection('Draft Response & Reveal Self-Check Rubric');
    await narrator.speakDuring(page, NARRATION.rubric, async () => {
      await demoType(
        page,
        page.locator('textarea.textarea-field').first(),
        'Use regional Redis clusters with atomic Lua token buckets and local edge fallback quotas.'
      );
      await demoClick(page, page.getByRole('button', { name: /Reveal Self-Check Rubric/i }));
      await expect(page.locator('.rubric-box ul')).toBeVisible();
    });
    await demo.capture(page, '02-rubric-check', 'Freeform system design draft with self-check rubric revealed');
    demo.endSection('passed');

    demo.startSection('Confidence Rating & Transcript Export');
    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await demoClick(page, page.getByRole('radio', { name: /Fail-open/i }));
    await demoClick(page, page.getByRole('button', { name: /Next/i }));
    await demoClick(page, page.getByRole('radio', { name: '4', exact: true }));
    await demoClick(page, page.getByRole('button', { name: /Finish & Export/i }));

    await expect(page.locator('.results-card .export-preview')).toContainText('token buckets');
    await narrator.say(page, NARRATION.complete);
    await demo.capture(page, '03-prep-transcript', 'Completed interview prep transcript ready for coaching agent');
    demo.endSection('passed');
  }
);
