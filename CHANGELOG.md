# Changelog

What changed in each release, from the commit subjects. Newest first.

## 0.7.0 — 2026-12-02

### Encryption
Videos encrypted from this version on do not open in 0.6.1 or older, so
whoever you share them with needs to update. Videos encrypted before still
open.

- A shared encrypted video that someone has altered, its name and hint
  included, no longer unlocks.
- Passwords are much harder to guess. Unlocking takes a moment longer.
- The Encrypt dialog asks for at least 8 characters.
- An encrypted file's name and hint are no longer written to the log that a
  bug report copies.

### Project
- JellyJump is now under the MIT license.

## 0.6.1 — 2026-12-01

The first desktop release with everything below: 0.6.0 was tagged, but its
desktop build stopped before any installer was made.

### Playing
- **Play backwards**, with the sound backwards too: a direction button on the
  control bar. It starts and stops at once, keeps moving on video with key
  frames far apart, and is hidden where it cannot work.
- **Remote files play through a buffer on disk.** A file from a shared library
  downloads ahead while you watch or pause; seeking back into what is already
  downloaded needs no network, and the seek bar shades what is downloaded.
  With storage kept by the browser the buffer can grow to 8 GB.
- **Slow links:** instead of stuttering, the player waits for enough data,
  with a countdown and a "Play now" button; waits are never longer than 20 s.
- A file on a slow link no longer freezes after a seek while the timer runs on.
- Audio stays with the picture in HLS streams with separate audio groups.
- Audio tracks are labelled so they can be told apart.
- DTS and TrueHD audio no longer read "Not supported" in Info.
- The screen stays awake while a video plays.

### Shared libraries
- A shared library whose machine cannot be reached stays in the playlist,
  marked offline, with a reload button, instead of disappearing.
- The share token is no longer put in URLs: the API gets it in a header and
  each stream gets its own key.

### Editing and exporting
- **An edit panel beside the player:** every tool in one place, edits stacked
  and remembered across visits, jobs running in the background.
- Subtitles go into the exported file as switchable tracks.
- Merge, speed, reverse and combine keep the title and cover art.
- Every export has a Cancel button, and cancelling stops the work.
- Exports, stickers and GIFs keep transparency; recording falls back to VP9 or
  AV1 where H.264 cannot be encoded.
- Reverse export is much faster.
- An encrypted carrier video no longer records when it was made.

### The site
- **Works offline** after a first visit.
- The site's root opens the player; the landing page is now `dashboard.html`,
  with a new demo video.
- Link previews show a proper card image.
- Open tabs offer a reload when a new version is live.
- Info → Diagnostics shows the version, timings, and the player's log, which
  can be copied or saved for a bug report (`?debug=1` adds a Log button).

### Desktop
- Edited copies are kept on disk: they survive a restart, and Undo works.
- The app only reads files you picked.
- The library server answers `GET /health`.
- Electron 45.5.0.

### Under the hood
- Names and messages put into the page are escaped; one generated Content
  Security Policy; dependency audit in CI.
- Every test suite runs before a release and on every pull request, with
  previews; the live site is checked after each deploy; releases carry
  `SHA256SUMS.txt`.
- The player is used only through its public API and events; all of `shared/`
  is type-checked under `strict`.

## 0.6.0 — 2026-12-01

Tagged, not released: the desktop build failed (Electron 45.5 fetches its
binary on first use, not on install, and the release check looked for it
before that). Its changes are in 0.6.1.

## 0.5.1 — 2026-11-05

- fix(playback): an undecodable video plays its sound instead of nothing
- fix(share): tell people to allow local network access, which is the cure

## 0.5.1-beta — 2026-11-04

- fix(share): let a trusted page reach a library on a private address
- fix(share): say when the browser refused to reach a local library

## 0.5.0 — 2026-11-04

- fix(live): a dead stream no longer locks the tab up
- fix(encrypt): opening the dialog no longer downloads the file first
- fix(metadata): Video Information was downloading the file too
- fix(metadata): read a remote file's header instead of downloading it
- fix(playback): stop reading our own share links as HLS
- fix(playback): recover the picture, and say when a codec is unplayable
- fix(playback): return the wedged iterator so its frames are released
- fix(share): put the tailnet mapping back when it disappears
- fix(thumbnails): fall back when the browser refuses software decoding
- fix(playback): a stalled decoder no longer wedges the player on a seek
- test(watch-panel): wait for the panel to advance instead of sleeping 1.2s
- test(jjc3-sim): refuse to pass a profile whose bitrate cap never bound
- feat(encrypt): show how long is left, not just a percentage
- feat(encrypt)!: carry the header in the video strip, not the audio
- perf(encrypt): two copies of the audio header, not three
- perf(encrypt): write carrier frames a row at a time where it is safe
- feat(playback): play an encrypted carrier by entering its password
- perf(encrypt): decode carrier frames from luma, not through a canvas
- fix(playback): a source that can never be read fails instead of hanging
- feat(playback): decode Dolby TrueHD audio
- chore(libs): MediaBunny 1.61.1 -> 1.64.0

## 0.4.3-beta — 2026-10-27

- fix(desktop): running out of watches is handled, not reported for a person to fix
- fix(desktop): the watcher takes one watch per folder, not per file
- feat(desktop): bring back --no-gui, --share-status and --stop
- chore(desktop): remove the headless CLI's leftovers and bring cli-test up to date
- fix(desktop): sharing no longer crashes on empty files, over-watches, or leaks the token
- fix(desktop): a plain launch no longer floods shared-memory errors and hangs
- feat(desktop): move share controls to app menu, remove --no-gui CLI, add live library watching and share env

## 0.4.2 — 2026-10-26

- fix: shared library subtitles travel with their video
- chore: 0.4.2
- perf: the no-gui scan count overwrites in place
- style: the Tools grid is three columns, like the per-item one
- rm unwanted style
- test: the party, proved on an HLS playlist and on a live one
- fix: a watch party is not offered for a YouTube video
