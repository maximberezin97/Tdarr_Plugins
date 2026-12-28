/* eslint-disable max-len */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { assertMuxSucceeded, parseProgress, runMkvmerge } from '../../../../../../FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/muxRunner';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mux-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const fakeTool = (body: string): string => {
  const file = path.join(dir, 'fake-mkvmerge');
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
};

describe('parseProgress', () => {
  it('reads mkvmerge gui-mode progress lines only', () => {
    expect(parseProgress('#GUI#progress 37%')).toBe(37);
    expect(parseProgress('#GUI#progress 100%')).toBe(100);
    expect(parseProgress('#GUI#progressive 1%')).toBeUndefined();
    expect(parseProgress('Progress: 37%')).toBeUndefined();
  });
});

describe('runMkvmerge', () => {
  it('streams progress, keeps warnings and returns the exit code', async () => {
    const tool = fakeTool('printf "#GUI#begin_scanning_playlists\\n#GUI#progress 10%%\\n#GUI#warning Something odd\\n#GUI#progress 100%%\\n"; exit 1');
    const seen: number[] = [];
    const r = await runMkvmerge(tool, [], (p) => seen.push(p));
    expect(seen).toEqual([10, 100]);
    expect(r.code).toBe(1);
    expect(r.notes).toEqual(['#GUI#begin_scanning_playlists', '#GUI#warning Something odd']);
  });

  it('passes the argv through untouched, including empty and spaced arguments', async () => {
    const out = path.join(dir, 'argv.txt');
    const tool = fakeTool(`for a in "$@"; do printf '[%s]\\n' "$a" >> '${out}'; done`);
    await runMkvmerge(tool, ['-o', '', 'a b', ' pad '], () => undefined);
    expect(fs.readFileSync(out, 'utf8')).toBe('[-o]\n[]\n[a b]\n[ pad ]\n');
  });

  it('handles output without a trailing newline and CRLF', async () => {
    const tool = fakeTool('printf "#GUI#progress 5%%\\r\\nlast line"; exit 2');
    const seen: number[] = [];
    const r = await runMkvmerge(tool, [], (p) => seen.push(p));
    expect(seen).toEqual([5]);
    expect(r).toEqual({ code: 2, notes: ['last line'] });
  });

  it('reports a signal kill as a null code', async () => {
    const tool = fakeTool('kill -9 $$');
    expect((await runMkvmerge(tool, [], () => undefined)).code).toBeNull();
  });

  it('rejects when the binary cannot be started', async () => {
    await expect(runMkvmerge('/nonexistent/mkvmerge', [], () => undefined)).rejects.toThrow(/Failed to run/);
  });
});

describe('assertMuxSucceeded', () => {
  it.each([0, 1])('accepts exit %s', (code) => {
    expect(() => assertMuxSucceeded({ code, notes: [] })).not.toThrow();
  });

  it('rejects exit 2 and names the error lines', () => {
    expect(() => assertMuxSucceeded({ code: 2, notes: ['#GUI#error The file is bad', 'tail'] }))
      .toThrow(/exited with code 2: #GUI#error The file is bad/);
  });

  it.each([null, -1, 3, 137])('rejects exit %p', (code) => {
    expect(() => assertMuxSucceeded({ code, notes: [] })).toThrow(/mkvmerge (was killed|exited)/);
  });

  it('says a signal kill was a signal kill', () => {
    expect(() => assertMuxSucceeded({ code: null, notes: [] })).toThrow(/killed by a signal/);
  });
});
