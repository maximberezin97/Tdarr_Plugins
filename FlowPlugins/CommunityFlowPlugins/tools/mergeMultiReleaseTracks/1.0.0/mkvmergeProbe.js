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
Object.defineProperty(exports, "__esModule", { value: true });
exports.probeInput = exports.parseFfprobeDuration = exports.parseMkvmergeJson = exports.runTool = void 0;
var child_process_1 = require("child_process");
/**
 * Run a tool with an argv array (no shell). stdout and stderr are kept apart, nothing is trimmed and
 * empty arguments survive, unlike FlowHelpers' CLI class. Rejects only when the process cannot be
 * started; a non-zero exit is reported through `code`.
 */
var runTool = function (cmd, args) { return new Promise(function (resolve, reject) {
    (0, child_process_1.execFile)(cmd, args, { maxBuffer: 256 * 1024 * 1024, encoding: 'utf8' }, function (err, stdout, stderr) {
        if (!err) {
            resolve({ code: 0, stdout: stdout, stderr: stderr });
            return;
        }
        var code = err.code;
        if (typeof code === 'number') {
            resolve({ code: code, stdout: stdout, stderr: stderr });
        }
        else if (err.signal) {
            resolve({ code: null, stdout: stdout, stderr: stderr });
        }
        else {
            reject(new Error("Failed to run ".concat(cmd, ": ").concat(err.message)));
        }
    });
}); };
exports.runTool = runTool;
/* eslint-disable @typescript-eslint/no-explicit-any */
var str = function (v) { return (typeof v === 'string' ? v : null); };
var parseDimensions = function (v) {
    var m = /^(\d+)x(\d+)$/.exec(str(v) || '');
    return m ? { width: Number(m[1]), height: Number(m[2]) } : {};
};
/** Turn `mkvmerge -J` output into the shape the planner consumes. Pure. */
var parseMkvmergeJson = function (raw, path) {
    var data;
    try {
        data = JSON.parse(raw);
    }
    catch (err) {
        throw new Error("mkvmerge -J returned invalid JSON for ".concat(path));
    }
    var container = data && data.container;
    if (!container || container.recognized !== true || container.supported !== true) {
        throw new Error("Not a media file mkvmerge can read: ".concat(path));
    }
    var tracks = (data.tracks || [])
        .filter(function (t) { return t.type === 'video' || t.type === 'audio' || t.type === 'subtitles'; })
        .map(function (t) {
        var p = t.properties || {};
        return __assign({ id: t.id, type: t.type, codec: String(t.codec || ''), language: str(p.language), languageIetf: str(p.language_ietf), forced: p.forced_track === true, defaultTrack: p.default_track === true, name: str(p.track_name) || undefined }, (t.type === 'video' ? parseDimensions(p.pixel_dimensions) : {}));
    });
    var attachments = (data.attachments || []).map(function (a) { return ({
        id: a.id,
        name: String(a.file_name || ''),
        size: Number(a.size || 0),
        contentType: String(a.content_type || ''),
    }); });
    return {
        path: path,
        tracks: tracks,
        attachments: attachments,
        title: str(container.properties && container.properties.title) || '',
    };
};
exports.parseMkvmergeJson = parseMkvmergeJson;
/** Container duration in seconds from `ffprobe -show_entries format=duration -of json`. Pure. */
var parseFfprobeDuration = function (raw, path) {
    var seconds = NaN;
    try {
        seconds = parseFloat(JSON.parse(raw).format.duration);
    }
    catch (err) {
        // handled below
    }
    if (!(seconds > 0)) {
        throw new Error("Cannot determine the duration of ".concat(path));
    }
    return seconds;
};
exports.parseFfprobeDuration = parseFfprobeDuration;
/**
 * Probe one input: track and attachment layout from mkvmerge (its ids are what the mux command
 * consumes) and duration from ffprobe (mkvmerge reports none for MP4/AVI/TS).
 */
var probeInput = function (path, tools) { return __awaiter(void 0, void 0, void 0, function () {
    var run, mk, parsed, ff;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                run = tools.run || exports.runTool;
                return [4 /*yield*/, run(tools.mkvmergePath, ['-J', path])];
            case 1:
                mk = _a.sent();
                // mkvmerge exits 1 for warnings (JSON is still valid) and 2 for errors.
                if (mk.code !== 0 && mk.code !== 1) {
                    throw new Error("mkvmerge -J failed (exit ".concat(mk.code, ") for ").concat(path, ": ").concat(mk.stderr || mk.stdout).trim());
                }
                parsed = (0, exports.parseMkvmergeJson)(mk.stdout, path);
                return [4 /*yield*/, run(tools.ffprobePath, [
                        '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', path,
                    ])];
            case 2:
                ff = _a.sent();
                if (ff.code !== 0) {
                    throw new Error("ffprobe failed (exit ".concat(ff.code, ") for ").concat(path, ": ").concat(ff.stderr).trim());
                }
                return [2 /*return*/, __assign(__assign({}, parsed), { durationSec: (0, exports.parseFfprobeDuration)(ff.stdout, path) })];
        }
    });
}); };
exports.probeInput = probeInput;
