# Roiteam · Cluster Media

**Roiteam Cluster Media** turns the BMW iDrive 7 instrument cluster into a media screen while keeping BMW's own
gauges. It adds a now-playing panel with synced lyrics inside the right-hand tachometer, a speed-camera warning
above the street name, and it can play the **RideTube** video you open on the centre screen in the cluster's map
window. Everything is drawn over BMW's cluster through
[cluster-render](https://github.com/robertnisipeanu/idrive-apps); the app only reads from the car.

One switch on the centre screen turns it all on; **Off** draws nothing and BMW's original cluster comes back,
exactly as it was.

**iDrive 7 only. cluster-render 0.5.1 or newer is required.**

<p align="center"><img src="docs/images/readme-cluster-2.png" width="960" alt="Roiteam Cluster Media on the instrument cluster: RideTube video in the map window, synced lyrics in the right tachometer and a speed-camera warning"><br><sub>On the cluster: (1) the RideTube video in BMW's map window, (2) synced lyrics in the right tachometer,
(3) the speed-camera warning. A photo of the car with the lyrics panel as it is; the video frame is a placeholder,
the radar card is drawn by the app's own code, and the street name is blurred.</sub></p>

## See it on the car

[![Roiteam Cluster Media on the car (YouTube)](https://img.youtube.com/vi/C1nVxWI15rc/hqdefault.jpg)](https://youtu.be/C1nVxWI15rc)

▶ **Video:** <https://youtu.be/C1nVxWI15rc>

> **Drive with BMW's warnings first.** The overlay is for convenience only. Follow BMW's own warnings, telltales
> and service information, and use the switch to return to the original cluster whenever you want it.

## What it shows

| | Feature | What you get |
|---|---|---|
| 1 | **RideTube video in the cluster** | The video playing in [RideTube](#ridetube-video-in-the-cluster) appears in BMW's map window (1088 × 480), at its own aspect, centred, with rounded corners. It keeps playing while you use the car's menu or another app. When no video plays, BMW's map shows as usual. |
| | **BC button** | A short press of the BC button on the indicator stalk hides the video so you see the map underneath; press it again and the video is back. Hold it (0.7 s) and the video fills the whole cluster, edge to edge; hold it again to go back to the map window. |
| 2 | **Synced lyrics** | Inside the right tachometer, on a panel tinted with the cover: a small cover with artist and title on top, the line just sung, the current line (larger, up to two lines) and the next two, then progress and times. Lyrics come from [LRCLIB](https://lrclib.net). |
| | **No synced lyrics** | When a song has no synced lines, the panel shows a large cover with the title and artist under it. The cover is sharp; behind the lyrics it is softly blurred. |
| 3 | **Speed-camera warning** | A red card at the bottom of the map, just above BMW's street name, when a fixed camera from OpenStreetMap is within 1 km ahead: the limit as a road sign, the distance and a bar that fills as you near the camera. Above the limit, the card flashes. Right after the camera, it shows for 6 s the speed you passed it at: green with a tick at or under the limit, red over it. |
| | **Volume** | Turning the volume shows a small card at the top of the map for 2 s: a speaker, the level as a bar and the number (MUTE when muted). |
| | **Album art and now playing** | With lyrics off: a card with the cover, title, artist, progress and times. Covers come from the car first (CarPlay / Android Auto, no internet needed), then Deezer, iTunes and MusicBrainz / Cover Art Archive. A new cover grows into place. |

BMW's speed, map, gauges, telltales and bottom strip stay visible. There is no full-screen background.

## Use

Open **Roiteam Cluster Media** from the apps menu on the centre screen. Every switch is on that page and applies
at once; the choices are saved, so the cluster comes back the same way after the car is switched off and on.

| Switch | Default | What it does |
|---|---|---|
| **Cluster Media** (main switch) | Off | On draws the overlay; Off returns BMW's own cluster. |
| **Lyrics** | Off | Synced lyrics in the right tachometer (needs internet). |
| **Album art** | On | Covers from the car and online. |
| **Speed camera warnings** | On | The camera card above the street name; the row shows GPS, the camera list and the nearest camera. |
| **Centre: Maps / Video** | Maps | Video: the RideTube video in the map window while one plays (needs the RideTube fork, below). The row shows its state and frame rate. |
| **Video corners** | Rounded | Rounded: corners cut, the frame drawn as a texture. Square: cluster-render's own video layer, which uploads only what changed (try it if the picture stutters). |

The app keeps running in the background after the page is closed, so the cluster stays as last set.

<p align="center"><img src="docs/images/page-settings-on.png" width="900" alt="Roiteam Cluster Media centre-screen page with the main switch and the settings"><br><sub>The centre-screen page: the main switch, and the Lyrics, Album art, Speed camera warnings, Centre (Maps / Video) and Video corners switches, each with its live state.</sub></p>

## RideTube video in the cluster

[RideTube](https://github.com/JustAnotherPU/ridetube) by JustAnotherPU plays YouTube on the iDrive 7 centre screen.
Cluster Media can show that video in the instrument cluster too, but **only with the forked RideTube:
[onurciner/ridetube-c](https://github.com/onurciner/ridetube-c)**. The original RideTube writes its frames to a file
only the centre screen can read, and stops decoding when its player is not on screen. The fork changes two small
things:

- **Service 0.5.14:** the decoder also copies every frame it shows to a file other apps can read
  (`/dev/shm/mgu-video-ridetube-mirror`). The centre screen's own file is unchanged.
- **App 0.7.3:** while Cluster Media shows the video, RideTube keeps decoding when its player is not on the centre
  screen (the car's menu, another app, another RideTube page).

RideTube's own rule still applies: **by default the picture only plays while the car is parked**, on the centre
screen and in the cluster alike; the sound goes on while driving.

**Install the fork in place of the original RideTube:**

1. If the original RideTube is installed: in RideTube, **Sign out** first, then remove **RideTube** and
   **jap-ridetube-d** in the MGU Store and delete the `JustAnotherPU/ridetube` source. (The Store cannot install the
   same app ids from a second source.)
2. In the MGU Store, add the source **`onurciner/ridetube-c`** and pick **Releases** (type only `owner/repo`).
3. Install **RideTube**. Check the versions: app **0.7.3** or newer, service **jap-ridetube-d 0.5.14** or newer.
   0.5.13 means the original service is still installed, and the cluster will show no video.
4. In Cluster Media, set **Centre** to **Video**. Play a video in RideTube while parked: it appears in the cluster.

**BC button:** while Centre is set to Video, a short press of the BC button on the indicator stalk hides the video
(BMW's map shows) or shows it again. Holding it for 0.7 s fills the whole cluster with the video, edge to edge
over the gauges (a 16:9 video loses a strip at the top and bottom; the speed-camera card stays on top); holding it again puts it back in the map window. RideTube keeps decoding meanwhile, so the video comes straight back. The same
press also steps BMW's own on-board computer display, as it always does. A car whose interface catalog lacks the
button's signal builds the app without it; the button then does nothing.

## Requirements

- BMW MGU head unit on **iDrive 7**.
- [cluster-render](https://github.com/robertnisipeanu/idrive-apps) **0.5.1 or newer**, from the
  `robertnisipeanu/idrive-apps` Store source.
- [MGU Store](https://github.com/robertnisipeanu/mgu-store) to install and update the app.
- Internet (the Store's uplink) for online album art, synced lyrics and fresh speed-camera data. The car's own
  cover works offline; the last lyrics and camera list are cached.
- For the cluster video: the RideTube fork [onurciner/ridetube-c](https://github.com/onurciner/ridetube-c), above.

## Install

### From the Store

1. In the MGU Store, add the source `robertnisipeanu/idrive-apps` and install **Cluster renderer** (0.5.1 or newer).
2. Add the source **`onurciner/roi-cluster-assistant`**, following the **main** branch.
3. Install **Roiteam Cluster Media**. The head unit builds the package itself; every push to `main` is an update.
4. For the cluster video, install the RideTube fork as described [above](#ridetube-video-in-the-cluster).

### From a USB stick

Clone the Store and this repository, write both to the stick and install from the Store's **USB** page:

```sh
git clone https://github.com/robertnisipeanu/mgu-store.git
git clone https://github.com/onurciner/roi-cluster-assistant.git
node mgu-store/deploy/mgu-install.js usb-repo /media/<your-stick> /path/to/roi-cluster-assistant
```

Run it again after an update; the Store offers the app again when `version` in `app.json` goes up.

### Build a package yourself

With an `oap-sdk/` extracted from your own unit (see `docs/cluster-media.md`):

```sh
python3 kit/tools/build.py roiteam_cluster_media
```

This writes `dist/roiteam_cluster_media@<version>.tgz` (the Store's package) and `.mgu` (for the Store's deploy
tool). Give either to `usb-repo` as an input. Keep the files to yourself: they contain BMW's SDK.

## How it works

- **Drawing:** the layout `apps/roiteam_cluster_media/hud/layouts/media.json` is drawn by the engine
  (`shared/hud.js`) through cluster-render on the cluster's 1920 × 720 panel, over BMW's own cluster.
- **Lyrics panel:** a shader (`coverbg` in `shared/shaders.js`) fills BMW's inner tachometer panel up to its red
  line with the cover, sharp or softly blurred.
- **Cluster video** (`shared/video_mirror.js`): reads the newest frame from the fork's mirror file about 20 times
  a second, scales it to half size (cluster-render's upload cap is 5500 KB/s for every app together) and draws it
  in the map window: as an r8 texture through a shader that converts BT.709 to RGB and rounds the corners, or as
  a plain video layer. Without a new frame for 2.5 s, the map shows again. While Centre is set to Video it touches
  `/dev/shm/roiteam-cluster-video-want` every 2 s, which tells the fork to keep decoding.
- **Speed cameras** (`shared/cameras.js`): fixed cameras within 50 km from the OpenStreetMap Overpass API
  (mirrors tried in turn, refreshed hourly), cached in the app's data folder. The car's Node 8 lacks newer TLS
  roots, so those requests carry their own (`shared/ca_roots.js`).
- **BC button:** `de.bmw.body.Light` `IndicatorSteeringColumn`, bit 64 of `operationColumnStalks`, listen-only.

## Safety

Cluster Media draws over BMW's own instrument cluster. Its information is provided for convenience and does not
replace BMW's warnings, telltales or service information. Use **Off** whenever you need the original cluster, and
drive with your own judgement.

**Video:** never watch video while driving. RideTube shows the picture only while the car is parked unless its
"Video while driving" setting is on, which is meant only for passengers in a car coded for video in motion. Follow
the law where you drive. Use at your own risk.

The app is read-only: it sends nothing to the car. Its log lives in `/var/opt/public/oap/oap_<uid>/data/` on the
unit.

## Development

Node 18+ and Python 3 on the computer; the app runs on the unit's Node 8.

```sh
python3 kit/tools/build.py --preview-only roiteam_cluster_media   # stage without an SDK
python3 kit/tools/build.py roiteam_cluster_media                  # build a package (needs oap-sdk/)
node kit/tools/test_cluster_media.js                             # stage, start, draw the overlay
node bench/server.js                                              # cluster bench: http://localhost:8078
```

On the bench, `ROI_VIDEO_MIRROR` and `ROI_VIDEO_WANT` point the video files away from `/dev/shm`.

- Layout: `apps/roiteam_cluster_media/hud/layouts/media.json`
- Centre-screen page: `apps/roiteam_cluster_media/page.js`; app start: `apps/roiteam_cluster_media/main.js`
- Engine and widget reference: `shared/hud.js`; shaders: `shared/shaders.js`; colours: `shared/hud_themes.js`
- Full notes: [docs/cluster-media.md](docs/cluster-media.md); bench: [bench/README.md](bench/README.md)

The project is currently **0.3.22**.

## Credits and licences

Cluster Media is based on [bimmer-lab](https://github.com/bimmer-lab/apps)'s Cluster Themes (MIT): the original
Media overlay, the drawing engine, the bench and the tools are their work.

- **Cluster renderer** and its client: [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps),
  MPL-2.0 for `shared/cluster_render_client.js`.
- **MGU App Kit** and emulator: [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps),
  MIT; fonts under the Ubuntu Font Licence and SIL OFL.
- **RideTube:** [JustAnotherPU/ridetube](https://github.com/JustAnotherPU/ridetube), GPL-3.0-or-later; the cluster
  mirror lives in the fork [onurciner/ridetube-c](https://github.com/onurciner/ridetube-c), under the same licence.
  RideTube is an unofficial client, not affiliated with Google or YouTube.
- **BC button signal:** as found by [adivro-hub/Cluster-threeads](https://github.com/adivro-hub/Cluster-threeads).
- **Data:** lyrics from [LRCLIB](https://lrclib.net); speed cameras © OpenStreetMap contributors (ODbL).
- **BMW's SDK** and packages containing it are never published in this repository.

Full notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[apps/roiteam_cluster_media/NOTICE](apps/roiteam_cluster_media/NOTICE). The app manual:
[apps/roiteam_cluster_media/README.md](apps/roiteam_cluster_media/README.md).
