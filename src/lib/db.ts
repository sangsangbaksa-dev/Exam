import type { Attempt, ExamSet, Note, StoredFile } from '../engine/types';

const DB_NAME = 'bonryeong';
const VERSION = 1;

export type StoreName = 'files' | 'sets' | 'attempts' | 'notes' | 'ink';

interface StoreTypes {
  files: StoredFile;
  sets: ExamSet;
  attempts: Attempt;
  notes: Note;
  ink: InkRecord;
}

export interface Stroke {
  tool: 'pen' | 'marker';
  color: string;
  width: number;
  /** 페이지 폭 기준 0–1 좌표, x,y,x,y… */
  pts: number[];
}

export interface InkRecord {
  id: string;
  /** 페이지 번호(0부터) → 획 */
  pages: Record<number, Stroke[]>;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['files', 'sets', 'attempts', 'notes', 'ink']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<any> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const req = fn(s);
        let result: T;
        if (req) req.onsuccess = () => (result = req.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const db = {
  get<K extends StoreName>(store: K, id: string): Promise<StoreTypes[K] | undefined> {
    return tx<StoreTypes[K] | undefined>(store, 'readonly', (s) => s.get(id) as IDBRequest<StoreTypes[K] | undefined>);
  },
  all<K extends StoreName>(store: K): Promise<StoreTypes[K][]> {
    return tx<StoreTypes[K][]>(store, 'readonly', (s) => s.getAll() as IDBRequest<StoreTypes[K][]>);
  },
  put<K extends StoreName>(store: K, value: StoreTypes[K]): Promise<void> {
    return tx<unknown>(store, 'readwrite', (s) => s.put(value)).then(() => undefined);
  },
  delete(store: StoreName, id: string): Promise<void> {
    return tx<unknown>(store, 'readwrite', (s) => s.delete(id)).then(() => undefined);
  },
  clear(store: StoreName): Promise<void> {
    return tx<unknown>(store, 'readwrite', (s) => s.clear()).then(() => undefined);
  },
};

export async function saveFile(file: File | Blob, name?: string): Promise<StoredFile> {
  const rec: StoredFile = {
    id: uid('f'),
    name: name ?? (file instanceof File ? file.name : 'file'),
    type: file.type || guessType(name ?? (file instanceof File ? file.name : '')),
    size: file.size,
    blob: file,
  };
  await db.put('files', rec);
  return rec;
}

function guessType(name: string) {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'mp3') return 'audio/mpeg';
  return 'application/octet-stream';
}

export function uid(prefix = '') {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return `${prefix}${Date.now().toString(36)}${r[0].toString(36)}${r[1].toString(36).slice(0, 4)}`;
}
