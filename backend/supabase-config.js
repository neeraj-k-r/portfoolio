/* portfoolio.me — cloud backend (Supabase). Paste your project values below to go live. */
const PORTFOOLIO_SUPABASE_URL = 'https://oorcivmymcokbjiawkig.supabase.co';
const PORTFOOLIO_SUPABASE_ANON_KEY = 'sb_publishable_u3HhZlncnGcg_UBT4G3N-Q_3uE5Qh63';
// Superadmin: this email can approve users from the site's admin panel. No Supabase emails needed.
const PORTFOOLIO_SUPERADMIN_EMAIL = 'portfoolio.me@gmail.com';

let _cloud = null;
function cloudEnabled() {
  return PORTFOOLIO_SUPABASE_URL.startsWith('https://') && PORTFOOLIO_SUPABASE_ANON_KEY.length > 40;
}
function cloud() {
  if (!cloudEnabled()) return null;
  if (!_cloud) {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      console.error('Supabase library not loaded: window.supabase.createClient is undefined');
      return null;
    }
    _cloud = window.supabase.createClient(PORTFOOLIO_SUPABASE_URL, PORTFOOLIO_SUPABASE_ANON_KEY);
  }
  return _cloud;
}
function normRow(r) {
  // DB uses snake_case, app uses camelCase — keep both in sync so a save
  // never wipes a newly uploaded photo (and every renderer finds it).
  if (!r) return r;
  if (typeof r.avatar_url !== 'undefined' && !r.avatarUrl) r.avatarUrl = r.avatar_url || '';
  if (r.avatarUrl && !r.avatar_url) r.avatar_url = r.avatarUrl || '';
  if (typeof r.show_instagram === 'boolean' && typeof r.showInstagram === 'undefined') r.showInstagram = r.show_instagram;
  if (typeof r.showInstagram === 'boolean' && typeof r.show_instagram === 'undefined') r.show_instagram = r.showInstagram;
  if (typeof r.show_pet === 'boolean' && typeof r.showPet === 'undefined') r.showPet = r.show_pet;
  if (typeof r.showPet === 'boolean' && typeof r.show_pet === 'undefined') r.show_pet = r.showPet;
  if (r.pet_greeting && !r.petGreeting) r.petGreeting = r.pet_greeting;
  if (r.petGreeting && !r.pet_greeting) r.pet_greeting = r.petGreeting;
  if (r.pet_type && !r.petType) r.petType = r.pet_type;
  if (r.petType && !r.pet_type) r.pet_type = r.petType;
  if (r.resume && typeof r.resume === 'object' && Array.isArray(r.resume.services) && (!r.services || !r.services.length)) {
    r.services = r.resume.services;
  }
  // Self-heal legacy rows: a visual-only template implies the visual track
  // (e.g. claims stored before the track column existed). Every reader routes
  // on track, so heal here to fix dashboards, portfolios and galleries at once.
  if (r.track !== 'visual' && ['gallery', 'studio', 'noir', 'museum', 'catalog', 'bloom', 'motion', 'atelier', 'cinema', 'arch', 'zine', 'zen', 'desire', 'lumina', 'vogue', 'filmstrip', 'biennale', 'pavilion', 'documenta', 'triennale', 'sketchbook', 'salon', 'illustra', 'techno', 'analog', 'mythos', 'lo'].includes(String(r.template || '').toLowerCase())) r.track = 'visual';
  if (r.track !== 'visual') r.track = 'tech';
  if (!Array.isArray(r.works)) r.works = [];
  return r;
}
function getAvatar(p) {
  return (p && (p.avatarUrl || p.avatar_url)) || '';
}
// Instagram visibility: explicit false (either key) hides it; default is show
// so existing profiles without the flag keep current behavior.
function shouldShowInsta(p) {
  if (!p || !p.instagram) return false;
  if (p.showInstagram === false || p.show_instagram === false) return false;
  return true;
}
function getShowInstagram(p) {
  if (!p) return true;
  if (p.showInstagram === false || p.show_instagram === false) return false;
  return true;
}
async function cloudGetProfile(username) {
  const sb = cloud(); if (!sb) return null;
  const u = String(username).toLowerCase();
  const pub = await sb.from('public_profiles').select('*').eq('username', u).maybeSingle();
  if (!pub.error) return normRow(pub.data) || null;
  const { data } = await sb.from('profiles').select('*').eq('username', u).eq('status', 'approved').maybeSingle();
  return normRow(data) || null;
}
async function cloudCheckUsernameTaken(username) {
  const sb = cloud();
  const u = String(username || '').toLowerCase().trim();
  if (!u) return true;
  if (!sb) return false;
  try {
    const rpcRes = await sb.rpc('is_username_taken', { u });
    if (!rpcRes.error && typeof rpcRes.data === 'boolean') return rpcRes.data;
    const pubRes = await sb.from('public_profiles').select('username').eq('username', u).maybeSingle();
    if (!pubRes.error) return !!pubRes.data;
    const { data } = await sb.from('profiles').select('username').eq('username', u).maybeSingle();
    return !!data;
  } catch (e) {
    return false;
  }
}
function isMissingColumnError(err) {
  const msg = String((err && err.message) || err || '');
  return /could not find the '.+' column/i.test(msg) || String((err && err.code) || '') === 'PGRST204';
}
function needsSchemaUpgradeMessage() {
  return 'Database not upgraded: run backend/supabase-schema.sql in the Supabase SQL Editor (adds site_type / site_path / portfolio-sites bucket), then retry.';
}
async function cloudSaveProfile(p) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new Error('not-logged-in');
  // New columns may not exist yet if the owner never re-ran supabase-schema.sql.
  // Try the full lookup first, then fall back to status-only so saves never break.
  let existing = null;
  const full = await sb.from('profiles').select('status,site_type,site_path,show_instagram,terms_accepted,terms_accepted_at,terms_version').eq('user_id', user.id).maybeSingle();
  if (!full.error) existing = full.data;
  else if (isMissingColumnError(full.error)) {
    const core = await sb.from('profiles').select('status').eq('user_id', user.id).maybeSingle();
    if (!core.error) existing = core.data;
  } else if (full.data) existing = full.data;
  const row = {
    user_id: user.id, username: p.username.toLowerCase(), name: p.name, title: p.title,
    tagline: p.tagline, email: user.email, phone: p.phone, location: p.location,
    github: p.github, linkedin: p.linkedin, instagram: p.instagram || '', template: (p.template && p.template !== 'midnight') ? p.template : 'amber',
    avatar_url: getAvatar(p),
    skills: p.skills || [], projects: p.projects || [], available: p.available !== false,
    experience: Array.isArray(p.experience) ? p.experience.slice(0, 20) : [],
    education: Array.isArray(p.education) ? p.education.slice(0, 10) : [],
    certifications: Array.isArray(p.certifications) ? p.certifications.slice(0, 10) : [],
    track: (p.track === 'visual' || p.track === 'tech') ? p.track : ((existing && existing.track === 'visual') ? 'visual' : 'tech'),
    works: Array.isArray(p.works) ? p.works.slice(0, 30) : [],
    about_story: typeof p.about_story === 'string' ? p.about_story : (p.about && typeof p.about.story === 'string' ? p.about.story : ''),
    about_headline: typeof p.about_headline === 'string' ? p.about_headline : (p.about && typeof p.about.headline === 'string' ? p.about.headline : ''),
    about_badge: typeof p.about_badge === 'string' ? p.about_badge : (p.about && typeof p.about.badge === 'string' ? p.about.badge : ''),
    about_origin: typeof p.about_origin === 'string' ? p.about_origin : (p.about && typeof p.about.origin === 'string' ? p.about.origin : ''),
    about_stats: Array.isArray(p.about_stats) ? p.about_stats.slice(0, 8) : (p.about && Array.isArray(p.about.stats) ? p.about.stats.slice(0, 8) : []),
    resume: (p.resume && typeof p.resume === 'object')
      ? { ...p.resume, services: Array.isArray(p.services) ? p.services.slice(0, 20) : (p.resume.services || []) }
      : (Array.isArray(p.services) ? { services: p.services.slice(0, 20) } : {}),
    status: (existing && existing.status) || 'approved',
    // prebuilt-upload hosting: explicit value on p wins, else keep what is live
    site_type: p.site_type || (existing && existing.site_type) || 'builder',
    site_path: (typeof p.site_path === 'string' ? p.site_path : (existing && existing.site_path)) || '',
    // instagram visibility toggle (default true; explicit false wins, else keep live)
    show_instagram: (p.showInstagram === false || p.show_instagram === false) ? false
      : (p.showInstagram === true || p.show_instagram === true) ? true
      : (existing && typeof existing.show_instagram === 'boolean' ? existing.show_instagram : true),
    // desktop companion pet toggle & custom greeting
    show_pet: (p.showPet === true || p.show_pet === true) ? true
      : (p.showPet === false || p.show_pet === false) ? false
      : (existing && typeof existing.show_pet === 'boolean' ? existing.show_pet : false),
    pet_greeting: (typeof p.petGreeting === 'string' ? p.petGreeting : (typeof p.pet_greeting === 'string' ? p.pet_greeting : (existing && existing.pet_greeting))) || '',
    pet_type: (typeof p.petType === 'string' ? p.petType : (typeof p.pet_type === 'string' ? p.pet_type : (existing && existing.pet_type))) || 'goku',
    terms_accepted: Boolean(
      p.terms_accepted === true ||
      (existing && existing.terms_accepted === true) ||
      (user.user_metadata && user.user_metadata.terms_accepted === true)
    ),
    terms_accepted_at: p.terms_accepted_at ||
      (existing && existing.terms_accepted_at) ||
      (user.user_metadata && user.user_metadata.terms_accepted_at) ||
      null,
    terms_version: p.terms_version ||
      (existing && existing.terms_version) ||
      (user.user_metadata && user.user_metadata.terms_version) ||
      '',
  };
  if (p.site_type === 'upload') row.site_updated_at = new Date().toISOString();
  const res = await sb.from('profiles').upsert(row, { onConflict: 'username' });
  if (!res.error) return row;
  // Older DB missing the newest columns (resume/upload set): PostgREST rejects
  // the whole upsert, which would lose ALL edits. Retry once with core fields
  // only — a partial save beats no save. Owner fix: re-run supabase-schema.sql.
  if (isMissingColumnError(res.error)) {
    const { experience, education, certifications, resume, site_type, site_path, site_updated_at, show_instagram, show_pet, pet_greeting, pet_type, track, works, about_story, about_headline, about_badge, about_origin, about_stats, terms_accepted, terms_accepted_at, terms_version, ...core } = row;
    const retry = await sb.from('profiles').upsert(core, { onConflict: 'username' });
    if (!retry.error) return { ...core, _partial: true };
  }
  throw res.error;
}

// ---- Prebuilt portfolio hosting (Supabase Storage, bucket: portfolio-sites) ----
// Layout: sites/<username>/<relative path>  (index.html required at root)
const PORTFOOLIO_SITES_BUCKET = 'portfolio-sites';
function siteStoragePrefix(username) {
  return 'sites/' + String(username || '').toLowerCase();
}
function sitePublicUrl(username, relPath) {
  if (!cloudEnabled()) return null;
  const rel = String(relPath || 'index.html').replace(/^\/+/, '');
  return PORTFOOLIO_SUPABASE_URL + '/storage/v1/object/public/' +
    PORTFOOLIO_SITES_BUCKET + '/' + siteStoragePrefix(username) + '/' + rel;
}
function guessContentType(path) {
  const ext = String(path || '').split('.').pop().toLowerCase().split('?')[0];
  const map = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript',
    json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
    jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4', txt: 'text/plain' };
  return map[ext] || 'application/octet-stream';
}
async function cloudUploadSiteFiles(username, files) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const u = String(username || '').toLowerCase();
  if (!u) throw new Error('no-username');
  const prefix = siteStoragePrefix(u);
  for (const f of files) {
    const rel = String(f.path || '').replace(/^\/+/, '');
    if (!rel || rel.includes('..')) throw new Error('bad-path: ' + rel);
    const { error } = await sb.storage.from(PORTFOOLIO_SITES_BUCKET)
      .upload(prefix + '/' + rel, f.blob, { upsert: true, contentType: f.contentType || guessContentType(rel) });
    if (error) {
      const msg = String(error.message || '');
      if (/bucket not found|bucket.*does not exist|row-level security|policy|unauthorized/i.test(msg))
        throw new Error(msg + ' — owner must run backend/supabase-schema.sql (creates the portfolio-sites bucket + policies), then retry.');
      throw error;
    }
  }
  // mark profile as upload-hosted
  const { data: { user } } = await sb.auth.getUser();
  if (user) {
    const { error } = await sb.from('profiles').update({
      site_type: 'upload', site_path: prefix + '/index.html', site_updated_at: new Date().toISOString(),
    }).eq('user_id', user.id);
    if (error) {
      if (isMissingColumnError(error)) throw new Error(needsSchemaUpgradeMessage());
      throw error;
    }
  }
  return prefix + '/index.html';
}
async function cloudSetSiteTypeUpload(username, on) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new Error('not-logged-in');
  const patch = on
    ? { site_type: 'upload', site_path: siteStoragePrefix(username) + '/index.html', site_updated_at: new Date().toISOString() }
    : { site_type: 'builder' };
  const { error } = await sb.from('profiles').update(patch).eq('user_id', user.id);
  if (error) {
    // Reverting to the builder theme must always work: if the DB was never
    // upgraded, there is no upload state to clear — treat as already-builder.
    if (!on && isMissingColumnError(error)) return { site_type: 'builder' };
    if (isMissingColumnError(error)) throw new Error(needsSchemaUpgradeMessage());
    throw error;
  }
  return patch;
}
async function cloudDeleteSite(username) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const u = String(username || '').toLowerCase();
  const prefix = siteStoragePrefix(u);
  // list + remove in chunks (storage has no recursive delete)
  let removed = 0;
  async function wipe(dir) {
    const { data, error } = await sb.storage.from(PORTFOOLIO_SITES_BUCKET).list(dir, { limit: 100 });
    if (error) throw error;
    for (const e of (data || [])) {
      if (!e || !e.name) continue;
      const full = dir + '/' + e.name;
      if (e.id == null) { await wipe(full); } // folder placeholder
      else {
        const { error: rerr } = await sb.storage.from(PORTFOOLIO_SITES_BUCKET).remove([full]);
        if (rerr) throw rerr;
        removed++;
      }
    }
  }
  await wipe(prefix);
  const { data: { user } } = await sb.auth.getUser();
  if (user) {
    const { error } = await sb.from('profiles').update({ site_type: 'builder', site_path: '' }).eq('user_id', user.id);
    // Ignore missing-column: DB without the upgrade is already effectively 'builder'.
    if (error && !isMissingColumnError(error)) throw error;
  }
  return removed;
}
async function cloudSignUp(email, password, metadata) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const opts = (metadata && typeof metadata === 'object') ? { email, password, options: { data: metadata } } : { email, password };
  const { data, error } = await sb.auth.signUp(opts);
  if (error) throw error;
  return data; // data.session is null when email confirmation is ON — user must click inbox link, then log in
}
async function cloudSignIn(email, password) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}
async function cloudResetPassword(email) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://portfoolio.me';
  const { data, error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: origin + '/#auth',
  });
  if (error) throw error;
  return data;
}
async function cloudUpdatePassword(password) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { data, error } = await sb.auth.updateUser({ password });
  if (error) throw error;
  return data;
}
async function cloudHasAcceptedTerms(profile) {
  if (profile && profile.terms_accepted === true) return true;
  const sb = cloud();
  if (!sb) return false;
  try {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return false;
    if (user.user_metadata && user.user_metadata.terms_accepted === true) return true;
    const { data } = await sb.from('profiles').select('terms_accepted').eq('user_id', user.id).maybeSingle();
    if (data && data.terms_accepted === true) return true;
  } catch (e) {}
  return false;
}
async function cloudAcceptTerms(version = '2026-11-28', profile = null) {
  const acceptedAt = new Date().toISOString();
  const payload = { terms_accepted: true, terms_accepted_at: acceptedAt, terms_version: version };
  const sb = cloud();
  if (!sb) return payload;
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return payload;
  try {
    await sb.auth.updateUser({ data: payload });
  } catch (e) {}
  try {
    const upd = await sb.from('profiles').update(payload).eq('user_id', user.id);
    if (upd.error && isMissingColumnError(upd.error)) {
      // Schema not yet migrated; auth user_metadata still persists acceptance
    }
  } catch (e) {}
  if (profile && typeof profile === 'object') {
    profile.terms_accepted = true;
    profile.terms_accepted_at = acceptedAt;
    profile.terms_version = version;
  }
  return payload;
}
async function cloudMyProfile() {
  const sb = cloud(); if (!sb) return null;
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from('profiles').select('*').eq('user_id', user.id).maybeSingle();
  return normRow(data) || null;
}
async function cloudIsAdmin() {
  const sb = cloud(); if (!sb) return false;
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  if ((user.email || '').toLowerCase() === PORTFOOLIO_SUPERADMIN_EMAIL) return true;
  const { data } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  return !!data;
}
async function cloudPending() {
  const sb = cloud(); if (!sb) return [];
  const { data, error } = await sb.from('profiles').select('username,name,title,email,created_at').eq('status', 'pending').order('created_at');
  if (error) throw error;
  return data || [];
}
async function cloudListProfiles() {
  const sb = cloud(); if (!sb) return [];
  const cols = 'username,name,title,avatar_url,template,track,location,featured';
  const pub = await sb.from('public_profiles').select(cols).order('created_at', { ascending: false }).limit(200);
  if (!pub.error) return pub.data || [];
  const { data, error } = await sb.from('profiles').select(cols).eq('status', 'approved').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return data || [];
}
async function cloudSetStatus(username, status) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { error } = await sb.from('profiles').update({ status }).eq('username', String(username).toLowerCase());
  if (error) throw error;
}
async function cloudDeleteProfile(username) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  const { error } = await sb.from('profiles').delete().eq('username', String(username).toLowerCase());
  if (error) throw error;
}
async function cloudDeleteOwnAccount(password, username) {
  const sb = cloud(); if (!sb) throw new Error('cloud-off');
  if (!password || !String(password).length) throw new Error('Password is required to delete your account.');
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !user.email) throw new Error('Not logged in.');
  const { error: authErr } = await sb.auth.signInWithPassword({ email: user.email, password });
  if (authErr) throw new Error('Incorrect password. Please check your password and try again.');
  if (username) {
    try { await cloudDeleteSite(username); } catch {}
  }
  const { error: profErr } = await sb.from('profiles').delete().eq('user_id', user.id);
  if (profErr) throw profErr;
  try { await sb.rpc('delete_own_account'); } catch {}
  try { await sb.auth.signOut(); } catch {}
  return true;
}

// Boot check: wait for DOM and supabase config to be ready, then check auth state
if (typeof window !== 'undefined') {
  const restoreCloudSession = async (user) => {
    if (!user) return;
    if (typeof currentUserRole !== 'undefined' && currentUserRole) return;
    if (await cloudIsAdmin()) {
      showAppRole('admin', PORTFOOLIO_SUPERADMIN_EMAIL);
      return;
    }
    const p = await cloudMyProfile();
    editingCloudSession = true;
    showAppRole('user', user.email, p);
  };

  window.addEventListener('DOMContentLoaded', async () => {
    try {
      if (typeof cloudEnabled === 'function' && cloudEnabled()) {
        const sb = cloud();
        if (!sb) return;
        const { data: { user } } = await sb.auth.getUser();
        if (user) {
          await restoreCloudSession(user);
        }
        sb.auth.onAuthStateChange(async (event, session) => {
          if (event === 'SIGNED_IN' && session && session.user) {
            try { await restoreCloudSession(session.user); } catch {}
          }
        });
      }
    } catch (e) {
      console.warn('Boot auth check:', e);
    }
  });
}
