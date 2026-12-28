import { spawn } from 'child_process';

export interface IMuxResult {
  /** Exit code; null when killed by a signal. */
  code: number | null,
  /** Warning/error lines mkvmerge printed (`#GUI#warning`, `#GUI#error`) plus the last output lines. */
  notes: string[],
}

/** mkvmerge --gui-mode progress line, e.g. `#GUI#progress 37%`. */
export const parseProgress = (line: string): number | undefined => {
  const m = /^#GUI#progress (\d+)%/.exec(line);
  return m ? Number(m[1]) : undefined;
};

/**
 * Run mkvmerge with an argv array. stdout is read line by line for progress; the child is killed if
 * this process exits (a cancelled Tdarr job must not leave a mux running).
 */
export const runMkvmerge = (
  mkvmergePath: string,
  args: string[],
  onProgress: (percent: number) => void,
): Promise<IMuxResult> => new Promise((resolve, reject) => {
  const child = spawn(mkvmergePath, args);
  const exitHandler = () => {
    child.kill('SIGKILL');
  };
  process.on('exit', exitHandler);

  const notes: string[] = [];
  const keep = (line: string) => {
    notes.push(line);
    if (notes.length > 200) {
      notes.shift();
    }
  };
  let buffer = '';
  const feed = (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    lines.forEach((raw) => {
      const line = raw.replace(/\r$/, '');
      const pct = parseProgress(line);
      if (pct !== undefined) {
        onProgress(pct);
      } else if (line !== '') {
        keep(line);
      }
    });
  };
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  child.on('error', (err) => {
    process.removeListener('exit', exitHandler);
    reject(new Error(`Failed to run ${mkvmergePath}: ${err.message}`));
  });
  child.on('close', (code) => {
    process.removeListener('exit', exitHandler);
    if (buffer !== '') {
      keep(buffer);
    }
    resolve({ code, notes });
  });
});

/** mkvmerge exits 0 on success and 1 when it finished with warnings; anything else is a failed mux. */
export const assertMuxSucceeded = (result: IMuxResult): void => {
  if (result.code === 0 || result.code === 1) {
    return;
  }
  const detail = result.notes.filter((n) => /^#GUI#error|^Error:/.test(n)).slice(-5).join(' | ')
    || result.notes.slice(-5).join(' | ');
  const how = result.code === null ? 'was killed by a signal' : `exited with code ${result.code}`;
  throw new Error(`mkvmerge ${how}${detail ? `: ${detail}` : ''}`);
};
