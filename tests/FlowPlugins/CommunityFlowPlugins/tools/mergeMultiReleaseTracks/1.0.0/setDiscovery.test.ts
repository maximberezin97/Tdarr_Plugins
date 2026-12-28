/* eslint-disable max-len */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  listSetInputs,
  naturalCompare,
  parseExtensions,
  snapshotDir,
  waitForStableSet,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/setDiscovery';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setdisc-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('naturalCompare', () => {
  it('orders numbers numerically and ignores case', () => {
    const sorted = ['10_b.mkv', '2_a.mkv', '1_Z.mkv', '1_a.mkv'].sort(naturalCompare);
    expect(sorted).toEqual(['1_a.mkv', '1_Z.mkv', '2_a.mkv', '10_b.mkv']);
  });

  it('is deterministic for names that differ only by case', () => {
    expect(['a.mkv', 'A.mkv'].sort(naturalCompare)).toEqual(['A.mkv', 'a.mkv']);
    expect(naturalCompare('x', 'x')).toBe(0);
  });
});

describe('parseExtensions', () => {
  it('lowercases, strips dots and blanks', () => {
    expect(parseExtensions(' MKV, .mp4 ,, ts ')).toEqual(['mkv', 'mp4', 'ts']);
  });
});

describe('listSetInputs', () => {
  const touch = (name: string, content = 'x') => fs.writeFileSync(path.join(dir, name), content);

  it('lists natural-sorted video files and skips dotfiles, partials, other types and folders', () => {
    ['10_b.mkv', '2_a.MKV', '1_c.mp4', '._1_c.mp4', '.hidden.mkv', 'x.mkv.partial', 'notes.txt', 'noext']
      .forEach((n) => touch(n));
    fs.mkdirSync(path.join(dir, 'sub.mkv'));
    fs.mkdirSync(path.join(dir, 'nested'));
    touch('nested/9.mkv');
    return listSetInputs(dir, ['mkv', 'mp4']).then((files) => {
      expect(files.map((f) => f.name)).toEqual(['1_c.mp4', '2_a.MKV', '10_b.mkv']);
      expect(files[0]).toMatchObject({ path: `${dir}/1_c.mp4`, size: 1 });
    });
  });

  it('normalises names to NFC for comparison but keeps the real name for the path', async () => {
    const nfd = 'Amélie.mkv';
    touch(nfd);
    const [file] = await listSetInputs(dir, ['mkv']);
    expect(file.name).toBe(nfd);
    expect(file.key).toBe('Amélie.mkv');
    expect(file.path).toBe(`${dir}/${nfd}`);
  });
});

describe('snapshotDir', () => {
  it('changes when a file grows, appears (even a dotfile) or is touched, and not otherwise', async () => {
    fs.writeFileSync(path.join(dir, 'a.mkv'), '1');
    const s0 = await snapshotDir(dir);
    expect(await snapshotDir(dir)).toBe(s0);

    fs.appendFileSync(path.join(dir, 'a.mkv'), '2');
    const s1 = await snapshotDir(dir);
    expect(s1).not.toBe(s0);

    fs.writeFileSync(path.join(dir, '.b.mkv.tmp'), '');
    const s2 = await snapshotDir(dir);
    expect(s2).not.toBe(s1);

    const later = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(dir, 'a.mkv'), later, later);
    expect(await snapshotDir(dir)).not.toBe(s2);
  });
});

describe('waitForStableSet', () => {
  const clock = () => {
    let t = 1000;
    return {
      now: () => t,
      advance: (ms: number) => { t += ms; },
      sleep: jest.fn(),
    };
  };

  it('returns immediately when no stability is required', async () => {
    const c = clock();
    const snapshot = jest.fn().mockResolvedValue('s');
    await waitForStableSet({
      dir, stableSeconds: 0, maxWaitSeconds: 10, pollSeconds: 1, log: jest.fn(), now: c.now, snapshot,
    });
    expect(snapshot).toHaveBeenCalledTimes(1);
  });

  it('resolves after the snapshot has been unchanged for stableSeconds', async () => {
    const c = clock();
    c.sleep.mockImplementation((ms: number) => { c.advance(ms); return Promise.resolve(); });
    const log = jest.fn();
    await waitForStableSet({
      dir, stableSeconds: 30, maxWaitSeconds: 900, pollSeconds: 10, log, now: c.now, sleep: c.sleep, snapshot: () => Promise.resolve('same'),
    });
    expect(c.sleep).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('restarts the wait when the folder changes', async () => {
    const c = clock();
    c.sleep.mockImplementation((ms: number) => { c.advance(ms); return Promise.resolve(); });
    const snaps = ['a', 'a', 'b', 'b', 'b', 'b', 'b'];
    let i = 0;
    const log = jest.fn();
    await waitForStableSet({
      dir,
      stableSeconds: 30,
      maxWaitSeconds: 900,
      pollSeconds: 10,
      log,
      now: c.now,
      sleep: c.sleep,
      snapshot: () => { i += 1; return Promise.resolve(snaps[Math.min(i - 1, snaps.length - 1)]); },
    });
    // change seen on the 2nd poll, then 3 stable polls
    expect(c.sleep).toHaveBeenCalledTimes(5);
    expect(log).toHaveBeenCalledWith('Set folder changed; restarting the stability wait');
  });

  it('throws when the folder never settles within maxWaitSeconds', async () => {
    const c = clock();
    c.sleep.mockImplementation((ms: number) => { c.advance(ms); return Promise.resolve(); });
    let n = 0;
    await expect(waitForStableSet({
      dir,
      stableSeconds: 30,
      maxWaitSeconds: 60,
      pollSeconds: 10,
      log: jest.fn(),
      now: c.now,
      sleep: c.sleep,
      snapshot: () => { n += 1; return Promise.resolve(String(n)); },
    })).rejects.toThrow(/kept changing for 60s/);
  });
});
