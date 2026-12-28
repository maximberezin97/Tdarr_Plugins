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
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeSet = void 0;
var fs_1 = require("fs");
var mergePlan_1 = require("./mergePlan");
var mkvmergeArgs_1 = require("./mkvmergeArgs");
var mergeOutput_1 = require("./mergeOutput");
var muxRunner_1 = require("./muxRunner");
var setDiscovery_1 = require("./setDiscovery");
var verifyOutput_1 = require("./verifyOutput");
var dirname = function (p) { return p.substring(0, p.lastIndexOf('/')); };
var trimSlash = function (p) { return p.replace(/\/+$/, ''); };
var base = function (p) { return p.substring(p.lastIndexOf('/') + 1); };
/**
 * Merge the set the current file belongs to. Any file's job may perform the merge: whichever gets the
 * lock does it, the rest report `locked` or `alreadyMerged`. Throws on anything that should surface as
 * a Tdarr error (bad layout, unstable folder, duration mismatch, failed or mismatching mux).
 */
var mergeSet = function (p, deps) { return __awaiter(void 0, void 0, void 0, function () {
    var setDir, root, setName, paths, list, files, existing, _a, lock, manifest, finalExists, previous, why, probed_1, i, _b, _c, plan_1, source_1, mismatched, command, result, output, err_1;
    return __generator(this, function (_d) {
        switch (_d.label) {
            case 0:
                setDir = trimSlash(dirname(p.currentFile));
                root = trimSlash(p.libraryRoot);
                if (trimSlash(dirname(setDir)) !== root) {
                    throw new Error("".concat(p.currentFile, " is not inside a set folder: each merge set must be a folder directly under the ")
                        + "library root (".concat(root, "), with its releases as files in it."));
                }
                setName = base(setDir);
                paths = (0, mergeOutput_1.outputPaths)(trimSlash(p.outputDirectory), setName);
                list = function () { return __awaiter(void 0, void 0, void 0, function () {
                    var files;
                    return __generator(this, function (_a) {
                        switch (_a.label) {
                            case 0: return [4 /*yield*/, (0, setDiscovery_1.listSetInputs)(setDir, p.extensions)];
                            case 1:
                                files = _a.sent();
                                if (!files.some(function (f) { return f.key === (0, setDiscovery_1.nfc)(base(p.currentFile)); })) {
                                    throw new Error("".concat(base(p.currentFile), " is not among the video files of its folder (extensions: ")
                                        + "".concat(p.extensions.join(','), "). The library's container filter must match the plugin's ")
                                        + 'Video Extensions input.');
                                }
                                return [2 /*return*/, files];
                        }
                    });
                }); };
                return [4 /*yield*/, list()];
            case 1:
                files = _d.sent();
                if (files.length < 2) {
                    deps.log("Only ".concat(files.length, " video file in ").concat(setDir, "; waiting for the rest of the set"));
                    return [2 /*return*/, 'notReady'];
                }
                return [4 /*yield*/, (0, mergeOutput_1.readManifest)(paths.manifest)];
            case 2:
                existing = _d.sent();
                _a = existing;
                if (!_a) return [3 /*break*/, 4];
                return [4 /*yield*/, fs_1.promises.stat(paths.final).then(function () { return true; }, function () { return false; })];
            case 3:
                _a = (_d.sent());
                _d.label = 4;
            case 4:
                if (_a && (0, mergeOutput_1.sameInputs)(existing, (0, mergeOutput_1.buildManifest)(files))) {
                    deps.log("Already merged: ".concat(paths.final));
                    return [2 /*return*/, 'alreadyMerged'];
                }
                return [4 /*yield*/, (0, setDiscovery_1.waitForStableSet)({
                        dir: setDir,
                        stableSeconds: p.stableSeconds,
                        maxWaitSeconds: p.maxWaitSeconds,
                        pollSeconds: p.pollSeconds,
                        log: deps.log,
                        now: deps.now,
                        sleep: deps.sleep,
                    })];
            case 5:
                _d.sent();
                return [4 /*yield*/, list()];
            case 6:
                files = _d.sent();
                if (files.length < 2) {
                    return [2 /*return*/, 'notReady'];
                }
                return [4 /*yield*/, fs_1.promises.mkdir(paths.final.substring(0, paths.final.lastIndexOf('/')), { recursive: true })];
            case 7:
                _d.sent();
                return [4 /*yield*/, (0, mergeOutput_1.acquireLock)(paths.lock, {
                        staleSeconds: p.staleLockSeconds,
                        heartbeatSeconds: p.heartbeatSeconds,
                        log: deps.log,
                    })];
            case 8:
                lock = _d.sent();
                if (!lock) {
                    deps.log("Another job is merging ".concat(setName));
                    return [2 /*return*/, 'locked'];
                }
                _d.label = 9;
            case 9:
                _d.trys.push([9, , 26, 28]);
                manifest = (0, mergeOutput_1.buildManifest)(files);
                return [4 /*yield*/, fs_1.promises.stat(paths.final).then(function () { return true; }, function () { return false; })];
            case 10:
                finalExists = _d.sent();
                if (!finalExists) return [3 /*break*/, 12];
                return [4 /*yield*/, (0, mergeOutput_1.readManifest)(paths.manifest)];
            case 11:
                previous = _d.sent();
                if (previous && (0, mergeOutput_1.sameInputs)(previous, manifest)) {
                    deps.log("Already merged: ".concat(paths.final));
                    return [2 /*return*/, 'alreadyMerged'];
                }
                if (!p.overwriteExisting) {
                    why = previous ? 'the set has changed since it was written' : 'it was not made by this plugin';
                    throw new Error("".concat(paths.final, " already exists but ").concat(why, ". ")
                        + 'Delete it (and its .merge.json) to merge again, or enable Overwrite Existing.');
                }
                deps.log("Replacing ".concat(paths.final));
                _d.label = 12;
            case 12:
                probed_1 = [];
                i = 0;
                _d.label = 13;
            case 13:
                if (!(i < files.length)) return [3 /*break*/, 16];
                deps.log("Probing ".concat(files[i].name));
                // eslint-disable-next-line no-await-in-loop
                _c = (_b = probed_1).push;
                return [4 /*yield*/, deps.probe(files[i].path)];
            case 14:
                // eslint-disable-next-line no-await-in-loop
                _c.apply(_b, [_d.sent()]);
                _d.label = 15;
            case 15:
                i += 1;
                return [3 /*break*/, 13];
            case 16:
                plan_1 = (0, mergePlan_1.buildMergePlan)(probed_1, p.mergeOptions);
                plan_1.decisionLog.forEach(function (line) { return deps.log(line); });
                source_1 = probed_1[plan_1.videoSourceIndex];
                mismatched = plan_1.perInput
                    .filter(function (s) { return s.index !== plan_1.videoSourceIndex && s.audioIds.length + s.subtitleIds.length > 0; })
                    .filter(function (s) { return Math.abs(probed_1[s.index].durationSec - source_1.durationSec) > p.maxDurationDiffSeconds; })
                    .map(function (s) { return "".concat(base(s.path), " is ").concat(probed_1[s.index].durationSec.toFixed(1), "s"); });
                if (mismatched.length > 0) {
                    throw new Error("Duration mismatch against the video source ".concat(base(source_1.path), " (").concat(source_1.durationSec.toFixed(1), "s, ")
                        + "allowed difference ".concat(p.maxDurationDiffSeconds, "s): ").concat(mismatched.join('; '), ". ")
                        + 'Different cuts or a PAL speed-up would leave the merged audio out of sync.');
                }
                command = (0, mkvmergeArgs_1.buildMkvmergeArgs)(plan_1, {
                    outputPath: paths.partial,
                    title: source_1.title || undefined,
                    guiMode: true,
                });
                return [4 /*yield*/, fs_1.promises.unlink(paths.partial).catch(function () { return undefined; })];
            case 17:
                _d.sent();
                _d.label = 18;
            case 18:
                _d.trys.push([18, 23, , 25]);
                deps.log("Running mkvmerge ".concat(command.args.join(' ')));
                return [4 /*yield*/, deps.mux(command.args, deps.onProgress)];
            case 19:
                result = _d.sent();
                result.notes.filter(function (n) { return /^#GUI#warning/.test(n); }).forEach(function (n) { return deps.log(n); });
                (0, muxRunner_1.assertMuxSucceeded)(result);
                return [4 /*yield*/, deps.probe(paths.partial)];
            case 20:
                output = _d.sent();
                (0, verifyOutput_1.verifyMergedOutput)(plan_1, output, source_1.durationSec, p.maxDurationDiffSeconds + 1);
                return [4 /*yield*/, fs_1.promises.rename(paths.partial, paths.final)];
            case 21:
                _d.sent();
                return [4 /*yield*/, (0, mergeOutput_1.writeManifest)(paths.manifest, manifest)];
            case 22:
                _d.sent();
                return [3 /*break*/, 25];
            case 23:
                err_1 = _d.sent();
                return [4 /*yield*/, fs_1.promises.unlink(paths.partial).catch(function () { return undefined; })];
            case 24:
                _d.sent();
                throw err_1;
            case 25:
                deps.log("Merged ".concat(files.length, " releases into ").concat(paths.final));
                return [2 /*return*/, 'merged'];
            case 26: return [4 /*yield*/, lock.release()];
            case 27:
                _d.sent();
                return [7 /*endfinally*/];
            case 28: return [2 /*return*/];
        }
    });
}); };
exports.mergeSet = mergeSet;
