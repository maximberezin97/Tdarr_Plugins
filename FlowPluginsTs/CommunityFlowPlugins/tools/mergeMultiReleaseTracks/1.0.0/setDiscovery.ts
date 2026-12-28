import { promises as fsp } from 'fs';

export interface ISetFile {
  /** File name as on disk (used to build paths). */
  name: string,
  /** NFC-normalised name (used for sorting and comparison; SMB clients may send NFD). */
  key: string,
  path: string,
  size: number,
}

export const nfc = (s: string): string => (typeof s.normalize === 'function' ? s.normalize('NFC') : s);

/** Natural, case-insensitive ordering: "2_a" < "10_a"; ties fall back to a plain comparison. */
export const naturalCompare = (a: string, b: string): number => {
  const c = a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
  if (c !== 0) {
    return c;
  }
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
};

export const parseExtensions = (raw: string): string[] => raw
  .split(',')
  .map((e) => e.trim().replace(/^\./, '').toLowerCase())
  .filter((e) => e !== '');

/**
 * Video files directly inside a set folder, natural-sorted. Dotfiles (AppleDouble `._x`, rsync temp
 * files) and `.partial` files are never inputs.
 */
export const listSetInputs = async (dir: string, extensions: string[]): Promise<ISetFile[]> => {
  const names = await fsp.readdir(dir);
  const files: ISetFile[] = [];
  for (let i = 0; i < names.length; i += 1) {
    const name = names[i];
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.substring(dot + 1).toLowerCase() : '';
    if (name.charAt(0) !== '.' && extensions.indexOf(ext) !== -1) {
      const path = `${dir}/${name}`;
      // eslint-disable-next-line no-await-in-loop
      const st = await fsp.stat(path).catch(() => undefined);
      if (st && st.isFile()) {
        files.push({
          name, key: nfc(name), path, size: st.size,
        });
      }
    }
  }
  return files.sort((x, y) => naturalCompare(x.key, y.key));
};

/**
 * One string that changes whenever anything in the folder changes: every entry (dotfiles included, so
 * a running rsync is seen), its size, mtime and ctime (`mv` and `cp -p` keep old mtimes), plus the
 * folder's own mtime.
 */
export const snapshotDir = async (dir: string): Promise<string> => {
  const parts: string[] = [];
  const dirStat = await fsp.stat(dir);
  parts.push(`dir:${dirStat.mtimeMs}`);
  const names = (await fsp.readdir(dir)).sort();
  for (let i = 0; i < names.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const st = await fsp.stat(`${dir}/${names[i]}`).catch(() => undefined);
    parts.push(st ? `${names[i]}:${st.size}:${st.mtimeMs}:${st.ctimeMs}` : `${names[i]}:gone`);
  }
  return parts.join('\n');
};

export interface IStabilityOptions {
  dir: string,
  stableSeconds: number,
  maxWaitSeconds: number,
  pollSeconds: number,
  log: (text: string) => void,
  // Injectable for tests.
  now?: () => number,
  sleep?: (ms: number) => Promise<void>,
  snapshot?: (dir: string) => Promise<string>,
}

/** Resolve once the folder has not changed for `stableSeconds`; throw after `maxWaitSeconds`. */
export const waitForStableSet = async (opts: IStabilityOptions): Promise<void> => {
  const now = opts.now || Date.now;
  const sleep = opts.sleep || ((ms: number) => new Promise<void>((r) => { setTimeout(r, ms); }));
  const snapshot = opts.snapshot || snapshotDir;
  const start = now();
  let last = await snapshot(opts.dir);
  let since = now();
  let announced = false;
  for (;;) {
    if (now() - since >= opts.stableSeconds * 1000) {
      return;
    }
    if (now() - start >= opts.maxWaitSeconds * 1000) {
      throw new Error(
        `The set folder kept changing for ${opts.maxWaitSeconds}s (${opts.dir}); `
        + 'finish copying it, then requeue the file.',
      );
    }
    if (!announced) {
      opts.log(`Waiting for ${opts.dir} to stop changing for ${opts.stableSeconds}s`);
      announced = true;
    }
    // eslint-disable-next-line no-await-in-loop
    await sleep(opts.pollSeconds * 1000);
    // eslint-disable-next-line no-await-in-loop
    const current = await snapshot(opts.dir);
    if (current !== last) {
      last = current;
      since = now();
      opts.log('Set folder changed; restarting the stability wait');
    }
  }
};
