import fs from 'fs';
import path from 'path';
import {
  parseFfprobeDuration,
  parseMkvmergeJson,
  probeInput,
  runTool,
  ToolRunner,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mkvmergeProbe';

const fixture = (name: string): string => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

describe('parseMkvmergeJson', () => {
  it('reads tracks, flags, dimensions, attachments and title from an mkvmerge-style file', () => {
    const r = parseMkvmergeJson(fixture('a.mkv.mkvmerge.json'), '/m/a.mkv');
    expect(r.title).toBe('Ex Title');
    expect(r.tracks.map((t) => [t.id, t.type, t.language, t.forced])).toEqual([
      [0, 'video', 'und', false],
      [1, 'audio', 'eng', false],
      [2, 'audio', 'fre', false],
      [3, 'subtitles', 'eng', false],
      [4, 'subtitles', 'fre', true],
    ]);
    expect(r.tracks[0]).toMatchObject({ width: 320, height: 180, codec: 'AVC/H.264/MPEG-4p10' });
    expect(r.tracks[1].width).toBeUndefined();
    expect(r.tracks[1].languageIetf).toBeNull();
    expect(r.attachments).toEqual([
      {
        id: 1, name: 'Test.ttf', size: 2000, contentType: 'font/ttf',
      },
    ]);
  });

  it('reads MP4, AVI and TS: language may be und or null, no attachments, no title', () => {
    const mp4 = parseMkvmergeJson(fixture('b.mp4.mkvmerge.json'), '/m/b.mp4');
    expect(mp4.tracks.map((t) => t.language)).toEqual(['und', 'fre']);
    const avi = parseMkvmergeJson(fixture('c.avi.mkvmerge.json'), '/m/c.avi');
    expect(avi.tracks.map((t) => t.language)).toEqual([null, null]);
    const ts = parseMkvmergeJson(fixture('d.ts.mkvmerge.json'), '/m/d.ts');
    expect(ts.tracks.map((t) => t.language)).toEqual([null, 'spa']);
    [mp4, avi, ts].forEach((r) => {
      expect(r.attachments).toEqual([]);
      expect(r.title).toBe('');
    });
  });

  it('ignores track types the planner does not handle', () => {
    const raw = JSON.stringify({
      container: { recognized: true, supported: true, properties: {} },
      tracks: [{
        id: 0, type: 'buttons', codec: 'x', properties: {},
      }, {
        id: 1, type: 'audio', codec: 'AAC', properties: {},
      }],
    });
    expect(parseMkvmergeJson(raw, '/m/x.mkv').tracks.map((t) => t.id)).toEqual([1]);
  });

  it.each([
    ['not json', /invalid JSON/],
    [JSON.stringify({ container: { recognized: false, supported: false } }), /Not a media file/],
    [JSON.stringify({ container: { recognized: true, supported: false } }), /Not a media file/],
    [JSON.stringify({}), /Not a media file/],
  ])('rejects %s', (raw, msg) => {
    expect(() => parseMkvmergeJson(raw, '/m/x.mkv')).toThrow(msg);
  });
});

describe('parseFfprobeDuration', () => {
  it('parses the format duration', () => {
    expect(parseFfprobeDuration(fixture('a.mkv.ffprobe.json'), '/m/a.mkv')).toBeCloseTo(5.023);
    expect(parseFfprobeDuration(fixture('d.ts.ffprobe.json'), '/m/d.ts')).toBeGreaterThan(4);
  });

  it.each(['{}', '{"format":{}}', '{"format":{"duration":"N/A"}}', '{"format":{"duration":"0"}}', 'garbage'])(
    'throws for %s',
    (raw) => {
      expect(() => parseFfprobeDuration(raw, '/m/x.mkv')).toThrow(/Cannot determine the duration of \/m\/x\.mkv/);
    },
  );
});

describe('probeInput', () => {
  const tools = (run: ToolRunner) => ({ mkvmergePath: 'mkvmerge', ffprobePath: 'ffprobe', run });
  const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' });

  it('combines mkvmerge tracks with the ffprobe duration and calls both with argv arrays', async () => {
    const run = jest.fn((cmd: string) => Promise.resolve(cmd === 'mkvmerge'
      ? ok(fixture('c.avi.mkvmerge.json'))
      : ok(fixture('c.avi.ffprobe.json'))));
    const r = await probeInput('/m/it\'s "c" .avi', tools(run));
    expect(r.durationSec).toBeGreaterThan(4);
    expect(r.tracks).toHaveLength(2);
    expect(run).toHaveBeenNthCalledWith(1, 'mkvmerge', ['-J', '/m/it\'s "c" .avi']);
    expect(run).toHaveBeenNthCalledWith(2, 'ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', '/m/it\'s "c" .avi',
    ]);
  });

  it('accepts mkvmerge exit 1 (warnings) and rejects exit 2, null and a failing ffprobe', async () => {
    const mk = fixture('b.mp4.mkvmerge.json');
    const ff = fixture('b.mp4.ffprobe.json');
    const make = (mkCode: number | null, ffCode: number): ToolRunner => (cmd) => Promise.resolve(cmd === 'mkvmerge'
      ? { code: mkCode, stdout: mk, stderr: 'warn' }
      : { code: ffCode, stdout: ff, stderr: 'ffboom' });
    await expect(probeInput('/m/b.mp4', tools(make(1, 0)))).resolves.toMatchObject({ path: '/m/b.mp4' });
    await expect(probeInput('/m/b.mp4', tools(make(2, 0)))).rejects.toThrow(/mkvmerge -J failed \(exit 2\)/);
    await expect(probeInput('/m/b.mp4', tools(make(null, 0)))).rejects.toThrow(/exit null/);
    await expect(probeInput('/m/b.mp4', tools(make(0, 1)))).rejects.toThrow(/ffprobe failed \(exit 1\).*ffboom/);
  });

  it('throws when ffprobe reports no duration', async () => {
    const run: ToolRunner = (cmd) => Promise.resolve(cmd === 'mkvmerge'
      ? ok(fixture('b.mp4.mkvmerge.json'))
      : ok('{"format":{"duration":"N/A"}}'));
    await expect(probeInput('/m/b.mp4', tools(run))).rejects.toThrow(/Cannot determine the duration/);
  });
});

describe('runTool', () => {
  const node = process.execPath;

  it('passes empty, spaced and trailing-space arguments through untouched and splits the streams', async () => {
    const script = 'process.stdout.write(JSON.stringify(process.argv.slice(1)));process.stderr.write("err")';
    const r = await runTool(node, ['-e', script, '', 'a b', ' trailing ']);
    expect(r).toMatchObject({ code: 0, stderr: 'err' });
    expect(JSON.parse(r.stdout)).toEqual(['', 'a b', ' trailing ']);
  });

  it('reports a non-zero exit code', async () => {
    expect(await runTool(node, ['-e', 'process.exit(3)'])).toMatchObject({ code: 3 });
  });

  it('reports a signal kill as a null code', async () => {
    expect(await runTool(node, ['-e', 'process.kill(process.pid, "SIGKILL")'])).toMatchObject({ code: null });
  });

  it('rejects when the program cannot be started', async () => {
    await expect(runTool('/nonexistent/tool', [])).rejects.toThrow(/Failed to run \/nonexistent\/tool/);
  });
});
