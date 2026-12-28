import { execFile } from 'child_process';
import { IMergeAttachment, IMergeInput, IMergeTrack } from './mergePlan';

export interface IProbedInput extends IMergeInput {
  /** Container title, if any (mkvmerge -J container.properties.title). */
  title: string,
  durationSec: number,
}

export interface IToolResult {
  /** Exit code; null when the process was killed by a signal. */
  code: number | null,
  stdout: string,
  stderr: string,
}

export type ToolRunner = (cmd: string, args: string[]) => Promise<IToolResult>;

/**
 * Run a tool with an argv array (no shell). stdout and stderr are kept apart, nothing is trimmed and
 * empty arguments survive, unlike FlowHelpers' CLI class. Rejects only when the process cannot be
 * started; a non-zero exit is reported through `code`.
 */
export const runTool: ToolRunner = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
    if (!err) {
      resolve({ code: 0, stdout, stderr });
      return;
    }
    const { code } = err as NodeJS.ErrnoException;
    if (typeof code === 'number') {
      resolve({ code, stdout, stderr });
    } else if ((err as { signal?: string }).signal) {
      resolve({ code: null, stdout, stderr });
    } else {
      reject(new Error(`Failed to run ${cmd}: ${err.message}`));
    }
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

const parseDimensions = (v: unknown): { width?: number, height?: number } => {
  const m = /^(\d+)x(\d+)$/.exec(str(v) || '');
  return m ? { width: Number(m[1]), height: Number(m[2]) } : {};
};

/** Turn `mkvmerge -J` output into the shape the planner consumes. Pure. */
export const parseMkvmergeJson = (
  raw: string,
  path: string,
): Omit<IProbedInput, 'durationSec'> => {
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`mkvmerge -J returned invalid JSON for ${path}`);
  }
  const container = data && data.container;
  if (!container || container.recognized !== true || container.supported !== true) {
    throw new Error(`Not a media file mkvmerge can read: ${path}`);
  }

  const tracks: IMergeTrack[] = (data.tracks || [])
    .filter((t: any) => t.type === 'video' || t.type === 'audio' || t.type === 'subtitles')
    .map((t: any): IMergeTrack => {
      const p = t.properties || {};
      return {
        id: t.id,
        type: t.type,
        codec: String(t.codec || ''),
        language: str(p.language),
        languageIetf: str(p.language_ietf),
        forced: p.forced_track === true,
        defaultTrack: p.default_track === true,
        name: str(p.track_name) || undefined,
        ...(t.type === 'video' ? parseDimensions(p.pixel_dimensions) : {}),
      };
    });

  const attachments: IMergeAttachment[] = (data.attachments || []).map((a: any) => ({
    id: a.id,
    name: String(a.file_name || ''),
    size: Number(a.size || 0),
    contentType: String(a.content_type || ''),
  }));

  return {
    path,
    tracks,
    attachments,
    title: str(container.properties && container.properties.title) || '',
  };
};

/** Container duration in seconds from `ffprobe -show_entries format=duration -of json`. Pure. */
export const parseFfprobeDuration = (raw: string, path: string): number => {
  let seconds = NaN;
  try {
    seconds = parseFloat(JSON.parse(raw).format.duration);
  } catch (err) {
    // handled below
  }
  if (!(seconds > 0)) {
    throw new Error(`Cannot determine the duration of ${path}`);
  }
  return seconds;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface IProbeTools {
  mkvmergePath: string,
  ffprobePath: string,
  run?: ToolRunner,
}

/**
 * Probe one input: track and attachment layout from mkvmerge (its ids are what the mux command
 * consumes) and duration from ffprobe (mkvmerge reports none for MP4/AVI/TS).
 */
export const probeInput = async (path: string, tools: IProbeTools): Promise<IProbedInput> => {
  const run = tools.run || runTool;
  const mk = await run(tools.mkvmergePath, ['-J', path]);
  // mkvmerge exits 1 for warnings (JSON is still valid) and 2 for errors.
  if (mk.code !== 0 && mk.code !== 1) {
    throw new Error(`mkvmerge -J failed (exit ${mk.code}) for ${path}: ${mk.stderr || mk.stdout}`.trim());
  }
  const parsed = parseMkvmergeJson(mk.stdout, path);

  const ff = await run(tools.ffprobePath, [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', path,
  ]);
  if (ff.code !== 0) {
    throw new Error(`ffprobe failed (exit ${ff.code}) for ${path}: ${ff.stderr}`.trim());
  }
  return { ...parsed, durationSec: parseFfprobeDuration(ff.stdout, path) };
};
