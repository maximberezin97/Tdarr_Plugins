import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  acquireLock,
  buildManifest,
  outputPaths,
  readManifest,
  sameInputs,
  writeManifest,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergeOutput';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mergeout-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const opts = (extra = {}) => ({
  staleSeconds: 600, heartbeatSeconds: 30, log: jest.fn(), ...extra,
});

describe('outputPaths', () => {
  it('keeps partial, lock and manifest next to the final file', () => {
    expect(outputPaths('/out', 'My Show S01E01')).toEqual({
      final: '/out/My Show S01E01.mkv',
      partial: '/out/.My Show S01E01.mkv.partial',
      lock: '/out/.My Show S01E01.lock',
      manifest: '/out/My Show S01E01.merge.json',
    });
  });
});

describe('manifest', () => {
  it('round-trips and compares inputs by name and size', async () => {
    const m = buildManifest([{ key: '1.mkv', size: 10 }, { key: '2.mkv', size: 20 }]);
    const file = path.join(dir, 'x.merge.json');
    await writeManifest(file, m);
    const read = await readManifest(file);
    expect(read).toEqual(m);
    expect(sameInputs(m, read as typeof m)).toBe(true);
    expect(sameInputs(m, buildManifest([{ key: '1.mkv', size: 10 }, { key: '2.mkv', size: 21 }]))).toBe(false);
    expect(sameInputs(m, buildManifest([{ key: '1.mkv', size: 10 }]))).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(['x.merge.json']);
  });

  it('treats a missing or malformed manifest as absent', async () => {
    expect(await readManifest(path.join(dir, 'nope.json'))).toBeUndefined();
    fs.writeFileSync(path.join(dir, 'bad.json'), 'not json');
    expect(await readManifest(path.join(dir, 'bad.json'))).toBeUndefined();
    fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify({ version: 2, inputs: [] }));
    expect(await readManifest(path.join(dir, 'old.json'))).toBeUndefined();
  });
});

describe('acquireLock', () => {
  const lockFile = () => path.join(dir, '.set.lock');

  it('is exclusive, and releasable', async () => {
    const first = await acquireLock(lockFile(), opts());
    expect(first).toBeDefined();
    expect(await acquireLock(lockFile(), opts())).toBeUndefined();
    await (first as { release: () => Promise<void> }).release();
    expect(fs.existsSync(lockFile())).toBe(false);
    const again = await acquireLock(lockFile(), opts());
    expect(again).toBeDefined();
    await (again as { release: () => Promise<void> }).release();
  });

  it('lets exactly one of many concurrent contenders win', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => acquireLock(lockFile(), opts())));
    expect(results.filter((r) => r !== undefined)).toHaveLength(1);
    await (results.find((r) => r !== undefined) as { release: () => Promise<void> }).release();
  });

  it('reclaims a lock nobody refreshes, and only one contender wins the reclaim', async () => {
    fs.writeFileSync(lockFile(), '{}');
    const old = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(lockFile(), old, old);
    const log = jest.fn();
    const results = await Promise.all(Array.from({ length: 20 }, () => acquireLock(lockFile(), opts({ log }))));
    expect(results.filter((r) => r !== undefined)).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Reclaimed a stale lock'));
    expect(fs.readdirSync(dir)).toEqual(['.set.lock']);
    await (results.find((r) => r !== undefined) as { release: () => Promise<void> }).release();
  });

  it('keeps a lock fresh with a heartbeat so a live owner is never reclaimed', async () => {
    const held = await acquireLock(lockFile(), opts({ staleSeconds: 1, heartbeatSeconds: 0.1 }));
    const old = new Date(Date.now() - 3600 * 1000);
    fs.utimesSync(lockFile(), old, old);
    await new Promise((r) => { setTimeout(r, 400); });
    expect(Date.now() - fs.statSync(lockFile()).mtimeMs).toBeLessThan(1000);
    expect(await acquireLock(lockFile(), opts({ staleSeconds: 1 }))).toBeUndefined();
    await (held as { release: () => Promise<void> }).release();
  });
});
