"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertMuxSucceeded = exports.runMkvmerge = exports.parseProgress = void 0;
var child_process_1 = require("child_process");
/** mkvmerge --gui-mode progress line, e.g. `#GUI#progress 37%`. */
var parseProgress = function (line) {
    var m = /^#GUI#progress (\d+)%/.exec(line);
    return m ? Number(m[1]) : undefined;
};
exports.parseProgress = parseProgress;
/**
 * Run mkvmerge with an argv array. stdout is read line by line for progress; the child is killed if
 * this process exits (a cancelled Tdarr job must not leave a mux running).
 */
var runMkvmerge = function (mkvmergePath, args, onProgress) { return new Promise(function (resolve, reject) {
    var child = (0, child_process_1.spawn)(mkvmergePath, args);
    var exitHandler = function () {
        child.kill('SIGKILL');
    };
    process.on('exit', exitHandler);
    var notes = [];
    var keep = function (line) {
        notes.push(line);
        if (notes.length > 200) {
            notes.shift();
        }
    };
    var buffer = '';
    var feed = function (chunk) {
        buffer += chunk.toString();
        var lines = buffer.split('\n');
        buffer = lines.pop() || '';
        lines.forEach(function (raw) {
            var line = raw.replace(/\r$/, '');
            var pct = (0, exports.parseProgress)(line);
            if (pct !== undefined) {
                onProgress(pct);
            }
            else if (line !== '') {
                keep(line);
            }
        });
    };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', function (err) {
        process.removeListener('exit', exitHandler);
        reject(new Error("Failed to run ".concat(mkvmergePath, ": ").concat(err.message)));
    });
    child.on('close', function (code) {
        process.removeListener('exit', exitHandler);
        if (buffer !== '') {
            keep(buffer);
        }
        resolve({ code: code, notes: notes });
    });
}); };
exports.runMkvmerge = runMkvmerge;
/** mkvmerge exits 0 on success and 1 when it finished with warnings; anything else is a failed mux. */
var assertMuxSucceeded = function (result) {
    if (result.code === 0 || result.code === 1) {
        return;
    }
    var detail = result.notes.filter(function (n) { return /^#GUI#error|^Error:/.test(n); }).slice(-5).join(' | ')
        || result.notes.slice(-5).join(' | ');
    var how = result.code === null ? 'was killed by a signal' : "exited with code ".concat(result.code);
    throw new Error("mkvmerge ".concat(how).concat(detail ? ": ".concat(detail) : ''));
};
exports.assertMuxSucceeded = assertMuxSucceeded;
