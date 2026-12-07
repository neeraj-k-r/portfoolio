import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Auth state synchronization and configuration tests', async (t) => {
  const indexHtml = fs.readFileSync('frontend/index.html', 'utf8');
  const netlifyToml = fs.readFileSync('netlify.toml', 'utf8');
  const workerJs = fs.readFileSync('backend/worker.js', 'utf8');
  const uiCss = fs.readFileSync('frontend/ui.css', 'utf8');

  await t.test('All #auth nav and CTA links call setAuthMode', () => {
    // Both desktop and mobile login links should call setAuthMode('login')
    assert.match(indexHtml, /<a href="#auth" onclick="setAuthMode\('login'\)" class="nav-link">Log in<\/a>/);
    assert.match(indexHtml, /<a href="#auth" onclick="setAuthMode\('login'\)" class="lx-login">Log in<\/a>/);
    assert.match(indexHtml, /<a href="#auth" onclick="setAuthMode\('signup'\)" class="lx-btn">Claim yours/);
  });

  await t.test('Auth tabs have inline onclick and proper accessibility attributes', () => {
    assert.match(indexHtml, /id="tabSignup"[^>]*onclick="setAuthMode\('signup'\)"/);
    assert.match(indexHtml, /id="tabLogin"[^>]*onclick="setAuthMode\('login'\)"/);
    assert.match(indexHtml, /id="authGoIcon"/);
  });

  await t.test('setAuthMode strictly synchronizes tabs, icon, and button label', () => {
    assert.match(indexHtml, /currentAuthMode = \(mode === 'login'\) \? 'login' : 'signup';/);
    assert.match(indexHtml, /label\.textContent = currentAuthMode === 'signup' \? 'Create account' : 'Log in';/);
    assert.match(indexHtml, /icon\.className = currentAuthMode === 'signup' \? 'fa-solid fa-user-plus' : 'fa-solid fa-right-to-bracket';/);
  });

  await t.test('authGoBtn finally block never desynchronizes button label via origLabel', () => {
    // origLabel must not be present in index.html auth submission
    assert.doesNotMatch(indexHtml, /const origLabel/);
    assert.match(indexHtml, /finally\s*\{[\s\S]*?label\.textContent = currentAuthMode === 'signup' \? 'Create account' : 'Log in';/);
  });

  await t.test('Invalid credentials error provides inline switch to Sign Up', () => {
    assert.match(indexHtml, /<button type="button" onclick="setAuthMode\(\\'signup\\'\)" class="auth-inline-switch-btn">Click here to Sign Up<\/button>/);
  });

  await t.test('ui.css has auth-inline-switch-btn styles', () => {
    assert.match(uiCss, /\.lx-auth-card \.auth-inline-switch-btn/);
  });

  await t.test('Starter profile is auto-created in database on signup', () => {
    assert.match(indexHtml, /starterProfile\s*=\s*\{/);
    assert.match(indexHtml, /await cloudSaveProfile\(starterProfile\)/);
  });

  await t.test('Forgot password button and password reset helpers are present', () => {
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.match(indexHtml, /id="authForgotBtn"/);
    assert.match(indexHtml, /checkPasswordRecovery/);
    assert.match(supabaseConfigJs, /async function cloudResetPassword/);
    assert.match(supabaseConfigJs, /async function cloudUpdatePassword/);
  });

  await t.test('Boot check restores session for any logged in Supabase user', () => {
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.match(supabaseConfigJs, /const \{ data: \{ user \} \} = await sb\.auth\.getUser\(\);/);
    assert.match(supabaseConfigJs, /showAppRole\('user', user\.email, p\);/);
  });

  await t.test('Database schema includes handle_new_user trigger', () => {
    const schemaSql = fs.readFileSync('backend/supabase-schema.sql', 'utf8');
    assert.match(schemaSql, /create or replace function public\.handle_new_user\(\)/);
    assert.match(schemaSql, /create trigger on_auth_user_created/);
  });

  await t.test('Database schema uses username as primary key and user_id as unique', () => {
    const schemaSql = fs.readFileSync('backend/supabase-schema.sql', 'utf8');
    assert.match(schemaSql, /username text primary key/);
    assert.match(schemaSql, /user_id uuid not null unique references auth\.users\(id\)/);
  });

  await t.test('Frontend does not have hardcoded TAKEN_USERNAMES array', () => {
    const appJs = fs.readFileSync('frontend/app.js', 'utf8');
    assert.doesNotMatch(appJs, /TAKEN_USERNAMES/);
  });

  await t.test('Supabase config provides cloudCheckUsernameTaken and onConflict username', () => {
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.match(supabaseConfigJs, /async function cloudCheckUsernameTaken/);
    assert.match(supabaseConfigJs, /onConflict:\s*'username'/);
  });

  await t.test('Terms of Service page, signup checkbox, and database persistence exist', () => {
    const schemaSql = fs.readFileSync('backend/supabase-schema.sql', 'utf8');
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.ok(fs.existsSync('frontend/terms.html'), 'frontend/terms.html must exist');
    assert.match(indexHtml, /id="authTermsCheck"/);
    assert.match(indexHtml, /id="authTermsGroup"/);
    assert.match(indexHtml, /id="termsConsentModal"/);
    assert.match(indexHtml, /id="termsModalAcceptBtn"/);
    assert.match(indexHtml, /maybePromptTermsAcceptance/);
    assert.match(indexHtml, /href="\/terms"/);
    assert.match(schemaSql, /terms_accepted boolean default false/);
    assert.match(schemaSql, /terms_accepted_at timestamptz/);
    assert.match(schemaSql, /terms_version text default ''/);
    assert.match(supabaseConfigJs, /terms_accepted:/);
    assert.match(supabaseConfigJs, /terms_accepted_at:/);
    assert.match(supabaseConfigJs, /terms_version:/);
    assert.match(supabaseConfigJs, /async function cloudAcceptTerms/);
    assert.match(supabaseConfigJs, /async function cloudHasAcceptedTerms/);
  });

  await t.test('Self-service Delete Account modal requires password confirmation and deletes auth/profile', () => {
    const schemaSql = fs.readFileSync('backend/supabase-schema.sql', 'utf8');
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.match(indexHtml, /id="openDeleteAccountBtn"/);
    assert.match(indexHtml, /id="deleteAccountModal"/);
    assert.match(indexHtml, /id="deleteAccountPassword"/);
    assert.match(indexHtml, /id="deleteAccountConfirmBtn"/);
    assert.match(indexHtml, /cloudDeleteOwnAccount/);
    assert.match(supabaseConfigJs, /async function cloudDeleteOwnAccount/);
    assert.match(supabaseConfigJs, /signInWithPassword/);
    assert.match(schemaSql, /create or replace function public\.delete_own_account\(\)/);
  });

  await t.test('Public profile reads exclude private email/phone/user_id via public_profiles view', () => {
    const schemaSql = fs.readFileSync('backend/supabase-schema.sql', 'utf8');
    const supabaseConfigJs = fs.readFileSync('backend/supabase-config.js', 'utf8');
    assert.doesNotMatch(schemaSql, /for select using \(true\)/);
    assert.match(schemaSql, /for select using \(auth\.uid\(\) = user_id or is_admin\(\)\)/);
    assert.match(schemaSql, /create or replace view public\.public_profiles as/);
    assert.match(schemaSql, /create or replace function public\.is_username_taken/);
    const viewMatch = schemaSql.match(/create or replace view public\.public_profiles as([\s\S]*?)from public\.profiles/);
    assert.ok(viewMatch, 'public_profiles view SQL found');
    assert.doesNotMatch(viewMatch[1], /\bemail\b|\bphone\b|\buser_id\b|\bterms_accepted/);
    assert.match(supabaseConfigJs, /public_profiles/);
    assert.match(supabaseConfigJs, /is_username_taken/);
  });

  await t.test('Frontend XSS helpers, upload iframe sandbox, and netlify.toml hardening are active', () => {
    const netlifyToml = fs.readFileSync('netlify.toml', 'utf8');
    assert.match(indexHtml, /'&': '&amp;'/);
    assert.match(indexHtml, /'<': '&lt;'/);
    assert.match(indexHtml, /function safeUrl\(u/);
    const uploadIframe = indexHtml.match(/<iframe[^>]*id="uploadPreview"[^>]*>/);
    assert.ok(uploadIframe, 'uploadPreview iframe exists');
    assert.doesNotMatch(uploadIframe[0], /allow-same-origin/);
    assert.match(netlifyToml, /Access-Control-Allow-Origin = "https:\/\/portfoolio\.me"/);
    assert.match(netlifyToml, /from = "\/server\.mjs"/);
    assert.match(netlifyToml, /from = "\/scratch\/\*"/);
    assert.match(netlifyToml, /Cross-Origin-Opener-Policy = "same-origin-allow-popups"/);
  });

  await t.test('index.html inline script compiles cleanly without syntax errors', () => {
    const scriptMatch = indexHtml.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
    assert.ok(scriptMatch, 'Main script tag found');
    assert.doesNotThrow(() => {
      new Function(scriptMatch[1]);
    }, 'Main script tag must have valid syntax');
  });
});

