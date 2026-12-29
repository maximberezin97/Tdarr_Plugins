/* eslint-disable max-len */
import { buildMergePlan, IMergeInput, IMergeTrack } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergePlan';
import { IProbedInput } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mkvmergeProbe';
import { verifyMergedOutput } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/verifyOutput';

const v = (id: number): IMergeTrack => ({
  id, type: 'video', codec: 'AVC', forced: false, width: 100, height: 100,
});
const a = (id: number, lang: string, codec = 'AAC'): IMergeTrack => ({
  id, type: 'audio', codec, language: lang, languageIetf: null, forced: false,
});
const s = (id: number, lang: string): IMergeTrack => ({
  id, type: 'subtitles', codec: 'SubRip/SRT', language: lang, languageIetf: null, forced: false,
});
const input = (name: string, tracks: IMergeTrack[]): IMergeInput => ({ path: `/m/${name}.mkv`, tracks, attachments: [] });

const plan = buildMergePlan([
  input('1', [v(0), a(1, 'eng'), s(2, 'eng')]),
  input('2', [v(0), a(1, 'fre'), a(2, 'eng', 'AC-3'), s(3, 'fre')]),
], { videoSource: 'firstInput', languagePriority: '' });

// What mkvmerge -J reports for a correct output (three-letter languages, as mkvmerge writes them).
const good = (): IMergeTrack[] => [
  { ...v(0), defaultTrack: true },
  { ...a(1, 'eng'), defaultTrack: true },
  { ...a(2, 'fre'), defaultTrack: false },
  { ...s(3, 'eng'), defaultTrack: false },
  { ...s(4, 'fre'), defaultTrack: false },
];
const out = (tracks: IMergeTrack[], durationSec = 100): IProbedInput => ({
  path: '/o.mkv', tracks, attachments: [], title: '', durationSec,
});

describe('verifyMergedOutput', () => {
  it('accepts an output matching the plan, comparing languages after normalisation', () => {
    expect(() => verifyMergedOutput(plan, out(good()), 100, 3)).not.toThrow();
    const ietf = good().map((t) => (t.language ? { ...t, languageIetf: t.language === 'eng' ? 'en' : 'fr' } : t));
    expect(() => verifyMergedOutput(plan, out(ietf), 100, 3)).not.toThrow();
  });

  it('detects reordered tracks (mkvmerge exits 0 when --track-order is wrong)', () => {
    const t = good();
    [t[1], t[2]] = [t[2], t[1]];
    expect(() => verifyMergedOutput(plan, out(t), 100, 3)).toThrow(/track 1: expected audio\/en, found audio\/fr/);
  });

  it('detects a missing or extra track', () => {
    expect(() => verifyMergedOutput(plan, out(good().slice(0, 4)), 100, 3)).toThrow(/expected 5 tracks, found 4/);
    expect(() => verifyMergedOutput(plan, out([...good(), s(5, 'spa')]), 100, 3)).toThrow(/found 6/);
  });

  it('detects a wrong audio codec but ignores subtitle codec conversion', () => {
    const t = good();
    t[2] = { ...t[2], codec: 'MP3' };
    expect(() => verifyMergedOutput(plan, out(t), 100, 3)).toThrow(/track 2: expected codec AAC, found MP3/);
    const sub = good();
    sub[3] = { ...sub[3], codec: 'MPEG-4 timed text' };
    expect(() => verifyMergedOutput(plan, out(sub), 100, 3)).not.toThrow();
  });

  it('detects a wrong default flag', () => {
    const t = good();
    t[3] = { ...t[3], defaultTrack: true };
    expect(() => verifyMergedOutput(plan, out(t), 100, 3)).toThrow(/track 3: expected default=false, found default=true/);
  });

  it('lets the output run past the video by the subtitle tail but never fall short', () => {
    // a closing subtitle cue ends 4.3 s after the video: seen on a real episode, container duration 2701.2 vs 2696.9
    expect(() => verifyMergedOutput(plan, out(good(), 104.3), 100, 3)).not.toThrow();
    expect(() => verifyMergedOutput(plan, out(good(), 113), 100, 3)).not.toThrow();
    expect(() => verifyMergedOutput(plan, out(good(), 97), 100, 3)).not.toThrow();
    expect(() => verifyMergedOutput(plan, out(good(), 113.1), 100, 3)).toThrow(/duration 113\.1s differs .* by 13\.1s/);
    expect(() => verifyMergedOutput(plan, out(good(), 96.9), 100, 3)).toThrow(/duration 96\.9s differs .* by -3\.1s/);
  });

  it('reports every problem at once', () => {
    const t = good();
    t[3] = { ...t[3], defaultTrack: true };
    expect(() => verifyMergedOutput(plan, out(t, 200), 100, 3)).toThrow(/default=false.*duration 200/);
  });
});
