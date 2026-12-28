"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildMergePlan = exports.isCoverArt = void 0;
var languages_1 = require("./languages");
var COVER_ART_CODEC = /^(mjpeg|jpeg|jpg|png|bmp|gif)/i;
var SSA_CODEC = /substationalpha|\bssa\b|\bass\b/i;
var FONT_NAME = /\.(ttf|otf|ttc|woff2?)$/i;
var isCoverArt = function (track) { return (track.type === 'video' && COVER_ART_CODEC.test(track.codec)); };
exports.isCoverArt = isCoverArt;
var isFontAttachment = function (att) { return (/font|truetype|opentype/i.test(att.contentType) || FONT_NAME.test(att.name)); };
var trackLang = function (track) { return (0, languages_1.normalizeLanguage)(track.language, track.languageIetf); };
var baseName = function (p) { return p.split('/').pop() || p; };
var realVideo = function (input) { return (input.tracks.find(function (t) { return t.type === 'video' && !(0, exports.isCoverArt)(t); })); };
var pickVideoSource = function (inputs, option) {
    if (option === 'firstInput') {
        if (!realVideo(inputs[0])) {
            throw new Error("First input has no video track: ".concat(baseName(inputs[0].path)));
        }
        return 0;
    }
    var best = -1;
    var bestH = -1;
    var bestW = -1;
    inputs.forEach(function (input, i) {
        var v = realVideo(input);
        if (!v) {
            return;
        }
        var h = v.height || 0;
        var w = v.width || 0;
        if (h > bestH || (h === bestH && w > bestW)) {
            best = i;
            bestH = h;
            bestW = w;
        }
    });
    if (best === -1) {
        throw new Error('No input has a video track');
    }
    return best;
};
/** Tell the user how to give an untagged input languages; mkvpropedit only works on Matroska files. */
var untaggedFixHint = function (input) {
    var counters = {};
    var untagged = [];
    input.tracks.forEach(function (t) {
        counters[t.type] = (counters[t.type] || 0) + 1;
        if (t.type !== 'video' && trackLang(t) === 'und') {
            untagged.push({ track: t, ordinal: counters[t.type] });
        }
    });
    var list = untagged.map(function (u) { return "".concat(u.track.type, " #").concat(u.ordinal); }).join(', ');
    var first = untagged[0];
    var letter = first.track.type === 'audio' ? 'a' : 's';
    if (/\.mkv$/i.test(input.path)) {
        return "Untagged: ".concat(list, ". Set each language, e.g. mkvpropedit \"").concat(input.path, "\" ")
            + "--edit track:".concat(letter).concat(first.ordinal, " --set language=eng, then requeue.");
    }
    var mkv = "".concat(input.path.replace(/\.[^./]*$/, ''), ".mkv");
    return "Untagged: ".concat(list, ". mkvpropedit only edits MKV files, so remux it with the languages set, e.g. ")
        + "mkvmerge -o \"".concat(mkv, "\" --language ").concat(first.track.id, ":eng \"").concat(input.path, "\" ")
        + 'then replace the original in the set folder with the MKV and requeue.';
};
var byType = function (input, type, key) { return (input.tracks.filter(function (t) { return t.type === type && trackLang(t) === key; })); };
/** Index of the first input satisfying the predicate, or -1. */
var firstInput = function (inputs, pred) {
    for (var i = 0; i < inputs.length; i += 1) {
        if (pred(inputs[i])) {
            return i;
        }
    }
    return -1;
};
/** Stable sort by language rank (Array.sort stability is not relied upon). */
var rankSort = function (refs, priority) { return (refs
    .map(function (r, pos) { return (__assign(__assign({}, r), { pos: pos, rank: (0, languages_1.languageRank)(r.key, priority) })); })
    .sort(function (a, b) { return (a.rank - b.rank) || (a.pos - b.pos); })); };
/**
 * Decide which tracks of which input go into the merged file. Pure: no I/O.
 *
 * Rules (see the epic design): one video track from the video source; audio and subtitles
 * de-duplicated per language, preferring to take a language's audio and (non-forced) subtitles from
 * the same input; every track of that language from the chosen input is kept; 'und' tracks only from
 * the video source; chapters and global tags from the video source only.
 */
var buildMergePlan = function (inputs, options) {
    if (inputs.length < 2) {
        throw new Error('A merge needs at least 2 inputs');
    }
    var log = [];
    var priority = (0, languages_1.parseLanguagePriority)(options.languagePriority || '');
    var v = pickVideoSource(inputs, options.videoSource);
    var videoTrack = realVideo(inputs[v]);
    log.push("Video: input ".concat(v + 1, " (").concat(baseName(inputs[v].path), "), track ").concat(videoTrack.id));
    var selAudio = {};
    var selSubs = {};
    inputs.forEach(function (_, i) {
        selAudio[i] = [];
        selSubs[i] = [];
    });
    var droppedUnd = [];
    // Languages in order of first appearance, so the log reads in input order.
    var languages = [];
    inputs.forEach(function (input) { return input.tracks.forEach(function (t) {
        if (t.type === 'video') {
            return;
        }
        var key = trackLang(t);
        if (key !== 'und' && languages.indexOf(key) === -1) {
            languages.push(key);
        }
    }); });
    languages.forEach(function (key) {
        var _a, _b, _c, _d;
        var pair = firstInput(inputs, function (inp) { return (byType(inp, 'audio', key).length > 0
            && byType(inp, 'subtitles', key).some(function (t) { return !t.forced; })); });
        if (pair !== -1) {
            (_a = selAudio[pair]).push.apply(_a, byType(inputs[pair], 'audio', key));
            (_b = selSubs[pair]).push.apply(_b, byType(inputs[pair], 'subtitles', key));
            log.push("".concat(key, ": audio + subtitles together from input ").concat(pair + 1));
            return;
        }
        var audioFrom = firstInput(inputs, function (inp) { return byType(inp, 'audio', key).length > 0; });
        if (audioFrom !== -1) {
            (_c = selAudio[audioFrom]).push.apply(_c, byType(inputs[audioFrom], 'audio', key));
            log.push("".concat(key, ": audio from input ").concat(audioFrom + 1));
        }
        var subFrom = firstInput(inputs, function (inp) { return byType(inp, 'subtitles', key).some(function (t) { return !t.forced; }); });
        if (subFrom === -1) {
            // Only forced subtitles exist for this language: keep them with the audio when it has them.
            var withAudio = audioFrom !== -1 && byType(inputs[audioFrom], 'subtitles', key).length > 0;
            subFrom = withAudio
                ? audioFrom
                : firstInput(inputs, function (inp) { return byType(inp, 'subtitles', key).length > 0; });
        }
        if (subFrom !== -1) {
            (_d = selSubs[subFrom]).push.apply(_d, byType(inputs[subFrom], 'subtitles', key));
            log.push("".concat(key, ": subtitles from input ").concat(subFrom + 1));
        }
    });
    // Untagged tracks are kept only from the video source: they cannot be compared across inputs.
    inputs.forEach(function (input, i) {
        input.tracks.forEach(function (t) {
            if (t.type === 'video' || trackLang(t) !== 'und') {
                return;
            }
            if (i === v) {
                (t.type === 'audio' ? selAudio : selSubs)[i].push(t);
            }
            else if (droppedUnd.indexOf(i) === -1) {
                droppedUnd.push(i);
            }
        });
    });
    // An input that adds nothing and had untagged tracks dropped is most likely untagged, not redundant.
    inputs.forEach(function (input, i) {
        if (i === v || selAudio[i].length > 0 || selSubs[i].length > 0) {
            return;
        }
        if (droppedUnd.indexOf(i) !== -1) {
            throw new Error("Input ".concat(i + 1, " (").concat(baseName(input.path), ") contributes nothing and has tracks with no language tag. ").concat(untaggedFixHint(input)));
        }
        log.push("Input ".concat(i + 1, " (").concat(baseName(input.path), ") adds no tracks: every language is covered earlier"));
    });
    droppedUnd.forEach(function (i) { return log.push("Input ".concat(i + 1, ": dropped tracks with no language tag (kept only from the video source)")); });
    var order = function (list, type) {
        var keyed = list.map(function (ref) { return ({
            ref: ref,
            key: trackLang(inputs[ref.input].tracks.find(function (t) { return t.id === ref.trackId && t.type === type; })),
        }); });
        return rankSort(keyed, priority).map(function (r) { return r.ref; });
    };
    var flatten = function (sel) {
        var refs = [];
        inputs.forEach(function (_, i) {
            sel[i].slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (t) { return refs.push({ input: i, trackId: t.id }); });
        });
        return refs;
    };
    var audioOrder = order(flatten(selAudio), 'audio');
    var subOrder = order(flatten(selSubs), 'subtitles');
    var trackOrder = __spreadArray(__spreadArray([{ input: v, trackId: videoTrack.id }], audioOrder, true), subOrder, true);
    var trackOf = function (ref) { return inputs[ref.input].tracks
        .find(function (t) { return t.id === ref.trackId; }); };
    var defaultFlags = trackOrder.map(function (ref, idx) { return (__assign(__assign({}, ref), { default: idx === 0 || (audioOrder.length > 0 && idx === 1) })); });
    var expectedOutputTracks = trackOrder.map(function (ref) {
        var t = trackOf(ref);
        return { type: t.type, language: trackLang(t), codec: t.codec };
    });
    // Attachments: the video source's non-font ones (cover art), plus fonts from each input that
    // contributes an SSA/ASS subtitle. Dedup by name+size; same name, different size keeps both.
    var attachmentIds = {};
    var seen = {};
    inputs.forEach(function (input, i) {
        attachmentIds[i] = [];
        var usesSsa = selSubs[i].some(function (t) { return SSA_CODEC.test(t.codec); });
        input.attachments.forEach(function (att) {
            var font = isFontAttachment(att);
            if (!(font ? usesSsa : i === v)) {
                return;
            }
            var sig = "".concat(att.name, "\0").concat(att.size);
            if (seen[sig] !== undefined) {
                return;
            }
            if (Object.keys(seen).some(function (s) { return s.split('\u0000')[0] === att.name; })) {
                log.push("Warning: attachment \"".concat(att.name, "\" exists with different content in another input; keeping both"));
            }
            seen[sig] = i;
            attachmentIds[i].push(att.id);
        });
    });
    var perInput = inputs.map(function (input, i) { return ({
        index: i,
        path: input.path,
        videoIds: i === v ? [videoTrack.id] : [],
        audioIds: selAudio[i].map(function (t) { return t.id; }).sort(function (a, b) { return a - b; }),
        subtitleIds: selSubs[i].map(function (t) { return t.id; }).sort(function (a, b) { return a - b; }),
        attachmentIds: attachmentIds[i],
        keepChapters: i === v,
        keepGlobalTags: i === v,
    }); });
    return {
        videoSourceIndex: v,
        perInput: perInput,
        trackOrder: trackOrder,
        defaultFlags: defaultFlags,
        expectedOutputTracks: expectedOutputTracks,
        decisionLog: log,
    };
};
exports.buildMergePlan = buildMergePlan;
