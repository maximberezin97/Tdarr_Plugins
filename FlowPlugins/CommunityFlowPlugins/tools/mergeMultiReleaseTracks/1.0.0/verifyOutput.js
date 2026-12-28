"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyMergedOutput = void 0;
var languages_1 = require("./languages");
/**
 * Check the muxed file against the plan. mkvmerge silently ignores a --track-order id that does not
 * exist and still exits 0, so the exact ordered track list has to be compared, not just the counts.
 * Languages are normalised on both sides (mkvmerge reports `eng`, the plan holds `en`). Codecs are
 * compared for video and audio only: mkvmerge converts some subtitle formats (e.g. MP4 tx3g) on remux.
 */
// eslint-disable-next-line import/prefer-default-export
var verifyMergedOutput = function (plan, output, videoSourceDurationSec, durationToleranceSec) {
    var expected = plan.expectedOutputTracks;
    var actual = output.tracks;
    var problems = [];
    if (actual.length !== expected.length) {
        problems.push("expected ".concat(expected.length, " tracks, found ").concat(actual.length));
    }
    expected.forEach(function (exp, i) {
        var got = actual[i];
        if (!got) {
            return;
        }
        var lang = (0, languages_1.normalizeLanguage)(got.language, got.languageIetf);
        if (got.type !== exp.type || lang !== exp.language) {
            problems.push("track ".concat(i, ": expected ").concat(exp.type, "/").concat(exp.language, ", found ").concat(got.type, "/").concat(lang));
        }
        else if (exp.type !== 'subtitles' && got.codec !== exp.codec) {
            problems.push("track ".concat(i, ": expected codec ").concat(exp.codec, ", found ").concat(got.codec));
        }
    });
    var flags = plan.defaultFlags.map(function (f) { return f.default; });
    actual.forEach(function (t, i) {
        if (i < flags.length && t.defaultTrack !== flags[i]) {
            problems.push("track ".concat(i, ": expected default=").concat(flags[i], ", found default=").concat(t.defaultTrack));
        }
    });
    if (Math.abs(output.durationSec - videoSourceDurationSec) > durationToleranceSec) {
        problems.push("duration ".concat(output.durationSec.toFixed(1), "s differs from the video source's ")
            + "".concat(videoSourceDurationSec.toFixed(1), "s by more than ").concat(durationToleranceSec, "s"));
    }
    if (problems.length > 0) {
        throw new Error("The merged file does not match the plan: ".concat(problems.join('; ')));
    }
};
exports.verifyMergedOutput = verifyMergedOutput;
