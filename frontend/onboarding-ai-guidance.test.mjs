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

test('two-step track and vibe onboarding flow routes to selected dashboard and theme', async () => {
  const vm = await import('node:vm');
  const catalog = require(path.join(__dirname, 'theme-catalog.js'));
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

  const els = {};
  const makeEl = (id) => {
    const attrs = {};
    const classes = new Set();
    let htmlStr = '';
    const el = {
      id,
      style: { display: '' },
      checked: false,
      disabled: false,
      textContent: '',
      classList: {
        add: (...c) => c.forEach(x => classes.add(x)),
        remove: (...c) => c.forEach(x => classes.delete(x)),
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => { attrs[k] = v; },
      getAttribute: (k) => attrs[k],
      querySelectorAll: (sel) => {
        if (sel === '[data-vibe-theme]') {
          const matches = [...htmlStr.matchAll(/data-vibe-theme="([^"]+)"/g)];
          return matches.map(m => ({ getAttribute: () => m[1], onclick: null }));
        }
        return [];
      },
      get innerHTML() { return htmlStr; },
      set innerHTML(v) {
        htmlStr = String(v);
        this._cards = [...htmlStr.matchAll(/data-vibe-theme="([^"]+)"/g)].map(m => ({
          id: m[1],
          getAttribute: () => m[1],
          onclick: null
        }));
      },
      querySelectorAll: function(sel) {
        return sel === '[data-vibe-theme]' ? (this._cards || []) : [];
      }
    };
    return el;
  };
  const getEl = (id) => (els[id] ||= makeEl(id));
  const store = new Map();
  const sandbox = {
    console, Math, Date, JSON, Promise,
    PortfoolioThemeCatalog: catalog,
    localStorage: {
      getItem: (k) => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    document: { querySelector: () => null },
    window: null,
    activeUserProfile: null,
    editingCloudSession: false,
    cloudEnabled: () => false,
    toast: () => {},
    $: getEl,
    paintThemeThumbs: () => {},
    switchUserTab: (t) => { sandbox._lastTab = t; },
    setupUserDashboardView: (p) => {
      const v = p && p.track === 'visual';
      getEl('techStudio').style.display = v ? 'none' : 'block';
      getEl('visualStudio').style.display = v ? 'block' : 'none';
    }
  };
  sandbox.window = sandbox;
  sandbox.window.__needsTrackOnboarding = true;

  const start = html.indexOf('function maybePromptTrackOnboarding');
  const end = html.indexOf('function setupUserDashboardView');
  vm.runInNewContext(html.slice(start, end), sandbox);

  const profile = { username: 'creator99', title: 'Creator & Developer', template: 'amber', track: 'tech' };
  sandbox.activeUserProfile = profile;
  sandbox.maybePromptTrackOnboarding('creator99@example.com', profile);

  assert.equal(getEl('trackOnboardingModal').style.display, 'flex');
  assert.equal(getEl('trackOnboardingStep2').style.display, 'none');

  getEl('onboardChooseVisual').onclick();
  assert.equal(getEl('trackOnboardingStep1').style.display, 'none');
  assert.equal(getEl('trackOnboardingStep2').style.display, '');
  assert.deepEqual(getEl('onboardVibeGrid')._cards.map(c => c.id), ['atelier', 'cinema', 'vogue', 'noir']);

  getEl('onboardShuffleVibesBtn').onclick();
  assert.deepEqual(getEl('onboardVibeGrid')._cards.map(c => c.id), ['gallery', 'desire', 'lumina', 'arch']);

  await getEl('onboardVibeGrid')._cards[0].onclick();
  assert.equal(getEl('trackOnboardingModal').style.display, 'none');
  assert.equal(sandbox.activeUserProfile.track, 'visual');
  assert.equal(sandbox.activeUserProfile.template, 'gallery');
  assert.equal(getEl('visualStudio').style.display, 'block');
  assert.equal(getEl('techStudio').style.display, 'none');
  assert.equal(sandbox._lastTab, 'works');
});
