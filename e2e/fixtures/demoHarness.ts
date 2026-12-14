import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  createDemoHarness,
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
  startStaticServer,
} from '@cognotik/e2e-demo-kit';

export { demoClick, demoSelect, demoType, installDemoCursor };

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const TOKENS_CSS_PATH = path.join(REPO_ROOT, 'styles', 'themes.css');

export const harness = createDemoHarness({
  projectName: 'Cognotik Interview',
  brandLabel: 'Cognotik Interview · Agent-Human Workbench',
  repoRoot: REPO_ROOT,
  repoUrl: 'https://github.com/SimiaCryptus/interview',
  installCmd: 'npm run build && npm run preview',
  tokensCssPath: TOKENS_CSS_PATH,
  startServer: async () => {
    const indexHtml = path.join(DIST_DIR, 'index.html');
    if (!existsSync(indexHtml)) {
      throw new Error(
        `Built app not found at ${indexHtml}. Run "npm run build" in tools/interview first.`
      );
    }
    return startStaticServer({
      rootDir: DIST_DIR,
      mimeTypes: {
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.md': 'text/markdown; charset=utf-8',
      },
    });
  },
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;
