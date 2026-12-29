import { normalizeLanguage } from './languages';
import { IMergePlan } from './mergePlan';
import { IProbedInput } from './mkvmergeProbe';

/**
 * Subtitle cues may end after the video does (a closing card shown for several seconds), and mkvmerge counts the
 * last cue's end in the container duration of its output, while the source files' durations did not. So the merged
 * file may be this much longer than the video source on top of the tolerance; being shorter is never excused.
 */
const SUBTITLE_TAIL_SECONDS = 10;

/**
 * Check the muxed file against the plan. mkvmerge silently ignores a --track-order id that does not
 * exist and still exits 0, so the exact ordered track list has to be compared, not just the counts.
 * Languages are normalised on both sides (mkvmerge reports `eng`, the plan holds `en`). Codecs are
 * compared for video and audio only: mkvmerge converts some subtitle formats (e.g. MP4 tx3g) on remux.
 */
// eslint-disable-next-line import/prefer-default-export
export const verifyMergedOutput = (
  plan: IMergePlan,
  output: IProbedInput,
  videoSourceDurationSec: number,
  durationToleranceSec: number,
): void => {
  const expected = plan.expectedOutputTracks;
  const actual = output.tracks;
  const problems: string[] = [];

  if (actual.length !== expected.length) {
    problems.push(`expected ${expected.length} tracks, found ${actual.length}`);
  }
  expected.forEach((exp, i) => {
    const got = actual[i];
    if (!got) {
      return;
    }
    const lang = normalizeLanguage(got.language, got.languageIetf);
    if (got.type !== exp.type || lang !== exp.language) {
      problems.push(`track ${i}: expected ${exp.type}/${exp.language}, found ${got.type}/${lang}`);
    } else if (exp.type !== 'subtitles' && got.codec !== exp.codec) {
      problems.push(`track ${i}: expected codec ${exp.codec}, found ${got.codec}`);
    }
  });

  const flags = plan.defaultFlags.map((f) => f.default);
  actual.forEach((t, i) => {
    if (i < flags.length && t.defaultTrack !== flags[i]) {
      problems.push(`track ${i}: expected default=${flags[i]}, found default=${t.defaultTrack}`);
    }
  });

  const excess = output.durationSec - videoSourceDurationSec;
  if (excess < -durationToleranceSec || excess > durationToleranceSec + SUBTITLE_TAIL_SECONDS) {
    problems.push(
      `duration ${output.durationSec.toFixed(1)}s differs from the video source's `
      + `${videoSourceDurationSec.toFixed(1)}s by ${excess.toFixed(1)}s (allowed: -${durationToleranceSec}s to `
      + `+${durationToleranceSec + SUBTITLE_TAIL_SECONDS}s)`,
    );
  }

  if (problems.length > 0) {
    throw new Error(`The merged file does not match the plan: ${problems.join('; ')}`);
  }
};
