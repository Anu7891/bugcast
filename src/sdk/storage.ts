import type { BugReport } from './types';

const DB_NAME = 'bugcast';
const STORE = 'reports';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
      store.createIndex('createdAt', 'createdAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function saveReport(report: BugReport): Promise<void> {
  await run('readwrite', (s) => s.put(report));
}

export function getReport(id: string): Promise<BugReport | undefined> {
  return run('readonly', (s) => s.get(id) as IDBRequest<BugReport | undefined>);
}

export async function listReports(): Promise<BugReport[]> {
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<BugReport[]>);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteReport(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
}
