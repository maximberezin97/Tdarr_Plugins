import { promises as fsp } from 'fs';
import os from 'os';

export interface IOutputPaths {
  final: string,
  /** Written by mkvmerge directly, in the same directory as `final`, so the last step is an atomic rename. */
  partial: string,
  lock: string,
  manifest: string,
}

export const outputPaths = (outputDirectory: string, setName: string): IOutputPaths => ({
  final: `${outputDirectory}/${setName}.mkv`,
  partial: `${outputDirectory}/.${setName}.mkv.partial`,
  lock: `${outputDirectory}/.${setName}.lock`,
  manifest: `${outputDirectory}/${setName}.merge.json`,
});

export interface IManifest {
  version: 1,
  inputs: { name: string, size: number }[],
}

export const buildManifest = (inputs: { key: string, size: number }[]): IManifest => ({
  version: 1,
  inputs: inputs.map((i) => ({ name: i.key, size: i.size })),
});

export const sameInputs = (a: IManifest, b: IManifest): boolean => (
  a.inputs.length === b.inputs.length
  && a.inputs.every((x, i) => x.name === b.inputs[i].name && x.size === b.inputs[i].size)
);

export const readManifest = async (path: string): Promise<IManifest | undefined> => {
  try {
    const data = JSON.parse(await fsp.readFile(path, 'utf8'));
    return data && data.version === 1 && Array.isArray(data.inputs) ? data as IManifest : undefined;
  } catch (err) {
    return undefined;
  }
};

export const writeManifest = async (path: string, manifest: IManifest): Promise<void> => {
  const tmp = `${path}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(manifest, null, 2));
  await fsp.rename(tmp, path);
};

export interface ILock {
  release: () => Promise<void>,
}

export interface ILockOptions {
  /** A lock whose mtime is older than this has no live owner (owners refresh it) and is reclaimed. */
  staleSeconds: number,
  heartbeatSeconds: number,
  log: (text: string) => void,
}

const createLockFile = async (path: string): Promise<boolean> => {
  try {
    const handle = await fsp.open(path, 'wx');
    await handle.writeFile(JSON.stringify({
      pid: process.pid, host: os.hostname(), startedAt: new Date().toISOString(),
    }));
    await handle.close();
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      return false;
    }
    throw err;
  }
};

/**
 * Exclusive lock on a set via an O_EXCL file. The owner refreshes the file's mtime while it works, so
 * a lock left by a killed job goes stale on its own and can be reclaimed. Reclaiming renames the stale
 * file away first (atomic: only one contender succeeds) and then re-creates with O_EXCL, so two
 * contenders can never both end up holding it. Returns undefined when someone else holds it.
 */
export const acquireLock = async (path: string, opts: ILockOptions): Promise<ILock | undefined> => {
  if (!(await createLockFile(path))) {
    const st = await fsp.stat(path).catch(() => undefined);
    if (st && Date.now() - st.mtimeMs <= opts.staleSeconds * 1000) {
      return undefined;
    }
    if (st) {
      const aside = `${path}.stale-${process.pid}-${Date.now()}`;
      try {
        await fsp.rename(path, aside);
      } catch (err) {
        return undefined; // someone else reclaimed it first
      }
      await fsp.unlink(aside).catch(() => undefined);
      opts.log(`Reclaimed a stale lock (${path}): its owner stopped refreshing it`);
    }
    if (!(await createLockFile(path))) {
      return undefined;
    }
  }
  const timer = setInterval(() => {
    const t = new Date();
    fsp.utimes(path, t, t).catch(() => undefined);
  }, opts.heartbeatSeconds * 1000);
  timer.unref();
  return {
    release: async () => {
      clearInterval(timer);
      await fsp.unlink(path).catch(() => undefined);
    },
  };
};
