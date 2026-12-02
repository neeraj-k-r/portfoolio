import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('llms.txt exists in root and frontend and guides AI agents on tracks and themes', () => {
  for (const rel of ['llms.txt', 'frontend/llms.txt']) {
    const p = path.join(rootDir, rel);
    assert.ok(fs.existsSync(p), `${rel} should exist`);
    const content = fs.readFileSync(p, 'utf8');
    assert.match(content, /Developer/i);
    assert.match(content, /Creator/i);
    assert.match(content, /midnight/i);
  }
  const robots = fs.readFileSync(path.join(rootDir, 'robots.txt'), 'utf8');
  assert.match(robots, /Allow:\s*\/llms\.txt/);
});

test('PortfoolioThemeCatalog provides diverse theme pickers for both tracks', () => {
  const catalog = require(path.join(__dirname, 'theme-catalog.js'));
  assert.equal(typeof catalog.pickDiverseTheme, 'function');
  assert.equal(typeof catalog.getTrackThemeRecommendations, 'function');

  const techPicks = new Set(['alice', 'bob', 'carol', 'dave', 'eve', 'frank'].map(s => catalog.pickDiverseTheme('tech', s)));
  const visPicks = new Set(['alice', 'bob', 'carol', 'dave', 'eve', 'frank'].map(s => catalog.pickDiverseTheme('visual', s)));
  assert.ok(techPicks.size >= 3, 'tech diverse picks should vary across seeds');
  assert.ok(visPicks.size >= 3, 'visual diverse picks should vary across seeds');
  assert.ok(!techPicks.has('midnight'), 'tech diverse pool should avoid defaulting to midnight');

  const recs = catalog.getTrackThemeRecommendations('visual', 4, 'atelier');
  assert.equal(recs.length, 4);
  assert.ok(recs.every(r => r && r.id && r.id !== 'atelier'));
});

test('index.html includes post-signup track onboarding modal and theme diversity UI', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /id="trackOnboardingModal"/);
  assert.match(html, /id="onboardChooseTech"/);
  assert.match(html, /id="onboardChooseVisual"/);
  assert.match(html, /function maybePromptTrackOnboarding/);
  assert.match(html, /id="themeDiversityBar"/);
  assert.match(html, /id="edRandomThemeBtn"/);
  assert.match(html, /rel="alternate" type="text\/plain" href="\/llms\.txt"/);
});


test('getOnboardingVibeThemes returns curated 4-theme vibe pages per track', () => {
  const catalog = require(path.join(__dirname, 'theme-catalog.js'));
  assert.equal(typeof catalog.getOnboardingVibeThemes, 'function');

  const techPage0 = catalog.getOnboardingVibeThemes('tech', 0);
  const techPage1 = catalog.getOnboardingVibeThemes('tech', 1);
  assert.equal(techPage0.length, 4);
  assert.deepEqual(techPage0.map(t => t.id), ['terminal', 'amber', 'minimal', 'nova']);
  assert.equal(techPage1.length, 4);
  assert.notDeepEqual(techPage1.map(t => t.id), techPage0.map(t => t.id));
  assert.ok(techPage0.every(t => t.vibeLabel && t.name));

  const visPage0 = catalog.getOnboardingVibeThemes('visual', 0);
  assert.equal(visPage0.length, 4);
  assert.deepEqual(visPage0.map(t => t.id), ['atelier', 'cinema', 'vogue', 'noir']);
});

test('index.html includes Step 2 instant vibe theme picker UI', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /id="trackOnboardingStep1"/);
  assert.match(html, /id="trackOnboardingStep2"/);
  assert.match(html, /id="onboardVibeGrid"/);
  assert.match(html, /id="onboardBackBtn"/);
  assert.match(html, /id="onboardShuffleVibesBtn"/);
  assert.match(html, /id="onboardSkipThemeBtn"/);
});
