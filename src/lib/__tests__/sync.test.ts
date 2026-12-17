import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeAll } from 'vitest';

// --- minimal browser shims ---
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
(globalThis as any).window = { addEventListener() {}, location: { origin: 'http://x' } };

// --- in-memory fake of the Supabase `records` table (server) ---
const server: any[] = [];
let clock = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString();
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.c' } } } }), onAuthStateChange() {} },
    from: () => ({
      upsert: async (rows: any[]) => {
        for (const r of rows) {
          const i = server.findIndex((s) => s.user_id === r.user_id && s.collection === r.collection && s.id === r.id);
          const row = { ...r, server_updated_at: ts() };
          if (i >= 0) server[i] = row; else server.push(row);
        }
        return { error: null };
      },
      select: () => {
        let since = '';
        const q: any = {
          gte: (_c: string, v: string) => { since = v; return q; },
          order: () => q,
          range: async (a: number, b: number) => ({ data: server.filter((s) => s.server_updated_at >= since).sort((x, y) => x.server_updated_at.localeCompare(y.server_updated_at)).slice(a, b + 1), error: null }),
        };
        return q;
      },
    }),
  }),
}));

let db: typeof import('../db');
let sync: typeof import('../sync');
beforeAll(async () => {
  store.set('supabase.url', 'https://x.supabase.co');
  store.set('supabase.anonKey', 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.x');
  db = await import('../db');
  sync = await import('../sync');
  db.switchDatabase('u1');
});

describe('cloud sync', () => {
  it('pushes local records and clears dirty flags', async () => {
    await db.putItem('measurements', { id: 'm1', date: '2026-12-01', weightKg: 90 });
    await db.putItem('products', { id: 'p1', nameAr: 'لبنة', basis: 'g', per100: { kcal: 150, protein: 9, carbs: 4, fat: 11 }, createdAt: 1 });
    await sync.syncNow();
    expect(server.map((s) => s.id).sort()).toEqual(['m1', 'p1']);
    expect(await db.db.records.where('dirty').equals(1).count()).toBe(0);
  });

  it('pulls newer remote changes and propagates deletions', async () => {
    // another device edits m1 later and deletes p1
    const m1 = server.find((s) => s.id === 'm1');
    Object.assign(m1, { data: { ...m1.data, weightKg: 89 }, updated_ms: Date.now() + 10_000, server_updated_at: ts() });
    const p1 = server.find((s) => s.id === 'p1');
    Object.assign(p1, { deleted: true, updated_ms: Date.now() + 10_000, server_updated_at: ts() });
    await sync.syncNow();
    expect((await db.getItem('measurements', 'm1'))?.weightKg).toBe(89);
    expect(await db.getItem('products', 'p1')).toBeUndefined();
  });

  it('does not let an older remote copy overwrite a newer local edit', async () => {
    await db.putItem('measurements', { id: 'm2', date: '2026-12-02', weightKg: 88 });
    server.push({ user_id: 'u1', collection: 'measurements', id: 'm2', date: '2026-12-02', data: { id: 'm2', date: '2026-12-02', weightKg: 70 }, updated_ms: 1, deleted: false, server_updated_at: ts() });
    await sync.syncNow();
    expect((await db.getItem('measurements', 'm2'))?.weightKg).toBe(88);
    expect(server.find((s) => s.id === 'm2').data.weightKg).toBe(88);
  });
});

describe('per-account local databases', () => {
  it('keeps each account isolated on the same device and refuses cross-account sync', async () => {
    db.switchDatabase('u2');
    expect(await db.getItem('measurements', 'm1')).toBeUndefined(); // u1's data is not visible to u2
    await db.putItem('measurements', { id: 'x2', date: '2026-12-05', weightKg: 60 });
    const before = server.length;
    await sync.syncNow(); // session belongs to u1 → must not push u2's records
    expect(server.length).toBe(before);
    db.switchDatabase('u1');
    expect((await db.getItem('measurements', 'm1'))?.weightKg).toBe(89);
    expect(await db.getItem('measurements', 'x2')).toBeUndefined();
  });
});

describe('Supabase URL normalisation', () => {
  it('strips paths, slashes and quotes', () => {
    expect(sync.normalizeSupabaseUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co');
    expect(sync.normalizeSupabaseUrl(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co');
    expect(sync.normalizeSupabaseUrl('"abc.supabase.co"')).toBe('https://abc.supabase.co');
  });
});
