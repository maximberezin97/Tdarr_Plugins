"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plugin = exports.details = void 0;
var fs_1 = __importDefault(require("fs"));
var mergeSet_1 = require("./mergeSet");
var mkvmergeProbe_1 = require("./mkvmergeProbe");
var muxRunner_1 = require("./muxRunner");
var setDiscovery_1 = require("./setDiscovery");
var details = function () { return ({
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
}); };
exports.details = details;
var num = function (name, value) {
    var text = String(value).trim();
    var n = Number(text);
    if (text === '' || !(n >= 0) || Number.isNaN(n)) {
        throw new Error("Input \"".concat(name, "\" must be a number >= 0 (got \"").concat(String(value), "\")"));
    }
    return n;
};
var toolPaths = function (args) {
    var edit = String(args.mkvpropeditPath || '');
    var mkvmergePath = edit.indexOf('/') !== -1 && /mkvpropedit[^/]*$/.test(edit)
        ? edit.replace(/mkvpropedit([^/]*)$/, 'mkvmerge$1')
        : 'mkvmerge';
    var ffmpeg = String(args.ffmpegPath || '');
    var sibling = ffmpeg.indexOf('/') !== -1 ? "".concat(ffmpeg.substring(0, ffmpeg.lastIndexOf('/')), "/ffprobe") : '';
    var ffprobePath = sibling && fs_1.default.existsSync(sibling) ? sibling : 'ffprobe';
    return { mkvmergePath: mkvmergePath, ffprobePath: ffprobePath };
};
var OUTPUT_NUMBER = {
    merged: 1,
    notReady: 2,
    locked: 2,
    alreadyMerged: 3,
};
var plugin = function (args) { return __awaiter(void 0, void 0, void 0, function () {
    var lib, outputDirectory, videoSource, _a, mkvmergePath, ffprobePath, outcome;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                lib = require('../../../../../methods/lib')();
                // eslint-disable-next-line @typescript-eslint/no-unused-vars,no-param-reassign
                args.inputs = lib.loadDefaultValues(args.inputs, details);
                outputDirectory = String(args.inputs.outputDirectory).trim();
                if (outputDirectory === '') {
                    throw new Error('Output Directory is required');
                }
                videoSource = String(args.inputs.videoSource) === 'highestResolution' ? 'highestResolution' : 'firstInput';
                _a = toolPaths(args), mkvmergePath = _a.mkvmergePath, ffprobePath = _a.ffprobePath;
                return [4 /*yield*/, (0, mergeSet_1.mergeSet)({
                        currentFile: args.originalLibraryFile._id,
                        libraryRoot: String(args.librarySettings.folder),
                        outputDirectory: outputDirectory,
                        mergeOptions: {
                            videoSource: videoSource,
                            languagePriority: String(args.inputs.languagePriority || ''),
                        },
                        maxDurationDiffSeconds: num('maxDurationDiffSeconds', args.inputs.maxDurationDiffSeconds),
                        stableSeconds: num('stableSeconds', args.inputs.stableSeconds),
                        maxWaitSeconds: num('maxWaitSeconds', args.inputs.maxWaitSeconds),
                        pollSeconds: 10,
                        overwriteExisting: String(args.inputs.overwriteExisting) === 'true',
                        extensions: (0, setDiscovery_1.parseExtensions)(String(args.inputs.videoExtensions)),
                        staleLockSeconds: 600,
                        heartbeatSeconds: 30,
                    }, {
                        probe: function (path) { return (0, mkvmergeProbe_1.probeInput)(path, { mkvmergePath: mkvmergePath, ffprobePath: ffprobePath }); },
                        mux: function (muxArgs, onProgress) { return (0, muxRunner_1.runMkvmerge)(mkvmergePath, muxArgs, onProgress); },
                        log: args.jobLog,
                        onProgress: function (percentage) { return args.updateWorker({ percentage: percentage }); },
                    })];
            case 1:
                outcome = _b.sent();
                return [2 /*return*/, {
                        outputFileObj: args.inputFileObj,
                        outputNumber: OUTPUT_NUMBER[outcome],
                        variables: args.variables,
                    }];
        }
    });
}); };
exports.plugin = plugin;
