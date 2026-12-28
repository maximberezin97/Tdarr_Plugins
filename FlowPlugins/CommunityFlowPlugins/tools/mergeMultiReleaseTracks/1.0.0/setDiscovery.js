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
exports.waitForStableSet = exports.snapshotDir = exports.listSetInputs = exports.parseExtensions = exports.naturalCompare = exports.nfc = void 0;
var fs_1 = require("fs");
var nfc = function (s) { return (typeof s.normalize === 'function' ? s.normalize('NFC') : s); };
exports.nfc = nfc;
/** Natural, case-insensitive ordering: "2_a" < "10_a"; ties fall back to a plain comparison. */
var naturalCompare = function (a, b) {
    var c = a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
    if (c !== 0) {
        return c;
    }
    if (a === b) {
        return 0;
    }
    return a < b ? -1 : 1;
};
exports.naturalCompare = naturalCompare;
var parseExtensions = function (raw) { return raw
    .split(',')
    .map(function (e) { return e.trim().replace(/^\./, '').toLowerCase(); })
    .filter(function (e) { return e !== ''; }); };
exports.parseExtensions = parseExtensions;
/**
 * Video files directly inside a set folder, natural-sorted. Dotfiles (AppleDouble `._x`, rsync temp
 * files) and `.partial` files are never inputs.
 */
var listSetInputs = function (dir, extensions) { return __awaiter(void 0, void 0, void 0, function () {
    var names, files, i, name_1, dot, ext, path, st;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0: return [4 /*yield*/, fs_1.promises.readdir(dir)];
            case 1:
                names = _a.sent();
                files = [];
                i = 0;
                _a.label = 2;
            case 2:
                if (!(i < names.length)) return [3 /*break*/, 5];
                name_1 = names[i];
                dot = name_1.lastIndexOf('.');
                ext = dot > 0 ? name_1.substring(dot + 1).toLowerCase() : '';
                if (!(name_1.charAt(0) !== '.' && extensions.indexOf(ext) !== -1)) return [3 /*break*/, 4];
                path = "".concat(dir, "/").concat(name_1);
                return [4 /*yield*/, fs_1.promises.stat(path).catch(function () { return undefined; })];
            case 3:
                st = _a.sent();
                if (st && st.isFile()) {
                    files.push({
                        name: name_1,
                        key: (0, exports.nfc)(name_1),
                        path: path,
                        size: st.size,
                    });
                }
                _a.label = 4;
            case 4:
                i += 1;
                return [3 /*break*/, 2];
            case 5: return [2 /*return*/, files.sort(function (x, y) { return (0, exports.naturalCompare)(x.key, y.key); })];
        }
    });
}); };
exports.listSetInputs = listSetInputs;
/**
 * One string that changes whenever anything in the folder changes: every entry (dotfiles included, so
 * a running rsync is seen), its size, mtime and ctime (`mv` and `cp -p` keep old mtimes), plus the
 * folder's own mtime.
 */
var snapshotDir = function (dir) { return __awaiter(void 0, void 0, void 0, function () {
    var parts, dirStat, names, i, st;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                parts = [];
                return [4 /*yield*/, fs_1.promises.stat(dir)];
            case 1:
                dirStat = _a.sent();
                parts.push("dir:".concat(dirStat.mtimeMs));
                return [4 /*yield*/, fs_1.promises.readdir(dir)];
            case 2:
                names = (_a.sent()).sort();
                i = 0;
                _a.label = 3;
            case 3:
                if (!(i < names.length)) return [3 /*break*/, 6];
                return [4 /*yield*/, fs_1.promises.stat("".concat(dir, "/").concat(names[i])).catch(function () { return undefined; })];
            case 4:
                st = _a.sent();
                parts.push(st ? "".concat(names[i], ":").concat(st.size, ":").concat(st.mtimeMs, ":").concat(st.ctimeMs) : "".concat(names[i], ":gone"));
                _a.label = 5;
            case 5:
                i += 1;
                return [3 /*break*/, 3];
            case 6: return [2 /*return*/, parts.join('\n')];
        }
    });
}); };
exports.snapshotDir = snapshotDir;
/** Resolve once the folder has not changed for `stableSeconds`; throw after `maxWaitSeconds`. */
var waitForStableSet = function (opts) { return __awaiter(void 0, void 0, void 0, function () {
    var now, sleep, snapshot, start, last, since, announced, current;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                now = opts.now || Date.now;
                sleep = opts.sleep || (function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); });
                snapshot = opts.snapshot || exports.snapshotDir;
                start = now();
                return [4 /*yield*/, snapshot(opts.dir)];
            case 1:
                last = _a.sent();
                since = now();
                announced = false;
                _a.label = 2;
            case 2:
                if (now() - since >= opts.stableSeconds * 1000) {
                    return [2 /*return*/];
                }
                if (now() - start >= opts.maxWaitSeconds * 1000) {
                    throw new Error("The set folder kept changing for ".concat(opts.maxWaitSeconds, "s (").concat(opts.dir, "); ")
                        + 'finish copying it, then requeue the file.');
                }
                if (!announced) {
                    opts.log("Waiting for ".concat(opts.dir, " to stop changing for ").concat(opts.stableSeconds, "s"));
                    announced = true;
                }
                // eslint-disable-next-line no-await-in-loop
                return [4 /*yield*/, sleep(opts.pollSeconds * 1000)];
            case 3:
                // eslint-disable-next-line no-await-in-loop
                _a.sent();
                return [4 /*yield*/, snapshot(opts.dir)];
            case 4:
                current = _a.sent();
                if (current !== last) {
                    last = current;
                    since = now();
                    opts.log('Set folder changed; restarting the stability wait');
                }
                _a.label = 5;
            case 5: return [3 /*break*/, 2];
            case 6: return [2 /*return*/];
        }
    });
}); };
exports.waitForStableSet = waitForStableSet;
