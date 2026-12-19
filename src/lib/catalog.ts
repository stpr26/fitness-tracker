import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { getClient, subscribeAuth } from './sync';
import { putItem, removeItem, useCollection } from './db';
import type { Product } from './types';

/**
 * Shared food/meal catalog ("قاعدة بيانات الموقع"), managed by admins in the
 * Supabase table `catalog` and readable by every signed-in user.
 *
 * Personal edits never touch the shared item: editing a catalog item saves a
 * private copy in the user's own `products` collection with the SAME id and
 * `fromCatalog: true`; hiding saves a copy with `hidden: true`. Deleting the
 * private copy restores the shared original for that user.
 *
 * The catalog is cached in its own IndexedDB database so it works offline.
 */
interface CatalogRow { id: string; data: Product; deleted: 0 | 1; updatedAt: string }

class CatalogDB extends Dexie {
  items!: Table<CatalogRow, string>;
  constructor() {
    super('fitness-tracker-catalog');
    this.version(1).stores({ items: 'id' });
  }
}
export const catalogDb = new CatalogDB();
const SINCE_KEY = 'catalog.since';

export type CatalogStatus = { loading: boolean; error?: string; lastRefresh?: number; available: boolean };
let status: CatalogStatus = { loading: false, available: false };
const listeners = new Set<(s: CatalogStatus) => void>();
export const subscribeCatalog = (fn: (s: CatalogStatus) => void) => { listeners.add(fn); fn(status); return () => { listeners.delete(fn); }; };
const setStatus = (p: Partial<CatalogStatus>) => { status = { ...status, ...p }; listeners.forEach((fn) => fn(status)); };

let refreshing: Promise<void> | null = null;
export function refreshCatalog(full = false): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const c = getClient();
    if (!c) return;
    const { data: { session } } = await c.auth.getSession();
    if (!session) return;
    setStatus({ loading: true, error: undefined });
    try {
      const since = full ? '1970-01-01T00:00:00Z' : localStorage.getItem(SINCE_KEY) || '1970-01-01T00:00:00Z';
      let max = since;
      for (let from = 0; ; from += 1000) {
        const { data, error } = await c.from('catalog').select('id,data,deleted,updated_at').gte('updated_at', since).order('updated_at', { ascending: true }).range(from, from + 999);
        if (error) throw error;
        if (!data?.length) break;
        await catalogDb.items.bulkPut(data.map((r: any) => ({ id: r.id, data: { ...r.data, id: r.id }, deleted: r.deleted ? 1 : 0, updatedAt: r.updated_at })));
        for (const r of data) if (r.updated_at > max) max = r.updated_at;
        if (data.length < 1000) break;
      }
      localStorage.setItem(SINCE_KEY, max);
      setStatus({ loading: false, lastRefresh: Date.now(), available: true });
    } catch (e: any) {
      const m = String(e?.message || e);
      // Table missing = migration 002 not run yet: the app keeps working without a shared catalog.
      setStatus({ loading: false, available: false, error: /catalog|does not exist|Could not find/i.test(m) ? 'قاعدة بيانات الموقع غير مفعّلة بعد (نفّذ ملف 002 في Supabase).' : m });
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

let started = false;
export function startCatalogSync() {
  if (started) return;
  started = true;
  subscribeAuth((a) => { if (a.user) setTimeout(() => refreshCatalog(), 0); });
  window.addEventListener('focus', () => refreshCatalog());
  setInterval(() => refreshCatalog(), 10 * 60_000);
}

/** Shared catalog items (cached). */
export function useCatalog(): Product[] | undefined {
  return useLiveQuery(async () => (await catalogDb.items.toArray()).filter((r) => !r.deleted).map((r) => ({ ...r.data, id: r.id })), []);
}

/** Removes runtime-only fields before storing a product. */
export function cleanProduct(p: Product): Product {
  const { origin: _o, ...rest } = p;
  return rest;
}

/**
 * Products the user sees: their own products + shared catalog items, where the
 * user's private copy (same id) replaces the shared one, and hidden items are left out.
 */
export function useProducts(): Product[] | undefined {
  const own = useCollection('products');
  const cat = useCatalog();
  return useMemo(() => {
    if (!own || !cat) return undefined;
    const ownById = new Map(own.map((p) => [p.id, p]));
    const catIds = new Set(cat.map((c) => c.id));
    const out: Product[] = [];
    for (const c of cat) {
      const o = ownById.get(c.id);
      if (o) { if (!o.hidden) out.push({ ...o, origin: 'catalog-edited' }); }
      else out.push({ ...c, origin: 'catalog', fromCatalog: true });
    }
    for (const o of own) if (!catIds.has(o.id) && !o.hidden) out.push({ ...o, origin: o.fromCatalog ? 'catalog-edited' : 'own' });
    return out;
  }, [own, cat]);
}

/** Shared items the user has hidden (to offer "restore"). */
export function useHiddenCatalogItems(): Product[] | undefined {
  const own = useCollection('products');
  return useMemo(() => own?.filter((p) => p.hidden), [own]);
}

/* ---------------------------------------------------------------- user actions */

/** Toggle favourite. On a shared item this creates the user's private copy. */
export const setFavorite = (p: Product, favorite: boolean) =>
  putItem('products', { ...cleanProduct(p), fromCatalog: p.origin === 'catalog' || p.fromCatalog, favorite });

/** "Delete" from the user's list: own items are deleted, shared items are hidden for this user only. */
export async function removeFromMyList(p: Product) {
  if (p.origin === 'catalog' || p.origin === 'catalog-edited') await putItem('products', { ...cleanProduct(p), fromCatalog: true, hidden: true });
  else await removeItem('products', p.id);
}

/** Drop the user's private copy so the shared original shows again. */
export const restoreOriginal = (id: string) => removeItem('products', id);

/* ---------------------------------------------------------------- admin actions */

export async function saveCatalogItem(p: Product) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase.');
  const { origin: _o, fromCatalog: _f, hidden: _h, favorite: _fav, ...data } = p;
  const { error } = await c.from('catalog').upsert({ id: p.id, data, deleted: false });
  if (error) throw new Error(/row-level security|permission/i.test(error.message) ? 'لا تملك صلاحية تعديل قاعدة بيانات الموقع.' : error.message);
  await refreshCatalog();
}

export async function saveCatalogItems(list: Product[]) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase.');
  for (let i = 0; i < list.length; i += 200) {
    const rows = list.slice(i, i + 200).map((p) => { const { origin: _o, fromCatalog: _f, hidden: _h, favorite: _fav, ...data } = p; return { id: p.id, data, deleted: false }; });
    const { error } = await c.from('catalog').upsert(rows);
    if (error) throw new Error(error.message);
  }
  await refreshCatalog();
}

export async function deleteCatalogItem(id: string) {
  const c = getClient(); if (!c) throw new Error('لم يُضبط Supabase.');
  // Soft delete so every device removes it on its next refresh.
  const { error } = await c.from('catalog').update({ deleted: true }).eq('id', id);
  if (error) throw new Error(error.message);
  await refreshCatalog();
}
