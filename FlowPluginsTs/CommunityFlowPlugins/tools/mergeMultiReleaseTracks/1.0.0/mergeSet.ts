import { promises as fsp } from 'fs';
import { buildMergePlan, IMergeOptions } from './mergePlan';
import { buildMkvmergeArgs } from './mkvmergeArgs';
import { IProbedInput } from './mkvmergeProbe';
import {
  acquireLock,
  buildManifest,
  outputPaths,
  readManifest,
  sameInputs,
  writeManifest,
} from './mergeOutput';
import { IMuxResult, assertMuxSucceeded } from './muxRunner';
import {
  ISetFile, listSetInputs, nfc, waitForStableSet,
} from './setDiscovery';
import { verifyMergedOutput } from './verifyOutput';

export type MergeOutcome = 'merged' | 'notReady' | 'locked' | 'alreadyMerged';

export interface IMergeSetParams {
  /** The library file this job was started for. */
  currentFile: string,
  libraryRoot: string,
  outputDirectory: string,
  mergeOptions: IMergeOptions,
  maxDurationDiffSeconds: number,
  stableSeconds: number,
  maxWaitSeconds: number,
  pollSeconds: number,
  overwriteExisting: boolean,
  extensions: string[],
  staleLockSeconds: number,
  heartbeatSeconds: number,
}

export interface IMergeSetDeps {
  probe: (path: string) => Promise<IProbedInput>,
  mux: (args: string[], onProgress: (percent: number) => void) => Promise<IMuxResult>,
  log: (text: string) => void,
  onProgress: (percent: number) => void,
  // Injectable for tests.
  now?: () => number,
  sleep?: (ms: number) => Promise<void>,
}

const dirname = (p: string): string => p.substring(0, p.lastIndexOf('/'));
const trimSlash = (p: string): string => p.replace(/\/+$/, '');
const base = (p: string): string => p.substring(p.lastIndexOf('/') + 1);

/**
 * Merge the set the current file belongs to. Any file's job may perform the merge: whichever gets the
 * lock does it, the rest report `locked` or `alreadyMerged`. Throws on anything that should surface as
 * a Tdarr error (bad layout, unstable folder, duration mismatch, failed or mismatching mux).
 */
export const mergeSet = async (p: IMergeSetParams, deps: IMergeSetDeps): Promise<MergeOutcome> => {
  const setDir = trimSlash(dirname(p.currentFile));
  const root = trimSlash(p.libraryRoot);
  if (trimSlash(dirname(setDir)) !== root) {
    throw new Error(
      `${p.currentFile} is not inside a set folder: each merge set must be a folder directly under the `
      + `library root (${root}), with its releases as files in it.`,
    );
  }
  const setName = base(setDir);
  const paths = outputPaths(trimSlash(p.outputDirectory), setName);

  const list = async (): Promise<ISetFile[]> => {
    const files = await listSetInputs(setDir, p.extensions);
    if (!files.some((f) => f.key === nfc(base(p.currentFile)))) {
      throw new Error(
        `${base(p.currentFile)} is not among the video files of its folder (extensions: `
        + `${p.extensions.join(',')}). The library's container filter must match the plugin's `
        + 'Video Extensions input.',
      );
    }
    return files;
  };

  let files = await list();
  if (files.length < 2) {
    deps.log(`Only ${files.length} video file in ${setDir}; waiting for the rest of the set`);
    return 'notReady';
  }

  // Cheap exit for the N-1 jobs that arrive after a merge: skip the stability wait entirely.
  const existing = await readManifest(paths.manifest);
  if (existing && await fsp.stat(paths.final).then(() => true, () => false)
    && sameInputs(existing, buildManifest(files))) {
    deps.log(`Already merged: ${paths.final}`);
    return 'alreadyMerged';
  }

  await waitForStableSet({
    dir: setDir,
    stableSeconds: p.stableSeconds,
    maxWaitSeconds: p.maxWaitSeconds,
    pollSeconds: p.pollSeconds,
    log: deps.log,
    now: deps.now,
    sleep: deps.sleep,
  });
  files = await list();
  if (files.length < 2) {
    return 'notReady';
  }

  await fsp.mkdir(paths.final.substring(0, paths.final.lastIndexOf('/')), { recursive: true });
  const lock = await acquireLock(paths.lock, {
    staleSeconds: p.staleLockSeconds,
    heartbeatSeconds: p.heartbeatSeconds,
    log: deps.log,
  });
  if (!lock) {
    deps.log(`Another job is merging ${setName}`);
    return 'locked';
  }

  try {
    const manifest = buildManifest(files);
    const finalExists = await fsp.stat(paths.final).then(() => true, () => false);
    if (finalExists) {
      const previous = await readManifest(paths.manifest);
      if (previous && sameInputs(previous, manifest)) {
        deps.log(`Already merged: ${paths.final}`);
        return 'alreadyMerged';
      }
      if (!p.overwriteExisting) {
        const why = previous ? 'the set has changed since it was written' : 'it was not made by this plugin';
        throw new Error(
          `${paths.final} already exists but ${why}. `
          + 'Delete it (and its .merge.json) to merge again, or enable Overwrite Existing.',
        );
      }
      deps.log(`Replacing ${paths.final}`);
    }

    const probed: IProbedInput[] = [];
    for (let i = 0; i < files.length; i += 1) {
      deps.log(`Probing ${files[i].name}`);
      // eslint-disable-next-line no-await-in-loop
      probed.push(await deps.probe(files[i].path));
    }

    const plan = buildMergePlan(probed, p.mergeOptions);
    plan.decisionLog.forEach((line) => deps.log(line));

    const source = probed[plan.videoSourceIndex];
    const mismatched = plan.perInput
      .filter((s) => s.index !== plan.videoSourceIndex && s.audioIds.length + s.subtitleIds.length > 0)
      .filter((s) => Math.abs(probed[s.index].durationSec - source.durationSec) > p.maxDurationDiffSeconds)
      .map((s) => `${base(s.path)} is ${probed[s.index].durationSec.toFixed(1)}s`);
    if (mismatched.length > 0) {
      throw new Error(
        `Duration mismatch against the video source ${base(source.path)} (${source.durationSec.toFixed(1)}s, `
        + `allowed difference ${p.maxDurationDiffSeconds}s): ${mismatched.join('; ')}. `
        + 'Different cuts or a PAL speed-up would leave the merged audio out of sync.',
      );
    }

    const command = buildMkvmergeArgs(plan, {
      outputPath: paths.partial,
      title: source.title || undefined,
      guiMode: true,
    });
    await fsp.unlink(paths.partial).catch(() => undefined);
    try {
      deps.log(`Running mkvmerge ${command.args.join(' ')}`);
      const result = await deps.mux(command.args, deps.onProgress);
      result.notes.filter((n) => /^#GUI#warning/.test(n)).forEach((n) => deps.log(n));
      assertMuxSucceeded(result);

      const output = await deps.probe(paths.partial);
      verifyMergedOutput(plan, output, source.durationSec, p.maxDurationDiffSeconds + 1);

      await fsp.rename(paths.partial, paths.final);
      await writeManifest(paths.manifest, manifest);
    } catch (err) {
      await fsp.unlink(paths.partial).catch(() => undefined);
      throw err;
    }
    deps.log(`Merged ${files.length} releases into ${paths.final}`);
    return 'merged';
  } finally {
    await lock.release();
  }
};
