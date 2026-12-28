import fs from 'fs';
import {
  IpluginDetails,
  IpluginInputArgs,
  IpluginOutputArgs,
} from '../../../../FlowHelpers/1.0.0/interfaces/interfaces';
import { mergeSet, MergeOutcome } from './mergeSet';
import { probeInput } from './mkvmergeProbe';
import { runMkvmerge } from './muxRunner';
import { parseExtensions } from './setDiscovery';

const details = (): IpluginDetails => ({
  name: 'Merge Multi-Release Tracks',
  description: 'Merge several releases of the same title (one folder per set) into one MKV: one video track, '
    + 'plus audio and subtitles from every release, de-duplicated by language. Audio and subtitles of a '
    + 'language are taken together from the same release where possible. Inputs are left untouched.',
  style: {
    borderColor: '#6efefc',
  },
  tags: 'video,audio,subtitle',
  isStartPlugin: false,
  pType: '',
  requiresVersion: '2.11.01',
  sidebarPosition: -1,
  icon: '',
  inputs: [
    {
      label: 'Output Directory',
      name: 'outputDirectory',
      type: 'string',
      defaultValue: '',
      inputUI: {
        type: 'directory',
      },
      tooltip: 'Where merged files are written, as <set folder name>.mkv. Use a folder outside any library.',
    },
    {
      label: 'Video Source',
      name: 'videoSource',
      type: 'string',
      defaultValue: 'firstInput',
      inputUI: {
        type: 'dropdown',
        options: ['firstInput', 'highestResolution'],
      },
      tooltip: 'Which release supplies the video, chapters and tags. Releases are ordered by file name '
        + '(prefix them 1_, 2_, ...).',
    },
    {
      label: 'Language Priority',
      name: 'languagePriority',
      type: 'string',
      defaultValue: '',
      inputUI: {
        type: 'text',
      },
      tooltip: 'Optional comma-separated language order for audio and subtitles, e.g. eng,fre,spa. '
        + 'Blank keeps release order. The first audio track becomes the default.',
    },
    {
      label: 'Max Duration Difference (s)',
      name: 'maxDurationDiffSeconds',
      type: 'string',
      defaultValue: '2',
      inputUI: {
        type: 'text',
      },
      tooltip: 'Fail if a release that contributes tracks differs in length from the video source by more '
        + 'than this. Catches different cuts and PAL speed-up.',
    },
    {
      label: 'Stable For (s)',
      name: 'stableSeconds',
      type: 'string',
      defaultValue: '60',
      inputUI: {
        type: 'text',
      },
      tooltip: 'Wait until nothing in the set folder has changed for this long before merging, so files '
        + 'still being copied in are not merged.',
    },
    {
      label: 'Max Wait (s)',
      name: 'maxWaitSeconds',
      type: 'string',
      defaultValue: '900',
      inputUI: {
        type: 'text',
      },
      tooltip: 'Give up (fail the job) if the folder is still changing after this long.',
    },
    {
      label: 'Overwrite Existing',
      name: 'overwriteExisting',
      type: 'boolean',
      defaultValue: 'false',
      inputUI: {
        type: 'switch',
      },
      tooltip: 'If the output exists but the set has changed since it was written, replace it. '
        + 'Off: fail instead.',
    },
    {
      label: 'Video Extensions',
      name: 'videoExtensions',
      type: 'string',
      defaultValue: 'mkv,mp4,m4v,avi,ts,m2ts,mov',
      inputUI: {
        type: 'text',
      },
      tooltip: 'File extensions treated as releases. The library\'s container filter should match.',
    },
  ],
  outputs: [
    {
      number: 1,
      tooltip: 'Merged file written',
    },
    {
      number: 2,
      tooltip: 'Nothing to do yet: the set has fewer than 2 files, or another job is merging it',
    },
    {
      number: 3,
      tooltip: 'Already merged: the output exists and the set is unchanged',
    },
  ],
});

const num = (name: string, value: unknown): number => {
  const text = String(value).trim();
  const n = Number(text);
  if (text === '' || !(n >= 0) || Number.isNaN(n)) {
    throw new Error(`Input "${name}" must be a number >= 0 (got "${String(value)}")`);
  }
  return n;
};

const toolPaths = (args: IpluginInputArgs): { mkvmergePath: string, ffprobePath: string } => {
  const edit = String(args.mkvpropeditPath || '');
  const mkvmergePath = edit.indexOf('/') !== -1 && /mkvpropedit[^/]*$/.test(edit)
    ? edit.replace(/mkvpropedit([^/]*)$/, 'mkvmerge$1')
    : 'mkvmerge';
  const ffmpeg = String(args.ffmpegPath || '');
  const sibling = ffmpeg.indexOf('/') !== -1 ? `${ffmpeg.substring(0, ffmpeg.lastIndexOf('/'))}/ffprobe` : '';
  const ffprobePath = sibling && fs.existsSync(sibling) ? sibling : 'ffprobe';
  return { mkvmergePath, ffprobePath };
};

const OUTPUT_NUMBER: Record<MergeOutcome, number> = {
  merged: 1,
  notReady: 2,
  locked: 2,
  alreadyMerged: 3,
};

const plugin = async (args: IpluginInputArgs): Promise<IpluginOutputArgs> => {
  const lib = require('../../../../../methods/lib')();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars,no-param-reassign
  args.inputs = lib.loadDefaultValues(args.inputs, details);

  const outputDirectory = String(args.inputs.outputDirectory).trim();
  if (outputDirectory === '') {
    throw new Error('Output Directory is required');
  }
  const videoSource = String(args.inputs.videoSource) === 'highestResolution' ? 'highestResolution' : 'firstInput';
  const { mkvmergePath, ffprobePath } = toolPaths(args);

  const outcome = await mergeSet({
    currentFile: args.originalLibraryFile._id,
    libraryRoot: String(args.librarySettings.folder),
    outputDirectory,
    mergeOptions: {
      videoSource,
      languagePriority: String(args.inputs.languagePriority || ''),
    },
    maxDurationDiffSeconds: num('maxDurationDiffSeconds', args.inputs.maxDurationDiffSeconds),
    stableSeconds: num('stableSeconds', args.inputs.stableSeconds),
    maxWaitSeconds: num('maxWaitSeconds', args.inputs.maxWaitSeconds),
    pollSeconds: 10,
    overwriteExisting: String(args.inputs.overwriteExisting) === 'true',
    extensions: parseExtensions(String(args.inputs.videoExtensions)),
    staleLockSeconds: 600,
    heartbeatSeconds: 30,
  }, {
    probe: (path) => probeInput(path, { mkvmergePath, ffprobePath }),
    mux: (muxArgs, onProgress) => runMkvmerge(mkvmergePath, muxArgs, onProgress),
    log: args.jobLog,
    onProgress: (percentage) => args.updateWorker({ percentage }),
  });

  return {
    outputFileObj: args.inputFileObj,
    outputNumber: OUTPUT_NUMBER[outcome],
    variables: args.variables,
  };
};

export {
  details,
  plugin,
};
