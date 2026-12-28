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
exports.acquireLock = exports.writeManifest = exports.readManifest = exports.sameInputs = exports.buildManifest = exports.outputPaths = void 0;
var fs_1 = require("fs");
var os_1 = __importDefault(require("os"));
var outputPaths = function (outputDirectory, setName) { return ({
    final: "".concat(outputDirectory, "/").concat(setName, ".mkv"),
    partial: "".concat(outputDirectory, "/.").concat(setName, ".mkv.partial"),
    lock: "".concat(outputDirectory, "/.").concat(setName, ".lock"),
    manifest: "".concat(outputDirectory, "/").concat(setName, ".merge.json"),
}); };
exports.outputPaths = outputPaths;
var buildManifest = function (inputs) { return ({
    version: 1,
    inputs: inputs.map(function (i) { return ({ name: i.key, size: i.size }); }),
}); };
exports.buildManifest = buildManifest;
var sameInputs = function (a, b) { return (a.inputs.length === b.inputs.length
    && a.inputs.every(function (x, i) { return x.name === b.inputs[i].name && x.size === b.inputs[i].size; })); };
exports.sameInputs = sameInputs;
var readManifest = function (path) { return __awaiter(void 0, void 0, void 0, function () {
    var data, _a, _b, err_1;
    return __generator(this, function (_c) {
        switch (_c.label) {
            case 0:
                _c.trys.push([0, 2, , 3]);
                _b = (_a = JSON).parse;
                return [4 /*yield*/, fs_1.promises.readFile(path, 'utf8')];
            case 1:
                data = _b.apply(_a, [_c.sent()]);
                return [2 /*return*/, data && data.version === 1 && Array.isArray(data.inputs) ? data : undefined];
            case 2:
                err_1 = _c.sent();
                return [2 /*return*/, undefined];
            case 3: return [2 /*return*/];
        }
    });
}); };
exports.readManifest = readManifest;
var writeManifest = function (path, manifest) { return __awaiter(void 0, void 0, void 0, function () {
    var tmp;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                tmp = "".concat(path, ".tmp");
                return [4 /*yield*/, fs_1.promises.writeFile(tmp, JSON.stringify(manifest, null, 2))];
            case 1:
                _a.sent();
                return [4 /*yield*/, fs_1.promises.rename(tmp, path)];
            case 2:
                _a.sent();
                return [2 /*return*/];
        }
    });
}); };
exports.writeManifest = writeManifest;
var createLockFile = function (path) { return __awaiter(void 0, void 0, void 0, function () {
    var handle, err_2;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                _a.trys.push([0, 4, , 5]);
                return [4 /*yield*/, fs_1.promises.open(path, 'wx')];
            case 1:
                handle = _a.sent();
                return [4 /*yield*/, handle.writeFile(JSON.stringify({
                        pid: process.pid, host: os_1.default.hostname(), startedAt: new Date().toISOString(),
                    }))];
            case 2:
                _a.sent();
                return [4 /*yield*/, handle.close()];
            case 3:
                _a.sent();
                return [2 /*return*/, true];
            case 4:
                err_2 = _a.sent();
                if (err_2.code === 'EEXIST') {
                    return [2 /*return*/, false];
                }
                throw err_2;
            case 5: return [2 /*return*/];
        }
    });
}); };
/**
 * Exclusive lock on a set via an O_EXCL file. The owner refreshes the file's mtime while it works, so
 * a lock left by a killed job goes stale on its own and can be reclaimed. Reclaiming renames the stale
 * file away first (atomic: only one contender succeeds) and then re-creates with O_EXCL, so two
 * contenders can never both end up holding it. Returns undefined when someone else holds it.
 */
var acquireLock = function (path, opts) { return __awaiter(void 0, void 0, void 0, function () {
    var st, aside, err_3, timer;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0: return [4 /*yield*/, createLockFile(path)];
            case 1:
                if (!!(_a.sent())) return [3 /*break*/, 10];
                return [4 /*yield*/, fs_1.promises.stat(path).catch(function () { return undefined; })];
            case 2:
                st = _a.sent();
                if (st && Date.now() - st.mtimeMs <= opts.staleSeconds * 1000) {
                    return [2 /*return*/, undefined];
                }
                if (!st) return [3 /*break*/, 8];
                aside = "".concat(path, ".stale-").concat(process.pid, "-").concat(Date.now());
                _a.label = 3;
            case 3:
                _a.trys.push([3, 5, , 6]);
                return [4 /*yield*/, fs_1.promises.rename(path, aside)];
            case 4:
                _a.sent();
                return [3 /*break*/, 6];
            case 5:
                err_3 = _a.sent();
                return [2 /*return*/, undefined]; // someone else reclaimed it first
            case 6: return [4 /*yield*/, fs_1.promises.unlink(aside).catch(function () { return undefined; })];
            case 7:
                _a.sent();
                opts.log("Reclaimed a stale lock (".concat(path, "): its owner stopped refreshing it"));
                _a.label = 8;
            case 8: return [4 /*yield*/, createLockFile(path)];
            case 9:
                if (!(_a.sent())) {
                    return [2 /*return*/, undefined];
                }
                _a.label = 10;
            case 10:
                timer = setInterval(function () {
                    var t = new Date();
                    fs_1.promises.utimes(path, t, t).catch(function () { return undefined; });
                }, opts.heartbeatSeconds * 1000);
                timer.unref();
                return [2 /*return*/, {
                        release: function () { return __awaiter(void 0, void 0, void 0, function () {
                            return __generator(this, function (_a) {
                                switch (_a.label) {
                                    case 0:
                                        clearInterval(timer);
                                        return [4 /*yield*/, fs_1.promises.unlink(path).catch(function () { return undefined; })];
                                    case 1:
                                        _a.sent();
                                        return [2 /*return*/];
                                }
                            });
                        }); },
                    }];
        }
    });
}); };
exports.acquireLock = acquireLock;
