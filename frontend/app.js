// Canonical SEO: Ensure dynamic canonical tag and redirect ?u=<user> to https://<user>.portfoolio.me/
(function() {
  try {
    const p = new URLSearchParams(window.location.search);
    const u = p.get('u');
    if (u && !p.has('preview')) {
      const uname = u.toLowerCase().trim();
      const isProd = window.location.hostname === 'portfoolio.me' || window.location.hostname.endsWith('portfoolio.me');
      let canonicalUrl = 'https://' + encodeURIComponent(uname) + '.portfoolio.me/';
      if (p.get('resume')) canonicalUrl += 'resume';
      
      const can = document.querySelector('link[rel="canonical"]');
      if (can) {
        can.setAttribute('href', canonicalUrl);
      }
      
      if (isProd && window.location.hostname === 'portfoolio.me') {
        window.location.replace(canonicalUrl);
      }
    }
  } catch (e) {}
})();

/* portfoolio.me — subdomain portfolio platform (v1: static + localStorage, Supabase-ready) */
const RESERVED = new Set(['www','app','api','admin','mail','blog','help','support','static','assets','u','p','netlify','portfoolio']);
const LS_KEY = 'portfoolio_users_v1';

const store = {
  read() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; } },
  write(all) { localStorage.setItem(LS_KEY, JSON.stringify(all)); },
  get(u) { return this.read()[u.toLowerCase()]; },
  exists(u) { return !!this.get(u); },
  save(p) { const all = this.read(); all[p.username.toLowerCase()] = p; this.write(all); return p; },
  all() { return Object.values(this.read()); }
};

function slugify(s) {
  return (s || '').toLowerCase().trim().replace(/[^a-z0-9-]+/g, '').slice(0, 30);
}
function validUsername(u) { return /^[a-z0-9][a-z0-9-]{2,29}$/.test(u) && !RESERVED.has(u); }
function usernameTaken(name) {
  const n = String(name || '').toLowerCase().trim();
  if (!n) return true;
  if (RESERVED.has(n)) return true;
  try { if (store.exists(n)) return true; } catch (e) {}
  return false;
}
async function checkUsernameAvailability(name) {
  const n = String(name || '').toLowerCase().trim();
  if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(n)) return { ok: false, msg: '3-30 chars: lowercase letters, numbers, hyphens' };
  if (RESERVED.has(n)) return { ok: false, msg: 'That subdomain is reserved' };
  try {
    if (typeof cloudCheckUsernameTaken === 'function') {
      const taken = await cloudCheckUsernameTaken(n);
      if (taken) return { ok: false, msg: 'That subdomain is taken' };
    } else if (typeof cloudEnabled === 'function' && cloudEnabled() && typeof cloudGetProfile === 'function') {
      const c = await cloudGetProfile(n);
      if (c) return { ok: false, msg: 'That subdomain is taken' };
    }
  } catch (e) {}
  try {
    if (store.exists(n)) return { ok: false, msg: 'That subdomain is taken' };
  } catch (e) {}
  return { ok: true, msg: 'Available — ' + n + '.portfoolio.me' };
}

const VIEW_KEY = 'portfoolio_views_v1';
const VIEW_WEEK = 7 * 24 * 60 * 60 * 1000;
function trackProfileView(username) {
  try {
    const u = String(username).toLowerCase();
    const now = Date.now();
    const all = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
    const row = all[u];
    if (!row || now - (row.weekStart || 0) > VIEW_WEEK) all[u] = { count: 0, weekStart: now };
    all[u].count = (all[u].count || 0) + 1;
    localStorage.setItem(VIEW_KEY, JSON.stringify(all));
  } catch (e) {}
}
function getProfileViews(username) {
  try {
    const u = String(username).toLowerCase();
    const row = (JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'))[u];
    if (!row) return 0;
    const now = Date.now();
    if (now - (row.weekStart || 0) > VIEW_WEEK) return 0;
    return row.count || 0;
  } catch (e) { return 0; }
}

// ---- Router: subdomain > ?u= > /u/<name> > #/u/<name> ----
function getRequestedUser() {
  const host = location.hostname.toLowerCase();
  const params = new URLSearchParams(location.search);
  if (params.get('u')) return slugify(params.get('u'));
  const pathMatch = location.pathname.match(/^\/u\/([A-Za-z0-9-]+)\/?$/);
  if (pathMatch) return slugify(pathMatch[1]);
  const hashMatch = location.hash.match(/#\/u\/([A-Za-z0-9-]+)/);
  if (hashMatch) return slugify(hashMatch[1]);
  // *.portfoolio.me
  if (host.endsWith('portfoolio.me')) {
    const parts = host.split('.');
    // [sub, portfoolio, me]
    if (parts.length === 3 && parts[0] !== 'www' && parts[0] !== 'portfoolio') return slugify(parts[0]);
  }
  return null;
}

function normLocalProfile(p) {
  if (!p) return p;
  if (typeof normRow === 'function') return normRow(p);
  // supabase-config.js may not be loaded on public pages — sync keys manually
  const av = String(p.avatar_url || p.avatarUrl || p.photo || p.avatar || '').trim();
  p.avatar_url = av;
  p.avatarUrl = av;
  p.photo = av;
  p.avatar = av;
  if (typeof p.show_instagram === 'boolean' && typeof p.showInstagram === 'undefined') p.showInstagram = p.show_instagram;
  if (typeof p.showInstagram === 'boolean' && typeof p.show_instagram === 'undefined') p.show_instagram = p.showInstagram;
  if (typeof p.show_pet === 'boolean' && typeof p.showPet === 'undefined') p.showPet = p.show_pet;
  if (typeof p.showPet === 'boolean' && typeof p.show_pet === 'undefined') p.show_pet = p.showPet;
  if (p.pet_greeting && !p.petGreeting) p.petGreeting = p.pet_greeting;
  if (p.petGreeting && !p.pet_greeting) p.pet_greeting = p.petGreeting;
  if (p.resume && typeof p.resume === 'object' && Array.isArray(p.resume.services) && (!p.services || !p.services.length)) {
    p.services = p.resume.services;
  }
  return p;
}
function showInsta(p) {
  // Prefer shared helper from supabase-config.js when loaded.
  try { if (typeof shouldShowInsta === 'function') return shouldShowInsta(p); } catch {}
  if (!p || !p.instagram) return false;
  if (p.showInstagram === false || p.show_instagram === false) return false;
  return true;
}
async function loadProfile(username) {
  const u = username.toLowerCase();
  let seed = null;
  try {
    let r = await fetch(`profiles/${encodeURIComponent(u)}.json`, { cache: 'no-store' });
    if (!r.ok) {
      r = await fetch(`frontend/profiles/${encodeURIComponent(u)}.json`, { cache: 'no-store' });
    }
    if (r.ok) seed = await r.json();
  } catch {}

  // 1. cloud (Supabase) — live on every device, when owner connects it
  try {
    if (typeof cloudEnabled === 'function' && cloudEnabled()) {
      let c = await cloudGetProfile(u);
      if (c) {
        c = normLocalProfile(c);
        if (seed) {
          if ((!c.services || !c.services.length) && Array.isArray(seed.services) && seed.services.length) {
            c.services = seed.services;
            if (c.resume && typeof c.resume === 'object') c.resume.services = seed.services;
          }
          if ((!c.projects || !c.projects.length) && Array.isArray(seed.projects) && seed.projects.length) {
            c.projects = seed.projects;
          }
        }
        return c;
      }
    }
  } catch {}
  // 2. localStorage (user-created, this browser)
  const local = store.get(u);
  if (local) {
    const lp = normLocalProfile(local);
    if (seed && (!lp.services || !lp.services.length) && Array.isArray(seed.services) && seed.services.length) {
      lp.services = seed.services;
    }
    return lp;
  }
  // 3. seed JSON files
  if (seed) return normLocalProfile(seed);
  return null;
}

function portfolioURL(username) {
  // Canonical subdomain URL (works once wildcard DNS is live).
  // Fallback path works everywhere right now (Netlify free).
  return `${location.protocol}//${username}.portfoolio.me`;
}
function portfolioPathURL(username) {
  return `${location.origin}/?u=${encodeURIComponent(username)}`;
}

// ---- Project cover icons (inline SVG — crisp at every size, zero font risk) ----
const SVG = {
  campus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2 9l10 5 10-5-10-5Z"/><path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5"/><path d="M22 9v5"/></svg>',
  bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="9" width="14" height="10" rx="2"/><path d="M12 9V6"/><circle cx="12" cy="4.5" r="1.2"/><circle cx="9.5" cy="13.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="13.5" r="1" fill="currentColor" stroke="none"/><path d="M9.5 16.5h5"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20v-6M11 20V6M17 20v-9"/><path d="M3 20h18"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5C7 16.5 3 13.2 3 9.3 3 6.4 5.2 4.5 7.7 4.5c1.7 0 3.3.9 4.3 2.4 1-1.5 2.6-2.4 4.3-2.4 2.5 0 4.7 1.9 4.7 4.8 0 3.9-4 7.2-9 11.2Z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H11l-4.5 3v-3.5A7.5 7.5 0 1 1 21 11.5Z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/></svg>',
  game: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7.5 11v3.5M5.8 12.7h3.4"/><circle cx="15.8" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="17.8" cy="14" r="1" fill="currentColor" stroke="none"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-5 4 5 4M16 8l5 4-5 4"/></svg>',
};
function projIcon(pr) {
  const t = (((pr.title || '') + ' ' + (pr.tags || []).join(' '))).toLowerCase();
  if (/campus|college|student|school/.test(t)) return SVG.campus;
  if (/ai|interview|bot|agent|robot/.test(t)) return SVG.bot;
  if (/dash|lead|analy|chart|crm|sales/.test(t)) return SVG.chart;
  if (/health|med|fit/.test(t)) return SVG.heart;
  if (/whatsapp|chat|support|message/.test(t)) return SVG.chat;
  if (/game|monopoly|play|fun/.test(t)) return SVG.game;
  return SVG.code;
}
// ---- GitHub import: fetch public repos, normalize to portfolio projects ----
async function fetchGitHubRepos(username, count = 100) {
  let u = String(username || '').trim().replace(/^@/, '');
  const m = u.match(/github\.com\/([A-Za-z0-9-]+)/i);
  if (m) u = m[1];
  if (!/^[A-Za-z0-9-]{1,39}$/.test(u)) throw new Error('bad-username');
  const r = await fetchWithTimeout(`https://api.github.com/users/${encodeURIComponent(u)}/repos?per_page=${count}&sort=updated`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (r.status === 404) throw new Error('not-found');
  if (r.status === 403) throw new Error('rate-limited');
  if (!r.ok) throw new Error('fetch-failed');
  return await r.json();
}
function repoToProject(r) {
  const stars = r.stargazers_count > 0 ? `★ ${r.stargazers_count}` : 'Repo';
  const extra = r.forks_count > 0 ? ` · ${r.forks_count} fork${r.forks_count > 1 ? 's' : ''}` : '';
  const tags = [r.language, r.fork ? 'Fork' : null].filter(Boolean);
  return {
    title: r.name, desc: r.description || 'GitHub repository — click through to explore the code.',
    url: r.html_url, stars: stars + extra, tags,
    // proof-of-work: carried GitHub evidence (presence of `repo` = retrieved from GitHub)
    technologies: [r.language].filter(Boolean),
    demoUrl: r.homepage || '',
    repo: {
      fullName: r.full_name, language: r.language, stars: r.stargazers_count,
      updatedAt: r.pushed_at || r.updated_at, topics: (r.topics || []).slice(0, 5),
    },
  };
}
// fetch with a hard timeout so slow/blocked networks fail visibly instead of hanging
async function fetchWithTimeout(url, opts, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...(opts || {}), signal: ctrl.signal });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally { clearTimeout(t); }
}
// Accepts a username, @user, profile URL, or single repo URL (user/repo)
async function fetchGitHubInput(input) {
  const s = String(input || '').trim();
  const m = s.match(/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9-_.]+)/i);
  if (m) {
    const r = await fetchWithTimeout(`https://api.github.com/repos/${encodeURIComponent(m[1])}/${encodeURIComponent(m[2])}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (r.status === 404) throw new Error('not-found');
    if (r.status === 403) throw new Error('rate-limited');
    if (!r.ok) throw new Error('github-' + r.status);
    return [await r.json()];
  }
  return fetchGitHubRepos(s);
}
// ---- Renderer: same wow theme, data-driven ----
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeUrl(u, fallback = '#') {
  if (!u) return fallback;
  const s = String(u).trim();
  if (/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(s)) return esc(s);
  return fallback;
}
// ---- Visual track: Behance-style gallery (no resume, no code) ----
function galleryWorks(p) {
  if (Array.isArray(p.works) && p.works.length > 0) {
    const list = p.works.filter(w => w && w.imageUrl);
    if (list.length > 0) return list;
  }
  const isPreview = (typeof location !== 'undefined' && (location.search.includes('preview=1') || location.search.includes('t=') || location.search.includes('template='))) || p.username === 'demo';
  const sampleImages = [
    'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=900&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=900&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1485846234645-a62644f84728?w=900&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=900&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?w=900&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1509631179647-0177331693ae?w=900&auto=format&fit=crop'
  ];
  if (isPreview || !p.works || p.works.length === 0) {
    if (isPreview || p.username === 'demo' || !p.projects || p.projects.length <= 1) {
      return [
        { title: 'Harmonic Form I', category: 'Editorial', desc: 'Sculptural study in light and silhouette.', imageUrl: sampleImages[0], year: 2026 },
        { title: 'Tectonic Cantilever', category: 'Architecture', desc: 'Cantilever concrete structure.', imageUrl: sampleImages[1], year: 2026 },
        { title: 'Anamorphic Frame', category: 'Cinematography', desc: 'Widescreen atmospheric night study.', imageUrl: sampleImages[2], year: 2026 },
        { title: 'Halftone Print', category: 'Risograph', desc: 'Two-color indie print on recycled paper.', imageUrl: sampleImages[3], year: 2026 },
        { title: 'Woodfired Vessel', category: 'Ceramics', desc: 'Tactile wabi-sabi unglazed stoneware.', imageUrl: sampleImages[4], year: 2026 },
        { title: 'Minimal Lookbook', category: 'Editorial', desc: 'Natural light and sculptural silhouettes.', imageUrl: sampleImages[5], year: 2026 }
      ];
    }
    if (Array.isArray(p.projects) && p.projects.length > 0) {
      return p.projects.map((pr, i) => ({
        title: pr.title || pr.name || 'Untitled Piece',
        category: (pr.technologies || pr.tags || ['Design'])[0],
        desc: pr.desc || 'Exploration of form, structure and visual narrative.',
        imageUrl: sampleImages[i % sampleImages.length],
        year: 2026
      }));
    }
  }
  return [];
}
function syncCompanionPet(p) {
  if (typeof window === 'undefined') return;
  const hasPet = !!(p && (p.showPet === true || p.show_pet === true));
  if (window.ClawdexPet) {
    if (hasPet) {
      window.ClawdexPet.show();
      const petId = ((p && (p.pet_type || p.petType)) || 'goku').toLowerCase();
      const reg = window.PORTFOOLIO_PETS || {};
      const pet = reg[petId];
      const greeting = (p && (p.petGreeting || p.pet_greeting)) || (pet && pet.defaultGreeting) || '';
      if (greeting) {
        setTimeout(() => { if (window.ClawdexPet) window.ClawdexPet.say(greeting); }, 1200);
      }
    } else {
      window.ClawdexPet.hide();
    }
  }
}
function renderGallery(p) {
  p = normLocalProfile(p) || p;
  syncCompanionPet(p);
  const qTpl = new URLSearchParams(location.search).get('template') || new URLSearchParams(location.search).get('t');
  const activeTpl = String(qTpl || p.template || 'gallery').toLowerCase();
  const vtpl = ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo', 'mara'].includes(activeTpl) ? activeTpl : 'gallery';
  document.body.dataset.template = vtpl;
  document.title = `${p.name} — visual portfolio | portfoolio.me`;
  const app = document.getElementById('app');
  const works = galleryWorks(p);
  const cover = works[0];
  const avatar = (p.avatarUrl || p.avatar_url || '').trim();
  const srcAvatar = avatar || (cover ? cover.imageUrl : '');
  const letter = esc((p.name || '?').trim().charAt(0).toUpperCase());
  const countLabel = `${works.length} work${works.length === 1 ? '' : 's'}`;

  if (vtpl === 'motion') {
    const words = (p.name || p.title || 'Portfolio').split(' ');
    const mid = Math.max(1, Math.ceil(words.length / 2));
    const line1 = words.slice(0, mid).join(' ');
    const line2 = words.slice(mid).join(' ');
    const rows = works.map((w, i) => `
      <li class="rv" style="--d:${i * 60}ms"><a class="row" href="?u=${encodeURIComponent(p.username)}&w=${i}" data-gal="${i}" data-g="${esc(w.imageUrl)}">
        <b>${String(i + 1).padStart(2, '0')}</b>
        <h3>${esc(w.title || 'Untitled')}</h3>
        <span>${w.category ? esc(w.category) : ''}</span>
        <span>${w.year ? esc(String(w.year)) : '↗'}</span>
      </a></li>`).join('');
    app.innerHTML = `
    <div id="bar" aria-hidden="true"></div>
    <div class="blob" aria-hidden="true"></div>
    <div class="pv" aria-hidden="true"><i></i></div>
    <nav class="motion-nav pad">
      <a class="logo" href="/">${esc(p.name)}</a>
      <nav><a class="hide" href="#work">Work</a><a href="#about">About</a><a href="#contact">Contact</a></nav>
    </nav>
    <main id="top">
      <div class="hero pad">
        <h1 class="lx-title" aria-label="${esc(p.name || p.title || 'Portfolio')}">
          <span class="w"><span style="--i:0">${esc(line1)}</span></span>
          ${line2 ? `<span class="w"><span style="--i:1">${esc(line2)}</span></span>` : ''}
        </h1>
        <div class="hero-meta">
          <p class="rv" style="--d:700ms">${esc(p.title ? `${p.title}${p.tagline ? ' — ' + p.tagline : ''}` : (p.tagline || ''))}</p>
          <div class="scroll rv" style="--d:900ms"><i></i>Scroll</div>
        </div>
      </div>
      <section class="pad" id="work">
        <p class="eyebrow rv">Selected work</p>
        <ul class="work-rows">${rows || '<li class="rv">No works yet.</li>'}</ul>
      </section>
      <section class="pad" id="about">
        <p class="eyebrow rv">About</p>
        <p class="lead rv">${esc(p.tagline || p.title || '')}</p>
        ${srcAvatar ? `<img src="${esc(srcAvatar)}" alt="${esc(p.name)}" style="width:120px;height:120px;border-radius:50%;object-fit:cover;margin:20px 0;border:3px solid rgba(255,255,255,.2)">` : ''}
      </section>
      <section class="pad contact" id="contact">
        <p class="eyebrow rv">Say hello</p>
        <a class="big rv" href="mailto:${esc(p.email || '')}">${esc(p.name || 'Get in touch')}</a>
        <div style="display:flex;gap:12px;margin-top:28px;flex-wrap:wrap">
          ${p.email ? `<a class="btn btn-primary btn-sm" href="mailto:${esc(p.email)}"><i class="fa-solid fa-envelope"></i> Email</a>` : ''}
          ${p.github ? `<a class="btn btn-ghost btn-sm" href="${esc(p.github)}" target="_blank" rel="noopener"><i class="fa-brands fa-github"></i> GitHub</a>` : ''}
          ${p.linkedin ? `<a class="btn btn-ghost btn-sm" href="${esc(p.linkedin)}" target="_blank" rel="noopener"><i class="fa-brands fa-linkedin"></i> LinkedIn</a>` : ''}
          ${p.instagram ? `<a class="btn btn-ghost btn-sm" href="${esc(p.instagram)}" target="_blank" rel="noopener"><i class="fa-brands fa-instagram"></i> Instagram</a>` : ''}
        </div>
      </section>
    </main>
    <footer class="pad"><span>© ${new Date().getFullYear()} ${esc(p.name)}</span><span>Built with portfoolio.me</span></footer>`;
    app.querySelectorAll('[data-gal]').forEach(el => el.onclick = (e) => {
      e.preventDefault();
      history.pushState({ view: 'work', username: p.username, idx: +el.dataset.gal }, '', `${location.origin}/?u=${encodeURIComponent(p.username)}`);
      renderWorkDetail(p, +el.dataset.gal);
    });
    if (typeof window.initMotionTheme === 'function') window.initMotionTheme();
    window.scrollTo(0, 0);
    return;
  }

  const navHtml = `
  <nav>
    <a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>${esc(p.username)}.portfoolio.me</small></span></a>
    <div style="display:flex;gap:10px;align-items:center">
      <a class="btn btn-ghost btn-sm" href="/"><i class="fa-solid fa-plus"></i> Make yours</a>
      ${p.email ? `<a class="btn btn-primary btn-sm" href="mailto:${esc(p.email)}">Contact</a>` : ''}
    </div>
  </nav>`;
  const footHtml = `<footer><div class="wrap foot"><div>© ${new Date().getFullYear()} <b style="color:#fff">${esc(p.name)}</b> via <b style="color:#fff">portfoolio.me</b></div></div></footer>`;
  const emptyMsg = '<p style="color:var(--muted);text-align:center;padding:40px 0">No works published yet.</p>';
  let headHtml = '', gridHtml = '';
  if (document.body.dataset.template === 'museum') {
    const faceArt = srcAvatar
      ? `<img class="museum-portrait" src="${esc(srcAvatar)}" alt="${esc(p.name || '')}">`
      : `<div class="museum-portrait museum-portrait-fallback">${letter}</div>`;
    headHtml = `<header class="wrap gal-museum-head">
      ${faceArt}
      <p class="museum-kicker">— EXHIBITION —</p>
      <h1>${esc(p.name)}</h1>
      <p class="museum-sub">${esc(p.title || '')}</p>
      <p class="museum-meta">${esc(p.location || '')} · ${countLabel}</p>
    </header>`;
    gridHtml = `<section class="wrap museum-hang">${works.map((w, i) => `
      <figure class="museum-piece" data-gal="${i}">
        <div class="museum-frame"><img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy"></div>
        <figcaption class="museum-plaque">
          <span class="museum-no">${String(i + 1).padStart(2, '0')}</span>
          <div class="museum-plaque-text"><b>${esc(w.title || 'Untitled')}</b>${w.category ? `<small>${esc(w.category)}</small>` : ''}</div>
        </figcaption>
      </figure>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'bloom') {
    headHtml = `<header class="wrap gal-bloom-head">
      <div class="bloom-orb"></div>
      ${srcAvatar ? `<img class="bloom-portrait" src="${esc(srcAvatar)}" alt="${esc(p.name || '')}">` : `<div class="bloom-portrait bloom-portrait-fallback">${letter}</div>`}
      <h1>${esc(p.name)}</h1>
      <p class="bloom-sub">${esc(p.title || '')}</p>
      <p class="bloom-meta">${esc(p.location || '')} · ${countLabel}</p>
    </header>`;
    gridHtml = `<section class="wrap bloom-masonry">${works.map((w, i) => `
      <figure class="bloom-tile ${i % 5 === 0 ? 'tall' : ''}" data-gal="${i}">
        <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
        <figcaption><b>${esc(w.title || 'Untitled')}</b>${w.category ? `<small>${esc(w.category)}</small>` : ''}</figcaption>
      </figure>`).join('') || emptyMsg}</section>`;
    } else if (document.body.dataset.template === 'atelier') {
    const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    headHtml = `<header class="wrap gal-atelier-head">
      <p class="atelier-kicker">— ATELIER &amp; ARCHIVE —</p>
      <h1 class="atelier-title">${esc(p.name)}</h1>
      <p class="atelier-sub">${esc(p.title || 'Haute Couture &amp; Visual Direction')}</p>
      <div class="atelier-portrait-wrap">${srcAvatar ? `<img class="atelier-portrait" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="atelier-portrait atelier-fallback">${letter}</div>`}</div>
      <p class="atelier-meta">${esc(p.location || 'Paris &amp; San Francisco')} · ${countLabel} · SALON 2026</p>
    </header>`;
    gridHtml = `<section class="wrap atelier-collection">${works.map((w, i) => `
      <figure class="atelier-card ${i % 3 === 0 ? 'atelier-wide' : ''}" data-gal="${i}">
        <div class="atelier-frame">
          <span class="atelier-numeral">${numerals[i % numerals.length]}</span>
          <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
        </div>
        <figcaption class="atelier-meta">
          <span class="atelier-cat">${esc(w.category || 'COLLECTION')}</span>
          <b>${esc(w.title || 'Untitled')}</b>
          ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
        </figcaption>
      </figure>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'cinema') {
    headHtml = `<header class="wrap gal-cinema-head">
      <div class="cinema-rec-chip"><span class="cinema-rec-dot"></span> REC 24.00 FPS · 8K WIDESCREEN</div>
      <h1 class="cinema-title">${esc(p.name)}</h1>
      <p class="cinema-sub">${esc(p.title || 'Cinematographer &amp; Director')}</p>
      ${srcAvatar ? `<img class="cinema-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : ''}
      <p class="cinema-meta">${esc(p.location || 'Los Angeles, CA')} · ${countLabel} · 2.39:1 LETTERBOX</p>
    </header>`;
    gridHtml = `<section class="wrap cinema-slate-grid">${works.map((w, i) => `
      <article class="cinema-card" data-gal="${i}">
        <div class="cinema-frame">
          <div class="letterbox-bar bar-top"></div>
          <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
          <div class="letterbox-bar bar-bottom"></div>
          <div class="cinema-hud-overlay">
            <span class="hud-tag hud-tl">SCENE ${String(i + 1).padStart(2, '0')}</span>
            <span class="hud-tag hud-tr">${esc(w.category || 'NARRATIVE')}</span>
            <span class="hud-tag hud-bl">50MM ANAMORPHIC</span>
            <span class="hud-tag hud-br">PRORES 4444</span>
          </div>
        </div>
        <div class="cinema-card-info">
          <b>${esc(w.title || 'Untitled Still')}</b>
          ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
        </div>
      </article>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'arch') {
    headHtml = `<header class="wrap gal-arch-head">
      <div class="arch-ch ch-tl">+</div>
      <div class="arch-ch ch-tr">+</div>
      <div class="arch-ch ch-bl">+</div>
      <div class="arch-ch ch-br">+</div>
      <p class="arch-kicker">PROJECT REGISTRY &amp; SPATIAL INDEX</p>
      <h1 class="arch-title">${esc(p.name)}</h1>
      <p class="arch-sub">${esc(p.title || 'Architectural Design &amp; Spatial Research')}</p>
      <div class="arch-specs">
        <span>LOC: ${esc(p.location || 'Tokyo &amp; New York')}</span>
        <span>STATUS: APPROVED</span>
        <span>PLATES: ${works.length}</span>
      </div>
    </header>`;
    gridHtml = `<section class="wrap arch-draft-grid">${works.map((w, i) => `
      <article class="arch-plate" data-gal="${i}">
        <div class="arch-plate-head">
          <span class="plate-no">SHEET A-${String(i + 1).padStart(2, '0')}</span>
          <span class="plate-cat">${esc(w.category || 'ARCHITECTURE')}</span>
        </div>
        <div class="arch-img-wrap">
          <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
          <span class="arch-dim-badge">DIM: 1920 × 1080 MM</span>
        </div>
        <div class="arch-caption">
          <b>${esc(w.title || 'Untitled Project')}</b>
          ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
        </div>
      </article>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'zine') {
    headHtml = `<header class="wrap gal-zine-head">
      <div class="zine-stickers">
        <span class="zine-pill">100% RISOGRAPH</span>
        <span class="zine-stamp-chip">✦ ARTIST EDITION</span>
      </div>
      <h1 class="zine-title">${esc(p.name)}</h1>
      <p class="zine-sub">${esc(p.title || 'Illustrator &amp; Risograph Printmaker')}</p>
      ${srcAvatar ? `<div class="zine-polaroid"><img src="${esc(srcAvatar)}" alt="${esc(p.name)}"></div>` : ''}
      <p class="zine-meta">${esc(p.location || 'London &amp; Berlin')} · ${countLabel} · INK DUO-TONE</p>
    </header>`;
    gridHtml = `<section class="wrap zine-board">${works.map((w, i) => `
      <figure class="zine-tile" data-gal="${i}">
        <div class="zine-tape-strip"></div>
        <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
        <figcaption class="zine-cap">
          <span class="zine-stamp">[ ${esc(w.category || 'ORIGINAL PRINT')} ]</span>
          <b>${esc(w.title || 'Untitled Print')}</b>
          ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
        </figcaption>
      </figure>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'zen') {
    const kanjiNumerals = ['壱', '弐', '参', '四', '五', '六', '七', '八', '九', '十'];
    headHtml = `<header class="wrap gal-zen-head">
      <div class="zen-enso-wrap">
        <div class="zen-enso-ring"></div>
        ${srcAvatar ? `<img class="zen-portrait" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="zen-portrait zen-fallback">${letter}</div>`}
      </div>
      <h1 class="zen-title">${esc(p.name)}</h1>
      <p class="zen-sub">${esc(p.title || 'Ceramic Artist &amp; Sculptural Studio')}</p>
      <p class="zen-meta">${esc(p.location || 'Kyoto, Japan')} · ${countLabel} · WOODFIRED ANAGAMA</p>
    </header>`;
    gridHtml = `<section class="wrap zen-stones">${works.map((w, i) => `
      <article class="zen-card ${i % 2 === 1 ? 'zen-stagger' : ''}" data-gal="${i}">
        <div class="zen-stone-frame">
          <span class="zen-num">${kanjiNumerals[i % kanjiNumerals.length]}</span>
          <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
        </div>
        <div class="zen-stone-meta">
          <b>${esc(w.title || 'Untitled Form')}</b>
          <span class="zen-glaze">${esc(w.category || 'CERAMICS')}</span>
          ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
        </div>
      </article>`).join('') || emptyMsg}</section>`;
  } else if (document.body.dataset.template === 'desire') {
    const kicker = (p.title || 'Visual Portfolio').toUpperCase();
    const location = p.location || '';
    const bio = (p.bio || p.summary || p.about || p.tagline || '').trim();
    headHtml = `<header class="wrap gal-desire-head">
      <div class="desire-kicker-pill"><span class="desire-sparkle">✦</span> ${esc(kicker)}</div>
      <h1 class="desire-title">${esc(p.name)}</h1>
      <div class="desire-hero-loupe">
        <div class="desire-loupe-glass">
          <svg class="desire-loupe-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        </div>
        <div class="desire-loupe-info">
          <b>${esc(p.title || 'Creative Specialist')}</b>
          <span>${works.length} Featured Work${works.length === 1 ? '' : 's'}${location ? ` · ${esc(location)}` : ''}</span>
        </div>
      </div>
      ${bio ? `<p class="desire-bio">${esc(bio)}</p>` : ''}
      <div class="desire-hero-actions">
        <a class="desire-btn-primary" href="#works">Explore Works ↘</a>
        ${p.email ? `<a class="desire-btn-ghost" href="mailto:${esc(p.email)}">Get in Touch</a>` : ''}
      </div>
    </header>`;
    gridHtml = `<section class="wrap desire-works-sec" id="works">
      <div class="desire-sec-head">
        <div>
          <span class="desire-sec-kicker">— FEATURED WORKS —</span>
          <h2 class="desire-sec-title">Featured Explorations</h2>
        </div>
        <span class="desire-counter-badge">${works.length} Works Curated</span>
      </div>
      <div class="desire-grid">
        ${works.map((w, i) => {
          const layoutClass = i === 0 ? 'desire-card-hero' : (i % 5 === 1 ? 'desire-card-tall' : (i % 5 === 2 ? 'desire-card-med' : (i % 5 === 3 ? 'desire-card-wide' : 'desire-card-split')));
          return `
          <figure class="desire-card ${layoutClass}" data-gal="${i}">
            <div class="desire-card-frame">
              <span class="desire-cat-pill">${esc(w.category || 'VISUAL DESIGN')}</span>
              <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
              <div class="desire-card-overlay">
                <span class="desire-loupe-preview">🔍 Inspect</span>
              </div>
            </div>
            <figcaption class="desire-card-meta">
              <div class="desire-meta-text">
                <span class="desire-card-year">${w.year || '2026'}</span>
                <b>${esc(w.title || 'Untitled Work')}</b>
                ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
              </div>
              <span class="desire-arrow-pill">↗</span>
            </figcaption>
          </figure>`;
        }).join('') || emptyMsg}
      </div>
    </section>`;
  } else if (document.body.dataset.template === 'lumina') {
    const kicker = (p.title || 'Digital Craft & 3D Art').toUpperCase();
    headHtml = `<header class="wrap gal-lumina-head">
      <div class="lumina-prism-orb" aria-hidden="true"></div>
      <div class="lumina-pill"><span class="lumina-spark">✧</span> ${esc(kicker)}</div>
      <h1 class="lumina-title">${esc(p.name)}</h1>
      <div class="lumina-stat-glass">
        <div class="lumina-stat-icon">⬡</div>
        <div class="lumina-stat-info">
          <b>${esc(p.title || 'Digital Sculptor & 3D Artist')}</b>
          <span>${works.length} Works on Display${location ? ` · ${esc(location)}` : ''}</span>
        </div>
      </div>
      ${bio ? `<p class="lumina-bio">${esc(bio)}</p>` : ''}
      <div class="lumina-hero-actions">
        <a class="lumina-btn-primary" href="#gallery">Explore Works ↘</a>
        ${p.email ? `<a class="lumina-btn-glass" href="mailto:${esc(p.email)}">Get in Touch</a>` : ''}
      </div>
    </header>`;
    gridHtml = `<section class="wrap lumina-works-sec" id="gallery">
      <div class="lumina-sec-head">
        <div>
          <span class="lumina-sec-kicker">— CHROMATIC REEL —</span>
          <h2 class="lumina-sec-title">Featured Explorations</h2>
        </div>
        <span class="lumina-counter-badge">${works.length} Works</span>
      </div>
      <div class="lumina-grid">
        ${works.map((w, i) => {
          const layoutClass = i % 4 === 0 ? 'lumina-card-wide' : (i % 4 === 3 ? 'lumina-card-tall' : '');
          return `
          <figure class="lumina-card ${layoutClass}" data-gal="${i}">
            <div class="lumina-card-frame">
              <span class="lumina-cat-tag">${esc(w.category || 'DIGITAL ART')}</span>
              <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
              <div class="lumina-shimmer-overlay"></div>
            </div>
            <figcaption class="lumina-card-meta">
              <div class="lumina-meta-text">
                <span class="lumina-card-year">${w.year || '2026'}</span>
                <b>${esc(w.title || 'Untitled Work')}</b>
                ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
              </div>
              <span class="lumina-arrow">↗</span>
            </figcaption>
          </figure>`;
        }).join('') || emptyMsg}
      </div>
    </section>`;
  } else if (document.body.dataset.template === 'vogue') {
    const kicker = (p.title || 'Haute Editorial & Direction').toUpperCase();
    headHtml = `<header class="wrap gal-vogue-head">
      <div class="vogue-issue-badge">— SPECIAL ISSUE · ${esc(kicker)} —</div>
      <h1 class="vogue-title">${esc(p.name)}</h1>
      <p class="vogue-sub">${works.length} Editorials Documented${location ? ` · ${esc(location)}` : ''}</p>
      ${bio ? `<p class="vogue-lead">${esc(bio)}</p>` : ''}
    </header>`;
    gridHtml = `<section class="wrap vogue-spread" id="editorial">
      ${works.map((w, i) => {
        const layoutClass = i % 3 === 0 ? 'vogue-spread-cover' : (i % 3 === 1 ? 'vogue-spread-left' : 'vogue-spread-right');
        return `
        <figure class="vogue-plate ${layoutClass}" data-gal="${i}">
          <div class="vogue-frame">
            <span class="vogue-plate-no">PLATE ${String(i + 1).padStart(2, '0')}</span>
            <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
          </div>
          <figcaption class="vogue-meta">
            <span class="vogue-cat">${esc(w.category || 'FASHION & EDITORIAL')}</span>
            <b>${esc(w.title || 'Untitled Spread')}</b>
            ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
          </figcaption>
        </figure>`;
      }).join('') || emptyMsg}
    </section>`;
  } else if (document.body.dataset.template === 'filmstrip') {
    const kicker = (p.title || 'Cinematography & 35mm Stills').toUpperCase();
    headHtml = `<header class="wrap gal-filmstrip-head">
      <div class="filmstrip-slate-badge">✦ ${esc(kicker)} · 24 FPS ✦</div>
      <h1 class="filmstrip-title">${esc(p.name)}</h1>
      <div class="filmstrip-stats">
        <span class="filmstrip-rec-dot"></span>
        <b>${esc(p.title || 'Director of Photography')}</b>
        <span>${works.length} Frames Curated${location ? ` · ${esc(location)}` : ''}</span>
      </div>
      ${bio ? `<p class="filmstrip-bio">${esc(bio)}</p>` : ''}
    </header>`;
    gridHtml = `<section class="wrap filmstrip-reel-sec" id="reel">
      <div class="filmstrip-sec-head">
        <span class="filmstrip-sec-kicker">— ARCHIVAL ROLL EXPOSURES —</span>
        <span class="filmstrip-stock">EMULSION: EASTMAN DOUBLE-X 5222</span>
      </div>
      <div class="filmstrip-reel">
        ${works.map((w, i) => {
          const frameNum = String(i + 1).padStart(2, '0');
          const isWide = i % 3 === 0;
          return `
          <figure class="filmstrip-frame ${isWide ? 'filmstrip-wide' : ''}" data-gal="${i}">
            <div class="filmstrip-sprocket-row" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span><span></span>
            </div>
            <div class="filmstrip-view">
              <div class="filmstrip-edge-code">
                <span>KODAK SAFETY FILM</span>
                <span>▶ ${frameNum}A</span>
              </div>
              <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
            </div>
            <figcaption class="filmstrip-meta">
              <span class="filmstrip-cat">${esc(w.category || 'ANALOG 35MM')}</span>
              <b>${esc(w.title || 'Untitled Frame')}</b>
              ${w.desc ? `<p>${esc(w.desc)}</p>` : ''}
            </figcaption>
          </figure>`;
        }).join('') || emptyMsg}
      </div>
    </section>`;
  } else if (document.body.dataset.template === 'catalog') {
    headHtml = `<header class="wrap gal-catalog-head">
      <p class="cat-kicker">— CATALOGUE —</p>
      <h1>${esc(p.name)}</h1>
      <p class="cat-sub">${esc(p.title || '')}</p>
      <p class="cat-meta">${esc(p.location || '')} · ${countLabel}</p>
      ${srcAvatar ? `<img class="cat-portrait" src="${esc(srcAvatar)}" alt="${esc(p.name || '')}">` : ''}
    </header>`;
    gridHtml = `<section class="wrap cat-index">${works.map((w, i) => `
      <article class="cat-row" data-gal="${i}">
        <span class="cat-no">${String(i + 1).padStart(2, '0')}</span>
        <div class="cat-thumb"><img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy"></div>
        <div class="cat-text"><b>${esc(w.title || 'Untitled')}</b>${w.category ? `<small>${esc(w.category)}</small>` : ''}${w.desc ? `<p>${esc(w.desc)}</p>` : ''}</div>
        <span class="cat-arrow">→</span>
      </article>`).join('') || emptyMsg}</section>`;
  } else {
    const face = srcAvatar
      ? `<img src="${esc(srcAvatar)}" alt="${esc(p.name || '')}" style="width:120px;height:120px;border-radius:50%;object-fit:cover;margin:0 auto 14px;display:block;border:3px solid rgba(255,255,255,.2)">`
      : `<div style="width:120px;height:120px;border-radius:50%;margin:0 auto 14px;display:grid;place-items:center;font-size:48px;background:linear-gradient(135deg,#f472b6,#8b5cf6,#22d3ee)">${letter}</div>`;
    headHtml = `<header class="wrap" style="padding:140px 0 10px;text-align:center">
      ${face}
      <h1 style="font-size:clamp(36px,5vw,56px)">${esc(p.name)}</h1>
      <p style="color:var(--muted);font-size:17px">${esc(p.title || '')}</p>
      <p style="color:var(--muted);font-size:14px;margin-top:6px">${esc(p.location || '')} · ${countLabel}</p>
    </header>`;
    gridHtml = `<section class="wrap" style="padding-top:10px">
      <div class="works-grid" id="galGrid" style="margin-top:18px">${works.map((w, i) => `
        <div class="work-card" data-gal="${i}" style="cursor:pointer">
          <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" loading="lazy">
          <div class="work-meta" style="padding:12px 14px"><b>${esc(w.title || 'Untitled')}</b>${w.category ? `<small style="color:var(--muted)">${esc(w.category)}</small>` : ''}</div>
        </div>`).join('') || emptyMsg}</div>
    </section>`;
  }
  if (vtpl === 'biennale') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.biennale) return window.PortfoolioTemplates.biennale(p);
  }
  if (vtpl === 'pavilion') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.pavilion) return window.PortfoolioTemplates.pavilion(p);
  }
  if (vtpl === 'documenta') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.documenta) return window.PortfoolioTemplates.documenta(p);
  }
  if (vtpl === 'triennale') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.triennale) return window.PortfoolioTemplates.triennale(p);
  }
  if (vtpl === 'sketchbook') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.sketchbook) return window.PortfoolioTemplates.sketchbook(p);
  }
  if (vtpl === 'salon') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.salon) return window.PortfoolioTemplates.salon(p);
  }
  if (vtpl === 'illustra') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.illustra) return window.PortfoolioTemplates.illustra(p);
  }
  if (vtpl === 'techno') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.techno) return window.PortfoolioTemplates.techno(p);
  }
  if (vtpl === 'analog') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.analog) return window.PortfoolioTemplates.analog(p);
  }
  if (vtpl === 'mythos') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.mythos) return window.PortfoolioTemplates.mythos(p);
  }
  if (vtpl === 'lo') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.lo) return window.PortfoolioTemplates.lo(p);
  }
  if (vtpl === 'mara') {
    if (window.PortfoolioTemplates && window.PortfoolioTemplates.mara) return window.PortfoolioTemplates.mara(p);
  }
  if (vtpl === 'atelier') {
    app.innerHTML = `
    <div class="atelier-page">
      <nav class="atelier-nav wrap">
        <a class="atelier-logo" href="/"><span class="atelier-mark">◆</span> ${esc(p.name)}</a>
        <div class="atelier-nav-links">
          <a href="#collection">Collection</a>
          ${p.email ? `<a class="btn-atelier-inquire" href="mailto:${esc(p.email)}">Inquire</a>` : ''}
        </div>
      </nav>
      ${headHtml}
      ${gridHtml}
      <footer class="atelier-foot wrap">
        <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
        <span>Atelier Portfolio · Built with Portfoolio</span>
      </footer>
    </div>`;
  } else if (vtpl === 'cinema') {
    app.innerHTML = `
    <div class="cinema-page">
      <nav class="cinema-nav wrap">
        <div class="cinema-rec-chip"><span class="cinema-rec-dot"></span> REC 24.00 FPS</div>
        <a class="cinema-logo" href="/">${esc(p.name)}</a>
        <div class="cinema-tc">TC 01:24:08:12</div>
      </nav>
      ${headHtml}
      ${gridHtml}
      <footer class="cinema-foot wrap">
        <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
        <span>Cinema Portfolio · Built with Portfoolio</span>
      </footer>
    </div>`;
  } else if (vtpl === 'arch') {
    app.innerHTML = `
    <div class="arch-page">
      <nav class="arch-nav wrap">
        <span class="arch-ref">DWG.REF // 2026</span>
        <a class="arch-logo" href="/">${esc(p.name)}</a>
        <span class="arch-scale">SCALE 1:50</span>
      </nav>
      ${headHtml}
      ${gridHtml}
      <footer class="arch-foot wrap">
        <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
        <span>Arch Blueprint · Built with Portfoolio</span>
      </footer>
    </div>`;
  } else if (vtpl === 'zine') {
    app.innerHTML = `
    <div class="zine-page">
      <nav class="zine-nav wrap">
        <span class="zine-badge">★ INDIE ZINE</span>
        <a class="zine-logo" href="/">${esc(p.name)}</a>
        <span class="zine-issue">ISSUE 04</span>
      </nav>
      ${headHtml}
      ${gridHtml}
      <footer class="zine-foot wrap">
        <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
        <span>Risograph Zine · Built with Portfoolio</span>
      </footer>
    </div>`;
  } else if (vtpl === 'zen') {
    app.innerHTML = `
    <div class="zen-page">
      <nav class="zen-nav wrap">
        <span class="zen-kanji">無為自然</span>
        <a class="zen-logo" href="/">${esc(p.name)}</a>
        <span class="zen-season">EARTH &amp; STONE</span>
      </nav>
      ${headHtml}
      ${gridHtml}
      <footer class="zen-foot wrap">
        <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
        <span>Zen Wabi-Sabi · Built with Portfoolio</span>
      </footer>
    </div>`;
  } else if (vtpl === 'desire') {
    app.innerHTML = `
    <div class="desire-page">
      <div class="desire-mesh-bg"></div>
      <nav class="desire-nav wrap">
        <div class="desire-brand">
          ${srcAvatar ? `<img class="desire-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="desire-avatar desire-fallback">${letter}</div>`}
          <div class="desire-brand-meta">
            <span class="desire-name">${esc(p.name)}</span>
            <span class="desire-badge-online"><span class="desire-dot"></span> Available for projects</span>
          </div>
        </div>
        <div class="desire-nav-pills">
          <a href="#works">Selected Works</a>
          <a href="#about">About</a>
        </div>
        <div class="desire-nav-actions">
          ${p.email ? `<a class="desire-btn-contact" href="mailto:${esc(p.email)}">Let's Talk ↗</a>` : ''}
        </div>
      </nav>
      ${headHtml}
      ${gridHtml}
      <section class="wrap desire-about-sec" id="about">
        <div class="desire-quote-card">
          <div class="desire-quote-kicker">DESIGN PHILOSOPHY</div>
          <blockquote class="desire-quote">"Design is not simply how things look—it's how effortlessly they connect, communicate, and solve real human needs."</blockquote>
          <div class="desire-quote-author">
            ${srcAvatar ? `<img class="desire-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="desire-avatar desire-fallback">${letter}</div>`}
            <div>
              <b>${esc(p.name)}</b>
              <span>${esc(p.title || 'Product &amp; Visual Designer')} · ${esc(p.location || 'San Francisco, CA')}</span>
            </div>
          </div>
        </div>
      </section>
      <footer class="desire-foot wrap">
        <div class="desire-foot-banner">
          <div>
            <span class="desire-foot-kicker">HAVE A VISION IN MIND?</span>
            <h2>Let's build something unforgettable.</h2>
          </div>
          ${p.email ? `<a class="desire-btn-primary" href="mailto:${esc(p.email)}">Get in Touch ↗</a>` : ''}
        </div>
        <div class="desire-foot-bottom">
          <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
          <span>Desire Studio Theme · Built with Portfoolio</span>
        </div>
      </footer>
    </div>`;
  } else if (vtpl === 'lumina') {
    app.innerHTML = `
    <div class="lumina-page">
      <div class="lumina-caustic-bg"></div>
      <nav class="lumina-nav wrap">
        <div class="lumina-brand">
          ${srcAvatar ? `<img class="lumina-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="lumina-avatar lumina-fallback">${letter}</div>`}
          <div class="lumina-brand-meta">
            <span class="lumina-name">${esc(p.name)}</span>
            <span class="lumina-badge-refract"><span class="lumina-dot"></span> Prismatic Studio</span>
          </div>
        </div>
        <div class="lumina-nav-pills">
          <a href="#gallery">Gallery</a>
          <a href="#about">About</a>
        </div>
        <div class="lumina-nav-actions">
          ${p.email ? `<a class="lumina-btn-contact" href="mailto:${esc(p.email)}">Inquire ↗</a>` : ''}
        </div>
      </nav>
      ${headHtml}
      ${gridHtml}
      <section class="wrap lumina-about-sec" id="about">
        <div class="lumina-glass-card">
          <div class="lumina-glass-kicker">CREATIVE PERSPECTIVE</div>
          <blockquote class="lumina-quote">"Light doesn't just illuminate form—it refracts possibilities and breathes soul into virtual dimensions."</blockquote>
          <div class="lumina-quote-author">
            ${srcAvatar ? `<img class="lumina-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="lumina-avatar lumina-fallback">${letter}</div>`}
            <div>
              <b>${esc(p.name)}</b>
              <span>${esc(p.title || 'Visual Creator')}${location ? ` · ${esc(location)}` : ''}</span>
            </div>
          </div>
        </div>
      </section>
      <footer class="lumina-foot wrap">
        <div class="lumina-foot-banner">
          <div>
            <span class="lumina-foot-kicker">COLLABORATE</span>
            <h2>Let's create something transcendent.</h2>
          </div>
          ${p.email ? `<a class="lumina-btn-primary" href="mailto:${esc(p.email)}">Connect ↗</a>` : ''}
        </div>
        <div class="lumina-foot-bottom">
          <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
          <span>Lumina Prism Theme · Built with Portfoolio</span>
        </div>
      </footer>
    </div>`;
  } else if (vtpl === 'vogue') {
    app.innerHTML = `
    <div class="vogue-page">
      <header class="vogue-masthead wrap">
        <div class="vogue-masthead-bar">
          <span>VOL. XXIV · EDITION 2026</span>
          <span class="vogue-masthead-title">VOGUE</span>
          <span>PARIS · MILAN · NEW YORK</span>
        </div>
        <nav class="vogue-nav">
          <div class="vogue-brand">
            ${srcAvatar ? `<img class="vogue-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="vogue-avatar vogue-fallback">${letter}</div>`}
            <div class="vogue-brand-meta">
              <span class="vogue-name">${esc(p.name)}</span>
              <span class="vogue-role">${esc(p.title || 'Creative & Fashion Director')}</span>
            </div>
          </div>
          <div class="vogue-nav-links">
            <a href="#editorial">Editorial Spread</a>
            <a href="#letter">Editor's Note</a>
            ${p.email ? `<a class="vogue-btn-inquire" href="mailto:${esc(p.email)}">Inquire ↗</a>` : ''}
          </div>
        </nav>
      </header>
      ${headHtml}
      ${gridHtml}
      <section class="wrap vogue-about-sec" id="letter">
        <div class="vogue-letter-card">
          <div class="vogue-letter-header">
            <span class="vogue-letter-badge">EDITOR'S NOTE</span>
            <span class="vogue-letter-date">${new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase()}</span>
          </div>
          <blockquote class="vogue-quote">"Fashion is not simply garments—it is an evocative visual language that captures the spirit, attitude, and quiet elegance of our time."</blockquote>
          <div class="vogue-signature">
            ${srcAvatar ? `<img class="vogue-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="vogue-avatar vogue-fallback">${letter}</div>`}
            <div>
              <b>${esc(p.name)}</b>
              <span>${esc(p.title || 'Creative Director')}${location ? ` · ${esc(location)}` : ''}</span>
            </div>
          </div>
        </div>
      </section>
      <footer class="vogue-foot wrap">
        <div class="vogue-foot-top">
          <span class="vogue-foot-logo">VOGUE ARCHIVE</span>
          ${p.email ? `<a class="vogue-foot-cta" href="mailto:${esc(p.email)}">Request Press Kit ↗</a>` : ''}
        </div>
        <div class="vogue-foot-bottom">
          <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
          <span>Vogue Editorial Portfolio · Built with Portfoolio</span>
        </div>
      </footer>
    </div>`;
  } else if (vtpl === 'filmstrip') {
    app.innerHTML = `
    <div class="filmstrip-page">
      <div class="filmstrip-sprocket-strip top-strip" aria-hidden="true"></div>
      <nav class="filmstrip-nav wrap">
        <div class="filmstrip-brand">
          ${srcAvatar ? `<img class="filmstrip-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="filmstrip-avatar filmstrip-fallback">${letter}</div>`}
          <div class="filmstrip-brand-meta">
            <span class="filmstrip-name">${esc(p.name)}</span>
            <span class="filmstrip-format">● 35MM CINEMA REEL</span>
          </div>
        </div>
        <div class="filmstrip-nav-links">
          <a href="#reel">Reel</a>
          <a href="#notes">Director's Log</a>
          ${p.email ? `<a class="filmstrip-btn-inquire" href="mailto:${esc(p.email)}">Book Shoot ↗</a>` : ''}
        </div>
      </nav>
      ${headHtml}
      ${gridHtml}
      <section class="wrap filmstrip-about-sec" id="notes">
        <div class="filmstrip-log-card">
          <div class="filmstrip-log-header">
            <span class="filmstrip-log-title">PRODUCTION LOG</span>
            <span class="filmstrip-log-cam">ARRI ALEXA 35 · ANAMORPHIC</span>
          </div>
          <blockquote class="filmstrip-quote">"Cinema begins when light meets grain—capturing raw presence, unspoken tension, and stories that outlive the reel."</blockquote>
          <div class="filmstrip-log-author">
            ${srcAvatar ? `<img class="filmstrip-avatar" src="${esc(srcAvatar)}" alt="${esc(p.name)}">` : `<div class="filmstrip-avatar filmstrip-fallback">${letter}</div>`}
            <div>
              <b>${esc(p.name)}</b>
              <span>${esc(p.title || 'Visual Storyteller')}${location ? ` · ${esc(location)}` : ''}</span>
            </div>
          </div>
        </div>
      </section>
      <footer class="filmstrip-foot wrap">
        <div class="filmstrip-foot-content">
          <span>© ${new Date().getFullYear()} ${esc(p.name)}</span>
          <span>Filmstrip Reel Portfolio · Built with Portfoolio</span>
        </div>
      </footer>
      <div class="filmstrip-sprocket-strip bottom-strip" aria-hidden="true"></div>
    </div>`;
  } else {
    app.innerHTML = navHtml + headHtml + gridHtml + footHtml;
  }
  app.querySelectorAll('[data-gal]').forEach(c => c.onclick = (e) => {
    e.preventDefault();
    history.pushState({ view: 'work', username: p.username, idx: +c.dataset.gal }, '', `${location.origin}/?u=${encodeURIComponent(p.username)}`);
    renderWorkDetail(p, +c.dataset.gal);
  });
  window.scrollTo(0, 0);
}
function renderWorkDetail(p, idx) {
  const works = galleryWorks(p);
  const w = works[idx] || works[0];
  if (!w) { renderGallery(p); return; }
  document.title = `${w.title || 'Work'} — ${p.name} | portfoolio.me`;
  const app = document.getElementById('app');
  const back = portfolioPathURL(p.username);
  app.innerHTML = `
  <nav><a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>${esc(p.username)}.portfoolio.me</small></span></a>
  <a class="btn btn-primary btn-sm" id="galTopBack" href="${back}">← Back to ${esc(p.name)}'s portfolio</a></nav>
  <section class="wrap" style="padding:140px 0 20px;max-width:900px">
    ${w.category ? `<span class="badge">✦ ${esc(w.category)}</span>` : ''}
    <h1 style="font-size:clamp(32px,5vw,52px);margin:10px 0">${esc(w.title || 'Untitled')}</h1>
    ${w.desc ? `<p style="color:var(--muted);font-size:16px">${esc(w.desc)}</p>` : ''}
    <img src="${esc(w.imageUrl)}" alt="${esc(w.title || '')}" style="width:100%;border-radius:18px;margin-top:18px;border:1px solid var(--stroke);box-shadow:0 24px 60px rgba(0,0,0,.35);transition:box-shadow .35s var(--ease)">
    <div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" id="galBackBtn">← Back to gallery</button>
      ${idx > 0 ? `<button class="btn btn-ghost btn-sm" id="galPrev">← Prev</button>` : ''}
      ${idx < works.length - 1 ? `<button class="btn btn-ghost btn-sm" id="galNext">Next →</button>` : ''}
    </div>
  </section>`;
  const topBack = document.getElementById('galTopBack');
  if (topBack) topBack.onclick = (e) => { e.preventDefault(); if (window.history.length > 1) window.history.back(); else renderGallery(p); };
  const bBtn = document.getElementById('galBackBtn');
  if (bBtn) bBtn.onclick = (e) => { e.preventDefault(); if (window.history.length > 1) window.history.back(); else renderGallery(p); };
  const pv = document.getElementById('galPrev'), nx = document.getElementById('galNext');
  if (pv) pv.onclick = () => renderWorkDetail(p, idx - 1);
  if (nx) nx.onclick = () => renderWorkDetail(p, idx + 1);
  window.scrollTo(0, 0);
}
function renderPortfolio(p) {
  p = normLocalProfile(p) || p;
  syncCompanionPet(p);
  const qTpl = new URLSearchParams(location.search).get('template') || new URLSearchParams(location.search).get('t');
  let tpl = String(qTpl || p.template || 'amber').toLowerCase();
  if (tpl === 'midnight') tpl = 'amber';
  const visualOnly = ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo', 'mara'];
  if (visualOnly.includes(tpl)) {
    renderGallery(p);
    return;
  }
  if (window.PortfoolioTemplates && window.PortfoolioTemplates[tpl]) {
    window.PortfoolioTemplates[tpl](p); return;
  }
  document.body.dataset.template = 'midnight';
  document.title = `${p.name} — ${p.title} | portfoolio.me`;
  const app = document.getElementById('app');
  const EV = window.PortfoolioEvidence || null;
  const ev = EV ? EV.buildEvidence(p) : null;
  const showEvidenceCards = ev && p.skillsDisplay !== 'simple' && ev.totals.skillsWithEvidence > 0;
  const skillUrl = (s) => `?u=${encodeURIComponent(p.username)}&skill=${encodeURIComponent(s.toLowerCase())}`;
  const skillsBadges = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${(p.skills || []).map(s => `<span class="badge">✦ ${esc(s)}</span>`).join('') || '<p style="color:var(--muted)">No skills listed yet — add some from the dashboard.</p>'}</div>`;
  const skills = showEvidenceCards
    ? `<div class="proj-grid" style="grid-template-columns:repeat(3,1fr);margin-top:14px">${ev.skills.filter(s => s.projects.length).map(s => `
        <a class="card" style="display:block;padding:18px" href="${skillUrl(s.name)}">
          <h3 style="font-size:17px">${esc(s.name)}</h3>
          <p style="color:var(--muted);font-size:13px;margin:4px 0 0">${s.projects.length} project${s.projects.length > 1 ? 's' : ''}${s.repoCount ? ` · ${s.repoCount} repositor${s.repoCount > 1 ? 'ies' : 'y'}` : ''}</p>
          <span style="color:#22d3ee;font-size:13px;font-weight:800">View evidence →</span>
        </a>`).join('')}</div>${skillsBadges}`
    : skillsBadges;
  const projects = (p.projects || []).map((pr, i) => {
    const techs = EV ? EV.projectTechs(pr) : (pr.technologies || pr.tags || []);
    const ghBadge = pr.repo ? `<span class="badge" style="font-size:11px" title="Repository retrieved from GitHub — not a skill endorsement">✓ GitHub Verified</span>` : '';
    const liveBadge = pr.demoUrl ? `<a class="badge" style="font-size:11px" href="${esc(pr.demoUrl)}" target="_blank" rel="noopener">↗ Live Demo</a>` : '';
    return `
    <article class="proj">
      <div class="proj-top p${(i % 6) + 1}"><div class="proj-art">${projIcon(pr)}</div><div class="stars">${esc(pr.stars || 'Live')}</div></div>
      <div class="proj-body"><h3>${esc(pr.title)}</h3><p>${esc(pr.desc)}</p>
      ${techs.length ? `<div class="tags">${techs.map(t => `<a href="${skillUrl(t)}" style="text-decoration:none"><span>${esc(t)}</span></a>`).join('')}</div>` : ''}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:2px">${ghBadge}${liveBadge}
      ${pr.repo ? `<small style="color:var(--muted);font-size:11.5px">${esc(pr.repo.fullName || '')}${pr.repo.updatedAt ? ` • updated ${esc(String(pr.repo.updatedAt).slice(0, 7))}` : ''}</small>` : ''}</div>
      <div class="proj-actions"><a class="primary" href="${esc(pr.url)}" target="_blank" rel="noopener">View code <i class="fa-solid fa-arrow-up-right-from-square"></i></a>${pr.demoUrl ? `<a href="${esc(pr.demoUrl)}" target="_blank" rel="noopener">Demo</a>` : ''}</div>
      </div>
    </article>`; }).join('');
  app.innerHTML = `
  <nav>
    <a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>${esc(p.username)}.portfoolio.me</small></span></a>
    <div style="display:flex;gap:10px;align-items:center">
      <a class="btn btn-ghost btn-sm" href="/"><i class="fa-solid fa-plus"></i> Make yours</a>
      <a class="btn btn-primary btn-sm" href="mailto:${esc(p.email)}"><i class="fa-solid fa-bolt"></i> Hire ${esc(p.name.split(' ')[0])}</a>
    </div>
  </nav>
  <header class="hero wrap">
    <div class="hero-grid">
      <div>
        ${p.available ? '<div class="pill"><span class="dot"></span> Open to work</div>' : ''}
        <h1>Hi, I'm <span class="grad">${esc(p.name)}</span><br>${esc(p.title)}</h1>
        <p class="sub">${esc(p.tagline || '')}</p>
        <div class="hero-cta">
          ${p.email ? `<a class="btn btn-primary" href="mailto:${esc(p.email)}"><i class="fa-solid fa-paper-plane"></i> Email me</a>` : ''}
          ${window.PortfoolioResume ? `<a class="btn btn-ghost" href="${window.PortfoolioResume.resumeURL(p.username)}"><i class="fa-solid fa-file-lines"></i> Resume</a>` : ''}
          ${p.github ? `<a class="btn btn-ghost" href="${esc(p.github)}" target="_blank"><i class="fa-brands fa-github"></i> GitHub</a>` : ''}
          ${p.linkedin ? `<a class="btn btn-ghost" href="${esc(p.linkedin)}" target="_blank"><i class="fa-brands fa-linkedin"></i> LinkedIn</a>` : ''}
          ${showInsta(p) ? `<a class="btn btn-ghost" href="${esc(p.instagram)}" target="_blank"><i class="fa-brands fa-instagram"></i> Instagram</a>` : ''}
        </div>
        <div class="hero-meta">
          ${p.location ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(p.location)}</span>` : ''}
          ${p.email ? `<span><i class="fa-solid fa-envelope"></i> ${esc(p.email)}</span>` : ''}
          ${p.phone ? `<span><i class="fa-solid fa-phone"></i> ${esc(p.phone)}</span>` : ''}
          ${showInsta(p) ? `<span><i class="fa-brands fa-instagram"></i> ${esc(p.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, ''))}</span>` : ''}
        </div>
      </div>
      <div class="visual"><div class="avatar-card"><div class="avatar-inner">
        ${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="${esc(p.name)}" style="width:132px;height:132px;border-radius:50%;object-fit:cover;border:4px solid #1b2547">` : `<div style="width:120px;height:120px;border-radius:50%;margin:0 auto;display:grid;place-items:center;font-size:52px;background:linear-gradient(135deg,#6c6cf5,#22d3ee)">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</div>`}
        <h3>${esc(p.name)}</h3><p class="mono">@${esc(p.username)} • portfoolio.me</p>
        <div class="badges">${skillsBadges}</div>
      </div></div></div>
    </div>
  </header>
  <section class="wrap" style="padding-top:10px">
    <span class="eyebrow">● Skills</span>
    <h2 class="title">Don't list it. <span class="grad">Prove it.</span></h2>
    ${skills}
  </section>
  <section class="wrap" style="padding-top:10px">
    <span class="eyebrow">● Projects</span>
    <h2 class="title">Work that <span class="grad">speaks</span></h2>
    <div class="proj-grid" style="margin-top:22px">${projects || '<p style="color:var(--muted)">No projects yet.</p>'}</div>
  </section>
  ${window.PortfoolioResume ? window.PortfoolioResume.sectionHTML(p) : ''}
  <section class="wrap">
    <div class="card" style="display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap">
      <div><h3>Like this portfolio?</h3><p>Claim yours free — <b style="color:#fff">yourname.portfoolio.me</b> in 60 seconds.</p></div>
      <a class="btn btn-primary" href="/">Create mine <i class="fa-solid fa-arrow-right"></i></a>
    </div>
  </section>
  <footer><div class="wrap foot"><div>© ${new Date().getFullYear()} <b style="color:#fff">${esc(p.name)}</b> via <b style="color:#fff">portfoolio.me</b></div>
  <div class="socials">${p.github ? `<a href="${esc(p.github)}" target="_blank"><i class="fa-brands fa-github"></i></a>` : ''}${p.linkedin ? `<a href="${esc(p.linkedin)}" target="_blank"><i class="fa-brands fa-linkedin"></i></a>` : ''}${showInsta(p) ? `<a href="${esc(p.instagram)}" target="_blank"><i class="fa-brands fa-instagram"></i></a>` : ''}${p.email ? `<a href="mailto:${esc(p.email)}"><i class="fa-solid fa-envelope"></i></a>` : ''}</div></div></footer>`;
  window.scrollTo(0, 0);
}

function renderNotFound(username) {
  const app = document.getElementById('app');
  document.title = `${username} not found | portfoolio.me`;
  app.innerHTML = `
  <nav><a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>portfoolio.me</small></span></a>
  <a class="btn btn-primary btn-sm" href="/">Claim this name</a></nav>
  <section class="wrap" style="padding:160px 0 80px;text-align:center">
    <div style="font-size:64px">🪐</div>
    <h2 class="title"><span class="grad">${esc(username)}</span>.portfoolio.me is available!</h2>
    <p class="lead" style="margin:0 auto 22px">Nobody claimed this yet. Make it yours in 60 seconds — free.</p>
    <a class="btn btn-primary" href="/?claim=${encodeURIComponent(username)}">Claim ${esc(username)} <i class="fa-solid fa-arrow-right"></i></a>
    <div style="margin-top:14px"><a href="/" style="color:var(--muted);font-weight:700">← back home</a></div>
  </section>`;
}

// username.portfoolio.me/skills/<skill> equivalent: ?u=<user>&skill=<skill>
function renderSkillPage(p, skillName) {
  const EV = window.PortfoolioEvidence;
  const app = document.getElementById('app');
  const back = `?u=${encodeURIComponent(p.username)}`;
  if (!EV) { renderPortfolio(p); return; }
  const ev = EV.buildEvidence(p);
  const s = ev.skills.find((x) => x.name.toLowerCase() === String(skillName).toLowerCase());
  document.title = `${skillName} — ${p.name} | portfoolio.me`;
  if (!s) {
    app.innerHTML = `<nav><a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>${esc(p.username)}.portfoolio.me</small></span></a></nav>
    <section class="wrap" style="padding:160px 0;text-align:center"><h2 class="title">No evidence for <span class="grad">${esc(skillName)}</span> yet</h2>
    <p class="lead" style="margin:0 auto 20px">Connect a project to show how ${esc(p.name.split(' ')[0])} uses this skill.</p>
    <a class="btn btn-ghost" href="${back}">← Back to ${esc(p.name)}</a></section>`;
    window.scrollTo(0, 0); return;
  }
  app.innerHTML = `
  <nav><a class="logo" href="/"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small>${esc(p.username)}.portfoolio.me</small></span></a>
  <a class="btn btn-ghost btn-sm" href="${back}">← ${esc(p.name)}</a></nav>
  <section class="wrap" style="padding:140px 0 20px">
    <span class="eyebrow">● Skill evidence</span>
    <h1 style="font-size:clamp(38px,6vw,60px)">${esc(s.name)}</h1>
    <p class="lead">Used in <b style="color:#fff">${s.projects.length} project${s.projects.length > 1 ? 's' : ''}</b></p>
    <div class="proj-grid" style="margin-top:22px">${s.projects.map((e) => {
      const pr = (p.projects || []).find((x) => x.title === e.title) || {};
      const techs = EV.projectTechs(pr);
      return `<article class="proj"><div class="proj-body"><h3>${esc(e.title)}</h3>
        ${techs.length ? `<div class="tags">${techs.map(t => `<a href="?u=${encodeURIComponent(p.username)}&skill=${encodeURIComponent(t.toLowerCase())}" style="text-decoration:none"><span>${esc(t)}</span></a>`).join('')}</div>` : ''}
        <div class="proj-actions"><a class="primary" href="${esc(e.url)}" target="_blank" rel="noopener">View project</a></div>
      </div></article>`; }).join('')}</div>
  </section>
  <section class="wrap"><div class="card"><h3>Evidence</h3>
    <p style="color:var(--muted)">GitHub repositories: <b style="color:#fff">${s.repoCount}</b> · Live projects: <b style="color:#fff">${s.liveCount}</b> · Last used: <b style="color:#fff">${s.lastUsed || '—'}</b></p>
    <p style="color:var(--muted);font-size:12.5px">Labels mean: "GitHub Verified" = repository retrieved from GitHub. It is not an endorsement of skill level.</p>
  </div></section>`;
  window.scrollTo(0, 0);
}

// ---- Uploaded prebuilt sites (user's own HTML/ZIP hosted on their subdomain) ----
function uploadedSiteURL(p) {
  try {
    if (typeof sitePublicUrl === 'function' && typeof cloudEnabled === 'function' && cloudEnabled()) {
      return sitePublicUrl(p.username, 'index.html');
    }
  } catch {}
  // local/dev fallback: site_path marker only; builder preview otherwise
  return null;
}
function renderUploadedSite(p) {
  const url = uploadedSiteURL(p);
  const app = document.getElementById('app');
  document.title = `${p.name || p.username} | portfoolio.me`;
  if (!url) { renderPortfolio(p); return; } // storage offline → builder theme
  document.body.dataset.template = '';
  app.innerHTML = `
  <div style="position:fixed;inset:0;display:flex;flex-direction:column;background:#070b16">
    <div style="display:flex;align-items:center;gap:10px;padding:8px 14px;background:rgba(11,18,38,.92);border-bottom:1px solid rgba(255,255,255,.12);font-size:13px;z-index:5">
      <a href="/" style="font-weight:800;letter-spacing:.3px">◈ PORTFOOLIO</a>
      <span style="color:#9aa3c0">${esc(p.username)}.portfoolio.me · custom upload</span>
      <span style="margin-left:auto;display:flex;gap:8px">
        <a href="${esc(portfolioPathURL(p.username))}" style="font-weight:700;color:#22d3ee">Direct link</a>
        <a href="/" style="font-weight:700">Make yours</a>
      </span>
    </div>
    <!-- No allow-same-origin: untrusted upload runs cross-origin so it can never touch parent storage/DOM -->
    <iframe src="${esc(url)}" title="${esc(p.username)} portfolio" sandbox="allow-scripts allow-forms allow-popups" style="flex:1;width:100%;border:0;background:#fff"></iframe>
  </div>`;
  window.scrollTo(0, 0);
}

// ---- Resume page (?u=<user>&resume=1, /u/<user>/resume, #/u/<user>/resume, <sub>.portfoolio.me/resume) ----
function getSubdomainUser() {
  const host = location.hostname.toLowerCase();
  if (host.endsWith('portfoolio.me')) {
    const parts = host.split('.');
    if (parts.length === 3 && parts[0] !== 'www' && parts[0] !== 'portfoolio') return slugify(parts[0]);
  }
  return null;
}
function getResumeUser() {
  const qs = new URLSearchParams(location.search);
  if (qs.has('resume')) {
    if (qs.get('u')) return slugify(qs.get('u'));
    const sub = getSubdomainUser();
    if (sub) return sub;
  }
  const pm = location.pathname.match(/^\/u\/([A-Za-z0-9-]+)\/resume\/?$/);
  if (pm) return slugify(pm[1]);
  const hm = location.hash.match(/#\/u\/([A-Za-z0-9-]+)\/resume/);
  if (hm) return slugify(hm[1]);
  if (/^\/resume\/?$/.test(location.pathname)) {
    const sub = getSubdomainUser();
    if (sub) return sub;
  }
  return null;
}
function renderResumePage(p) {
  const R = window.PortfoolioResume;
  const theme = (R && R.get(p).theme) || ((p.resume && p.resume.theme) || 'ats');
  document.body.className = `portfolio-view rs-page rs-${theme}`;
  document.body.dataset.template = '';
  document.title = `Resume — ${p.name || p.username} | portfoolio.me`;
  const app = document.getElementById('app');
  const landing = document.getElementById('landing');
  if (landing) landing.style.display = 'none';
  const dash = document.getElementById('dashboardApp');
  if (dash) dash.style.display = 'none';
  if (app) app.style.display = '';
  if (!R) { renderPortfolio(p); return; }
  const userTarget = (p.resume && p.resume.targetRole) || 'auto';
  const ats = R.computeATSScore ? R.computeATSScore(p) : null;
  const gap = R.computeSkillsGap ? R.computeSkillsGap(p, userTarget) : null;
  const targetRoleObj = gap ? (gap.selectedRole || gap.bestRole) : null;
  const back = `/?u=${encodeURIComponent(p.username)}`;
  app.innerHTML = `
  <nav class="no-print" style="position:sticky;top:0;z-index:50;background:rgba(11,18,38,.92);backdrop-filter:blur(12px);border-bottom:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;padding:12px 20px;flex-wrap:wrap;gap:10px">
    <a class="logo" href="/" style="display:flex;align-items:center;gap:8px;text-decoration:none;color:#fff;font-weight:800"><span style="font-size:22px">◈</span><span>PORTFOOLIO<small style="display:block;font-size:10.5px;color:#9aa3c0;font-weight:400">${esc(p.username)}.portfoolio.me</small></span></a>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      ${ats ? `
      <div id="rsAtsBadge" style="cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:100px;background:rgba(34,211,238,.12);border:1px solid rgba(34,211,238,.35);font-size:12.5px;font-weight:700;color:var(--cyan,#22d3ee)" title="Click to view AI ATS Score Breakdown" onclick="const d=document.getElementById('rsAtsDrawer');if(d)d.style.display=d.style.display==='none'?'block':'none'">
        <span>✨ AI ATS Score:</span>
        <span style="background:rgba(0,0,0,.45);color:#fff;padding:2px 8px;border-radius:6px">${ats.score}%</span>
        <span style="color:#fff">Grade ${ats.grade}</span>
        <span style="color:#10b981;border-left:1px solid rgba(255,255,255,.2);padding-left:8px">${ats.passProbability || (ats.score + '% Pass Rate')}</span>
        ${targetRoleObj ? `<span style="color:#a78bfa;border-left:1px solid rgba(255,255,255,.2);padding-left:8px">${targetRoleObj.role}: ${targetRoleObj.score}%</span>` : ''}
        <small style="color:var(--cyan,#22d3ee);text-decoration:underline;margin-left:4px">View breakdown ▾</small>
      </div>` : ''}
      <a class="btn btn-ghost btn-sm" href="${back}">← Portfolio</a>
      <button class="btn btn-primary btn-sm" onclick="window.print()">⬇ Print / PDF</button>
    </div>
  </nav>
  ${ats ? `
  <div id="rsAtsDrawer" class="no-print" style="display:none;background:rgba(15,23,42,.98);border-bottom:1px solid rgba(34,211,238,.3);padding:18px 24px;color:#fff">
    <div style="max-width:860px;margin:0 auto">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h4 style="margin:0;font-size:15px;display:flex;align-items:center;gap:8px"><i class="fa-solid fa-wand-magic-sparkles" style="color:#22d3ee"></i> AI Neural ATS Evaluation &amp; Diagnostics</h4>
        <button class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:11px" onclick="document.getElementById('rsAtsDrawer').style.display='none'">✕ Close</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;font-size:13px">
        <div style="background:rgba(255,255,255,.05);padding:10px 14px;border-radius:8px"><b>⚡ Action Verbs:</b> ${ats.pillars && ats.pillars.actionVerbs ? ats.pillars.actionVerbs.percentage : 80}%</div>
        <div style="background:rgba(255,255,255,.05);padding:10px 14px;border-radius:8px"><b>📊 Quantified KPIs:</b> ${ats.pillars && ats.pillars.quantifiedMetrics ? ats.pillars.quantifiedMetrics.percentage : 70}% (${ats.pillars && ats.pillars.quantifiedMetrics ? ats.pillars.quantifiedMetrics.count : 0} metrics)</div>
        <div style="background:rgba(255,255,255,.05);padding:10px 14px;border-radius:8px"><b>🎯 Role Match:</b> ${ats.pillars && ats.pillars.roleSemanticMatch ? ats.pillars.roleSemanticMatch.percentage : 85}%</div>
        <div style="background:rgba(255,255,255,.05);padding:10px 14px;border-radius:8px"><b>📑 ATS Parsability:</b> ${ats.pillars && ats.pillars.atsParsability ? ats.pillars.atsParsability.percentage : 98}%</div>
        <div style="background:rgba(255,255,255,.05);padding:10px 14px;border-radius:8px"><b>📝 Content Depth:</b> ${ats.pillars && ats.pillars.contentDepth ? ats.pillars.contentDepth.percentage : 85}%</div>
        ${targetRoleObj ? `<div style="background:rgba(124,58,237,.18);border:1px solid rgba(124,58,237,.35);padding:10px 14px;border-radius:8px"><b>${esc(targetRoleObj.role)}:</b> ${targetRoleObj.score}% (Grade ${targetRoleObj.grade})</div>` : ''}
      </div>
      ${ats.aiMetrics && ((ats.aiMetrics.detectedActionVerbsList && ats.aiMetrics.detectedActionVerbsList.length) || (ats.aiMetrics.detectedMetricsList && ats.aiMetrics.detectedMetricsList.length)) ? `
      <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center">
        <span style="font-weight:700;color:#22d3ee">AI Evidence:</span>
        ${(ats.aiMetrics.detectedActionVerbsList || []).slice(0, 4).map(v => `<span style="background:rgba(245,158,11,.15);color:#fbbf24;border:1px solid rgba(245,158,11,.3);padding:2px 8px;border-radius:100px;font-size:11px">⚡ ${esc(v)}</span>`).join('')}
        ${(ats.aiMetrics.detectedMetricsList || []).slice(0, 4).map(m => `<span style="background:rgba(16,185,129,.15);color:#34d399;border:1px solid rgba(16,185,129,.3);padding:2px 8px;border-radius:100px;font-size:11px">📈 ${esc(m)}</span>`).join('')}
      </div>` : ''}
      ${ats.feedback && ats.feedback.suggestions && ats.feedback.suggestions.length ? `
      <div style="font-size:12.5px;color:#cbd5e1">
        <b>AI Recommendations to boost your score:</b>
        <ul style="margin:4px 0 0 18px;padding:0">
          ${ats.feedback.suggestions.slice(0, 4).map(s => `<li>${esc(s)}</li>`).join('')}
        </ul>
      </div>` : ''}
      ${gap && gap.targetMissing && gap.targetMissing.length ? `
      <div style="font-size:12px;color:#94a3b8;margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)">
        <b style="color:#a78bfa">Top missing skills for ${esc(targetRoleObj ? targetRoleObj.role : '')}:</b> ${gap.targetMissing.slice(0, 5).map(m => esc(m.skill)).join(', ')}
      </div>` : ''}
    </div>
  </div>` : ''}
  <main class="rs-doc rs-${theme}">${R.docBody(p)}
  <p class="rs-foot">Resume auto-built from <b>portfoolio.me</b> profile · ${esc(p.username)}.portfoolio.me</p></main>
  <div class="no-print" style="text-align:center;padding:0 0 50px">
    <button class="btn btn-primary btn-sm" onclick="window.print()">⬇ Print / Save as PDF</button>
    <a class="btn btn-ghost btn-sm" href="${back}">Back to portfolio</a>
  </div>`;
  window.scrollTo(0, 0);
}

// ---- /explore : public directory of all portfolios ----
const EXPLORE_SEEDS = ['arjun','demo','ember','iris','june','kai','leo','mira','neerajkr','priya','zoe'];
async function getPublicProfiles() {
  const out = [];
  try { (store.all() || []).forEach(p => out.push(normLocalProfile(p))); } catch (e) {}
  await Promise.all(EXPLORE_SEEDS.map(async (u) => {
    try {
      const r = await fetch(`profiles/${u}.json`, { cache: 'no-store' });
      if (r.ok) out.push(normLocalProfile(await r.json()));
    } catch (e) {}
  }));
  try {
    if (typeof cloudEnabled === 'function' && cloudEnabled() && typeof cloudListProfiles === 'function') {
      const cloudRows = await cloudListProfiles();
      (cloudRows || []).forEach(p => out.push(normLocalProfile(p)));
    }
  } catch (e) {}
  const seen = new Set();
  return out.filter(p => {
    if (!p || !p.username) return false;
    const k = String(p.username).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
async function renderExplorePage() {
  const app = document.getElementById('app');
  if (!app) return;
  document.body.classList.add('explore');
  app.innerHTML = `
    <div class="wrap lx-explore">
      <p class="lx-kicker">Directory</p>
      <h1 class="lx-h1">Explore portfolios</h1>
      <p class="lx-lead">Every public portfolio on portfoolio.me.</p>
      <div class="dir-grid" id="exploreGrid"><p style="color:var(--muted)">Loading…</p></div>
    </div>`;
  const profiles = await getPublicProfiles();
  const grid = document.getElementById('exploreGrid');
  if (!grid) return;
  if (!profiles.length) { grid.innerHTML = '<p style="color:var(--muted)">No public portfolios yet.</p>'; return; }
  grid.innerHTML = profiles.map(p => {
    const initial = (p.name || p.username || '?').trim().charAt(0).toUpperCase();
    return `
    <div class="dir-card">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
        <span style="width:36px;height:36px;border-radius:50%;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;font-weight:800;color:#fff;background:linear-gradient(135deg,#4f46e5,#6366f1)">${esc(initial)}</span>
        <h3 style="margin:0">${esc(p.name || p.username)}</h3>
      </div>
      <p>${esc(p.title || '')}</p>
      <p class="mono" style="font-size:12.5px;color:#4f46e5;margin-bottom:12px">${esc(p.username)}.portfoolio.me</p>
      <div style="display:flex;gap:8px">
        <a class="btn btn-primary btn-sm" href="https://${encodeURIComponent(p.username)}.portfoolio.me">Visit Site <span>→</span></a>
      </div>
    </div>`;
  }).join('');
  window.scrollTo(0, 0);
}

// ---- Boot ----
document.addEventListener('DOMContentLoaded', async () => {
  // ---- /explore : public directory of all portfolios ----
  if (/^\/explore\/?$/.test(location.pathname)) {
    document.body.classList.remove('lx', 'portfolio-view', 'studio', 'ui-admin');
    document.body.classList.add('explore');
    const land = document.getElementById('landing');
    if (land) land.style.display = 'none';
    const appEl = document.getElementById('app');
    if (appEl) appEl.style.display = '';
    renderExplorePage();
    return;
  }

  // Landing page: hero preview theme switcher
  const heroPreview = document.getElementById('heroPreview');
  if (heroPreview) {
    document.querySelectorAll('.theme-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        document.querySelectorAll('.theme-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        const theme = dot.dataset.theme;
        const avatars = {
          midnight: { bg: 'linear-gradient(135deg,#6c6cf5,#22d3ee)', label: 'Y', color: '#fff' },
          minimal: { bg: '#e8eaf0', label: 'Y', color: '#1e293b' },
          terminal: { bg: '#0a0f0a', label: '>', color: '#4ade80' },
          creative: { bg: 'linear-gradient(135deg,#f472b6,#8b5cf6)', label: 'Y', color: '#fff' },
        };
        const avatar = heroPreview.querySelector('.preview-avatar');
        if (avatar && avatars[theme]) {
          avatar.style.background = avatars[theme].bg;
          avatar.textContent = avatars[theme].label;
          avatar.style.color = avatars[theme].color;
        }
        // Update theme indicators
        document.querySelectorAll('.theme-dot').forEach(d => {
          d.style.transform = d === dot ? 'scale(1.25)' : 'scale(1)';
          d.style.boxShadow = d === dot ? '0 0 12px currentColor' : 'none';
        });
      });
    });
  }

  // Landing preview frame: subtle mousemove tilt (desktop only)
  const previewFrame = document.getElementById('previewFrame');
  const heroVisual = document.getElementById('heroVisual');
  if (previewFrame && heroVisual && window.matchMedia('(pointer:fine)').matches) {
    heroVisual.addEventListener('mousemove', (e) => {
      const r = heroVisual.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      previewFrame.style.transform = `perspective(1000px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`;
    });
    heroVisual.addEventListener('mouseleave', () => {
      previewFrame.style.transform = 'perspective(1000px) rotateY(0deg) rotateX(0deg)';
    });
    previewFrame.style.transition = 'transform .25s ease';
  }

  // Landing: reveal sections on scroll
  const revealEls = document.querySelectorAll('#landing .lx-section, #landing .lx-logos');
  if (revealEls.length && 'IntersectionObserver' in window) {
    const ro = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } });
    }, { threshold: 0.12 });
    revealEls.forEach(el => ro.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('in'));
  }

  // Landing nav: shrink on scroll + highlight current section
  const mainNav = document.getElementById('mainNav');
  const spySections = ['features','directory','howitworks','auth'].map(id => document.getElementById(id)).filter(Boolean);
  if (mainNav) {
    const onScroll = () => {
      mainNav.classList.toggle('scrolled', window.scrollY > 24);
      const prog = document.getElementById('scrollProgress');
      if (prog) {
        const max = document.documentElement.scrollHeight - document.documentElement.clientHeight;
        prog.style.width = (max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0) + '%';
      }
      if (spySections.length) {
        let current = '';
        spySections.forEach(s => { if (window.scrollY + 140 >= s.offsetTop) current = s.id; });
        document.querySelectorAll('.nav-link').forEach(a => {
          a.classList.toggle('active', a.getAttribute('href') === '#' + current);
        });
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Landing page: animated stats counter on scroll
  const statsBar = document.querySelector('.stats-bar');
  if (statsBar) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          document.querySelectorAll('.stat-number').forEach(el => {
            const target = parseInt(el.dataset.target || '0');
            const suffix = el.dataset.suffix || '';
            const duration = 1500;
            const start = Date.now();
            const animate = () => {
              const progress = Math.min((Date.now() - start) / duration, 1);
              const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
              el.textContent = Math.floor(target * eased) + suffix;
              if (progress < 1) requestAnimationFrame(animate);
            };
            animate();
            // Animate ring progress
            const ring = el.closest('.stat-item')?.querySelector('.stat-ring-progress');
            if (ring) {
              const circumference = 2 * Math.PI * 34;
              ring.style.strokeDashoffset = circumference * (1 - 1); // will animate to 0
              ring.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(.2,.7,.2,1)';
              setTimeout(() => { ring.style.strokeDashoffset = '0'; }, 100);
            }
          });
          observer.unobserve(statsBar);
        }
      });
    }, { threshold: 0.3 });
    observer.observe(statsBar);
  }

  // Landing Hero Interactive Theme Switcher
  const initHeroThemeSwitcher = () => {
    const previewFrame = document.getElementById('previewFrame');
    const themeBtns = document.querySelectorAll('.theme-dot-btn, .footer-theme-btn');
    if (!previewFrame || !themeBtns.length) return;

    const themePresets = {
      midnight: {
        name: 'Your Name',
        title: 'Full-Stack Developer',
        desc: 'Building scalable web apps & AI solutions. Open to opportunities.',
        skills: ['React', 'TypeScript', 'Node.js', 'Python', 'PostgreSQL', 'Docker']
      },
      minimal: {
        name: 'Alex Morgan',
        title: 'Product Engineer',
        desc: 'Crafting thoughtful digital interfaces with clean architecture.',
        skills: ['UI/UX', 'Next.js', 'Tailwind', 'GraphQL', 'SwiftUI', 'Figma']
      },
      terminal: {
        name: 'dev@root:~$',
        title: 'Systems & Backend Engineer',
        desc: 'Kernel hacker, Rust enthusiast, distributed systems builder.',
        skills: ['Rust', 'Go', 'Kubernetes', 'Linux', 'gRPC', 'eBPF']
      },
      creative: {
        name: 'Maya Lin',
        title: 'Creative Technologist',
        desc: 'Blending generative art, WebGL, and interactive 3D experiences.',
        skills: ['Three.js', 'WebGL', 'GLSL', 'Canvas', 'GSAP', 'Shader']
      },
      aurora: {
        name: 'Jordan Kai',
        title: 'Cloud Architect',
        desc: 'Designing resilient cloud platforms, serverless microservices & DevOps pipelines.',
        skills: ['AWS', 'Terraform', 'Docker', 'CI/CD', 'Python', 'Prometheus']
      },
      ultracode: {
        name: 'Mariam Wallas',
        title: 'Full-Stack Developer',
        desc: 'I have high level experience in web design, development knowledge and producing quality work.',
        skills: ['JavaScript', 'React', 'CSS', 'Node.js', 'UI/UX', 'Figma']
      },
      devblue: {
        name: 'Marlon',
        title: 'Web Designer',
        desc: 'As a passionate web designer, I thrive on creating visually appealing and user-friendly websites.',
        skills: ['HTML5', 'CSS3', 'JavaScript', 'UX/UI', 'Figma', 'Web Design']
      },
      marlon: {
        name: 'Marlon',
        title: 'Web Designer',
        desc: 'As a passionate web designer, I thrive on creating visually appealing and user-friendly websites.',
        skills: ['HTML5', 'CSS3', 'JavaScript', 'UX/UI', 'Figma', 'Web Design']
      },
      cube: {
        name: 'Muzammal',
        title: 'Web Developer',
        desc: 'Passionate developer crafting modern, fast, and interactive web experiences with 3D cube slides.',
        skills: ['HTML5', 'CSS3', 'JavaScript', 'Python', 'React', 'Swiper']
      },
      cubegreen: {
        name: 'Muzammal',
        title: 'Web Developer',
        desc: 'Passionate developer crafting modern, fast, and interactive web experiences with 3D cube slides.',
        skills: ['HTML5', 'CSS3', 'JavaScript', 'Python', 'React', 'Swiper']
      },
      muzammal: {
        name: 'Muzammal',
        title: 'Web Developer',
        desc: 'Passionate developer crafting modern, fast, and interactive web experiences with 3D cube slides.',
        skills: ['HTML5', 'CSS3', 'JavaScript', 'Python', 'React', 'Swiper']
      }
    };

    const switchTheme = (themeName) => {
      const preset = themePresets[themeName] || themePresets.minimal || themePresets.terminal;
      previewFrame.setAttribute('data-active-theme', themeName);

      themeBtns.forEach(btn => {
        if (btn.dataset.theme === themeName) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });

      const nameEl = document.getElementById('previewName');
      const titleEl = document.getElementById('previewTitle');
      const descEl = document.getElementById('previewDesc');
      const skillsEl = document.getElementById('previewSkills');

      if (nameEl) nameEl.textContent = preset.name;
      if (titleEl) titleEl.textContent = preset.title;
      if (descEl) descEl.textContent = preset.desc;
      if (skillsEl) {
        skillsEl.innerHTML = preset.skills.map(s => `<span class="skill-tag">${s}</span>`).join('');
      }
    };

    themeBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const theme = btn.dataset.theme;
        if (theme) switchTheme(theme);
      });
    });

    // Default to minimal
    switchTheme('minimal');
  };

  // Theme gallery lightbox
  const themeModal = document.getElementById('themeModal');
  if (themeModal) {
    const modalBody = document.getElementById('modalBody');
    const modalName = document.getElementById('modalThemeName');
    const modalAvatar = document.getElementById('modalAvatar');
    const modalTitle = document.getElementById('modalTitle');
    const modalDesc = document.getElementById('modalDesc');
    const modalSkills = document.getElementById('modalSkills');
    const modalThemeBtns = document.querySelectorAll('#modalThemes .footer-theme-btn');
    const modalPresets = {
      minimal: { name: 'Alex Morgan', title: 'Product Engineer', desc: 'Crafting thoughtful digital interfaces with clean architecture.', skills: ['UI/UX', 'Next.js', 'Tailwind'] },
      terminal: { name: 'dev@root:~$', title: 'Systems & Backend Engineer', desc: 'Kernel hacker, Rust enthusiast, distributed systems builder.', skills: ['Rust', 'Go', 'Kubernetes'] },
      creative: { name: 'Maya Lin', title: 'Creative Technologist', desc: 'Blending generative art, WebGL, and interactive 3D experiences.', skills: ['Three.js', 'WebGL', 'GLSL'] },
      aurora: { name: 'Jordan Kai', title: 'Cloud Architect', desc: 'Designing resilient cloud platforms, serverless microservices & DevOps pipelines.', skills: ['AWS', 'Terraform', 'Docker'] },
      editorial: { name: 'Elena Vance', title: 'Technical Writer & Consultant', desc: 'Writing thoughtful long-form essays, documentation systems, and software architectural reviews.', skills: ['Architecture', 'Docs', 'Essays'] },
      brutalist: { name: 'Niko Bell', title: 'Indie Hacker & Builder', desc: 'Shipping fast, breaking things, and building high-impact digital tools with radical transparency.', skills: ['Full-Stack', 'Fast Ship', 'SaaS'] },
      afterglow: { name: 'Sora Tanaka', title: 'Full-Stack Creative', desc: 'Crafting vivid evening aesthetics and responsive web applications at the edge of color and code.', skills: ['Vue.js', 'Vite', 'GraphQL'] },
      ultraviolet: { name: 'Zara Chen', title: 'AI & Graphics Engineer', desc: 'Pushing boundaries in neural rendering, shader pipelines, and real-time GPU applications.', skills: ['Python', 'PyTorch', 'CUDA'] },
      tidepool: { name: 'Kai Sterling', title: 'Distributed Systems Engineer', desc: 'Diving deep into bioluminescent telemetry, low-latency queues, and fault-tolerant backends.', skills: ['Go', 'Kafka', 'PostgreSQL'] },
      darkpro: { name: 'Marcus Brody', title: 'Staff Product Designer', desc: 'Dark-mode specialist building enterprise design systems and high-converting product dashboards.', skills: ['Figma', 'Design Systems', 'React'] },
      fullpage: { name: 'Lia Romero', title: 'Creative Director & Dev', desc: 'Bold presentation agency lead crafting unforgettable full-height kinetic scroll portfolios.', skills: ['GSAP', 'Next.js', 'Motion UI'] },
      moderncv: { name: 'Sami Al-Mansoor', title: 'Full Stack & UI/UX Engineer', desc: 'Interactive developer portfolio with animations, bilingual RTL support, and multi-lingual reach.', skills: ['Full Stack', 'UI/UX', 'Next.js'] },
      ultracode: { name: 'Mariam Wallas', title: 'Full-Stack Developer', desc: 'I have high level experience in web design, development knowledge and producing quality work.', skills: ['JavaScript', 'React', 'CSS'] },
      devblue: { name: 'Marlon Vance', title: 'Modern Web Designer', desc: 'Clean royal blue developer portfolio with smooth ScrollReveal, skill progress bars & work showcase.', skills: ['HTML5', 'CSS3', 'JavaScript', 'UX/UI'] },
      marlon: { name: 'Marlon Vance', title: 'Modern Web Designer', desc: 'Clean royal blue developer portfolio with smooth ScrollReveal, skill progress bars & work showcase.', skills: ['HTML5', 'CSS3', 'JavaScript', 'UX/UI'] },
      cube: { name: 'Muzammal', title: 'Interactive 3D Developer', desc: 'Interactive 3D cube swiper in charcoal & mint green, crafting modern and interactive web experiences.', skills: ['HTML', 'CSS', 'JavaScript', 'Python'] },
      cubegreen: { name: 'Muzammal', title: 'Interactive 3D Developer', desc: 'Interactive 3D cube swiper in charcoal & mint green, crafting modern and interactive web experiences.', skills: ['HTML', 'CSS', 'JavaScript', 'Python'] },
      muzammal: { name: 'Muzammal', title: 'Interactive 3D Developer', desc: 'Interactive 3D cube swiper in charcoal & mint green, crafting modern and interactive web experiences.', skills: ['HTML', 'CSS', 'JavaScript', 'Python'] },
      nova: { name: 'Elena Rostova', title: 'Cosmology & Data Scientist', desc: 'Analyzing cosmic deep space arrays, neural simulations and planetary physics.', skills: ['Python', 'Astronomy', 'TensorFlow', 'WebGL'] },
      codeflow: { name: 'Devon Miles', title: 'Systems & Infrastructure Architect', desc: 'Crafting resilient distributed message queues, microservices, and observability telemetry.', skills: ['Go', 'Rust', 'Kubernetes', 'Docker'] },
      wave: { name: 'Cipher Wave', title: 'Cybersecurity & Low-Level Dev', desc: 'Reverse engineering, penetration testing, kernel security, and cyber defense pipelines.', skills: ['C++', 'Assembly', 'Linux', 'Security'] },
      assistant: { name: 'AI Nexus', title: 'AI Applications & LLM Engineer', desc: 'Fine-tuning foundation models, agentic workflows, and conversational interfaces.', skills: ['LangChain', 'Python', 'OpenAI API', 'PyTorch'] },
      console: { name: 'Alex Root', title: 'DevOps & Site Reliability Engineer', desc: 'Automating multi-cloud deployments, CI/CD orchestration, and shell automation scripts.', skills: ['Bash', 'Terraform', 'CI/CD', 'Linux'] },
      snowcard: { name: 'Chloe Vance', title: 'Creative Frontend Engineer', desc: 'Bold neo-brutalist digital interfaces, fluid micro-interactions, and high-performance apps.', skills: ['Vue.js', 'TypeScript', 'CSS/SVG', 'Figma'] },
      parchment: { name: 'Arthur Pendelton', title: 'Classical Scholar & Humanities Tech', desc: 'Archiving historic manuscripts, classical linguistics, digital typography, and epigraphy.', skills: ['Latin', 'Digital Archives', 'LaTeX', 'Serif'] },
      cloud: { name: 'Sunny Cloud', title: 'Friendly UI/UX Developer', desc: 'Building delightful, accessible, and cloud-native human-friendly web applications.', skills: ['React', 'Accessibility', 'Figma', 'Node.js'] },
      github: { name: 'Neeraj K R', title: 'Full-Stack Developer & OSS Contributor', desc: 'Building high-performance modern web platforms, open source tools, and scalable cloud architectures.', github: 'https://github.com/neeraj-k-r', skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'AWS'] },
      particle: { name: 'Dr. Orion Vance', title: 'Quantum Computing & AI Researcher', desc: 'Simulating multi-qubit entanglement, tensor network graphs, and neural dynamics in high-dimensional state spaces.', skills: ['Python', 'Qiskit', 'PyTorch', 'C++'] },
      panels: { name: 'Dominic Sterling', title: 'VP of Product Engineering', desc: 'Leading cross-functional engineering pods, shipping multi-tenant enterprise micro-frontends, and scaling modern web systems.', skills: ['Product', 'Next.js', 'System Architecture', 'TypeScript'] },
      monolith: { name: 'Viktor Kael', title: 'Brutalist Systems Architect', desc: 'Radical simplicity, high-impact typography, low-overhead distributed systems, and uncompromising developer aesthetics.', skills: ['Go', 'Brutalism', 'Microservices', 'Distributed Systems'] },
      editor: { name: 'Trisha Debnath', title: 'Machine Learning & Full Stack Engineer', desc: 'Crafting intelligent solutions through innovative machine learning models, scalable backend APIs, and exceptional developer experiences.', skills: ['Python', 'FastAPI', 'React', 'PostgreSQL'] },
      magazine: { name: 'James Haunt', title: 'Machine Learning Research Engineer', desc: 'Driving innovation in artificial intelligence through deep learning research, scalable NLP pipelines, and rigorous mathematical evaluation.', skills: ['Python', 'PyTorch', 'TensorFlow', 'NLP', 'FastAPI'] },
      bold: { name: 'Shubham Sarkar', title: 'Machine Learning & Systems Architect', desc: 'Engineering robust distributed systems, high-performance machine learning models, and uncompromising developer experiences.', skills: ['Python', 'TensorFlow', 'FastAPI', 'AWS', 'Docker'] },
      clean: { name: 'Elena Rostova', title: 'Product Software Engineer', desc: 'Crafting user-friendly web applications, accessible design systems, and elegant component libraries with precision engineering.', skills: ['TypeScript', 'React', 'Next.js', 'Tailwind', 'GraphQL'] },
      vibrant: { name: 'Aahana Bobade', title: 'Creative Technologist & UI Engineer', desc: 'Crafting interactive digital products, playful interfaces, and scalable modern web experiences with vibrant aesthetics.', skills: ['Creative Coding', 'React', 'Three.js', 'TypeScript', 'UI/UX'] },
      neon: { name: 'Olivia Zhao', title: 'Machine Learning & Cyber Systems Engineer', desc: 'Driving innovation in AI through advanced neural algorithms, 3D perspective shaders, and cybernetic architectures.', skills: ['Python', 'PyTorch', 'TensorFlow', 'FastAPI', 'Three.js'] },
      hacker: { name: 'Joseph Booth', title: 'Machine Learning & Systems Security Engineer', desc: 'Driving innovation through advanced AI systems, deep learning architectures, and scalable model deployments with terminal precision.', skills: ['Python', 'PyTorch', 'TensorFlow', 'Docker', 'Linux'] },
      amber: { name: 'Nithin Krishna', title: 'AI Engineer', desc: 'I build voice AI, autonomous agents, and reliable RAG systems — bridging cutting-edge research and production-ready intelligent products.', skills: ['Python', 'LLM Applications', 'RAG & Retrieval', 'FastAPI', 'Next.js', 'Docker'] },
      gallery: { name: 'Camila Reyes', title: 'Visual Artist & Photographer', desc: 'Curating dynamic masonry galleries, editorial imagery, and print-inspired collections.', skills: ['Photography', 'Editorial', 'Art'] },
      studio: { name: 'Julian Gray', title: 'Brand & Graphic Designer', desc: 'Minimal light editorial covers, refined type specimens, and bespoke visual identity projects.', skills: ['Branding', 'Typography', 'Print'] },
      noir: { name: 'Kaelen Thorne', title: 'Cinematographer & 3D Artist', desc: 'Deep monochrome visuals, cinematic lighting studies, and full-bleed visual narratives.', skills: ['Cinema 4D', 'Blender', 'Lighting'] },
      museum: { name: 'Astrid Lind', title: 'Fine Artist & Painter', desc: 'Framed gallery walls showcasing textured acrylic, oil on canvas, and museum installations.', skills: ['Fine Art', 'Oil Painting', 'Exhibits'] },
      catalog: { name: 'David Park', title: 'Book Designer & Printmaker', desc: 'Editorial art-book plates, tactile catalog layouts, and archival typography.', skills: ['Editorial', 'Printmaking', 'Archival'] },
      bloom: { name: 'Hana Mori', title: 'Digital Illustrator & Concept Artist', desc: 'Soft pastel dreamscapes, gentle gradients, and whimsical visual world-building.', skills: ['Illustration', 'Concept Art', 'Color'] },
      motion: { name: 'Dominique Roy', title: 'Motion Designer & Art Director', desc: 'Kinetic typography, cream-and-orange motion gradients, and fluid scroll interactions.', skills: ['After Effects', 'Kinetic Type', 'Motion'] },
      atelier: { name: 'Camille de Laurent', title: 'Fashion Stylist & Editorial Director', desc: 'Haute couture archives, luxury visual campaigns, and minimal editorial spreads.', skills: ['Haute Couture', 'Styling', 'Direction', 'Luxury'] },
      cinema: { name: 'Mateo Vance', title: 'Cinematographer & Film Director', desc: 'Narrative feature films, anamorphic lighting studies, and 2.39:1 widescreen stills.', skills: ['Cinematography', 'Direction', 'Color Grading', 'Anamorphic'] },
      arch: { name: 'Kenzo Takahashi', title: 'Architect & Spatial Designer', desc: 'Precision drafting plates, cantilever concrete structures, and minimal spatial research.', skills: ['Architecture', 'Spatial Design', 'Concrete', 'Detailing'] },
      zine: { name: 'Maya Rivera', title: 'Illustrator & Risograph Artist', desc: 'Tactile risograph prints, indie comics, vibrant pop posters, and limited editions.', skills: ['Risograph', 'Illustration', 'Comics', 'Screenprinting'] },
      zen: { name: 'Sōren Morita', title: 'Ceramicist & Sculptor', desc: 'Woodfired anagama ceramics, organic stone vessels, and wabi-sabi tactile forms.', skills: ['Ceramics', 'Sculpture', 'Wabi-Sabi', 'Woodfiring'] },
      desire: { name: 'Anya Milovanova', title: 'Product & Visual Designer', desc: 'Vibrant interactive designer portfolio with magnifying loupe lens, asymmetric work layouts, and services pricing.', skills: ['UI/UX', 'Product Design', 'Design Systems', 'Motion'] },
      lumina: { name: 'Elena Rostova', title: 'Digital Sculptor & 3D Artist', desc: 'Holographic glassmorphism with iridescent refractive shimmer and chromatic glowing cards.', skills: ['Houdini', 'Blender', 'Cinema 4D', '3D Design'] },
      vogue: { name: 'Gisèle Laurent', title: 'Creative & Fashion Director', desc: 'High-fashion editorial spread with classic Didot serif typography and full-bleed runway imagery.', skills: ['Fashion Styling', 'Editorial', 'Art Direction', 'Photography'] },
      filmstrip: { name: 'Lucas Sterling', title: 'Director of Photography', desc: '35mm cinema reel with analog sprocket perforations, frame counter stamps, and darkroom atmosphere.', skills: ['35mm Film', 'Cinematography', 'Directing', 'Color Grading'] },
      biennale: { name: 'Giulia Moretti', title: 'Contemporary Installation Artist', desc: 'Venice Biennale international art exhibition with gallery room placards, curated catalog layout & thesis statement.', skills: ['Spatial Curation', 'Sculpture', 'Monograph', 'Installation Art'] },
      pavilion: { name: 'Kaelen Thorne', title: 'Architectural Scenographer', desc: 'Monumental architectural pavilion with dual-column curatorial spread & spatial layout.', skills: ['Spatial Architecture', 'Scenography', 'Monoliths', 'Materiality'] },
      documenta: { name: 'Dr. Arthur Vane', title: 'Archival & Research Artist', desc: 'Curatorial research archive with catalog registry, archival notes & documentarian grid.', skills: ['Archival Research', 'Field Notes', 'Curatorial Practice', 'Catalogue Raisonné'] },
      sketchbook: { name: 'Julian Vance', title: 'Artist · Drawing Portfolio', desc: 'Hand-drawn graphite & charcoal collection with realistic portraits, anatomy studies, and creative sketches.', skills: ['Graphite', 'Charcoal', 'Portraiture', 'Anatomy Studies', 'Architectural Sketch'] },
      salon: { name: 'Vittorio Bellini', title: 'Classical & Renaissance Oil Painter', desc: 'Museum gallery salon with warm spotlight illumination, gilded ornate frames, and curatorial placards.', skills: ['Oil on Linen', 'Impasto', 'Figurative Art', 'Chiaroscuro'] },
      illustra: { name: 'Maya Lin', title: 'Visual Artist & Illustrator', desc: 'Editorial illustration theme with organic botanicals, geometric accent color blocking, and clean portfolio layout.', skills: ['Illustration', 'Botanical Art', 'Vector Art', 'Mixed Media'] },
      techno: { name: 'Nithin Krishna', title: 'Creative Technologist', desc: 'Creative technology & experimental media portfolio with generative fluid collage, monochrome Alpine photography & exploration pills.', skills: ['Generative Art', 'Interactive Web', 'Creative Coding', 'Digital Media', 'AI × Creativity'] },
      analog: { name: 'Nithin Krishna', title: 'Creative Technologist', desc: 'Aesthetic dark desk collage with vinyl LP, warm desk lamp, taped sunset polaroids, film negatives & kraft paper checklist.', skills: ['Generative Art', 'Creative Coding', 'Interaction Design', 'Media & Motion', 'AI × Creativity'] },
      mythos: { name: 'Nithin Krishna', title: 'Creative Engineer', desc: 'Cosmic violet classical sculpture showcase with Michelangelo David bust, celestial glowing moon, botanical flora, and 4 interactive category decks.', skills: ['Creative Engineering', 'Digital Builds', 'Visual Explorations', 'Curious Experiments'] },
      lo: { name: 'Artist Called Lo', title: 'Multidisciplinary Artist & Maker', desc: 'Warm sand multidisciplinary studio with zero-gap art grid, press credentials, client trusts, and narrative editorial story.', skills: ['Fine Art', 'Illustration', 'Brand Identity', 'Packaging', 'Art Direction', 'Tactile Making'] },
      mara: { name: 'Mara Voss', title: 'Independent Art Director & Digital Designer', desc: 'Brand identities, editorial systems, digital experiences.', skills: ['Art Direction', 'Brand Identity', 'Digital Design'] },
      triennale: { name: 'Matteo Colombo', title: 'Industrial & Spatial Designer', desc: 'International design exposition with Milanese modernist typography & chromatic layout.', skills: ['Product Design', 'Modernist Systems', 'Spatial Planning', 'Chromatic Form'] },
    };
    let lastFocus = null;
    let currentModalTheme = 'minimal';
    const modalPreviewIframe = document.getElementById('modalPreviewIframe');
    const modalWinUrl = document.getElementById('modalWinUrl');
    const modalViewport = document.getElementById('modalViewport');
    const modalOpenFullBtn = document.getElementById('modalOpenFullBtn');
    const modalUseThemeBtn = document.getElementById('modalUseThemeBtn');
    const deviceToggleBtns = document.querySelectorAll('#modalDeviceToggles .device-toggle-btn');

    const getThemeDemoProfile = (theme, preset) => {
      const p = preset || {};
      const baseUser = (p.name || 'Alex Dev').toLowerCase().replace(/[^a-z0-9]/g, '');
      return {
        name: p.name || 'Alex Dev',
        username: baseUser || 'alexdev',
        title: p.title || 'Full-Stack Developer',
        tagline: p.desc || 'Building scalable web software and intelligent digital systems.',
        bio: p.desc || 'Experienced software engineer dedicated to building high-performance applications, robust backend microservices, and elegant user experiences.',
        location: 'San Francisco, CA',
        email: `${baseUser || 'dev'}@portfoolio.me`,
        github: `https://github.com/${baseUser || 'dev'}`,
        linkedin: `https://linkedin.com/in/${baseUser || 'dev'}`,
        website: `https://${baseUser || 'dev'}.portfoolio.me`,
        skills: p.skills || ['TypeScript', 'React', 'Node.js', 'Python', 'PostgreSQL'],
        stats: { years: '6+', projects: '24+', clients: '18+' },
        experience: [
          {
            role: 'Senior Staff Engineer',
            company: 'Vanguard Systems',
            year: '2023 – Present',
            dates: '2023 – Present',
            start: '2023',
            current: true,
            desc: 'Leading core platform architecture, distributed data pipelines, and high-throughput real-time APIs.',
            bullets: [
              'Architected low-latency microservices handling 40k+ requests/sec with 99.99% uptime',
              'Spearheaded design system modernization reducing client bundle size by 38%'
            ]
          },
          {
            role: 'Full Stack Developer',
            company: 'HyperCloud Labs',
            year: '2020 – 2023',
            dates: '2020 – 2023',
            start: '2020',
            end: '2023',
            desc: 'Developed interactive dashboards, automated CI/CD workflows, and scalable REST/GraphQL endpoints.',
            bullets: [
              'Implemented end-to-end telemetry and observability for 15+ production services',
              'Mentored junior engineers and led bi-weekly technical architecture reviews'
            ]
          }
        ],
        projects: [
          {
            title: 'Distributed Neural Engine',
            name: 'Distributed Neural Engine',
            desc: 'High-throughput distributed compute platform for neural network inference and parameter synchronization.',
            url: 'https://github.com',
            demoUrl: 'https://portfoolio.me',
            technologies: ['Python', 'PyTorch', 'Rust', 'Docker', 'gRPC'],
            tags: ['Python', 'PyTorch', 'Rust'],
            stars: '1.4k'
          },
          {
            title: 'Real-Time Event Gateway',
            name: 'Real-Time Event Gateway',
            desc: 'Fault-tolerant publish/subscribe event streaming gateway with sub-millisecond telemetry routing.',
            url: 'https://github.com',
            demoUrl: 'https://portfoolio.me',
            technologies: ['Go', 'Kafka', 'Redis', 'Kubernetes'],
            tags: ['Go', 'Kafka', 'Redis'],
            stars: '890'
          },
          {
            title: 'Modern Design System',
            name: 'Modern Design System',
            desc: 'Accessible, tokenized UI component framework with dark mode support and fluid kinetic animations.',
            url: 'https://github.com',
            demoUrl: 'https://portfoolio.me',
            technologies: ['TypeScript', 'React', 'Tailwind', 'Storybook'],
            tags: ['TypeScript', 'React', 'Tailwind'],
            stars: '2.1k'
          }
        ],
        
        works: [
          {
            title: 'Sculptural Form 01',
            category: 'Editorial',
            desc: 'Study in drape, proportion, and monochrome light.',
            imageUrl: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=900&auto=format&fit=crop',
            year: 2026
          },
          {
            title: 'Tectonic Cantilever',
            category: 'Architecture',
            desc: 'Reinforced architectural cast concrete cantilever pavilion.',
            imageUrl: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=900&auto=format&fit=crop',
            year: 2026
          },
          {
            title: 'Anamorphic Night Still',
            category: 'Cinematography',
            desc: 'Atmospheric 2.39:1 widescreen still frame captured on 50mm T1.5.',
            imageUrl: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?w=900&auto=format&fit=crop',
            year: 2026
          },
          {
            title: 'Halftone Pop Issue',
            category: 'Illustration',
            desc: 'Two-color fluorescent risograph print on warm recycled stock.',
            imageUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=900&auto=format&fit=crop',
            year: 2026
          },
          {
            title: 'Woodfired Ash Vessel',
            category: 'Ceramics',
            desc: 'Organic stoneware fired in an anagama kiln for 96 hours.',
            imageUrl: 'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?w=900&auto=format&fit=crop',
            year: 2026
          },
          {
            title: 'Minimalist Monolith',
            category: 'Lookbook',
            desc: 'Natural textures and architectural silhouettes in soft morning light.',
            imageUrl: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?w=900&auto=format&fit=crop',
            year: 2026
          }
        ],
        education: [
          {
            institution: 'University of California, Berkeley',
            school: 'University of California, Berkeley',
            degree: 'B.S. in Computer Science',
            year: '2016 – 2020',
            dates: '2016 – 2020',
            score: 'Summa Cum Laude'
          }
        ]
      };
    };

    const updateModalIframe = (theme, preset) => {
      currentModalTheme = theme;
      if (!modalPreviewIframe) return;
      const demoProfile = getThemeDemoProfile(theme, preset);
      if (modalWinUrl) {
        modalWinUrl.textContent = `${demoProfile.username}.portfoolio.me • ${theme}`;
      }
      const basePath = (window.location.pathname.endsWith('/') || window.location.pathname === '')
        ? window.location.pathname
        : window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
      const baseUrl = `${window.location.origin}${basePath}`;
      const pfThemeClass = theme === 'bold' ? ' pf-theme-bold' : theme === 'clean' ? ' pf-theme-clean' : theme === 'vibrant' ? ' pf-theme-vibrant' : (theme === 'magazine' || theme === 'editorial') ? ' pf-theme-editorial' : '';
      const previewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <base href="${baseUrl}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Outfit:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&family=Tajawal:wght@300;400;500;700;800;900&family=Fira+Code:wght@300;400;500;600;700&family=Poppins:wght@300;400;500;600;700;800;900&family=Turret+Road:wght@300;400;500;700;800&family=Inter:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Orbitron:wght@500;700;900&family=Rajdhani:wght@500;600;700&family=Archivo+Black&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
  <link rel="stylesheet" href="https://unicons.iconscout.com/release/v4.0.8/css/line.css">
  <link href="https://unpkg.com/boxicons@2.1.4/css/boxicons.min.css" rel="stylesheet">
  <link rel="stylesheet" href="style.css?v=20261129">
  <link rel="stylesheet" href="ui.css?v=20261129">
  <link rel="stylesheet" href="templates.css?v=20261129">
  <style>
    html {
      height: 100%;
    }
    html, body {
      min-height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden !important;
      pointer-events: none !important;
      user-select: none !important;
      scrollbar-width: none;
    }
    .reveal { opacity: 1 !important; transform: none !important; }
    ::-webkit-scrollbar { display: none; }
    nav .logo, header .pf-brand, .theme-switch, .floating-actions, .nav-links { pointer-events: none !important; }
  </style>
</head>
<body class="portfolio-view${pfThemeClass}" data-template="${theme}">
  <div id="app"></div>
  <script src="templates.js?v=20261129"><\/script>
  <script>
    (function() {
      const p = ${JSON.stringify(demoProfile)};
      function render() {
        if (window.PortfoolioTemplates && typeof window.PortfoolioTemplates['${theme}'] === 'function') {
          window.PortfoolioTemplates['${theme}'](p);
        } else {
          setTimeout(render, 30);
        }
      }
      render();
    })();
  <\/script>
</body>
</html>`;
      modalPreviewIframe.srcdoc = previewHtml;
    };

    const openModal = (theme, name) => {
      lastFocus = document.activeElement;
      modalBody.setAttribute('data-theme', theme);
      modalName.textContent = name || theme;
      const preset = modalPresets[theme] || modalPresets.minimal;
      if (modalAvatar) modalAvatar.textContent = (preset.name || 'Y').trim().charAt(0).toUpperCase();
      if (modalTitle) modalTitle.textContent = preset.title;
      if (modalDesc) modalDesc.textContent = preset.desc;
      if (modalSkills) modalSkills.innerHTML = preset.skills.map(s => `<span class="skill-tag">${s}</span>`).join('');
      modalThemeBtns.forEach(b => b.classList.toggle('active', b.dataset.theme === theme));
      updateModalIframe(theme, preset);
      themeModal.classList.add('open');
      themeModal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      document.body.classList.add('has-open-modal');
      const closeBtn = themeModal.querySelector('.lx-modal-close');
      if (closeBtn) closeBtn.focus();
    };
    window.openThemePreviewModal = openModal;
    const closeModal = () => {
      themeModal.classList.remove('open');
      themeModal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
      document.body.classList.remove('has-open-modal');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    };
    document.querySelectorAll('.lx-theme-card').forEach(card => {
      card.addEventListener('click', () => openModal(card.dataset.theme, card.dataset.name));
    });
    modalThemeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.theme;
        modalBody.setAttribute('data-theme', theme);
        modalName.textContent = btn.textContent;
        const preset = modalPresets[theme] || modalPresets.minimal;
        if (modalAvatar) modalAvatar.textContent = (preset.name || 'Y').trim().charAt(0).toUpperCase();
        if (modalTitle) modalTitle.textContent = preset.title;
        if (modalDesc) modalDesc.textContent = preset.desc;
        if (modalSkills) modalSkills.innerHTML = preset.skills.map(s => `<span class="skill-tag">${s}</span>`).join('');
        modalThemeBtns.forEach(b => b.classList.toggle('active', b === btn));
        updateModalIframe(theme, preset);
      });
    });

    if (deviceToggleBtns.length) {
      deviceToggleBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          deviceToggleBtns.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          if (modalViewport) {
            modalViewport.style.maxWidth = btn.dataset.width;
          }
        });
      });
    }

    if (modalOpenFullBtn) {
      modalOpenFullBtn.onclick = () => {
        const pathPrefix = location.pathname.includes('/frontend/') ? '/frontend/' : '/';
        window.open(`${pathPrefix}?u=demo&t=${encodeURIComponent(currentModalTheme)}&preview=1`, '_blank');
      };
    }

    if (modalUseThemeBtn) {
      modalUseThemeBtn.onclick = () => {
        const rad = document.querySelector(`#edTplGrid input[value="${currentModalTheme}"]`);
        if (rad) {
          rad.checked = true;
          rad.dispatchEvent(new Event('change', { bubbles: true }));
          const tplSection = document.getElementById('edTplGrid');
          if (tplSection) tplSection.scrollIntoView({ behavior: 'smooth' });
        }
        closeModal();
        if (typeof toast === 'function') toast(`🎨 Switched studio theme to ${currentModalTheme}`);
      };
    }

    themeModal.querySelectorAll('[data-close-modal]').forEach(el => el.addEventListener('click', closeModal));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && themeModal.classList.contains('open')) closeModal();
    });
  }

  // Hero Ambient Canvas Particle Effect
  const initHeroCanvas = () => {
    const canvas = document.getElementById('heroCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = canvas.width = canvas.parentElement.offsetWidth || window.innerWidth;
    let height = canvas.height = canvas.parentElement.offsetHeight || 500;

    const particles = Array.from({ length: 35 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 2 + 1,
      dx: (Math.random() - 0.5) * 0.4,
      dy: (Math.random() - 0.5) * 0.4,
      alpha: Math.random() * 0.5 + 0.2
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      particles.forEach(p => {
        p.x += p.dx;
        p.y += p.dy;
        if (p.x < 0 || p.x > width) p.dx *= -1;
        if (p.y < 0 || p.y > height) p.dy *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(108, 108, 245, ${p.alpha})`;
        ctx.fill();
      });
      requestAnimationFrame(render);
    };
    render();

    window.addEventListener('resize', () => {
      if (canvas.parentElement) {
        width = canvas.width = canvas.parentElement.offsetWidth;
        height = canvas.height = canvas.parentElement.offsetHeight;
      }
    });
  };

  // Motion Theme (Dominique R. style) initialization
  const initMotionTheme = () => {
    const template = document.body.dataset.template;
    const isMotion = template === 'motion';
    const isVisual = ['gallery', 'studio', 'noir'].includes(template);
    if (!isMotion && !isVisual) return;

    const bar = document.getElementById('bar');

    /* Scroll progress bar */
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (max > 0 && bar) {
        bar.style.transform = `scaleX(${scrollY / max})`;
        // Use indigo for visual themes, orange for motion
        const template = document.body.dataset.template;
        const isVisual = ['gallery', 'studio', 'noir'].includes(template);
        if (isVisual) bar.style.background = '#4f46e5';
        else bar.style.background = '#ff4d1c';
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    /* Scroll reveal for .rv and visual theme elements */
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => {
        es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -20px 0px', threshold: 0.01 });
      document.querySelectorAll('.rv').forEach(el => {
        io.observe(el);
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) {
          el.classList.add('in');
        }
      });
      // Visual theme elements (work cards, museum pieces, catalog rows, bloom tiles, atelier cards, cinema cards, arch plates, zine tiles, zen cards, desire cards, lumina cards, vogue plates, filmstrip frames)
      const template = document.body.dataset.template;
      const isVisual = ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo', 'mara'].includes(template);
      if (isVisual) {
        document.querySelectorAll('.work-card, .museum-piece, .cat-row, .bloom-tile, .atelier-card, .cinema-card, .arch-plate, .zine-tile, .zen-card, .desire-card, .lumina-card, .vogue-plate, .filmstrip-frame').forEach(el => {
          io.observe(el);
          const r = el.getBoundingClientRect();
          if (r.top < window.innerHeight && r.bottom > 0) {
            el.classList.add('in');
          }
        });
      }
    } else {
      document.querySelectorAll('.rv').forEach(el => el.classList.add('in'));
    }

    /* Live stats (FCP, Load, DOM, FPS) */
    const setStat = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setStat('s-dom', document.getElementsByTagName('*').length);
    addEventListener('load', () => setTimeout(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      if (nav && nav.loadEventEnd) setStat('s-load', Math.round(nav.loadEventEnd) + ' ms');
    }, 0));
    try {
      new PerformanceObserver(l => {
        for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') setStat('s-fcp', Math.round(e.startTime) + ' ms');
      }).observe({ type: 'paint', buffered: true });
    } catch (e) {}
    let onFPS = false, frames = 0, t0 = 0;
    const tick = t => {
      if (!onFPS) return;
      frames++;
      if (t - t0 >= 1000) { setStat('s-fps', Math.round(frames * 1000 / (t - t0))); frames = 0; t0 = t; }
      requestAnimationFrame(tick);
    };
    const statsEl = document.getElementById('stats');
    if (statsEl) {
      new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !onFPS) { onFPS = true; frames = 0; t0 = performance.now(); requestAnimationFrame(tick); }
        else if (!e.isIntersecting) onFPS = false;
      }).observe(statsEl);
    }

    /* Pointer-following blob & preview */
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
      const blob = document.querySelector('.blob');
      const pv = document.querySelector('.pv');
      const pi = pv?.firstElementChild;
      let tx = innerWidth / 2, ty = innerHeight / 3;
      let bx = tx, by = ty, px = tx, py = ty, raf = 0;
      const loop = () => {
        bx += (tx - bx) * 0.06;
        by += (ty - by) * 0.06;
        if (blob) blob.style.transform = `translate3d(${bx - blob.offsetWidth / 2}px,${by - blob.offsetHeight / 2}px,0)`;
        if (pv) {
          px += (tx - px) * 0.12;
          py += (ty - py) * 0.12;
          pv.style.transform = `translate3d(${px + 24}px,${py - 90}px,0)`;
        }
        raf = (Math.abs(tx - bx) + Math.abs(ty - by) > 0.5) ? requestAnimationFrame(loop) : 0;
      };
      raf = requestAnimationFrame(loop);
      addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; if (!raf) raf = requestAnimationFrame(loop); }, { passive: true });
      document.querySelectorAll('.row').forEach(a => {
        a.addEventListener('pointerenter', () => {
          const g = a.dataset.g || '';
          if (pi && g) {
            if (g.includes('gradient(')) {
              pi.style.background = g;
            } else {
              pi.style.background = '';
              pi.style.backgroundImage = 'url(' + g + ')';
              pi.style.backgroundSize = 'cover';
              pi.style.backgroundPosition = 'center';
            }
          }
          if (pv) pv.classList.add('on');
        });
        a.addEventListener('pointerleave', () => { if (pv) pv.classList.remove('on'); });
      });
    }

    /* Gradient text animation on hero (skip if template already built .w spans) */
    const hero = document.querySelector('#landing .lx-h1, .hero h1');
    if (hero && !hero.querySelector('.w')) {
      const text = hero.textContent;
      hero.innerHTML = text.split(' ').map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
      hero.querySelectorAll('.w').forEach((w, i) => {
        w.style.animationDelay = `${i * 100 + 150}ms`;
      });
    }

    /* Year in footer */
    const yr = document.getElementById('yr') || document.querySelector('.yr');
    if (yr) yr.textContent = new Date().getFullYear();
  };
  window.initMotionTheme = initMotionTheme;

  initMotionTheme();
  initHeroThemeSwitcher();
  initHeroCanvas();

  const resumeUser = getResumeUser();
  const requested = resumeUser || getRequestedUser();
  if (requested) {
    document.body.classList.remove('lx', 'studio', 'ui-admin', 'explore');
    document.body.classList.add('portfolio-view');
    const dash = document.getElementById('dashboardApp');
    if (dash) dash.style.display = 'none';
  } else {
    document.body.classList.remove('portfolio-view');
    document.body.classList.add('lx');
  }
  if (!requested) return; // landing view stays
  document.getElementById('landing').style.display = 'none';
  document.getElementById('app').style.display = '';
  const p = await loadProfile(requested);
  if (!p) { renderNotFound(requested); return; }
  trackProfileView(requested);
  if (resumeUser) { renderResumePage(p); return; }
  if (p.site_type === 'upload') { renderUploadedSite(p); return; }
  const qTpl = (new URLSearchParams(location.search).get('template') || new URLSearchParams(location.search).get('t') || '').toLowerCase();
  const visualThemes = ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo', 'mara'];
  const isVisualTrack = visualThemes.includes(qTpl) || p.track === 'visual' || visualThemes.includes(String(p.template || '').toLowerCase());
  if (isVisualTrack) { renderGallery(p); initMotionTheme(); return; }
  const skill = new URLSearchParams(location.search).get('skill');
  if (location.pathname.startsWith('/skills/') || (skill && !new URLSearchParams(location.search).has('preview'))) {
    window.location.replace('/');
    return;
  }
  renderPortfolio(p);
  initMotionTheme();

  // Browser Back from a work detail returns to the gallery
  window.addEventListener('popstate', async (e) => {
    const s = e.state || {};
    if (requested) {
      const pp = await loadProfile(requested);
      if (!pp) return;
      const qTpl = (new URLSearchParams(location.search).get('template') || new URLSearchParams(location.search).get('t') || '').toLowerCase();
      const visualThemes = ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo', 'mara'];
      const isPpVisual = visualThemes.includes(qTpl) || pp.track === 'visual' || visualThemes.includes(String(pp.template || '').toLowerCase());
      if (s.view === 'work' && typeof s.idx === 'number') {
        renderWorkDetail(pp, s.idx);
        return;
      }
      if (isPpVisual) { renderGallery(pp); return; }
      renderPortfolio(pp);
    }
  });
});

// ============================================================================
// LIVE THEME SHOWCASE STAGE COMPILER & ENGINE
// ============================================================================
window.buildThemeLiveHtml = function(theme, profile) {
  const t = (theme && theme !== 'midnight' ? theme : 'amber').toLowerCase();
  const p = profile || (window.activeUserProfile || (window.modalPresets && window.modalPresets[t]) || {
    name: 'Your Name',
    title: 'Full-Stack Developer & Creator',
    bio: 'Crafting digital products, open-source systems, and interactive experiences.',
    skills: 'React, Node.js, TypeScript, Python, UI/UX',
    projects: [
      { title: 'Project Aurora', desc: 'Real-time analytics engine and visual dashboard', tags: 'React, Node.js', link: '#' },
      { title: 'HyperGraph', desc: 'High-performance distributed graph database', tags: 'Rust, TypeScript', link: '#' }
    ]
  });

  const origin = window.location.origin;
  const basePath = (window.location.pathname.endsWith('/') || window.location.pathname === '')
    ? window.location.pathname
    : window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
  const baseUrl = origin + basePath;

  const pfThemeClass = t === 'bold' ? ' pf-theme-bold' : t === 'clean' ? ' pf-theme-clean' : t === 'vibrant' ? ' pf-theme-vibrant' : (t === 'magazine' || t === 'editorial') ? ' pf-theme-editorial' : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <base href="${baseUrl}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Outfit:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&family=Tajawal:wght@300;400;500;700;800;900&family=Fira+Code:wght@300;400;500;600;700&family=Poppins:wght@300;400;500;600;700;800;900&family=Inter:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Orbitron:wght@500;700;900&family=Rajdhani:wght@500;600;700&family=Archivo+Black&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
  <link rel="stylesheet" href="style.css?v=20261110b">
  <link rel="stylesheet" href="ui.css?v=20261110b">
  <link rel="stylesheet" href="templates.css?v=20261110b">
  <style>
    html {
      height: 100%;
    }
    html, body {
      min-height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden !important;
      pointer-events: none !important;
      user-select: none !important;
      scrollbar-width: none;
    }
    .reveal { opacity: 1 !important; transform: none !important; }
    ::-webkit-scrollbar { display: none; }
    nav .logo, header .pf-brand, .theme-switch, .floating-actions, .nav-links { pointer-events: none !important; }
  </style>
</head>
<body class="portfolio-view${pfThemeClass}" data-template="${t}">
  <div id="app"></div>
  <script src="templates.js?v=20261110b"><\/script>
  <script>
    (function() {
      const p = ${JSON.stringify(p)};
      function render() {
        if (window.PortfoolioTemplates && typeof window.PortfoolioTemplates['${t}'] === 'function') {
          window.PortfoolioTemplates['${t}'](p);
        } else {
          setTimeout(render, 30);
        }
      }
      render();
    })();
  <\/script>
</body>
</html>`;
};

window.renderLiveThemeStage = function(theme, force) {
  const iframe = document.getElementById('themeLiveIframe');
  if (!iframe) return;

  const currentTheme = (theme && theme !== 'midnight' ? theme : 'amber').toLowerCase();
  const meta = (window.PortfoolioThemeCatalog && window.PortfoolioThemeCatalog.getTheme(currentTheme)) || {
    id: currentTheme,
    title: currentTheme.charAt(0).toUpperCase() + currentTheme.slice(1),
    track: 'tech',
    badge: 'PRO'
  };

  // Update Chrome header tags
  const titleEl = document.getElementById('stageThemeTitle');
  if (titleEl) titleEl.textContent = meta.title;

  const badgeEl = document.getElementById('stageThemeBadge');
  if (badgeEl) {
    badgeEl.textContent = meta.badge || 'PRO';
    badgeEl.className = 'stage-badge ' + (meta.badge === 'FEATURED' ? 'stage-badge-featured' : 'stage-badge-pro');
  }

  const trackEl = document.getElementById('stageThemeTrack');
  if (trackEl) trackEl.textContent = (meta.track || 'tech').toUpperCase();

  const urlEl = document.getElementById('stageUrlText');
  const user = (window.activeUserProfile && window.activeUserProfile.username) || 'demo';
  if (urlEl) urlEl.textContent = `https://${user}.portfoolio.me/?theme=${currentTheme}`;

  // Render iframe content
  const overlay = document.getElementById('stageLoadingOverlay');
  if (overlay) overlay.classList.add('active');

  const html = window.buildThemeLiveHtml(currentTheme, window.activeUserProfile);
  iframe.srcdoc = html;

  iframe.onload = () => {
    if (overlay) overlay.classList.remove('active');
  };
};

window.selectThemeLive = function(theme) {
  const t = (theme && theme !== 'midnight' ? theme : 'amber').toLowerCase();

  // Update radio inputs in Studio grid
  const radio = document.querySelector(`#edTplGrid input[name="edtpl"][value="${t}"]`);
  if (radio) {
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Update selected class on cards
  document.querySelectorAll('#edTplGrid .tpl-card, #edTplGrid .dribbble-theme-card').forEach(card => {
    const cardInp = card.querySelector('input[name="edtpl"]');
    if (cardInp && cardInp.value.toLowerCase() === t) {
      card.classList.add('selected');
      card.classList.add('active-theme');
    } else {
      card.classList.remove('selected');
      card.classList.remove('active-theme');
    }
  });

  // Render live stage immediately
  window.renderLiveThemeStage(t);

  if (window.activeUserProfile) {
    window.activeUserProfile.template = t;
  }
};

window.setStageDeviceMode = function(device) {
  const frame = document.getElementById('stageViewportFrame');
  if (!frame) return;

  const valid = ['desktop', 'tablet', 'mobile'].includes(device) ? device : 'desktop';
  frame.setAttribute('data-device-mode', valid);

  document.querySelectorAll('.stage-device-btn').forEach(btn => {
    if (btn.getAttribute('data-device') === valid) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
};

window.refreshLiveThemeStage = function() {
  const selInp = document.querySelector('#edTplGrid input[name="edtpl"]:checked');
  const t = (selInp ? selInp.value : ((window.activeUserProfile && window.activeUserProfile.template && window.activeUserProfile.template !== 'midnight') ? window.activeUserProfile.template : 'amber')).toLowerCase();
  window.renderLiveThemeStage(t, true);
};

window.openCurrentThemeExternal = function() {
  const selInp = document.querySelector('#edTplGrid input[name="edtpl"]:checked');
  const t = (selInp ? selInp.value : ((window.activeUserProfile && window.activeUserProfile.template && window.activeUserProfile.template !== 'midnight') ? window.activeUserProfile.template : 'amber')).toLowerCase();
  const u = (window.activeUserProfile && window.activeUserProfile.username) || 'yourname';
  const previewUrl = `/?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}&preview=1`;
  window.open(previewUrl, '_blank');
};

window.toggleStageFullscreen = function() {
  const stage = document.getElementById('themeLiveStage');
  if (!stage) return;
  const isFs = stage.classList.toggle('fullscreen-mode');
  const icon = document.querySelector('#stageFullscreenBtn i');
  if (icon) {
    icon.className = isFs ? 'fa-solid fa-compress' : 'fa-solid fa-expand';
  }
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const stage = document.getElementById('themeLiveStage');
    if (stage && stage.classList.contains('fullscreen-mode')) {
      window.toggleStageFullscreen();
    }
  }
});

window.copyStageLiveUrl = function() {
  const urlEl = document.getElementById('stageUrlText');
  if (!urlEl) return;
  const url = urlEl.textContent.trim();
  navigator.clipboard.writeText(url).then(() => {
    if (typeof window.toast === 'function') window.toast('✓ Live URL copied to clipboard!');
  }).catch(() => {
    if (typeof window.toast === 'function') window.toast('Copied URL: ' + url);
  });
};

window.initThemeLiveStage = function() {
  const switcher = document.getElementById('stageDeviceSwitcher');
  if (switcher) {
    switcher.querySelectorAll('.stage-device-btn').forEach(btn => {
      btn.onclick = () => window.setStageDeviceMode(btn.getAttribute('data-device'));
    });
  }

  const refreshBtn = document.getElementById('stageRefreshBtn');
  if (refreshBtn) refreshBtn.onclick = () => window.refreshLiveThemeStage();

  const externalBtn = document.getElementById('stageExternalBtn');
  if (externalBtn) externalBtn.onclick = () => window.openCurrentThemeExternal();

  const fsBtn = document.getElementById('stageFullscreenBtn');
  if (fsBtn) fsBtn.onclick = () => window.toggleStageFullscreen();

  const copyBtn = document.getElementById('stageCopyUrlBtn');
  if (copyBtn) copyBtn.onclick = () => window.copyStageLiveUrl();

  // Initial stage render
  const selInp = document.querySelector('#edTplGrid input[name="edtpl"]:checked');
  const initTheme = (selInp ? selInp.value : ((window.activeUserProfile && window.activeUserProfile.template && window.activeUserProfile.template !== 'midnight') ? window.activeUserProfile.template : 'amber')).toLowerCase();
  window.renderLiveThemeStage(initTheme);
};

document.addEventListener('change', (e) => {
  if (e.target && e.target.name === 'edtpl') {
    window.renderLiveThemeStage(e.target.value);
  }
});

window.filterThemeShowcase = function() {
  const searchInput = document.getElementById('themeSearchInput');
  const query = (searchInput ? searchInput.value : '').toLowerCase().trim();

  const isVisual = document.body.classList.contains('visual-user');
  const currentTrack = isVisual ? 'visual' : 'tech';

  const activePill = document.querySelector('#themeFilterPills .filter-pill.active, .filter-pill.active');
  let filter = activePill ? activePill.getAttribute('data-filter') : 'all';
  if (!isVisual && (filter === 'visual' || filter === 'tech')) filter = 'all';
  if (isVisual && (filter === 'tech' || filter === 'visual')) filter = 'all';

  const cards = document.querySelectorAll('#edTplGrid .tpl-card, #edTplGrid .dribbble-theme-card');
  cards.forEach(card => {
    const inp = card.querySelector('input[name="edtpl"]');
    if (!inp) return;
    const theme = inp.value.toLowerCase();
    const meta = (window.PortfoolioThemeCatalog && window.PortfoolioThemeCatalog.getTheme(theme)) || {};
    const cardTrack = card.getAttribute('data-vtrack') || meta.track || 'tech';

    // Strict Track Isolation: developer section NEVER renders or searches visual artist themes
    if (cardTrack !== currentTrack) {
      card.classList.add('theme-card-hidden');
      card.style.display = 'none';
      return;
    }

    let matchesFilter = true;
    if (filter === 'dark') matchesFilter = !!meta.dark;
    else if (filter === 'minimal') matchesFilter = !!(meta.tags && (meta.tags.includes('minimal') || meta.tags.includes('clean')));

    let matchesQuery = true;
    if (query) {
      const title = (meta.title || '').toLowerCase();
      const author = (meta.author && meta.author.name ? meta.author.name : '').toLowerCase();
      const tags = (meta.tags || []).join(' ').toLowerCase();
      matchesQuery = theme.includes(query) || title.includes(query) || author.includes(query) || tags.includes(query);
    }

    const show = matchesFilter && matchesQuery;
    card.classList.toggle('theme-card-hidden', !show);
    card.style.display = show ? 'flex' : 'none';
  });

  const techDivider = document.querySelector('#edTplGrid .theme-grid-divider.tech-divider');
  const visDivider = document.querySelector('#edTplGrid .theme-grid-divider.visual-divider');
  if (techDivider) techDivider.style.display = 'none';
  if (visDivider) visDivider.style.display = 'none';
};

window.initThemeFilterPills = function() {
  const pills = document.querySelectorAll('.filter-pill');
  pills.forEach(pill => {
    pill.onclick = () => {
      pills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      window.filterThemeShowcase();
    };
  });

  const searchInput = document.getElementById('themeSearchInput');
  const clearBtn = document.getElementById('themeSearchClear');
  if (searchInput) {
    searchInput.oninput = () => {
      if (clearBtn) clearBtn.style.display = searchInput.value ? 'block' : 'none';
      window.filterThemeShowcase();
    };
  }
  if (clearBtn) {
    clearBtn.onclick = () => {
      if (searchInput) searchInput.value = '';
      clearBtn.style.display = 'none';
      window.filterThemeShowcase();
    };
  }
};

window.sortThemeShowcase = function(sortBy) {
  const grid = document.getElementById('edTplGrid');
  if (!grid) return;
  const cards = Array.from(grid.children);

  cards.sort((a, b) => {
    const valA = a.querySelector('input[name="edtpl"]')?.value || '';
    const valB = b.querySelector('input[name="edtpl"]')?.value || '';
    const metaA = (window.PortfoolioThemeCatalog && window.PortfoolioThemeCatalog.getTheme(valA)) || {};
    const metaB = (window.PortfoolioThemeCatalog && window.PortfoolioThemeCatalog.getTheme(valB)) || {};

    if (sortBy === 'likes') {
      return (metaB.likes || 0) - (metaA.likes || 0);
    } else if (sortBy === 'name') {
      return (metaA.title || valA).localeCompare(metaB.title || valB);
    }
    return 0;
  });

  cards.forEach(c => grid.appendChild(c));
};

window.handleThemeLikeClick = function(themeId, btnElement) {
  if (!window.PortfoolioThemeCatalog) return;
  const isNowLiked = window.PortfoolioThemeCatalog.toggleLikeTheme(themeId);
  const countEl = btnElement.querySelector('.like-count');

  if (countEl) {
    const count = window.PortfoolioThemeCatalog.getLikesCount(themeId);
    countEl.textContent = count;
  }

  if (isNowLiked) {
    btnElement.classList.add('liked');
    const icon = btnElement.querySelector('i');
    if (icon) icon.className = 'fa-solid fa-heart';
  } else {
    btnElement.classList.remove('liked');
    const icon = btnElement.querySelector('i');
    if (icon) icon.className = 'fa-regular fa-heart';
  }
};

const skillsInp = document.getElementById('edSkills');
if (skillsInp) {
  skillsInp.addEventListener('input', () => {
    if (window.activeUserProfile) {
      window.activeUserProfile.skills = skillsInp.value;
    }
  });
}

// Debounce search handler for high-performance fluid typing
let searchDebounceTimer = null;
window.debouncedFilterThemeShowcase = function() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    if (typeof window.filterThemeShowcase === 'function') {
      window.filterThemeShowcase();
    }
  }, 120);
};

// Interactive FAQ Accordion handler for landing page
document.addEventListener('DOMContentLoaded', () => {
  const faqAccordion = document.getElementById('faqAccordion');
  if (faqAccordion) {
    faqAccordion.addEventListener('click', (e) => {
      const qBtn = e.target.closest('.faq-question');
      if (!qBtn) return;
      const item = qBtn.closest('.faq-item');
      if (!item) return;
      const isActive = item.classList.contains('active');
      
      // Close other accordion items
      faqAccordion.querySelectorAll('.faq-item').forEach(i => {
        i.classList.remove('active');
        const b = i.querySelector('.faq-question');
        if (b) b.setAttribute('aria-expanded', 'false');
      });
      
      // Toggle selected item
      if (!isActive) {
        item.classList.add('active');
        qBtn.setAttribute('aria-expanded', 'true');
      }
    });
  }
});
