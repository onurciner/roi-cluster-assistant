# Roiteam Cluster Media

<img src="icon.png" width="72" align="left" alt="Roiteam Cluster Media icon">

> **Roiteam Cluster Media is built on [bimmer-lab](https://github.com/bimmer-lab/apps)'s Cluster Themes**, and
> all credit for the drawing engine, the bench, the tools and the original Media overlay goes to
> bimmer-lab, with the projects they build on listed in [NOTICE](NOTICE). This repository keeps only
> the Media overlay and replaces the theme gallery with one on/off switch.
>
> iDrive 7 only. Install **cluster-render** 0.5.1 or newer first (Store source `robertnisipeanu/idrive-apps`).

Working on it: [docs/cluster-media.md](../../docs/cluster-media.md).

Roiteam Cluster Media puts a now-playing panel in the right-hand tachometer inner area of the instrument cluster. BMW's
speed, map, gauges, telltales and bottom strip stay visible around it. Open **Roiteam Cluster Media** from the
apps menu on the centre screen and use the switch: **On** draws the overlay, **Off** returns BMW's own
cluster.

<p align="center"><img src="../../docs/images/readme-cluster-2.png" width="900" alt="Roiteam Cluster Media on the cluster: RideTube video, synced lyrics and a speed-camera warning"><br><sub>On the cluster: the RideTube video in the map window, synced lyrics in the right tachometer and the speed-camera warning. Video on the car: <a href="https://youtu.be/C1nVxWI15rc">youtu.be/C1nVxWI15rc</a>.</sub></p>

## What it shows

- **Album art.** The car's own `COVER_FILE` first (CarPlay's JPEG or Android Auto's PNG, no internet
  needed), then Deezer, iTunes and MusicBrainz / Cover Art Archive. Covers are decoded and cached on
  the car.
- **Now playing.** Title, artist, a thin progress bar and the elapsed / remaining time from the head
  unit's media state.
- **Synced lyrics.** Off by default. Turn on **Lyrics** and, while LRCLIB has synced lines for the song,
  they fill BMW's inner panel of the right tachometer, up to its red line, tinted with the softly blurred
  cover: a small cover with the artist and title on top, the line just sung, the current one (larger, on up
  to two lines) and the next two, and the progress and times at the bottom. With no synced lines, a large
  sharp cover with the title and artist under it. Needs internet; the last lyrics are cached.
- **RideTube video in the map window.** With **Centre: Video**, the video playing in RideTube shows in BMW's
  map window with rounded corners (or square: the **Video corners** switch), also while the car's menu or
  another app is open. Needs the RideTube fork [onurciner/ridetube-c](https://github.com/onurciner/ridetube-c);
  see the [main README](../../README.md#ridetube-video-in-the-cluster). The **BC button** on the indicator
  stalk hides the video (the map shows) and shows it again; held, the video fills the whole cluster, edge to edge.
- **Speed-camera warning.** A fixed camera from OpenStreetMap within 1 km ahead shows a red card at the
  bottom of the map, just above BMW's street name, with a bar that fills as the camera nears; it flashes while
  you are above the camera's limit; once past, right after it, it shows the speed you passed it at for 6 s (green or red). Needs a GPS fix and internet for fresh
  camera data; the last answer is cached.
- **Nothing else.** There is no full-screen background. BMW's own cluster is the backdrop; only the
  tachometer's inner area (and, with Centre: Video, the map window while a video plays) is covered.

## The switch

The centre-screen page has the main switch plus the Lyrics, album-art, speed-camera, Centre (Maps / Video) and Video corners switches, saved in the app's `data/settings.json`:

- **On** builds the `media` layout and draws it through cluster-render.
- **Off** releases the layout and draws nothing, so BMW's own cluster shows.

The app keeps running in the background after the page is closed, so the cluster stays as last set.
The first install starts **Off**, with BMW's own cluster. The main switch and the other switches are on the page; where the kit runs the screen (mgu-render) there is no separate Settings tab. Without the renderer, the HMI Settings button remains as the fallback.

<p align="center">
  <img src="../../docs/images/page-settings-on.png" width="49%" alt="Roiteam Cluster Media page with the main switch and media settings">
  <img src="../../docs/images/page-settings-off.png" width="49%" alt="Roiteam Cluster Media page with the main switch off">
  <br><sub>The centre-screen page: on draws the overlay, off returns BMW's own cluster.</sub>
</p>

<p align="center"><img src="../../docs/images/cluster-media-lyrics.png" width="900" alt="Roiteam Cluster Media lyrics view"><br><sub>Lyrics on: everything inside the right tachometer, over its blurred cover.</sub></p>


## Requirements

- BMW MGU head unit on **iDrive 7**.
- [cluster-render](https://github.com/robertnisipeanu/idrive-apps) **0.5.1 or newer**.
- Internet for online album art, synced lyrics and fresh speed-camera data; the car's own cover works offline.
- For the cluster video: the RideTube fork [onurciner/ridetube-c](https://github.com/onurciner/ridetube-c) (app 0.7.3+, service 0.5.14+).

## Development

The app is `apps/roiteam_cluster_media`; its one layout is
`apps/roiteam_cluster_media/hud/layouts/media.json` and its page is
`apps/roiteam_cluster_media/page.js`. The engine and widget reference are in `shared/hud.js`.

```sh
python3 kit/tools/build.py --preview-only roiteam_cluster_media
node kit/tools/test_cluster_media.js
node bench/server.js
```

See [docs/cluster-media.md](../../docs/cluster-media.md) for the repository layout, the build, the
bench and the layout format.

## Credits and licences

Cluster Themes and its Media overlay are bimmer-lab's work (MIT, Copyright (c) 2026 bimmer-lab).
Cluster renderer and its client are [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps)
(MPL-2.0 for the client); the MGU App Kit and emulator are
[cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps) (MIT).
The complete notices are in [NOTICE](NOTICE) and [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
BMW's SDK and packages containing it are never published in this repository.
