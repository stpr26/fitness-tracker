import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js';
import { db, onLocalWrite, type StoredRecord } from './db';

/**
 * Optional cloud sync with Supabase. The app is fully functional without it
 * (local IndexedDB). When configured and signed in, every local change is pushed
 * to the `records` table and remote changes are pulled. Conflicts resolve by
 * last-write-wins on the client timestamp. Row Level Security guarantees each
 * user only reads/writes their own rows.
 */

const LS_URL = 'supabase.url';
const LS_KEY = 'supabase.anonKey';

export function getSupabaseConfig() {
  const url = localStorage.getItem(LS_URL) || import.meta.env.VITE_SUPABASE_URL || '';
  const key = localStorage.getItem(LS_KEY) || import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  return { url: url.trim(), key: key.trim(), fromEnv: !localStorage.getItem(LS_URL) && !!import.meta.env.VITE_SUPABASE_URL };
}

export function saveSupabaseConfig(url: string, key: string) {
  if (/service_role/i.test(atobSafe(key.split('.')[1] || ''))) throw new Error('هذا مفتاح service_role السري. لا تستخدمه في المتصفح أبدًا؛ استخدم المفتاح العام (anon / publishable).');
  if (url) localStorage.setItem(LS_URL, url.trim()); else localStorage.removeItem(LS_URL);
  if (key) localStorage.setItem(LS_KEY, key.trim()); else localStorage.removeItem(LS_KEY);
  client = null;
}

function atobSafe(s: string) { try { return atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; } }

let client: SupabaseClient | null = null;
export function getClient(): SupabaseClient | null {
  if (client) return client;
  const { url, key } = getSupabaseConfig();
  if (!url || !key) return null;
  try { client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }); } catch { client = null; }
  return client;
}

export type SyncState = { status: 'off' | 'signedOut' | 'idle' | 'syncing' | 'error'; message?: string; lastSync?: number; email?: string };
let state: SyncState = { status: 'off' };
const listeners = new Set<(s: SyncState) => void>();
export const subscribeSync = (fn: (s: SyncState) => void) => { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; };
const setState = (s: Partial<SyncState>) => { state = { ...state, ...s }; listeners.forEach((fn) => fn(state)); };

const lastPullKey = (uid: string) => `sync.lastPull.${uid}`;

async function currentSession(): Promise<Session | null> {
  const c = getClient();
  if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session;
}

let running = false;
let pending = false;
export async function syncNow(): Promise<void> {
  const c = getClient();
  if (!c) { setState({ status: 'off' }); return; }
  const session = await currentSession();
  if (!session) { setState({ status: 'signedOut', email: undefined }); return; }
  if (running) { pending = true; return; }
  running = true;
  setState({ status: 'syncing', email: session.user.email ?? undefined, message: undefined });
  try {
    const userId = session.user.id;
    // 1) Push dirty local records
    const dirty = await db.records.where('dirty').equals(1).toArray();
    for (let i = 0; i < dirty.length; i += 400) {
      const chunk = dirty.slice(i, i + 400);
      const { error } = await c.from('records').upsert(chunk.map((r) => ({
        user_id: userId, collection: r.collection, id: r.id, date: r.date || null, data: r.data, updated_ms: r.updatedAt, deleted: !!r.deleted,
      })), { onConflict: 'user_id,collection,id' });
      if (error) throw error;
      await db.transaction('rw', db.records, async () => {
        for (const r of chunk) {
          const cur = await db.records.get([r.collection, r.id]);
          if (cur && cur.updatedAt === r.updatedAt) await db.records.update([r.collection, r.id], { dirty: 0 });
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
      await db.transaction('rw', db.records, async () => {
        for (const r of data) {
          const local = await db.records.get([r.collection, r.id]);
          if (!local || (r.updated_ms > local.updatedAt)) {
            const rec: StoredRecord = { collection: r.collection, id: r.id, date: r.date || '', data: r.data, updatedAt: r.updated_ms, deleted: r.deleted ? 1 : 0, dirty: 0 };
            await db.records.put(rec);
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
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال بالخادم. تحقّق من الإنترنت ومن عنوان المشروع.';
  if (/JWT|invalid api key|Invalid API key/i.test(m)) return 'مفتاح Supabase غير صالح.';
  return m;
}

let started = false;
export function startAutoSync() {
  if (started) return;
  started = true;
  const c = getClient();
  if (!c) { setState({ status: 'off' }); return; }
  c.auth.onAuthStateChange((_evt, session) => {
    setState({ status: session ? 'idle' : 'signedOut', email: session?.user.email ?? undefined });
    if (session) syncNow();
  });
  let t: any;
  onLocalWrite(() => { clearTimeout(t); t = setTimeout(syncNow, 3000); });
  setInterval(syncNow, 60_000);
  window.addEventListener('focus', () => syncNow());
  window.addEventListener('online', () => syncNow());
  syncNow();
}

export async function signIn(email: string, password: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : error.message);
}
export async function signUp(email: string, password: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase بعد.');
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL } });
  if (error) throw new Error(error.message);
  return !data.session; // true = email confirmation required
}
export async function signOut() { await getClient()?.auth.signOut(); setState({ status: 'signedOut', email: undefined }); }
