import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppDB, LOCAL_DB_NAME, currentUserId, db, onLocalWrite, switchDatabase, type StoredRecord } from './db';

/**
 * Accounts + cloud sync with Supabase.
 *
 * - Not configured → the app works locally only (one shared local database).
 * - Configured → a sign-in screen is shown. Each account has its own local
 *   database on the device and its own rows in the `records` table (protected
 *   by Row Level Security), so several people can use the app — even on the
 *   same browser — and each can sign in from any device.
 * - Local changes are pushed, remote changes pulled; last write wins.
 */

const LS_URL = 'supabase.url';
const LS_KEY = 'supabase.anonKey';

export function getSupabaseConfig() {
  const url = localStorage.getItem(LS_URL) || import.meta.env.VITE_SUPABASE_URL || '';
  const key = localStorage.getItem(LS_KEY) || import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  return { url: normalizeSupabaseUrl(url), key: key.trim(), fromEnv: !localStorage.getItem(LS_URL) && !!import.meta.env.VITE_SUPABASE_URL };
}

/** Keeps only "https://<ref>.supabase.co": copied URLs often carry "/rest/v1/", which breaks sign-in ("Invalid path specified in request URL"). */
export function normalizeSupabaseUrl(raw: string) {
  const s = (raw || '').trim().replace(/^["']|["']$/g, '');
  if (!s) return '';
  try { return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).origin; } catch { return s.replace(/\/+$/, ''); }
}

export function saveSupabaseConfig(url: string, key: string) {
  const k = key.trim();
  if (/^sb_secret_/i.test(k) || /service_role/i.test(atobSafe(k.split('.')[1] || ''))) throw new Error('هذا مفتاح سري (secret / service_role). لا تستخدمه في المتصفح أبدًا؛ استخدم المفتاح العام (Publishable أو anon).');
  if (url) localStorage.setItem(LS_URL, normalizeSupabaseUrl(url)); else localStorage.removeItem(LS_URL);
  if (k) localStorage.setItem(LS_KEY, k); else localStorage.removeItem(LS_KEY);
  client = null;
}

function atobSafe(s: string) { try { return atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; } }

let client: SupabaseClient | null = null;
export function getClient(): SupabaseClient | null {
  if (client) return client;
  const { url, key } = getSupabaseConfig();
  if (!url || !key) return null;
  try {
    // PKCE: e-mail links come back as "?code=…", which does not clash with the app's hash routes.
    client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
  } catch { client = null; }
  return client;
}

/* ------------------------------------------------------------------ auth */

export interface AuthState {
  configured: boolean;
  ready: boolean; // initial session known
  user: { id: string; email: string } | null;
  recovery: boolean; // opened a password-reset link → must set a new password
  isAdmin: boolean; // listed in public.admins (see migration 002)
}
let auth: AuthState = { configured: false, ready: false, user: null, recovery: false, isAdmin: false };
const authListeners = new Set<(s: AuthState) => void>();
export const subscribeAuth = (fn: (s: AuthState) => void) => { authListeners.add(fn); fn(auth); return () => { authListeners.delete(fn); }; };
const setAuth = (p: Partial<AuthState>) => { auth = { ...auth, ...p }; authListeners.forEach((fn) => fn(auth)); };

/* ------------------------------------------------------------------ sync state */

export type SyncState = { status: 'off' | 'signedOut' | 'idle' | 'syncing' | 'error'; message?: string; lastSync?: number; email?: string };
let state: SyncState = { status: 'off' };
const listeners = new Set<(s: SyncState) => void>();
export const subscribeSync = (fn: (s: SyncState) => void) => { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; };
const setState = (s: Partial<SyncState>) => { state = { ...state, ...s }; listeners.forEach((fn) => fn(state)); };

const lastPullKey = (uid: string) => `sync.lastPull.${uid}`;

let running = false;
let pending = false;
export async function syncNow(): Promise<void> {
  const c = getClient();
  if (!c) { setState({ status: 'off' }); return; }
  const { data: { session } } = await c.auth.getSession();
  if (!session) { setState({ status: 'signedOut', email: undefined }); return; }
  const userId = session.user.id;
  // Never sync one account's local database with another account's rows.
  if (currentUserId !== userId) return;
  if (running) { pending = true; return; }
  running = true;
  const d = db; // pin the database for this whole run
  setState({ status: 'syncing', email: session.user.email ?? undefined, message: undefined });
  try {
    // 1) Push dirty local records
    const dirty = await d.records.where('dirty').equals(1).toArray();
    for (let i = 0; i < dirty.length; i += 400) {
      const chunk = dirty.slice(i, i + 400);
      const { error } = await c.from('records').upsert(chunk.map((r) => ({
        user_id: userId, collection: r.collection, id: r.id, date: r.date || null, data: r.data, updated_ms: r.updatedAt, deleted: !!r.deleted,
      })), { onConflict: 'user_id,collection,id' });
      if (error) throw error;
      await d.transaction('rw', d.records, async () => {
        for (const r of chunk) {
          const cur = await d.records.get([r.collection, r.id]);
          if (cur && cur.updatedAt === r.updatedAt) await d.records.update([r.collection, r.id], { dirty: 0 });
        }
      });
    }
    // 2) Pull remote changes since last pull (server timestamp)
    const since = localStorage.getItem(lastPullKey(userId)) || '1970-01-01T00:00:00Z';
    let maxServer = since;
    let from = 0;
    const page = 1000;
    for (;;) {
      const { data, error } = await c.from('records').select('collection,id,date,data,updated_ms,deleted,server_updated_at')
        .gte('server_updated_at', since).order('server_updated_at', { ascending: true }).range(from, from + page - 1);
      if (error) throw error;
      if (!data?.length) break;
      await d.transaction('rw', d.records, async () => {
        for (const r of data) {
          const local = await d.records.get([r.collection, r.id]);
          if (!local || (r.updated_ms > local.updatedAt)) {
            const rec: StoredRecord = { collection: r.collection, id: r.id, date: r.date || '', data: r.data, updatedAt: r.updated_ms, deleted: r.deleted ? 1 : 0, dirty: 0 };
            await d.records.put(rec);
          }
          if (r.server_updated_at > maxServer) maxServer = r.server_updated_at;
        }
      });
      if (data.length < page) break;
      from += page;
    }
    localStorage.setItem(lastPullKey(userId), maxServer);
    setState({ status: 'idle', lastSync: Date.now() });
  } catch (e: any) {
    setState({ status: 'error', message: translateError(e?.message || String(e)) });
  } finally {
    running = false;
    if (pending) { pending = false; setTimeout(syncNow, 500); }
  }
}

function translateError(m: string) {
  if (/relation .*records.* does not exist|Could not find the table/i.test(m)) return 'جدول records غير موجود في قاعدة البيانات. نفّذ ملف الترحيل SQL أولًا (راجع الدليل التقني).';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال بالخادم. تحقّق من الإنترنت ومن عنوان المشروع.';
  if (/JWT|invalid api key|Invalid API key/i.test(m)) return 'مفتاح Supabase غير صالح.';
  return m;
}

/** Arabic messages for the common Supabase auth errors. */
export function authErrorAr(m: string) {
  if (/Invalid login credentials/i.test(m)) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (/Email not confirmed/i.test(m)) return 'لم يُؤكَّد البريد الإلكتروني بعد. افتح رابط التأكيد المرسل إلى بريدك.';
  if (/already registered|already been registered|User already/i.test(m)) return 'يوجد حساب بهذا البريد الإلكتروني. سجّل الدخول بدلًا من ذلك.';
  if (/Password should be at least|weak password|weak_password/i.test(m)) return 'كلمة المرور ضعيفة: استخدم 8 أحرف على الأقل.';
  if (/Signups not allowed|signup is disabled/i.test(m)) return 'إنشاء الحسابات الجديدة متوقف حاليًا. تواصل مع مدير الموقع.';
  if (/rate limit|too many|over_email_send_rate_limit|For security purposes/i.test(m)) return 'محاولات كثيرة خلال وقت قصير. انتظر قليلًا ثم حاول مجددًا.';
  if (/Unable to validate email|invalid format|email_address_invalid/i.test(m)) return 'صيغة البريد الإلكتروني غير صحيحة.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال بالخادم. تحقّق من الإنترنت.';
  if (/New password should be different/i.test(m)) return 'كلمة المرور الجديدة يجب أن تختلف عن القديمة.';
  return m;
}

/* ------------------------------------------------------------------ start-up */

let started = false;
export function startAutoSync() {
  if (started) return;
  started = true;
  const c = getClient();
  if (!c) {
    switchDatabase(null);
    setState({ status: 'off' });
    setAuth({ configured: false, ready: true, user: null });
    return;
  }
  setAuth({ configured: true, ready: false });
  c.auth.onAuthStateChange((event, session) => {
    const user = session ? { id: session.user.id, email: session.user.email ?? '' } : null;
    if (user?.id !== currentUserId || !auth.ready) switchDatabase(user ? user.id : null);
    const sameUser = user?.id === auth.user?.id;
    setAuth({ ready: true, user, recovery: event === 'PASSWORD_RECOVERY' ? true : user ? auth.recovery : false, isAdmin: user && sameUser ? auth.isAdmin : false });
    setState({ status: user ? 'idle' : 'signedOut', email: user?.email });
    // Never call Supabase from inside this callback (it can dead-lock); defer.
    if (user) setTimeout(() => { offerLegacyImport(user.id).finally(syncNow); checkAdmin(user.id); }, 0);
  });
  let t: any;
  onLocalWrite(() => { clearTimeout(t); t = setTimeout(syncNow, 3000); });
  setInterval(syncNow, 60_000);
  window.addEventListener('focus', () => syncNow());
  window.addEventListener('online', () => syncNow());
}

/**
 * Data entered before accounts were enabled lives in the shared local database.
 * The first account that signs in on this device is offered to take it over (once per device).
 */
async function offerLegacyImport(uid: string) {
  const flag = 'legacyLocalData.handled';
  if (localStorage.getItem(flag)) return;
  if (!(await Dexie_exists(LOCAL_DB_NAME))) { localStorage.setItem(flag, 'none'); return; }
  const legacy = new AppDB(LOCAL_DB_NAME);
  try {
    const recs = (await legacy.records.toArray()).filter((r) => !r.deleted);
    if (!recs.length) { localStorage.setItem(flag, 'none'); return; }
    const ok = confirm(`وُجدت بيانات محفوظة على هذا الجهاز من قبل تفعيل الحسابات (${recs.length} سجلًا).\n\nهل تريد نقلها إلى حسابك الحالي؟\n\nاختر «إلغاء» إن لم تكن هذه البيانات لك.`);
    localStorage.setItem(flag, ok ? uid : 'declined');
    if (!ok || currentUserId !== uid) return;
    const now = Date.now();
    await db.records.bulkPut(recs.map((r) => ({ ...r, dirty: 1 as const, updatedAt: Math.max(r.updatedAt, now) })));
  } finally { legacy.close(); }
}

async function Dexie_exists(name: string) {
  try {
    const dbs = await (indexedDB as any).databases?.();
    if (Array.isArray(dbs)) return dbs.some((d: any) => d.name === name);
  } catch { /* ignore */ }
  return true; // unknown → try opening
}

/** Asks the database whether the signed-in user is an admin (false if migration 002 is not installed). */
async function checkAdmin(uid: string) {
  const c = getClient(); if (!c) return;
  try {
    const { data, error } = await c.rpc('is_admin');
    if (auth.user?.id === uid) setAuth({ isAdmin: !error && data === true });
  } catch { /* keep false */ }
}

/* ------------------------------------------------------------------ account actions */

const redirectUrl = () => window.location.origin + import.meta.env.BASE_URL;

export async function signIn(email: string, password: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(authErrorAr(error.message));
}

/** Returns true when an e-mail confirmation is required before signing in. */
export async function signUp(email: string, password: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { data, error } = await c.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw new Error(authErrorAr(error.message));
  // Supabase returns a user with no identities when the e-mail is already registered (and confirmations are on).
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error(authErrorAr('User already registered'));
  return !data.session;
}

export async function sendPasswordReset(email: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { error } = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() });
  if (error) throw new Error(authErrorAr(error.message));
}

export async function updatePassword(password: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { error } = await c.auth.updateUser({ password });
  if (error) throw new Error(authErrorAr(error.message));
  setAuth({ recovery: false });
}

export async function signOut() {
  await syncNow().catch(() => {}); // push last changes first
  await getClient()?.auth.signOut();
}
