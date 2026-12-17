import Dexie, { type Table } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import type { CollectionMap, CollectionName } from './types';

/**
 * Local-first storage. Every record of every collection lives in one IndexedDB
 * table. Records are never hard-deleted locally until synced: deletion sets
 * `deleted = 1` so the deletion can be propagated to the cloud database.
 * Business data lives inside `data` (schemaless JSON), so future app versions
 * can add fields without destructive migrations.
 */
export interface StoredRecord {
  collection: CollectionName;
  id: string;
  date: string; // '' when not date-based; indexed for fast day queries
  data: any;
  updatedAt: number; // ms since epoch (client clock)
  deleted: 0 | 1;
  dirty: 0 | 1; // 1 = not yet pushed to cloud
}

export class AppDB extends Dexie {
  records!: Table<StoredRecord, [CollectionName, string]>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      records: '[collection+id], collection, [collection+date], dirty, updatedAt',
    });
  }
}

/** Database used without an account (cloud sync not configured). Also the name used by v1.0 of the app. */
export const LOCAL_DB_NAME = 'fitness-tracker-ar';
export const userDbName = (uid: string) => `fitness-tracker-ar-u-${uid}`;

/**
 * The active database. Each signed-in account gets its OWN IndexedDB database on
 * the device, so several people can use the same browser without mixing data.
 * `db` is a live ES-module binding: every importer sees the switch. The React
 * tree is re-mounted (keyed by user id) after a switch so live queries re-subscribe.
 */
export let db = new AppDB(LOCAL_DB_NAME);
export let currentUserId: string | null = null;

export function switchDatabase(uid: string | null) {
  const name = uid ? userDbName(uid) : LOCAL_DB_NAME;
  currentUserId = uid;
  if (db.name === name) return;
  db.close();
  db = new AppDB(name);
}

type Listener = () => void;
const writeListeners = new Set<Listener>();
export const onLocalWrite = (fn: Listener) => { writeListeners.add(fn); return () => writeListeners.delete(fn); };
const notify = () => writeListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });

export const uid = () =>
  (crypto as any).randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

export async function putItem<C extends CollectionName>(collection: C, item: CollectionMap[C]) {
  const anyItem = item as any;
  await db.records.put({
    collection,
    id: anyItem.id,
    date: anyItem.date ?? '',
    data: JSON.parse(JSON.stringify(item)),
    updatedAt: Date.now(),
    deleted: 0,
    dirty: 1,
  });
  notify();
}

export async function putMany<C extends CollectionName>(collection: C, items: CollectionMap[C][]) {
  const now = Date.now();
  await db.records.bulkPut(items.map((item: any) => ({
    collection, id: item.id, date: item.date ?? '', data: JSON.parse(JSON.stringify(item)), updatedAt: now, deleted: 0 as const, dirty: 1 as const,
  })));
  notify();
}

export async function removeItem(collection: CollectionName, id: string) {
  const rec = await db.records.get([collection, id]);
  if (!rec) return;
  await db.records.put({ ...rec, deleted: 1, dirty: 1, updatedAt: Date.now() });
  notify();
}

export async function getItem<C extends CollectionName>(collection: C, id: string): Promise<CollectionMap[C] | undefined> {
  const rec = await db.records.get([collection, id]);
  return rec && !rec.deleted ? rec.data : undefined;
}

export async function getAll<C extends CollectionName>(collection: C): Promise<CollectionMap[C][]> {
  const recs = await db.records.where('collection').equals(collection).toArray();
  return recs.filter((r) => !r.deleted).map((r) => r.data);
}

/** Reactive list of a collection (excludes deleted). */
export function useCollection<C extends CollectionName>(collection: C): CollectionMap[C][] | undefined {
  return useLiveQuery(() => getAll(collection), [collection]);
}

/** Reactive list of records for a date range (inclusive). */
export function useRange<C extends CollectionName>(collection: C, from: string, to: string): CollectionMap[C][] | undefined {
  return useLiveQuery(async () => {
    const recs = await db.records.where('[collection+date]').between([collection, from], [collection, to], true, true).toArray();
    return recs.filter((r) => !r.deleted).map((r) => r.data);
  }, [collection, from, to]);
}

export function useItem<C extends CollectionName>(collection: C, id: string): CollectionMap[C] | undefined | null {
  return useLiveQuery(async () => (await getItem(collection, id)) ?? null, [collection, id]);
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* ignore */ }
  return false;
}
