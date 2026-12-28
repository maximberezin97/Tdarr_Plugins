"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildMkvmergeArgs = void 0;
var ids = function (list) { return list.join(','); };
/**
 * Build the mkvmerge argv for a plan. Pure; the result is for an argv-based spawn (never a shell
 * string), so paths and titles need no quoting.
 *
 * The video source is always the first file: mkvmerge takes the segment title and track defaults from
 * the first file, and this keeps that file the one the plan keeps chapters and tags from.
 */
var buildMkvmergeArgs = function (plan, options) {
    var fileOrder = [plan.videoSourceIndex].concat(plan.perInput.map(function (p) { return p.index; }).filter(function (i) { return i !== plan.videoSourceIndex; })).filter(function (i) {
        var p = plan.perInput[i];
        return p.videoIds.length + p.audioIds.length + p.subtitleIds.length > 0;
    });
    var fileIndexByInput = {};
    fileOrder.forEach(function (inputIndex, fileIndex) {
        fileIndexByInput[inputIndex] = fileIndex;
    });
    var args = [];
    if (options.guiMode) {
        args.push('--gui-mode');
    }
    args.push('-o', options.outputPath);
    if (options.title) {
        args.push('--title', options.title);
    }
    fileOrder.forEach(function (inputIndex) {
        var sel = plan.perInput[inputIndex];
        if (sel.path.charAt(0) !== '/') {
            throw new Error("Input path must be absolute: ".concat(sel.path));
        }
        args.push.apply(args, (sel.videoIds.length ? ['--video-tracks', ids(sel.videoIds)] : ['--no-video']));
        args.push.apply(args, (sel.audioIds.length ? ['--audio-tracks', ids(sel.audioIds)] : ['--no-audio']));
        args.push.apply(args, (sel.subtitleIds.length ? ['--subtitle-tracks', ids(sel.subtitleIds)] : ['--no-subtitles']));
        args.push.apply(args, (sel.attachmentIds.length ? ['--attachments', ids(sel.attachmentIds)] : ['--no-attachments']));
        if (!sel.keepChapters) {
            args.push('--no-chapters');
        }
        if (!sel.keepGlobalTags) {
            args.push('--no-global-tags');
        }
        plan.defaultFlags
            .filter(function (f) { return f.input === inputIndex; })
            .forEach(function (f) { return args.push('--default-track-flag', "".concat(f.trackId, ":").concat(f.default ? 1 : 0)); });
        args.push(sel.path);
    });
    args.push('--track-order', plan.trackOrder.map(function (r) { return "".concat(fileIndexByInput[r.input], ":").concat(r.trackId); }).join(','));
    return { args: args, fileIndexByInput: fileIndexByInput };
};
exports.buildMkvmergeArgs = buildMkvmergeArgs;
