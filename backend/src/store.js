// Simple, safe JSON-file data store.
// - Atomic writes (temp file + rename) so a crash never leaves a half-written file
// - A single in-process write queue so concurrent updates never clobber each other
// - Seed data in data/seed is copied to DATA_DIR on first start or on reset
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_DIR = path.resolve(__dirname, '../data/seed');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.resolve(__dirname, '../data/live'));

export const COLLECTIONS = ['products', 'customers', 'orders', 'shipments', 'tickets', 'mcp_logs'];

let queue = Promise.resolve();

function fileFor(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

export async function init({ reset = false } = {}) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  for (const name of COLLECTIONS) {
    const target = fileFor(name);
    const seed = path.join(SEED_DIR, `${name}.json`);
    if (reset || !fssync.existsSync(target)) {
      const content = fssync.existsSync(seed) ? await fs.readFile(seed, 'utf8') : '[]';
      await atomicWrite(target, content);
    }
  }
  return DATA_DIR;
}

async function atomicWrite(file, content) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, file);
}

export async function read(name) {
  if (!COLLECTIONS.includes(name)) throw new Error(`Unknown collection ${name}`);
  await queue; // wait for pending writes so reads are consistent
  const raw = await fs.readFile(fileFor(name), 'utf8');
  return JSON.parse(raw);
}

// Serialized read-modify-write. `mutator` receives the current array and returns
// { data, result }; `data` is persisted and `result` is returned to the caller.
export function update(name, mutator) {
  const run = queue.then(async () => {
    const raw = await fs.readFile(fileFor(name), 'utf8');
    const current = JSON.parse(raw);
    const { data, result } = await mutator(current);
    if (data !== undefined) await atomicWrite(fileFor(name), JSON.stringify(data, null, 2));
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

// Multi-collection transaction (still serialized through the same queue).
export function transaction(names, mutator) {
  const run = queue.then(async () => {
    const state = {};
    for (const n of names) state[n] = JSON.parse(await fs.readFile(fileFor(n), 'utf8'));
    const { changed = names, result } = await mutator(state);
    for (const n of changed) await atomicWrite(fileFor(n), JSON.stringify(state[n], null, 2));
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

export function dataDir() {
  return DATA_DIR;
}
