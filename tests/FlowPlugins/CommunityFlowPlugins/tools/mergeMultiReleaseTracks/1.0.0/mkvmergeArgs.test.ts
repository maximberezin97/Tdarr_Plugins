import {
  buildMkvmergeArgs,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mkvmergeArgs';
import {
  buildMergePlan,
  IMergeInput,
  IMergeOptions,
  IMergeTrack,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergePlan';

const defaults: IMergeOptions = { videoSource: 'firstInput', languagePriority: '' };
const v = (id: number, height = 1080): IMergeTrack => ({
  id, type: 'video', codec: 'AVC', forced: false, width: height * 2, height,
});
const a = (id: number, lang: string): IMergeTrack => ({
  id, type: 'audio', codec: 'AC-3', language: lang, languageIetf: null, forced: false,
});
const s = (id: number, lang: string): IMergeTrack => ({
  id, type: 'subtitles', codec: 'SubRip/SRT', language: lang, languageIetf: null, forced: false,
});
const file = (path: string, tracks: IMergeTrack[]): IMergeInput => ({ path, tracks, attachments: [] });

describe('buildMkvmergeArgs', () => {
  const r1 = file('/m/set/1_R1.mkv', [v(0, 1080), a(1, 'eng'), s(2, 'eng'), s(3, 'spa')]);
  const r2 = file('/m/set/2_R2.mkv', [v(0, 480), a(1, 'fre'), a(2, 'eng'), s(3, 'fre'), s(4, 'eng')]);
  const r3 = file('/m/set/3_R3.mkv', [v(0, 720), a(1, 'eng'), a(2, 'spa'), s(3, 'eng'), s(4, 'spa')]);

  it('builds the exact command for the three-release example', () => {
    const plan = buildMergePlan([r1, r2, r3], defaults);
    const { args, fileIndexByInput } = buildMkvmergeArgs(plan, { outputPath: '/out/.Set.mkv.partial' });
    expect(fileIndexByInput).toEqual({ 0: 0, 1: 1, 2: 2 });
    expect(args).toEqual([
      '-o', '/out/.Set.mkv.partial',
      '--video-tracks', '0', '--audio-tracks', '1', '--subtitle-tracks', '2', '--no-attachments',
      '--default-track-flag', '0:1', '--default-track-flag', '1:1', '--default-track-flag', '2:0',
      '/m/set/1_R1.mkv',
      '--no-video', '--audio-tracks', '1', '--subtitle-tracks', '3', '--no-attachments',
      '--no-chapters', '--no-global-tags',
      '--default-track-flag', '1:0', '--default-track-flag', '3:0',
      '/m/set/2_R2.mkv',
      '--no-video', '--audio-tracks', '2', '--subtitle-tracks', '4', '--no-attachments',
      '--no-chapters', '--no-global-tags',
      '--default-track-flag', '2:0', '--default-track-flag', '4:0',
      '/m/set/3_R3.mkv',
      '--track-order', '0:0,0:1,1:1,2:2,0:2,1:3,2:4',
    ]);
  });

  it('puts the video source first on the command line even when it is not the first input', () => {
    const plan = buildMergePlan([r2, r1], { ...defaults, videoSource: 'highestResolution' });
    const { args, fileIndexByInput } = buildMkvmergeArgs(plan, { outputPath: '/out/x.partial' });
    expect(fileIndexByInput).toEqual({ 1: 0, 0: 1 });
    expect(args.filter((x) => x.startsWith('/m/'))).toEqual(['/m/set/1_R1.mkv', '/m/set/2_R2.mkv']);
    // video 1:0 -> file 0; r2's fre audio (input 0, id 1) -> file 1
    expect(args[args.indexOf('--track-order') + 1].split(',')[0]).toBe('0:0');
    expect(args[args.indexOf('--track-order') + 1]).toContain('1:1');
  });

  it('omits an input that contributes nothing and renumbers the files', () => {
    const only = file('/m/set/1.mkv', [v(0), a(1, 'eng')]);
    const dup = file('/m/set/2.mkv', [v(0, 480), a(1, 'eng')]);
    const extra = file('/m/set/3.mkv', [v(0, 480), a(1, 'fre')]);
    const plan = buildMergePlan([only, dup, extra], defaults);
    const { args, fileIndexByInput } = buildMkvmergeArgs(plan, { outputPath: '/o.partial' });
    expect(fileIndexByInput).toEqual({ 0: 0, 2: 1 });
    expect(args).not.toContain('/m/set/2.mkv');
    expect(args[args.indexOf('--track-order') + 1]).toBe('0:0,0:1,1:1');
  });

  it('adds --title only when given and --gui-mode only when asked', () => {
    const plan = buildMergePlan([r1, r2], defaults);
    const bare = buildMkvmergeArgs(plan, { outputPath: '/o' }).args;
    expect(bare).not.toContain('--title');
    expect(bare).not.toContain('--gui-mode');
    const full = buildMkvmergeArgs(plan, { outputPath: '/o', title: '  The "Title"  ', guiMode: true }).args;
    expect(full.slice(0, 5)).toEqual(['--gui-mode', '-o', '/o', '--title', '  The "Title"  ']);
  });

  it('keeps awkward paths verbatim as single arguments', () => {
    const weird = '/m/set/1 - it\'s "x" (1080p) .mkv';
    const plan = buildMergePlan([file(weird, [v(0), a(1, 'eng')]), r2], defaults);
    const { args } = buildMkvmergeArgs(plan, { outputPath: '/out/a b .partial' });
    expect(args).toContain(weird);
    expect(args).toContain('/out/a b .partial');
  });

  it('refuses a relative or option-like path', () => {
    const plan = buildMergePlan([file('-evil.mkv', [v(0), a(1, 'eng')]), r2], defaults);
    expect(() => buildMkvmergeArgs(plan, { outputPath: '/o' })).toThrow(/must be absolute/);
    const rel = buildMergePlan([file('rel/1.mkv', [v(0), a(1, 'eng')]), r2], defaults);
    expect(() => buildMkvmergeArgs(rel, { outputPath: '/o' })).toThrow(/must be absolute/);
  });

  it('selects attachments and keeps them off inputs that contribute none', () => {
    const ass: IMergeTrack = { ...s(2, 'eng'), codec: 'SubStationAlpha' };
    const one: IMergeInput = {
      path: '/m/1.mkv',
      tracks: [v(0), a(1, 'eng'), ass],
      attachments: [{
        id: 1, name: 'A.ttf', size: 9, contentType: 'font/ttf',
      }, {
        id: 2, name: 'B.ttf', size: 9, contentType: 'font/ttf',
      }],
    };
    const plan = buildMergePlan([one, file('/m/2.mkv', [v(0, 480), a(1, 'fre')])], defaults);
    const { args } = buildMkvmergeArgs(plan, { outputPath: '/o' });
    const at = args.indexOf('--attachments');
    expect(args.slice(at, at + 2)).toEqual(['--attachments', '1,2']);
    expect(args.filter((x) => x === '--no-attachments')).toHaveLength(1);
  });
});
