import type { BackupMeta, Schedule } from '../shared/types';
import { defaultSchedule } from './defaults';

type Current = { id: string; schedule: Schedule };
type Save = Current & { updatedAt: number };
type Backup = Omit<BackupMeta, 'courseCount'> & { saveId: string; schedule: Schedule };
type Stores = { saves: IDBObjectStore; settings: IDBObjectStore; backups: IDBObjectStore };

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

let connection: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('CourseHelper.Offline', 1);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(new Error('请先关闭其它选课助手页面，再重新打开。'));
    };
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => {
      const db = open.result;
      const saves = db.createObjectStore('saves', { keyPath: 'id' });
      const settings = db.createObjectStore('settings');
      const backups = db.createObjectStore('backups', { keyPath: ['saveId', 'id'] });
      backups.createIndex('saveId', 'saveId');
      // The first empty schedule and its selection must commit together.
      saves.add({ id: 'default', schedule: defaultSchedule(), updatedAt: Date.now() });
      settings.add('default', 'currentId');
    };
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) return db.close();
      db.onclose = () => { connection = undefined; };
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Only await IndexedDB requests inside work. Report success after commit, including quota checks.
async function transaction<T>(mode: IDBTransactionMode, work: (stores: Stores) => Promise<T>): Promise<T> {
  const db = await database();
  const tx = db.transaction(['saves', 'settings', 'backups'], mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('存档事务已中止'));
  });
  let value: T;
  try {
    value = await work({
      saves: tx.objectStore('saves'),
      settings: tx.objectStore('settings'),
      backups: tx.objectStore('backups'),
    });
  } catch (error) {
    try { tx.abort(); } catch { /* Already aborted by a failed request. */ }
    await done.catch(() => undefined);
    throw error;
  }
  await done;
  return value;
}

async function getSave({ saves }: Stores, id: string): Promise<Save> {
  const save: Save | undefined = await read(saves.get(id));
  if (!save) throw new RequestError(404, '存档不存在');
  return save;
}

function activeId({ settings }: Stores): Promise<string> {
  return read(settings.get('currentId'));
}

export async function openCurrent(): Promise<Current> {
  return transaction('readonly', async stores => {
    const { id, schedule } = await getSave(stores, await activeId(stores));
    return { id, schedule };
  });
}

export async function writeCurrent(id: string, schedule: Schedule): Promise<void> {
  await transaction('readwrite', async ({ saves }) => {
    // A delayed save belongs to the original tab's schedule, even after a switch.
    if (!await read(saves.count(id))) throw new RequestError(404, '存档已删除，无法保存');
    saves.put({ id, schedule, updatedAt: Date.now() });
  });
}

function addSave(stores: Stores, schedule: Schedule): Current {
  const id = 'save-' + crypto.randomUUID();
  stores.saves.add({ id, schedule, updatedAt: Date.now() });
  return { id, schedule };
}

export async function importSchedules(schedules: Schedule[]): Promise<Current> {
  if (!schedules.length) throw new RequestError(400, '没有可导入的课表');
  return transaction('readwrite', async stores => {
    const first = addSave(stores, schedules[0]);
    for (const schedule of schedules.slice(1)) addSave(stores, schedule);
    stores.settings.put(first.id, 'currentId');
    return first;
  });
}

async function listSaves({ saves }: Stores) {
  const rows: Save[] = await read(saves.getAll());
  return rows.sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, updatedAt, schedule }) => ({
    id, updatedAt, term: schedule.meta.term || id, school: schedule.meta.school || '',
    courseCount: schedule.courses.length,
  }));
}

function backupName() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return '备份 ' + [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
    + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

async function backupRequest(stores: Stores, method: string, saveId: string, id: string | undefined, name: string) {
  const { backups } = stores;
  if (id) {
    const backup: Backup | undefined = await read(backups.get([saveId, id]));
    if (!backup) throw new RequestError(404, '备份不存在');
    if (method === 'PATCH') {
      if (!name) throw new RequestError(400, '名称不能为空');
      backups.put({ ...backup, name });
    } else if (method === 'DELETE') {
      backups.delete([saveId, id]);
    } else throw new RequestError(405, '不支持该操作');
  } else {
    const { schedule } = await getSave(stores, saveId);
    if (method === 'POST') {
      backups.add({ saveId, id: 'b-' + crypto.randomUUID(), name: name || backupName(), createdAt: Date.now(), schedule });
    } else if (method !== 'GET') throw new RequestError(405, '不支持该操作');
  }
  const rows: Backup[] = await read(backups.index('saveId').getAll(saveId));
  return {
    ok: true,
    backups: rows.sort((a, b) => b.createdAt - a.createdAt).map(({ id, name, createdAt, schedule }) => ({
      id, name, createdAt, courseCount: schedule.courses.length,
    })),
  };
}

async function removeSave(stores: Stores, id: string) {
  const saves = await listSaves(stores);
  if (saves.length <= 1) throw new RequestError(400, '至少保留一个存档');
  const remaining = saves.filter(s => s.id !== id);
  if (remaining.length === saves.length) throw new RequestError(404, '存档不存在');
  const keys = await read(stores.backups.index('saveId').getAllKeys(id));
  for (const key of keys) stores.backups.delete(key);
  stores.saves.delete(id);
  let currentId = await activeId(stores);
  if (id === currentId) {
    currentId = remaining[0].id;
    stores.settings.put(currentId, 'currentId');
  }
  const { schedule } = await getSave(stores, currentId);
  return { ok: true, currentId, schedule, saves: remaining };
}

export async function saveRequest(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    const route = /^\/api\/saves(?:\/([\w-]+)(?:\/(switch|backups)(?:\/([\w-]+))?)?)?\/?$/.exec(path.split('?')[0]);
    if (!route) throw new RequestError(404, '未知存档操作');
    const [, id, action, backupId] = route;
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? await new Response(init.body).text() : '';
    let name = '';
    if (body) {
      try { name = String(JSON.parse(body)?.name ?? '').trim(); }
      catch { throw new RequestError(400, '请求内容不是有效的 JSON'); }
    }
    const result = await transaction(method === 'GET' ? 'readonly' : 'readwrite', async stores => {
      if (action === 'backups') return backupRequest(stores, method, id, backupId, name);
      if (!id && method === 'GET') return { saves: await listSaves(stores), currentId: await activeId(stores) };
      if (!id && method === 'POST') {
        const schedule = defaultSchedule();
        schedule.meta.term = name || '存档 ' + (await read(stores.saves.count()) + 1);
        const created = addSave(stores, schedule);
        stores.settings.put(created.id, 'currentId');
        return { ok: true, ...created, currentId: created.id, saves: await listSaves(stores) };
      }
      if (action === 'switch' && !backupId && method === 'POST') {
        const { schedule } = await getSave(stores, id);
        stores.settings.put(id, 'currentId');
        return { ok: true, currentId: id, schedule };
      }
      if (id && !action && method === 'DELETE') return removeSave(stores, id);
      throw new RequestError(405, '不支持该操作');
    });
    return Response.json(result);
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status });
  }
}
