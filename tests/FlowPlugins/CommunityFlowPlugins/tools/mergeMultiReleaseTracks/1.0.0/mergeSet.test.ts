/* eslint-disable max-len */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildMergePlan, IMergeTrack,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergePlan';
import { IMergeSetDeps, IMergeSetParams, mergeSet } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergeSet';
import { IProbedInput } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mkvmergeProbe';

const v = (id: number): IMergeTrack => ({
  id, type: 'video', codec: 'AVC', forced: false, width: 100, height: 100,
});
const a = (id: number, lang: string): IMergeTrack => ({
  id, type: 'audio', codec: 'AAC', language: lang, languageIetf: null, forced: false,
});
const s = (id: number, lang: string): IMergeTrack => ({
  id, type: 'subtitles', codec: 'SubRip/SRT', language: lang, languageIetf: null, forced: false,
});

let root: string;
let out: string;
let setDir: string;
let probes: Record<string, Partial<IProbedInput>>;

const write = (name: string, content = 'x') => fs.writeFileSync(path.join(setDir, name), content);

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'mergeset-'));
  out = path.join(root, '_out');
  setDir = path.join(root, 'Show S01E01');
  fs.mkdirSync(setDir);
  write('1_en.mkv', 'aaaa');
  write('2_fr.mkv', 'bbbbbb');
  probes = {
    '1_en.mkv': { tracks: [v(0), a(1, 'eng'), s(2, 'eng')], durationSec: 100, title: 'The Title' },
    '2_fr.mkv': { tracks: [v(0), a(1, 'fre'), s(2, 'fre')], durationSec: 101 },
  };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const params = (extra: Partial<IMergeSetParams> = {}): IMergeSetParams => ({
  currentFile: `${setDir}/1_en.mkv`,
  libraryRoot: root,
  outputDirectory: out,
  mergeOptions: { videoSource: 'firstInput', languagePriority: '' },
  maxDurationDiffSeconds: 2,
  stableSeconds: 0,
  maxWaitSeconds: 10,
  pollSeconds: 1,
  overwriteExisting: false,
  extensions: ['mkv', 'mp4'],
  staleLockSeconds: 600,
  heartbeatSeconds: 30,
  ...extra,
});

const probeFor = (p: string): IProbedInput => {
  const known = probes[path.basename(p)];
  if (known) {
    return {
      path: p, attachments: [], title: '', durationSec: 100, tracks: [], ...known,
    } as IProbedInput;
  }
  // The partial output: build what a correct mux would contain from the same inputs.
  const inputs = Object.keys(probes).sort().map((n) => probeFor(`${setDir}/${n}`));
  const plan = buildMergePlan(inputs, { videoSource: 'firstInput', languagePriority: '' });
  const tracks = plan.expectedOutputTracks.map((t, i) => ({
    id: i, type: t.type, codec: t.codec, language: t.language, languageIetf: null, forced: false, defaultTrack: plan.defaultFlags[i].default,
  })) as IMergeTrack[];
  return {
    path: p, attachments: [], title: '', durationSec: 100, tracks,
  };
};

const makeDeps = (over: Partial<IMergeSetDeps> = {}) => {
  const logs: string[] = [];
  const muxCalls: string[][] = [];
  const deps: IMergeSetDeps = {
    probe: jest.fn((p: string) => Promise.resolve(probeFor(p))),
    mux: jest.fn((args: string[], onProgress: (n: number) => void) => {
      muxCalls.push(args);
      onProgress(50);
      fs.writeFileSync(args[args.indexOf('-o') + 1], 'merged');
      return Promise.resolve({ code: 0, notes: [] });
    }),
    log: (t: string) => logs.push(t),
    onProgress: jest.fn(),
    ...over,
  };
  return { deps, logs, muxCalls };
};

describe('mergeSet', () => {
  it('merges a set, leaves inputs alone, and leaves no lock or partial behind', async () => {
    const { deps, logs, muxCalls } = makeDeps();
    expect(await mergeSet(params(), deps)).toBe('merged');

    expect(fs.readFileSync(`${out}/Show S01E01.mkv`, 'utf8')).toBe('merged');
    expect(JSON.parse(fs.readFileSync(`${out}/Show S01E01.merge.json`, 'utf8'))).toEqual({
      version: 1,
      inputs: [{ name: '1_en.mkv', size: 4 }, { name: '2_fr.mkv', size: 6 }],
    });
    expect(fs.readdirSync(out).sort()).toEqual(['Show S01E01.merge.json', 'Show S01E01.mkv']);
    expect(fs.readdirSync(setDir).sort()).toEqual(['1_en.mkv', '2_fr.mkv']);

    const args = muxCalls[0];
    expect(args).toContain('--gui-mode');
    expect(args[args.indexOf('--title') + 1]).toBe('The Title');
    expect(args[args.indexOf('-o') + 1]).toBe(`${out}/.Show S01E01.mkv.partial`);
    expect(logs.join('\n')).toMatch(/Merged 2 releases/);
    expect(deps.onProgress).toHaveBeenCalledWith(50);
  });

  it('rejects layouts that are not a set folder directly under the library root', async () => {
    const { deps } = makeDeps();
    fs.writeFileSync(`${root}/loose.mkv`, 'x');
    await expect(mergeSet(params({ currentFile: `${root}/loose.mkv` }), deps)).rejects.toThrow(/not inside a set folder/);
    fs.mkdirSync(`${setDir}/nested`);
    fs.writeFileSync(`${setDir}/nested/x.mkv`, 'x');
    await expect(mergeSet(params({ currentFile: `${setDir}/nested/x.mkv` }), deps)).rejects.toThrow(/not inside a set folder/);
  });

  it('fails when the current file is not among the listed video files', async () => {
    const { deps } = makeDeps();
    write('3.avi');
    await expect(mergeSet(params({ currentFile: `${setDir}/3.avi` }), deps)).rejects.toThrow(/container filter must match/);
  });

  it('reports notReady for a set with a single file, and does not lock or write anything', async () => {
    const { deps } = makeDeps();
    fs.rmSync(`${setDir}/2_fr.mkv`);
    expect(await mergeSet(params(), deps)).toBe('notReady');
    expect(fs.existsSync(out)).toBe(false);
  });

  it('returns alreadyMerged for later jobs of the same set without waiting or muxing', async () => {
    const first = makeDeps();
    await mergeSet(params(), first.deps);
    const second = makeDeps();
    const sleep = jest.fn();
    expect(await mergeSet(params({ currentFile: `${setDir}/2_fr.mkv`, stableSeconds: 60 }), { ...second.deps, sleep })).toBe('alreadyMerged');
    expect(second.deps.mux).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
  });

  it('refuses to touch an output made for a different set, unless overwrite is on', async () => {
    await mergeSet(params(), makeDeps().deps);
    write('3_es.mkv', 'cccccccc');
    probes['3_es.mkv'] = { tracks: [v(0), a(1, 'spa'), s(2, 'spa')], durationSec: 100 };

    const refused = makeDeps();
    await expect(mergeSet(params(), refused.deps)).rejects.toThrow(/set has changed since it was written/);
    expect(refused.deps.mux).not.toHaveBeenCalled();
    expect(fs.readFileSync(`${out}/Show S01E01.mkv`, 'utf8')).toBe('merged');
    expect(fs.existsSync(`${out}/.Show S01E01.lock`)).toBe(false);

    const replaced = makeDeps();
    expect(await mergeSet(params({ overwriteExisting: true }), replaced.deps)).toBe('merged');
    expect(JSON.parse(fs.readFileSync(`${out}/Show S01E01.merge.json`, 'utf8')).inputs).toHaveLength(3);
    // and the next job sees the new manifest as current
    expect(await mergeSet(params({ overwriteExisting: true }), makeDeps().deps)).toBe('alreadyMerged');
  });

  it('refuses an existing output with no manifest', async () => {
    fs.mkdirSync(out);
    fs.writeFileSync(`${out}/Show S01E01.mkv`, 'someone elses');
    await expect(mergeSet(params(), makeDeps().deps)).rejects.toThrow(/not made by this plugin/);
    expect(fs.readFileSync(`${out}/Show S01E01.mkv`, 'utf8')).toBe('someone elses');
  });

  it('returns locked when another job holds the lock', async () => {
    fs.mkdirSync(out);
    fs.writeFileSync(`${out}/.Show S01E01.lock`, '{}');
    const { deps } = makeDeps();
    expect(await mergeSet(params(), deps)).toBe('locked');
    expect(deps.mux).not.toHaveBeenCalled();
    expect(fs.existsSync(`${out}/.Show S01E01.lock`)).toBe(true);
  });

  it('fails on a duration mismatch before muxing, naming the file, and releases the lock', async () => {
    probes['2_fr.mkv'].durationSec = 104.5;
    const { deps } = makeDeps();
    await expect(mergeSet(params(), deps)).rejects.toThrow(/2_fr\.mkv is 104\.5s/);
    expect(deps.mux).not.toHaveBeenCalled();
    expect(fs.existsSync(`${out}/.Show S01E01.lock`)).toBe(false);
  });

  it('ignores the duration of an input that contributes nothing', async () => {
    probes['2_fr.mkv'] = { tracks: [v(0), a(1, 'eng')], durationSec: 500 };
    expect(await mergeSet(params(), makeDeps().deps)).toBe('merged');
  });

  it('accepts mkvmerge exit 1 and logs its warnings', async () => {
    const { deps, logs } = makeDeps({
      mux: jest.fn((args: string[]) => {
        fs.writeFileSync(args[args.indexOf('-o') + 1], 'merged');
        return Promise.resolve({ code: 1, notes: ['#GUI#warning odd timestamps'] });
      }),
    });
    expect(await mergeSet(params(), deps)).toBe('merged');
    expect(logs).toContain('#GUI#warning odd timestamps');
  });

  it.each([
    ['exit 2', { code: 2, notes: ['#GUI#error boom'] }, /exited with code 2: #GUI#error boom/],
    ['a signal', { code: null, notes: [] }, /killed by a signal/],
  ])('removes the partial and the lock when mkvmerge fails with %s', async (_n, result, msg) => {
    const { deps } = makeDeps({
      mux: jest.fn((args: string[]) => {
        fs.writeFileSync(args[args.indexOf('-o') + 1], 'half');
        return Promise.resolve(result);
      }),
    });
    await expect(mergeSet(params(), deps)).rejects.toThrow(msg);
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it('removes the partial and writes no output when verification fails', async () => {
    const { deps } = makeDeps({
      probe: jest.fn((p: string) => {
        const r = probeFor(p);
        return Promise.resolve(path.basename(p).endsWith('.partial') ? { ...r, tracks: r.tracks.slice(0, 2) } : r);
      }),
    });
    await expect(mergeSet(params(), deps)).rejects.toThrow(/does not match the plan/);
    expect(fs.readdirSync(out)).toEqual([]);
  });

  it('removes a stale partial from an earlier crash before muxing', async () => {
    fs.mkdirSync(out);
    fs.writeFileSync(`${out}/.Show S01E01.mkv.partial`, 'junk');
    let sawJunk = true;
    const { deps } = makeDeps({
      mux: jest.fn((args: string[]) => {
        sawJunk = fs.existsSync(args[args.indexOf('-o') + 1]);
        fs.writeFileSync(args[args.indexOf('-o') + 1], 'merged');
        return Promise.resolve({ code: 0, notes: [] });
      }),
    });
    expect(await mergeSet(params(), deps)).toBe('merged');
    expect(sawJunk).toBe(false);
  });

  it('waits for a folder that is still changing, then merges the set as it is afterwards', async () => {
    let t = 0;
    let sleeps = 0;
    const { deps, logs } = makeDeps({
      now: () => t,
      sleep: (ms: number) => {
        t += ms;
        sleeps += 1;
        if (sleeps === 1) {
          write('3_es.mkv', 'cccccccc');
          probes['3_es.mkv'] = { tracks: [v(0), a(1, 'spa'), s(2, 'spa')], durationSec: 100 };
        }
        return Promise.resolve();
      },
    });
    expect(await mergeSet(params({ stableSeconds: 30, maxWaitSeconds: 900, pollSeconds: 10 }), deps)).toBe('merged');
    expect(logs).toContain('Set folder changed; restarting the stability wait');
    expect(JSON.parse(fs.readFileSync(`${out}/Show S01E01.merge.json`, 'utf8')).inputs).toHaveLength(3);
  });

  it('lets exactly one of several concurrent jobs merge', async () => {
    const results = await Promise.all(
      ['1_en.mkv', '2_fr.mkv', '1_en.mkv', '2_fr.mkv'].map((f) => mergeSet(params({ currentFile: `${setDir}/${f}` }), makeDeps().deps)),
    );
    expect(results.filter((r) => r === 'merged')).toHaveLength(1);
    results.filter((r) => r !== 'merged').forEach((r) => expect(['locked', 'alreadyMerged']).toContain(r));
    expect(fs.existsSync(`${out}/Show S01E01.mkv`)).toBe(true);
  });
});
