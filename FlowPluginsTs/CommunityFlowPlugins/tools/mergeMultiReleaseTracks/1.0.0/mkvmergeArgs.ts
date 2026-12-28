import { IMergePlan } from './mergePlan';

export interface IMkvmergeCommand {
  args: string[],
  /** Plan input index -> mkvmerge file index in `args` (inputs that contribute nothing are absent). */
  fileIndexByInput: Record<number, number>,
}

export interface IMkvmergeArgsOptions {
  outputPath: string,
  /** Segment title; only set when the video source has one. */
  title?: string,
  /** Add --gui-mode so mkvmerge prints `#GUI#progress N%` lines. */
  guiMode?: boolean,
}

const ids = (list: number[]): string => list.join(',');

/**
 * Build the mkvmerge argv for a plan. Pure; the result is for an argv-based spawn (never a shell
 * string), so paths and titles need no quoting.
 *
 * The video source is always the first file: mkvmerge takes the segment title and track defaults from
 * the first file, and this keeps that file the one the plan keeps chapters and tags from.
 */
export const buildMkvmergeArgs = (
  plan: IMergePlan,
  options: IMkvmergeArgsOptions,
): IMkvmergeCommand => {
  const fileOrder = [plan.videoSourceIndex].concat(
    plan.perInput.map((p) => p.index).filter((i) => i !== plan.videoSourceIndex),
  ).filter((i) => {
    const p = plan.perInput[i];
    return p.videoIds.length + p.audioIds.length + p.subtitleIds.length > 0;
  });

  const fileIndexByInput: Record<number, number> = {};
  fileOrder.forEach((inputIndex, fileIndex) => {
    fileIndexByInput[inputIndex] = fileIndex;
  });

  const args: string[] = [];
  if (options.guiMode) {
    args.push('--gui-mode');
  }
  args.push('-o', options.outputPath);
  if (options.title) {
    args.push('--title', options.title);
  }

  fileOrder.forEach((inputIndex) => {
    const sel = plan.perInput[inputIndex];
    if (sel.path.charAt(0) !== '/') {
      throw new Error(`Input path must be absolute: ${sel.path}`);
    }
    args.push(...(sel.videoIds.length ? ['--video-tracks', ids(sel.videoIds)] : ['--no-video']));
    args.push(...(sel.audioIds.length ? ['--audio-tracks', ids(sel.audioIds)] : ['--no-audio']));
    args.push(...(sel.subtitleIds.length ? ['--subtitle-tracks', ids(sel.subtitleIds)] : ['--no-subtitles']));
    args.push(...(sel.attachmentIds.length ? ['--attachments', ids(sel.attachmentIds)] : ['--no-attachments']));
    if (!sel.keepChapters) {
      args.push('--no-chapters');
    }
    if (!sel.keepGlobalTags) {
      args.push('--no-global-tags');
    }
    plan.defaultFlags
      .filter((f) => f.input === inputIndex)
      .forEach((f) => args.push('--default-track-flag', `${f.trackId}:${f.default ? 1 : 0}`));
    args.push(sel.path);
  });

  args.push('--track-order', plan.trackOrder.map((r) => `${fileIndexByInput[r.input]}:${r.trackId}`).join(','));
  return { args, fileIndexByInput };
};
