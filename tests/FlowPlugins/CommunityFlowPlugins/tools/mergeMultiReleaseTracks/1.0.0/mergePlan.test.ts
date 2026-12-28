import {
  buildMergePlan,
  IMergeAttachment,
  IMergeInput,
  IMergeOptions,
  IMergeTrack,
} from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/mergePlan';

const defaults: IMergeOptions = { videoSource: 'firstInput', languagePriority: '' };

const v = (id: number, height = 1080, codec = 'MPEG-4p10/AVC/h.264'): IMergeTrack => ({
  id, type: 'video', codec, forced: false, width: Math.round((height * 16) / 9), height,
});
const a = (id: number, lang: string | null, ietf: string | null = null, codec = 'AC-3'): IMergeTrack => ({
  id, type: 'audio', codec, language: lang, languageIetf: ietf, forced: false,
});
const s = (
  id: number,
  lang: string | null,
  extra: Partial<IMergeTrack> = {},
): IMergeTrack => ({
  id, type: 'subtitles', codec: 'SubRip/SRT', language: lang, languageIetf: null, forced: false, ...extra,
});
const file = (name: string, tracks: IMergeTrack[], attachments: IMergeAttachment[] = []): IMergeInput => ({
  path: `/media/set/${name}.mkv`, tracks, attachments,
});
const font = (id: number, name: string, size: number): IMergeAttachment => ({
  id, name, size, contentType: 'application/x-truetype-font',
});

const refs = (plan: ReturnType<typeof buildMergePlan>) => plan.trackOrder.map((r) => `${r.input}:${r.trackId}`);

describe('buildMergePlan', () => {
  const r1 = file('R1', [v(0, 1080), a(1, 'eng'), s(2, 'eng'), s(3, 'spa')]);
  const r2 = file('R2', [v(0, 480), a(1, 'fre'), a(2, 'eng'), s(3, 'fre'), s(4, 'eng')]);
  const r3 = file('R3', [v(0, 720), a(1, 'eng'), a(2, 'spa'), s(3, 'eng'), s(4, 'spa')]);

  it('produces the documented three-release result', () => {
    const plan = buildMergePlan([r1, r2, r3], defaults);
    expect(plan.videoSourceIndex).toBe(0);
    expect(plan.expectedOutputTracks.map((t) => `${t.type}:${t.language}`)).toEqual([
      'video:und', 'audio:en', 'audio:fr', 'audio:es', 'subtitles:en', 'subtitles:fr', 'subtitles:es',
    ]);
    // Which input supplies each track.
    expect(refs(plan)).toEqual(['0:0', '0:1', '1:1', '2:2', '0:2', '1:3', '2:4']);
    expect(plan.perInput.map((p) => [p.audioIds, p.subtitleIds])).toEqual([
      [[1], [2]], [[1], [3]], [[2], [4]],
    ]);
  });

  it('takes a language audio+subs from the pair input even when an earlier input has audio only', () => {
    const early = file('A', [v(0), a(1, 'fre')]);
    const late = file('B', [v(0, 480), a(1, 'fre'), s(2, 'fre')]);
    const plan = buildMergePlan([early, late], defaults);
    expect(plan.perInput[0].audioIds).toEqual([]);
    expect(plan.perInput[1].audioIds).toEqual([1]);
    expect(plan.perInput[1].subtitleIds).toEqual([2]);
  });

  it('does not let a forced-only subtitle form the pair', () => {
    const early = file('A', [v(0), a(1, 'eng'), s(2, 'eng', { forced: true })]);
    const late = file('B', [v(0, 480), a(1, 'eng'), s(2, 'eng')]);
    const plan = buildMergePlan([early, late], defaults);
    // Pair is B (audio + full sub); A's audio and forced sub for eng are dropped.
    expect(plan.perInput[0].audioIds).toEqual([]);
    expect(plan.perInput[0].subtitleIds).toEqual([]);
    expect(plan.perInput[1].audioIds).toEqual([1]);
    expect(plan.perInput[1].subtitleIds).toEqual([2]);
  });

  it('keeps forced-only subtitles with the audio source when no full subtitle exists', () => {
    const early = file('A', [v(0), a(1, 'eng'), s(2, 'eng', { forced: true })]);
    const late = file('B', [v(0, 480), a(1, 'eng'), s(2, 'eng', { forced: true })]);
    const plan = buildMergePlan([early, late], defaults);
    expect(plan.perInput[0].subtitleIds).toEqual([2]);
    expect(plan.perInput[1].subtitleIds).toEqual([]);
  });

  it('falls back to any input with a subtitle when only forced ones exist and the audio source has none', () => {
    const early = file('A', [v(0), a(1, 'eng')]);
    const late = file('B', [v(0, 480), s(1, 'eng', { forced: true })]);
    const plan = buildMergePlan([early, late], defaults);
    expect(plan.perInput[0].audioIds).toEqual([1]);
    expect(plan.perInput[1].subtitleIds).toEqual([1]);
  });

  it('takes audio and subtitles from different inputs when no input has both', () => {
    const one = file('A', [v(0), a(1, 'eng')]);
    const two = file('B', [v(0, 480), s(1, 'eng')]);
    const plan = buildMergePlan([one, two], defaults);
    expect(plan.perInput[0].audioIds).toEqual([1]);
    expect(plan.perInput[1].subtitleIds).toEqual([1]);
  });

  it('keeps every track of a language from the chosen input and drops them from later inputs', () => {
    const one = file('A', [v(0), a(1, 'eng'), a(2, 'eng'), a(3, 'eng'), s(4, 'eng'), s(5, 'eng', { forced: true })]);
    const two = file('B', [v(0, 480), a(1, 'eng'), s(2, 'eng')]);
    const plan = buildMergePlan([one, two], defaults);
    expect(plan.perInput[0].audioIds).toEqual([1, 2, 3]);
    expect(plan.perInput[0].subtitleIds).toEqual([4, 5]);
    expect(plan.perInput[1].audioIds).toEqual([]);
    expect(plan.decisionLog.join('\n')).toMatch(/Input 2 .* adds no tracks/);
  });

  it('keeps untagged tracks only from the video source', () => {
    const one = file('A', [v(0), a(1, null), a(2, 'eng')]);
    const two = file('B', [v(0, 480), a(1, 'fre'), a(2, 'und'), s(3, null)]);
    const plan = buildMergePlan([one, two], defaults);
    expect(plan.perInput[0].audioIds).toEqual([1, 2]);
    expect(plan.perInput[1].audioIds).toEqual([1]);
    expect(plan.perInput[1].subtitleIds).toEqual([]);
    expect(plan.decisionLog.join('\n')).toMatch(/Input 2: dropped tracks with no language tag/);
  });

  it('throws when an input adds nothing and only because its tracks are untagged', () => {
    const one = file('A', [v(0), a(1, 'eng')]);
    const two = file('B_untagged', [v(0, 480), a(1, null), s(2, 'und')]);
    expect(() => buildMergePlan([one, two], defaults)).toThrow(/Input 2 \(B_untagged\.mkv\).*no language tag/);
  });

  it('tells the user how to tag an untagged MKV with mkvpropedit, naming the first untagged track', () => {
    const one = file('A', [v(0), a(1, 'eng')]);
    const two = file('B_untagged', [v(0, 480), a(1, 'eng'), a(2, null), s(3, 'und')]);
    // a(1,'eng') is a duplicate of input 1; a(2) and s(3) are the untagged tracks, a#2 and subtitles #1.
    expect(() => buildMergePlan([one, two], defaults)).toThrow(
      new RegExp(
        'Untagged: audio #2, subtitles #1\\. Set each language, e\\.g\\. '
        + 'mkvpropedit "/media/set/B_untagged\\.mkv" --edit track:a2 --set language=eng',
      ),
    );
  });

  it('tells the user to remux a non-MKV input, since mkvpropedit only edits MKV', () => {
    const one = file('A', [v(0), a(1, 'eng')]);
    const two: IMergeInput = {
      path: '/m/set/2 - French (1080p).avi',
      tracks: [v(0, 480), a(1, null)],
      attachments: [],
    };
    let message = '';
    try {
      buildMergePlan([one, two], defaults);
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('Untagged: audio #1.');
    expect(message).toContain('mkvpropedit only edits MKV files');
    expect(message).toContain(
      'mkvmerge -o "/m/set/2 - French (1080p).mkv" --language 1:eng "/m/set/2 - French (1080p).avi"',
    );
    expect(message).not.toContain('--edit');
  });

  it('does not throw for an untagged input that still contributes a tagged track', () => {
    const one = file('A', [v(0), a(1, 'eng')]);
    const two = file('B', [v(0, 480), a(1, null), a(2, 'fre')]);
    expect(() => buildMergePlan([one, two], defaults)).not.toThrow();
  });

  it('treats region-significant variants as different languages', () => {
    const one = file('A', [v(0), a(1, 'spa', 'es-ES')]);
    const two = file('B', [v(0, 480), a(1, 'spa', 'es-419'), a(2, 'por', 'pt-BR')]);
    const plan = buildMergePlan([one, two], defaults);
    expect(plan.expectedOutputTracks.map((t) => t.language)).toEqual(['und', 'es-es', 'es-419', 'pt-br']);
  });

  it('treats other regional variants as one language', () => {
    const one = file('A', [v(0), a(1, 'eng', 'en-US')]);
    const two = file('B', [v(0, 480), a(1, 'eng', 'en-GB')]);
    const plan = buildMergePlan([one, two], defaults);
    expect(plan.perInput[1].audioIds).toEqual([]);
  });

  describe('video source', () => {
    it('picks the first input by default', () => {
      const plan = buildMergePlan([file('A', [v(0, 480)]), file('B', [v(0, 2160)])], defaults);
      expect(plan.videoSourceIndex).toBe(0);
      expect(plan.perInput[0].videoIds).toEqual([0]);
      expect(plan.perInput[1].videoIds).toEqual([]);
    });

    it('picks the highest resolution when asked, ties going to the earlier input', () => {
      const inputs = [file('A', [v(0, 720)]), file('B', [v(0, 2160)]), file('C', [v(0, 2160)])];
      const plan = buildMergePlan(inputs, { ...defaults, videoSource: 'highestResolution' });
      expect(plan.videoSourceIndex).toBe(1);
    });

    it('skips cover-art video tracks', () => {
      const withCover = file('A', [v(0, 480, 'MJPEG'), v(1, 1080), a(2, 'eng')]);
      const plan = buildMergePlan([withCover, file('B', [v(0), a(1, 'fre')])], defaults);
      expect(plan.perInput[0].videoIds).toEqual([1]);
    });

    it('does not choose a cover-art-only input as the highest resolution', () => {
      const coverOnly = file('A', [v(0, 4000, 'PNG'), a(1, 'eng')]);
      const real = file('B', [v(0, 720), a(1, 'fre')]);
      const plan = buildMergePlan([coverOnly, real], { ...defaults, videoSource: 'highestResolution' });
      expect(plan.videoSourceIndex).toBe(1);
    });

    it('throws when the first input has no video track and firstInput is used', () => {
      expect(() => buildMergePlan([file('A', [a(0, 'eng')]), file('B', [v(0)])], defaults))
        .toThrow(/no video track/);
    });

    it('throws when no input has a video track', () => {
      expect(() => buildMergePlan(
        [file('A', [a(0, 'eng')]), file('B', [a(0, 'fre')])],
        { ...defaults, videoSource: 'highestResolution' },
      )).toThrow(/No input has a video track/);
    });
  });

  it('requires at least two inputs', () => {
    expect(() => buildMergePlan([file('A', [v(0)])], defaults)).toThrow(/at least 2/);
  });

  describe('ordering', () => {
    const one = file('A', [v(0), a(1, 'eng'), s(2, 'eng')]);
    const two = file('B', [v(0, 480), a(1, 'fre'), s(2, 'fre')]);
    const three = file('C', [v(0, 480), a(1, 'spa'), s(2, 'spa')]);

    it('keeps input order by default', () => {
      const plan = buildMergePlan([one, two, three], defaults);
      expect(plan.expectedOutputTracks.map((t) => t.language)).toEqual(['und', 'en', 'fr', 'es', 'en', 'fr', 'es']);
    });

    it('sorts audio and subtitles by the priority list, unlisted last, stably', () => {
      const plan = buildMergePlan([one, two, three], { ...defaults, languagePriority: 'spa, fre' });
      expect(plan.expectedOutputTracks.map((t) => `${t.type[0]}:${t.language}`)).toEqual([
        'v:und', 'a:es', 'a:fr', 'a:en', 's:es', 's:fr', 's:en',
      ]);
    });

    it('lets a priority entry without region rank a regional variant', () => {
      const pt = file('B', [v(0, 480), a(1, 'por', 'pt-BR')]);
      const plan = buildMergePlan([one, pt], { ...defaults, languagePriority: 'pt,en' });
      expect(plan.expectedOutputTracks.map((t) => t.language)).toEqual(['und', 'pt-br', 'en', 'en']);
    });
  });

  describe('default flags', () => {
    it('defaults only the video and the first audio track, and sets every track explicitly', () => {
      const one = file('A', [v(0), a(1, 'eng'), s(2, 'eng')]);
      const two = file('B', [v(0, 480), a(1, 'fre'), s(2, 'fre')]);
      const plan = buildMergePlan([one, two], defaults);
      expect(plan.defaultFlags).toHaveLength(plan.trackOrder.length);
      expect(plan.defaultFlags.map((f) => f.default)).toEqual([true, true, false, false, false]);
    });

    it('makes the first audio after priority sorting the default', () => {
      const one = file('A', [v(0), a(1, 'eng')]);
      const two = file('B', [v(0, 480), a(1, 'fre')]);
      const plan = buildMergePlan([one, two], { ...defaults, languagePriority: 'fre' });
      expect(plan.expectedOutputTracks[1].language).toBe('fr');
      expect(plan.defaultFlags[1]).toMatchObject({ input: 1, trackId: 1, default: true });
      expect(plan.defaultFlags[2].default).toBe(false);
    });

    it('defaults only the video when there is no audio', () => {
      const plan = buildMergePlan([file('A', [v(0), s(1, 'eng')]), file('B', [v(0), s(1, 'fre')])], defaults);
      expect(plan.defaultFlags.map((f) => f.default)).toEqual([true, false, false]);
    });
  });

  it('keeps chapters and global tags from the video source only', () => {
    const plan = buildMergePlan([file('A', [v(0, 480), a(1, 'eng')]), file('B', [v(0, 1080), a(1, 'fre')])],
      { ...defaults, videoSource: 'highestResolution' });
    expect(plan.perInput.map((p) => [p.keepChapters, p.keepGlobalTags])).toEqual([[false, false], [true, true]]);
  });

  describe('attachments', () => {
    const ass = { codec: 'SubStationAlpha' };
    const cover: IMergeAttachment = {
      id: 9, name: 'cover.jpg', size: 100, contentType: 'image/jpeg',
    };

    it('keeps the video source cover and fonts only from inputs that contribute ASS subtitles', () => {
      const one = file('A', [v(0), a(1, 'eng'), s(2, 'eng', ass)], [cover, font(1, 'Arial.ttf', 10)]);
      const two = file('B', [v(0, 480), a(1, 'fre'), s(2, 'fre', ass)], [
        cover, font(1, 'Arial.ttf', 10), font(2, 'Bold.ttf', 20),
      ]);
      const three = file('C', [v(0, 480), a(1, 'spa'), s(2, 'spa')], [font(1, 'Unused.ttf', 5), { ...cover, id: 4 }]);
      const plan = buildMergePlan([one, two, three], defaults);
      expect(plan.perInput[0].attachmentIds).toEqual([9, 1]);
      // Arial.ttf (10) is a duplicate of input 1's; cover is not the video source's.
      expect(plan.perInput[1].attachmentIds).toEqual([2]);
      expect(plan.perInput[2].attachmentIds).toEqual([]);
    });

    it('keeps both when a font name clashes with different content, and warns', () => {
      const one = file('A', [v(0), a(1, 'eng'), s(2, 'eng', ass)], [font(1, 'Arial.ttf', 10)]);
      const two = file('B', [v(0, 480), a(1, 'fre'), s(2, 'fre', ass)], [font(1, 'Arial.ttf', 99)]);
      const plan = buildMergePlan([one, two], defaults);
      expect(plan.perInput[0].attachmentIds).toEqual([1]);
      expect(plan.perInput[1].attachmentIds).toEqual([1]);
      expect(plan.decisionLog.join('\n')).toMatch(/Warning: attachment "Arial.ttf"/);
    });

    it('drops the video source fonts when it contributes no ASS subtitle', () => {
      const one = file('A', [v(0), a(1, 'eng'), s(2, 'eng')], [font(1, 'Arial.ttf', 10), cover]);
      const two = file('B', [v(0, 480), a(1, 'fre')]);
      const plan = buildMergePlan([one, two], defaults);
      expect(plan.perInput[0].attachmentIds).toEqual([9]);
    });

    it('recognises fonts by file name when the mime type is generic', () => {
      const generic: IMergeAttachment = {
        id: 1, name: 'font.otf', size: 5, contentType: 'application/octet-stream',
      };
      const one = file('A', [v(0), a(1, 'eng')], [generic]);
      const two = file('B', [v(0, 480), a(1, 'fre')]);
      expect(buildMergePlan([one, two], defaults).perInput[0].attachmentIds).toEqual([]);
    });
  });
});
