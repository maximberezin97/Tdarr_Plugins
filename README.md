<p align="center">
  <img src="https://s7.gifyu.com/images/GifCroppedTran.gif"/>
</p>

# Tdarr_Plugins

Visit the docs for more info:
https://docs.tdarr.io/docs/plugins/basics

### Merge Multi-Release Tracks (added in this fork)

A Flow plugin (`FlowPluginsTs/CommunityFlowPlugins/tools/mergeMultiReleaseTracks`) that merges several releases of the
same title, for example a language version each, into one MKV: one video track plus the audio and subtitles of every
release, de-duplicated by language. Nothing is re-encoded and the input files are never modified.

**Set layout.** One folder per merge set, directly under the library root. Every video file directly inside it (extensions
from the *Video Extensions* input; dotfiles and `.partial` files are ignored) is a release. Releases are ordered by file
name, naturally sorted, so prefix them `1_`, `2_`, ... to choose the priority. A folder of fewer than two files is not
a set yet. Assemble a set in a folder outside the library and move it in in one step, so all its files appear at once
(on the same filesystem that is a rename).

**What is kept.**
- Video, chapters, tags and the title come from the first release (or the highest resolution one: *Video Source*); cover art is ignored.
- For each language, the audio and the subtitles are taken together from the first release that has both (a forced-only
  subtitle does not count), so tracks that came from one file stay in step. Otherwise each comes from the first release that has it.
  Every track of that language in the chosen release is kept; later releases' tracks in that language are dropped.
- Tracks with no language tag are kept only from the video source; an input that adds nothing because its tracks are untagged
  fails the job and says how to tag it (`mkvpropedit` for MKV, a remux with `mkvmerge --language` for other containers).
- Order: release order, then within the release; *Language Priority* (e.g. `eng,fre,spa`) sorts audio and subtitles
  by language first. Only the video and the first audio track are flagged default. Fonts are kept only from releases that
  contribute an ASS/SSA subtitle.

**Output.** `<Output Directory>/<set folder name>.mkv`, written as a `.partial` file next to it and renamed when it passes
a check against the plan (track order, languages, codecs, default flags, duration), plus `<name>.merge.json`, a record of the
inputs used. Run it again on an unchanged set and nothing happens (output 3); a changed set is refused unless *Overwrite Existing*
is on. Releases whose duration differs from the video source's by more than *Max Duration Difference* fail the job (a different cut or
a PAL speed-up would put the audio out of sync).

**Flow and library.** Input File, then this plugin. Outputs: 1 merged, 2 the set is not ready (fewer than two files) or another job
is merging it, 3 already merged. Every file of a set gets its own job and any of them may do the merge; the first to take the lock does
it. Each waits until the set folder has not changed for *Stable For* seconds first. Set the library's container filter to the same
extensions as *Video Extensions* and keep health checks off. A failed set stays in Tdarr's error list: fix the cause, remove
the failed files' records and requeue (or rescan). A lock left by a killed job is reclaimed after ten minutes.

**Installing.** It needs `mkvmerge` and `ffprobe` on the node (the official Tdarr images have both). Copy the compiled files from
`FlowPlugins/CommunityFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/` into the server's
`.../Plugins/FlowPlugins/LocalFlowPlugins/tools/mergeMultiReleaseTracks/1.0.0/` and push them to the nodes with `tdarr-cli plugin sync`.

### Development

#### 1. Install NodeJS v22 via nvm

nvm (Node Version Manager) lets you install and switch between Node.js versions.

- macOS / Linux: follow the install instructions at https://github.com/nvm-sh/nvm (copy the `curl` command from that page and paste it into your terminal). Then **close and reopen your terminal**.
- Windows: install nvm-windows instead from https://github.com/coreybutler/nvm-windows/releases (download `nvm-setup.exe` and run it).

Then install and use Node 22:

```
nvm install 22
nvm use 22
```

Verify:

```
node -v
npm -v
```

You should see a version starting with `v22.`.

#### 2. Clone this repo

In your terminal, navigate to where you want the code (for example your home folder or `C:/`), then run:

```
git clone https://github.com/HaveAGitGat/Tdarr_Plugins.git
cd Tdarr_Plugins
```

#### 3. Install dependencies

From inside the `Tdarr_Plugins` folder:

`npm install`

#### 4. Common commands

Run ESLint (auto-fix code style issues):

`npm run lint:fix`

Check plugins using some extra custom rules:

`npm run checkPlugins`

Run tests:

`npm run test`

Run flow plugin tests:

`npm run test:flows`

# Steps to write a Tdarr Flow plugin:

1. Clone this repo (see step 2 above if you haven't already).
2. Open a terminal and set the `pluginsDir` env variable to the location where you cloned this repo. Use the command that matches your OS / shell:
   - macOS / Linux: `export pluginsDir=/path/to/Tdarr_Plugins`
   - Windows (PowerShell): `$env:pluginsDir="C:/Tdarr_Plugins"`
   - Windows (Command Prompt): `set pluginsDir=C:/Tdarr_Plugins`

   Then, **in the same terminal** (so it inherits the env variable), start Tdarr Server or Tdarr Node by running its executable. For example:
   - macOS / Linux: `./Tdarr_Server` or `./Tdarr_Node`
   - Windows: `Tdarr_Server.exe` or `Tdarr_Node.exe`

   The env variable only applies to processes started from that same terminal session. If you close the terminal, you will need to set the variable again before starting Tdarr.

3. Browse the typescript plugins here https://github.com/HaveAGitGat/Tdarr_Plugins/tree/master/FlowPluginsTs/CommunityFlowPlugins and edit one locally, or create a new one.
4. Install TypeScript globally with `npm i -g typescript@5.9.3`, then run `tsc` from the repo folder to compile your changes. `tsc` reads the TypeScript sources from `FlowPluginsTs/` and writes the compiled JavaScript into `FlowPlugins/` (the folder Tdarr actually loads). Do not edit files under `FlowPlugins/` directly, they will be overwritten on the next `tsc` run.
5. Refresh the browser and Tdarr will pick up the changes.

Note: `pluginsDir` directories that contain a `.git` folder (such as when cloning this repo) will cause Tdarr to skip plugin updates, to prevent overwriting your development changes.
