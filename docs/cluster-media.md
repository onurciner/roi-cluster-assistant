# Roiteam Cluster Media: developing

Roiteam Cluster Media (`apps/roiteam_cluster_media`) is built on
[bimmer-lab/apps](https://github.com/bimmer-lab/apps)' Cluster Themes (0.19.0, commit `ab81cee`, MIT).
This repository keeps the drawing engine, the bench and the tools, keeps only the Media overlay, and
replaces the theme gallery with one on/off switch. This page is the project's development notes.

## Repo layout

```
apps/roiteam_cluster_media/   app.json, main.js (entry), page.js (the switches), NOTICE, README, icon.png
                  hud/         fonts/ and layouts/media.json (packed into hud.pack)
shared/           the cluster-render drawing engine; an app lists the files it needs in app.json "shared"
kit/              the MGU App Kit this repository's apps share: runtime/ ships inside each app, tools/ builds it
bench/            PC test bench (fake cluster-render + the kit's stub head unit), see bench/README.md
tools/            bake_fonts.py re-bakes the app's fonts; previews.py can shoot an optional layout picture
scripts/          deploy.sh pushes a layout file to the car over SSH
docs/images/      the screenshots in the READMEs, taken from the bench
mgu-repo.json     tells the Store how to build the app (iDrive 7 only)
```

## Build

`python3 kit/tools/build.py roiteam_cluster_media` builds the app into `dist/`. It needs an
`oap-sdk/` folder: on the car the Store makes the real one from a BMW app. Without one,
`--preview-only` stages the app in `dist/roiteam_cluster_media/` (nothing installable), which is what
the bench and the tests run.

## Signals and the unit's catalog

BMW's app manager installs an app against the head unit's interface catalog
(`/etc/oap/someip/someip-interfaces.json`) and refuses the whole app for one field, method, access or
instance of `app.json` `"signals"` that the catalog lacks. The Store shows only the first line of that
refusal: `generateSomeipInterfaces::generateSomeipInterfaces({ userId: ...`.

- An interface is asked for by instance `1` unless its entry names one (`"_instances": "HMI_CID"`);
  `kit/runtime/car.js` opens `1` too unless the engine passes `$instance` with the same name
  (`shared/hud.js`, `MEDIA_INSTANCE`).
- `kit/tools/build.py` `fit_to_unit()` takes out of the manifest what the catalog of the unit it
  builds on lacks, prints it, and writes `kit/missing-interfaces.json`, which the app logs at each
  start. On a PC there is no catalog and nothing is taken out.
- To check the app against a catalog copied from a car (`scp root@<unit>:/etc/oap/someip/someip-interfaces.json captures/`,
  gitignored):

```sh
MGU_SOMEIP_CATALOG=captures/someip-interfaces.json python3 kit/tools/build.py --preview-only roiteam_cluster_media
```

  A line `this unit has no ... - built without it: ...` names each thing that unit lacks; no such line
  means the manifest fits.

## Test on the PC

```sh
node bench/server.js                   # then open http://localhost:8078
node kit/tools/test_cluster_media.js  # the same start without a browser: the Media layout's layers reach the bench
```

The bench stages the app with the kit and runs it in the kit's stub head unit against a fake
cluster-render (`BENCH_NODE` names a Node 8.16.2, the car's version, to run it on). The page shows the
cluster with the app's real pixels and shaders, the centre-screen page and settings, and signal
sliders. Details in `bench/README.md`.

## The page and the switch

`apps/roiteam_cluster_media/page.js` draws a 1600x520 canvas page: the main switch on the left, and the
Lyrics, album-art and speed-camera switches on the right. The main switch sets the `hudLayout`
setting, which is a **bool** in `app.json`:

- `true` = the Media overlay (`shared/hud.js`, `_chosenName()` -> `media`)
- `false` = `off`, so nothing is drawn and BMW's own cluster shows

The kit saves the value in `<data>/settings.json` and hands it to the engine, which rebuilds at once.
Where the kit runs the screen (mgu-render), the separate Settings tab is left out: the page has every
switch. On the HMI's standard layout the Settings button remains as the fallback for touchless units.

### Centre: Maps or Video

The fourth switch, `centerVideo` (off = Maps), shows the video playing in RideTube in BMW's map window
(1088x480 at 416,120). It needs the RideTube fork `onurciner/ridetube-c` (service 0.5.14+): its video decoder
copies every frame it shows to `/dev/shm/mgu-video-ridetube-mirror`, an MGVF file readable by other apps
(the renderer's own file stays 0600). `shared/video_mirror.js` (started from `main.js`, its own cluster-render
connection `<app id>_video`) reads the newest frame about 20 times a second, scales it to half size
(cluster-render's upload cap is 5500 KB/s for everyone) and sends it centred at the picture's aspect, with
16 px rounded corners: cluster-render's video layers are plain rectangles, so the frame goes as an r8 asset
(the same 4:2:0 atlas) drawn by an effect layer (`YUV_FS`: BT.709 limited range to RGB, the corners cut). If
the service refuses that pair or puts it in error, it falls back to a plain video layer (square corners).
A long press on BC (0.7 s, `main.js`) shows the video over the whole 1920x720 panel (`WIN_BIG`, filled edge to edge:
the source is cropped to the panel's 8:3, so a 16:9 video loses a sixth at the top and at the bottom; frames at 1/3.5,
548x204, so the upload stays about the same; BMW's drive mode and gear letter zone (x 1190..1460, y 660..720) is left out of every layer's
rectangle: the picture is three effect layers round it sharing one asset (`PIECES`, `u_piece`). A layer whose rectangle
covers that zone makes BMW paint a solid black box at x 1406..1597, y 342..419, see-through pixels or not (vucko-adv/apps
Zeiger 0.39, tried on a G20; adivro-hub/Cluster-threeads' "free" zone); the square fallback stops at y 656 instead) in class `overlay`, above the media widgets and BMW's gauges and under the
speed-camera card (`alert`); held again, it goes back to the map window. A short press, on release, hides or shows it.
On the bench, `ROI_VIDEO_MIRROR` and `ROI_VIDEO_WANT` point the mirror and want files elsewhere (no /dev/shm). No new frame for 2.5 s (no video, paused, ended, or RideTube's own while-driving rule
stopping the picture): the layer goes and the map shows. Only while Cluster Media is on.

RideTube decodes only while its player is on the centre screen. So that the cluster's picture goes on in the
car's menu or another app, `video_mirror.js` touches `/dev/shm/roiteam-cluster-video-want` every 2 s while the
switch is on (and deletes it when off); the fork's app (0.7.3+) keeps decoding while that file is fresh (6 s),
something plays and RideTube's while-driving rule allows the video.

## The layout

`apps/roiteam_cluster_media/hud/layouts/media.json` (`schemaVersion: 2`) is the only layout. It is an
**overlay**: its theme (`media`, `shared/hud_themes.js`) has `"overlay": true`, so the engine draws
only the widgets' own rectangles and never a full-screen background. BMW's cluster stays visible
around it.

The widgets, off (`lyrics` false, the default):

- `panel` (box): the black rounded card over BMW's media area.
- `cover` (coverart): the album cover.
- `head`, `title`, `artist`, `no_media`, `no_media_sub`, `elapsed`, `left` (text): now playing.
- `progress` (meter): the track progress bar.

On (`lyrics` true, and only while the song's synced lines are loaded; searching, no lyrics or an error
keep the card as it is off): the card (`panel`, `cover`, `head`, `title`, `artist`, `progress`, `elapsed`,
`left`, all `"toggle": "!lyrics"`) makes way, and everything moves into the grey panel inside BMW's right
tachometer, around the 3:

- `lyric_glow` (coverbg with `chevron`): the blurred cover, in richer colours, between two ">" edges: on
  the left one parallel to BMW's chevron (from where the card stood), on the right the red rev band;
  feathered, fading out at the top and bottom.
- `artist_lyrics` (`accent2`), `title_lyrics` (`r_label`) on top.
- `lyric_prev` (`{{lyricPrev}}`, the line just sung), `lyric_now` (`{{lyricNow}}`, `wrap: 2`, fonts
  `lyric_now` 27 px, then `lyric_now2` 23 px, then `lyric_mid` 20 px), `lyric_next`, `lyric_next2`
  (`lyric_mid`, fading by colour role `lyricNear` / `lyricFar`). Each line is centred in its own box, and
  each box spans the panel's width at its height. `"shadow"` puts a soft dark halo under the glyphs.
- `progress_lyrics`, `elapsed_lyrics`, `left_lyrics` at the bottom, above the needle.

All on the app's one connection (5 layers). The geometry was traced from car photos (Dec 6 2026): the
panel's edges, the rev numbers 4 / 3 / 2, the "1/min x1000" label and the rev needle at idle are kept clear.

Everywhere:

- `radar_warning` (radar): the speed-camera card at the bottom of the map, centred just above BMW's street
  name (x 806, y 564, 300x100; the street name sits at about y 673..716): on the left the limit as a road sign
  (`radar_sign`, 32 px Barlow Condensed Bold; a camera without a limit), SPEED CAMERA in `r_label`, the distance in
  `radar_big` (42 px), and along the bottom a bar that fills from the warning's 1 km to
  the camera. Above the camera's limit (the car's speed against `maxspeed`, mph converted) the card flashes: a bright
  edge and red face for 400 ms, then the usual face with the thick edge. Once the car came within 150 m of the camera
  and goes away again (20 m past its nearest, or behind by the heading), the camera is passed: the card shows at once,
  for 6 s, the speed where the car came nearest, and that camera is not warned about again for 3 minutes (`radarPassBuffer`): green with a tick
  at or under the limit, red with a "!" over it.
- `volume_card` (volume, on connection 1: the lyrics layout fills connection 0's 8 layers): for 2 s after the volume
  changes, a card at the top of the map (x 810, y 132, 300x56): a speaker, the level as a bar, the number or MUTE.
  `shared/volume.js` listens to the audio manager (`org.genivi.am.commandinterface.CommandControl`) as RideTube does.
- `coverart` widgets: a new cover grows into place in 520 ms (`u_pop`, ease-out-back from 72 %).

Widget types, colour roles and tokens are documented in the header of `shared/hud.js`;
`shared/layouts.js` checks the layout and refuses a bad one with the reason.

To try an edited layout on the car without reinstalling:

```sh
./scripts/deploy.sh root@<car-ip-or-hostname> media.json
```

The file lands in the app's `data/layouts/` on the car, overrides the built-in layout of the same
name, and the running app reloads it by itself.

### Visibility check

Not every pixel of the cluster reaches the driver's eye: on the cluster the hood hides the top corners
(down to y 273 at the left edge and y 240 at the right, nothing at the center), BMW paints a solid black
gear box over us at x 1406-1597 y 342-419 and its seat-belt light at x 587-626 y 663-700. These numbers,
measured from car photos on Nov 5 2026, live in `shared/visible.js`; `layouts.js` logs one warning per
widget under the hood, under the box or outside the HUD window and never refuses a layout for it.

## Fonts

Barlow, pre-baked into alpha atlases by `tools/bake_fonts.py` (the car never rasterizes fonts).
The `lyric` font (Barlow Semi Condensed Medium, 15 px) carries every printable ASCII character, so
lyrics with commas, apostrophes and question marks draw; accented letters and Turkish characters are
folded to ASCII by `shared/lyrics.js`.
Re-bake after changing sizes or characters:

```sh
python3 tools/bake_fonts.py
```

## Adding another app

1. Make `apps/<id>/` with an `app.json` (id, title, version, signals, screens, settings) and a
   `main.js` that calls `mgu.run`. An app that draws through cluster-render lists the engine files in
   `"shared"` and sets `config.target` (`hud` or `panel`).
2. Build it once by hand to check it.
3. The Store picks it up from `apps/*` on its next refresh, as an app for iDrive 7 and 8 that needs a
   renderer (`mgu-repo.json`). An app for iDrive 7 only, like this one, is left out of that pattern
   (`exclude`) and gets its own entry under `components`.

## Crash safety

The kit turns an uncaught exception into an app exit, and on the car a second unexpected exit uninstalls
the app. Every timer, event and widget in the engine runs inside a guard that logs the error and carries
on.
