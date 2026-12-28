import { languageRank, normalizeLanguage, parseLanguagePriority } from './languages';

export type MergeTrackType = 'video' | 'audio' | 'subtitles';

export interface IMergeTrack {
  /** mkvmerge track id: the id --audio-tracks / --track-order consume. */
  id: number,
  type: MergeTrackType,
  codec: string,
  language?: string | null,
  languageIetf?: string | null,
  forced: boolean,
  /** Default-track flag as read from the file; not used for selection (the plan sets its own). */
  defaultTrack?: boolean,
  name?: string,
  width?: number,
  height?: number,
}

export interface IMergeAttachment {
  id: number,
  name: string,
  size: number,
  contentType: string,
}

export interface IMergeInput {
  path: string,
  tracks: IMergeTrack[],
  attachments: IMergeAttachment[],
}

export interface IMergeOptions {
  videoSource: 'firstInput' | 'highestResolution',
  /** Comma-separated language codes, e.g. "eng,fre,spa". Blank keeps input order. */
  languagePriority: string,
}

export interface IMergeInputSelection {
  index: number,
  path: string,
  videoIds: number[],
  audioIds: number[],
  subtitleIds: number[],
  attachmentIds: number[],
  keepChapters: boolean,
  keepGlobalTags: boolean,
}

export interface IMergeTrackRef {
  /** Index into the inputs array (NOT the mkvmerge file index; the argv builder renumbers). */
  input: number,
  trackId: number,
}

export interface IMergeExpectedTrack {
  type: MergeTrackType,
  language: string,
  codec: string,
}

export interface IMergePlan {
  videoSourceIndex: number,
  perInput: IMergeInputSelection[],
  /** Output order: the video, then audio, then subtitles. */
  trackOrder: IMergeTrackRef[],
  /** Explicit default-track flag for EVERY selected track. */
  defaultFlags: (IMergeTrackRef & { default: boolean })[],
  /** What mkvmerge -J on the output must show, in order. */
  expectedOutputTracks: IMergeExpectedTrack[],
  decisionLog: string[],
}

const COVER_ART_CODEC = /^(mjpeg|jpeg|jpg|png|bmp|gif)/i;
const SSA_CODEC = /substationalpha|\bssa\b|\bass\b/i;
const FONT_NAME = /\.(ttf|otf|ttc|woff2?)$/i;

export const isCoverArt = (track: IMergeTrack): boolean => (
  track.type === 'video' && COVER_ART_CODEC.test(track.codec)
);

const isFontAttachment = (att: IMergeAttachment): boolean => (
  /font|truetype|opentype/i.test(att.contentType) || FONT_NAME.test(att.name)
);

const trackLang = (track: IMergeTrack): string => normalizeLanguage(track.language, track.languageIetf);

const baseName = (p: string): string => p.split('/').pop() || p;

const realVideo = (input: IMergeInput): IMergeTrack | undefined => (
  input.tracks.find((t) => t.type === 'video' && !isCoverArt(t))
);

const pickVideoSource = (inputs: IMergeInput[], option: IMergeOptions['videoSource']): number => {
  if (option === 'firstInput') {
    if (!realVideo(inputs[0])) {
      throw new Error(`First input has no video track: ${baseName(inputs[0].path)}`);
    }
    return 0;
  }
  let best = -1;
  let bestH = -1;
  let bestW = -1;
  inputs.forEach((input, i) => {
    const v = realVideo(input);
    if (!v) {
      return;
    }
    const h = v.height || 0;
    const w = v.width || 0;
    if (h > bestH || (h === bestH && w > bestW)) {
      best = i;
      bestH = h;
      bestW = w;
    }
  });
  if (best === -1) {
    throw new Error('No input has a video track');
  }
  return best;
};

/** Tell the user how to give an untagged input languages; mkvpropedit only works on Matroska files. */
const untaggedFixHint = (input: IMergeInput): string => {
  const counters: Record<string, number> = {};
  const untagged: { track: IMergeTrack, ordinal: number }[] = [];
  input.tracks.forEach((t) => {
    counters[t.type] = (counters[t.type] || 0) + 1;
    if (t.type !== 'video' && trackLang(t) === 'und') {
      untagged.push({ track: t, ordinal: counters[t.type] });
    }
  });
  const list = untagged.map((u) => `${u.track.type} #${u.ordinal}`).join(', ');
  const first = untagged[0];
  const letter = first.track.type === 'audio' ? 'a' : 's';
  if (/\.mkv$/i.test(input.path)) {
    return `Untagged: ${list}. Set each language, e.g. mkvpropedit "${input.path}" `
      + `--edit track:${letter}${first.ordinal} --set language=eng, then requeue.`;
  }
  const mkv = `${input.path.replace(/\.[^./]*$/, '')}.mkv`;
  return `Untagged: ${list}. mkvpropedit only edits MKV files, so remux it with the languages set, e.g. `
    + `mkvmerge -o "${mkv}" --language ${first.track.id}:eng "${input.path}" `
    + 'then replace the original in the set folder with the MKV and requeue.';
};

const byType = (input: IMergeInput, type: MergeTrackType, key: string): IMergeTrack[] => (
  input.tracks.filter((t) => t.type === type && trackLang(t) === key)
);

/** Index of the first input satisfying the predicate, or -1. */
const firstInput = (inputs: IMergeInput[], pred: (input: IMergeInput) => boolean): number => {
  for (let i = 0; i < inputs.length; i += 1) {
    if (pred(inputs[i])) {
      return i;
    }
  }
  return -1;
};

/** Stable sort by language rank (Array.sort stability is not relied upon). */
const rankSort = (refs: { ref: IMergeTrackRef, key: string }[], priority: string[]) => (
  refs
    .map((r, pos) => ({ ...r, pos, rank: languageRank(r.key, priority) }))
    .sort((a, b) => (a.rank - b.rank) || (a.pos - b.pos))
);

/**
 * Decide which tracks of which input go into the merged file. Pure: no I/O.
 *
 * Rules (see the epic design): one video track from the video source; audio and subtitles
 * de-duplicated per language, preferring to take a language's audio and (non-forced) subtitles from
 * the same input; every track of that language from the chosen input is kept; 'und' tracks only from
 * the video source; chapters and global tags from the video source only.
 */
export const buildMergePlan = (inputs: IMergeInput[], options: IMergeOptions): IMergePlan => {
  if (inputs.length < 2) {
    throw new Error('A merge needs at least 2 inputs');
  }
  const log: string[] = [];
  const priority = parseLanguagePriority(options.languagePriority || '');
  const v = pickVideoSource(inputs, options.videoSource);
  const videoTrack = realVideo(inputs[v]) as IMergeTrack;
  log.push(`Video: input ${v + 1} (${baseName(inputs[v].path)}), track ${videoTrack.id}`);

  const selAudio: Record<number, IMergeTrack[]> = {};
  const selSubs: Record<number, IMergeTrack[]> = {};
  inputs.forEach((_, i) => {
    selAudio[i] = [];
    selSubs[i] = [];
  });
  const droppedUnd: number[] = [];

  // Languages in order of first appearance, so the log reads in input order.
  const languages: string[] = [];
  inputs.forEach((input) => input.tracks.forEach((t) => {
    if (t.type === 'video') {
      return;
    }
    const key = trackLang(t);
    if (key !== 'und' && languages.indexOf(key) === -1) {
      languages.push(key);
    }
  }));

  languages.forEach((key) => {
    const pair = firstInput(inputs, (inp) => (
      byType(inp, 'audio', key).length > 0
      && byType(inp, 'subtitles', key).some((t) => !t.forced)
    ));
    if (pair !== -1) {
      selAudio[pair].push(...byType(inputs[pair], 'audio', key));
      selSubs[pair].push(...byType(inputs[pair], 'subtitles', key));
      log.push(`${key}: audio + subtitles together from input ${pair + 1}`);
      return;
    }
    const audioFrom = firstInput(inputs, (inp) => byType(inp, 'audio', key).length > 0);
    if (audioFrom !== -1) {
      selAudio[audioFrom].push(...byType(inputs[audioFrom], 'audio', key));
      log.push(`${key}: audio from input ${audioFrom + 1}`);
    }
    let subFrom = firstInput(inputs, (inp) => byType(inp, 'subtitles', key).some((t) => !t.forced));
    if (subFrom === -1) {
      // Only forced subtitles exist for this language: keep them with the audio when it has them.
      const withAudio = audioFrom !== -1 && byType(inputs[audioFrom], 'subtitles', key).length > 0;
      subFrom = withAudio
        ? audioFrom
        : firstInput(inputs, (inp) => byType(inp, 'subtitles', key).length > 0);
    }
    if (subFrom !== -1) {
      selSubs[subFrom].push(...byType(inputs[subFrom], 'subtitles', key));
      log.push(`${key}: subtitles from input ${subFrom + 1}`);
    }
  });

  // Untagged tracks are kept only from the video source: they cannot be compared across inputs.
  inputs.forEach((input, i) => {
    input.tracks.forEach((t) => {
      if (t.type === 'video' || trackLang(t) !== 'und') {
        return;
      }
      if (i === v) {
        (t.type === 'audio' ? selAudio : selSubs)[i].push(t);
      } else if (droppedUnd.indexOf(i) === -1) {
        droppedUnd.push(i);
      }
    });
  });

  // An input that adds nothing and had untagged tracks dropped is most likely untagged, not redundant.
  inputs.forEach((input, i) => {
    if (i === v || selAudio[i].length > 0 || selSubs[i].length > 0) {
      return;
    }
    if (droppedUnd.indexOf(i) !== -1) {
      throw new Error(
        `Input ${i + 1} (${baseName(input.path)}) contributes nothing and has tracks with no language tag. ${
          untaggedFixHint(input)}`,
      );
    }
    log.push(`Input ${i + 1} (${baseName(input.path)}) adds no tracks: every language is covered earlier`);
  });
  droppedUnd.forEach((i) => log.push(
    `Input ${i + 1}: dropped tracks with no language tag (kept only from the video source)`,
  ));

  const order = (list: IMergeTrackRef[], type: MergeTrackType) => {
    const keyed = list.map((ref) => ({
      ref,
      key: trackLang(inputs[ref.input].tracks.find((t) => t.id === ref.trackId && t.type === type) as IMergeTrack),
    }));
    return rankSort(keyed, priority).map((r) => r.ref);
  };
  const flatten = (sel: Record<number, IMergeTrack[]>): IMergeTrackRef[] => {
    const refs: IMergeTrackRef[] = [];
    inputs.forEach((_, i) => {
      sel[i].slice().sort((a, b) => a.id - b.id).forEach((t) => refs.push({ input: i, trackId: t.id }));
    });
    return refs;
  };
  const audioOrder = order(flatten(selAudio), 'audio');
  const subOrder = order(flatten(selSubs), 'subtitles');
  const trackOrder: IMergeTrackRef[] = [{ input: v, trackId: videoTrack.id }, ...audioOrder, ...subOrder];

  const trackOf = (ref: IMergeTrackRef): IMergeTrack => inputs[ref.input].tracks
    .find((t) => t.id === ref.trackId) as IMergeTrack;
  const defaultFlags = trackOrder.map((ref, idx) => ({
    ...ref,
    default: idx === 0 || (audioOrder.length > 0 && idx === 1),
  }));
  const expectedOutputTracks = trackOrder.map((ref) => {
    const t = trackOf(ref);
    return { type: t.type, language: trackLang(t), codec: t.codec };
  });

  // Attachments: the video source's non-font ones (cover art), plus fonts from each input that
  // contributes an SSA/ASS subtitle. Dedup by name+size; same name, different size keeps both.
  const attachmentIds: Record<number, number[]> = {};
  const seen: Record<string, number> = {};
  inputs.forEach((input, i) => {
    attachmentIds[i] = [];
    const usesSsa = selSubs[i].some((t) => SSA_CODEC.test(t.codec));
    input.attachments.forEach((att) => {
      const font = isFontAttachment(att);
      if (!(font ? usesSsa : i === v)) {
        return;
      }
      const sig = `${att.name}\u0000${att.size}`;
      if (seen[sig] !== undefined) {
        return;
      }
      if (Object.keys(seen).some((s) => s.split('\u0000')[0] === att.name)) {
        log.push(`Warning: attachment "${att.name}" exists with different content in another input; keeping both`);
      }
      seen[sig] = i;
      attachmentIds[i].push(att.id);
    });
  });

  const perInput = inputs.map((input, i) => ({
    index: i,
    path: input.path,
    videoIds: i === v ? [videoTrack.id] : [],
    audioIds: selAudio[i].map((t) => t.id).sort((a, b) => a - b),
    subtitleIds: selSubs[i].map((t) => t.id).sort((a, b) => a - b),
    attachmentIds: attachmentIds[i],
    keepChapters: i === v,
    keepGlobalTags: i === v,
  }));

  return {
    videoSourceIndex: v, perInput, trackOrder, defaultFlags, expectedOutputTracks, decisionLog: log,
  };
};
