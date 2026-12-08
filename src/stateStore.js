// -----------------------------------------------------------------------------
// Sync state kept between restarts, in /data (the only writable volume of the
// container): how far each feature is synced, and when each meter was last
// read, so a restart neither re-downloads the history nor calls Conso API again.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const FILE_NAME = 'linky-state.json';

export function createStateStore(dataDir = process.env.DATA_DIR ?? '/data') {
  const file = path.join(dataDir, FILE_NAME);
  let state = null;

  async function load() {
    if (state) return state;
    try {
      state = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      state = {};
    }
    state.cursors ??= {};
    state.history ??= {};
    state.meters ??= {};
    // A minute of its own past the hour, so the Gladys instances do not all
    // call Conso API at the same time (its author asks for a non-round time).
    state.minute ??= Math.floor(Math.random() * 60);
    return state;
  }

  async function save() {
    await mkdir(dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(state, null, 2));
    await rename(tmp, file);
  }

  return {
    load,
    save,
    /** Last synced day (`YYYY-MM-DD`) of a feature, or undefined. */
    async getCursor(featureId) {
      return (await load()).cursors[featureId];
    },
    async setCursor(featureId, day) {
      (await load()).cursors[featureId] = day;
      await save();
    },
    /** Oldest day downloaded of a feature while its history is still being filled. */
    async getHistoryStart(featureId) {
      return (await load()).history[featureId];
    },
    async setHistoryStart(featureId, day) {
      (await load()).history[featureId] = day;
      await save();
    },
    async getMeter(prm) {
      return (await load()).meters[prm] ?? {};
    },
    async updateMeter(prm, patch) {
      const current = await load();
      current.meters[prm] = { ...current.meters[prm], ...patch };
      await save();
    },
    /** Forget everything synced: the next sync downloads the history again. */
    async reset() {
      const current = await load();
      current.cursors = {};
      current.history = {};
      // The request counters of the day stay: a reset never gives more calls.
      for (const [prm, meter] of Object.entries(current.meters)) {
        current.meters[prm] = { day: meter.day, calls: meter.calls, runs: meter.runs };
      }
      await save();
    },
  };
}
