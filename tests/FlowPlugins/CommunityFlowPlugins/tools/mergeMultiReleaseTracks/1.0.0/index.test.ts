/* eslint-disable max-len */
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  details,
  plugin,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/index';
import { IpluginInputArgs } from '../../../../../../FlowPluginsTs/FlowHelpers/1.0.0/interfaces/interfaces';

const haveTools = [['mkvmerge', '--version'], ['ffmpeg', '-version'], ['ffprobe', '-version']]
  .every(([tool, flag]) => spawnSync(tool, [flag]).status === 0);

let root: string;
let setDir: string;
let out: string;

const makeArgs = (file: string, inputs: Record<string, unknown> = {}): IpluginInputArgs => ({
  inputs: {
    outputDirectory: out, stableSeconds: '0', maxWaitSeconds: '5', ...inputs,
  },
  librarySettings: { folder: root },
  originalLibraryFile: { _id: file },
  inputFileObj: { _id: file },
  variables: { user: {} },
  jobLog: jest.fn(),
  updateWorker: jest.fn(),
  mkvpropeditPath: '/usr/bin/mkvpropedit',
  ffmpegPath: '/usr/bin/ffmpeg',
} as unknown as IpluginInputArgs);

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-'));
  setDir = path.join(root, 'The Simpsons S01E01');
  out = path.join(root, '_out');
  fs.mkdirSync(setDir);
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('details', () => {
  it('declares the inputs and the three outputs', () => {
    const d = details();
    expect(d.inputs.map((i) => i.name)).toEqual([
      'outputDirectory', 'videoSource', 'languagePriority', 'maxDurationDiffSeconds',
      'stableSeconds', 'maxWaitSeconds', 'overwriteExisting', 'videoExtensions',
    ]);
    expect(d.outputs.map((o) => o.number)).toEqual([1, 2, 3]);
    expect(d.inputs.find((i) => i.name === 'videoSource')?.inputUI.options).toEqual(['firstInput', 'highestResolution']);
  });
});

describe('plugin input handling', () => {
  it('requires an output directory', async () => {
    fs.writeFileSync(`${setDir}/1.mkv`, 'x');
    await expect(plugin(makeArgs(`${setDir}/1.mkv`, { outputDirectory: '  ' }))).rejects.toThrow(/Output Directory is required/);
  });

  it.each(['abc', '-1'])('rejects the non-numeric or negative duration tolerance %p', async (bad) => {
    fs.writeFileSync(`${setDir}/1.mkv`, 'x');
    fs.writeFileSync(`${setDir}/2.mkv`, 'x');
    await expect(plugin(makeArgs(`${setDir}/1.mkv`, { maxDurationDiffSeconds: bad })))
      .rejects.toThrow(/must be a number >= 0/);
  });

  it('returns output 2 for a set that does not have two files yet', async () => {
    fs.writeFileSync(`${setDir}/1.mkv`, 'x');
    const result = await plugin(makeArgs(`${setDir}/1.mkv`));
    expect(result.outputNumber).toBe(2);
    expect(result.outputFileObj._id).toBe(`${setDir}/1.mkv`);
  });

  it('fails for a file that is not in a set folder', async () => {
    fs.writeFileSync(`${root}/loose.mkv`, 'x');
    await expect(plugin(makeArgs(`${root}/loose.mkv`))).rejects.toThrow(/not inside a set folder/);
  });
});

// Real mkvmerge / ffmpeg / ffprobe, skipped where they are not installed (e.g. upstream CI).
(haveTools ? describe : describe.skip)('plugin end to end with real tools', () => {
  const sh = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'pipe' });
  const srt = (name: string, text: string) => fs.writeFileSync(
    path.join(setDir, name),
    `1\n00:00:00,000 --> 00:00:01,000\n${text}\n\n`,
  );

  const media = (name: string, size: string, audio: string[], subs: [string, string][], extra: string[] = []) => {
    const args = ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=d=3:s=${size}:r=25`];
    audio.forEach((_, i) => args.push('-f', 'lavfi', '-i', `sine=f=${400 + 100 * i}:d=3`));
    subs.forEach(([, file]) => args.push('-i', path.join(setDir, file)));
    args.push('-map', '0');
    audio.forEach((_, i) => args.push('-map', String(i + 1)));
    subs.forEach((_, i) => args.push('-map', String(audio.length + i + 1)));
    args.push('-c:v', 'libx264', '-c:a', 'aac', '-c:s', name.endsWith('.mp4') ? 'mov_text' : 'srt');
    audio.forEach((l, i) => args.push(`-metadata:s:a:${i}`, `language=${l}`));
    subs.forEach(([l], i) => args.push(`-metadata:s:s:${i}`, `language=${l}`));
    args.push(...extra, path.join(setDir, name));
    sh('ffmpeg', args);
  };

  const tracks = (file: string) => JSON.parse(sh('mkvmerge', ['-J', file]).toString()).tracks
    .map((t: { type: string, properties: { language: string, default_track: boolean } }) => (
      `${t.type[0]}:${t.properties.language}${t.properties.default_track ? '*' : ''}`
    ));

  it('merges the documented three-release example, mixing MKV and MP4 inputs', async () => {
    ['en', 'es', 'fr'].forEach((l) => srt(`${l}.srt`, l));
    media('1_R1.mkv', '320x180', ['eng'], [['eng', 'en.srt'], ['spa', 'es.srt']]);
    media('2_R2.mp4', '160x90', ['fre', 'eng'], [['fre', 'fr.srt'], ['eng', 'en.srt']]);
    media('3_R3.mkv', '240x135', ['eng', 'spa'], [['eng', 'en.srt'], ['spa', 'es.srt']]);

    const args = makeArgs(`${setDir}/2_R2.mp4`);
    const result = await plugin(args);

    expect(result.outputNumber).toBe(1);
    const merged = `${out}/The Simpsons S01E01.mkv`;
    expect(tracks(merged)).toEqual([
      'v:und*', 'a:eng*', 'a:fre', 'a:spa', 's:eng', 's:fre', 's:spa',
    ]);
    const video = JSON.parse(sh('mkvmerge', ['-J', merged]).toString()).tracks[0];
    expect(video.properties.pixel_dimensions).toBe('320x180');
    expect(fs.readdirSync(out).sort()).toEqual(['The Simpsons S01E01.merge.json', 'The Simpsons S01E01.mkv']);

    // A second job of the same set does nothing.
    expect((await plugin(makeArgs(`${setDir}/3_R3.mkv`))).outputNumber).toBe(3);
  }, 60000);

  it('fails a PAL-style length difference before writing anything', async () => {
    srt('en.srt', 'en');
    media('1_a.mkv', '160x90', ['eng'], [['eng', 'en.srt']]);
    media('2_b.mkv', '160x90', ['fre'], [], ['-t', '0.5']);
    await expect(plugin(makeArgs(`${setDir}/1_a.mkv`))).rejects.toThrow(/Duration mismatch/);
    expect(fs.existsSync(`${out}/The Simpsons S01E01.mkv`)).toBe(false);
  }, 60000);
});
