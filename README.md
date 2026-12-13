# Roiteam · Cluster Media

**Roiteam Cluster Media** adds a now-playing panel to the right-hand tachometer inner area of the BMW iDrive 7
instrument cluster. It is drawn over BMW's own cluster through
[cluster-render](https://github.com/robertnisipeanu/idrive-apps), and it only reads from the car.

The app has one job: the Media overlay. A switch on the centre screen turns it on; **Off** draws
nothing and BMW's original cluster comes back, exactly as it was. The same page carries the Lyrics,
album-art and speed-camera switches.

> **Separate package:** this app is `roiteam_cluster_media`, with its own data folder, logging id
> (`OAM1`) and Store component. It can be installed alongside a `roiteam_cluster` package without
> sharing its identity.

> The earlier `roiteam_cluster_themes` build is a different app id. Install `Roiteam Cluster Media`
> as a new app and remove the old package if you no longer need it; the settings are not migrated
> (the new app starts **Off**).

**iDrive 7 only. cluster-render 0.5.1 or newer is required.**

> **Drive with BMW's warnings first.** The panel is for convenience only. Follow BMW's own warnings,
> telltales and service information, and use the switch to return to the original cluster whenever
> you want it.

## What it shows

- **Album art** in the tachometer's inner area, from the car's own `COVER_FILE` first (CarPlay /
  Android Auto, no internet needed) and then from Deezer, iTunes and MusicBrainz / Cover Art Archive.
- **Now playing:** title, artist, elapsed and remaining time, and a thin progress bar.
- **Synced lyrics (optional):** turn on **Lyrics** in the switches list and, while a song has synced lines on LRCLIB, they fill the panel inside the right tachometer: the cover, blurred, glows across it around the 3, with the artist and title on top, the line just sung, the current one (larger, on up to two lines) and the next two, and the progress and times at the bottom. The rectangular card makes way while they show. Off by default; it needs internet.
- **A speed-camera warning** at the bottom of the map, just above BMW's street name, when a fixed camera is within 1 km ahead.
  Needs a GPS fix; camera data is cached.
- **Nothing else.** BMW's speed, map, gauges, telltales and bottom strip stay visible; the overlay
  covers only the media area on the right (with lyrics on, the panel inside the right tachometer).

<p align="center"><img src="docs/images/cluster-media.png" width="900" alt="Roiteam Cluster Media overlay over BMW's instrument cluster"></p>

<p align="center"><img src="docs/images/cluster-media-example.png" width="900" alt="Roiteam Cluster Media panel inside the right-hand tachometer on the car"><br><sub>On the car: the media panel sits inside the right-hand tachometer, leaving the gauges around it visible.</sub></p>

<p align="center"><img src="docs/images/cluster-media-lyrics.png" width="900" alt="Roiteam Cluster Media lyrics view with a blurred cover background"><br><sub>Lyrics on: artist, title, synced lines and progress inside the right tachometer, over its blurred cover.</sub></p>


<p align="center"><img src="docs/images/page-cluster-media.png" width="900" alt="Roiteam Cluster Media centre-screen page with the main switch and media settings"><br><sub>The centre-screen page: the main switch plus Lyrics, album art and speed-camera warnings.</sub></p>

## Use

Open **Roiteam Cluster Media** from the apps menu on the centre screen.

- **On / Off:** the switch in the middle of the page. On shows the overlay on the cluster and Off
  returns BMW's own cluster.
- The choice is saved, so the app comes back the same way after the car is switched off and on.
- The main switch and the three media switches (Lyrics, Album art, Speed camera warnings) are on the centre-screen page. Where the kit runs the screen (mgu-render), the separate Settings tab is left out; on the HMI fallback it stays reachable.

The app keeps running in the background after the page is closed, so the cluster stays as last set.

## Requirements

- BMW MGU head unit on **iDrive 7**.
- [cluster-render](https://github.com/robertnisipeanu/idrive-apps) **0.5.1 or newer**, installed
  from the `robertnisipeanu/idrive-apps` Store source. The Store cannot install it by itself.
- [MGU Store](https://github.com/robertnisipeanu/mgu-store) to install and update the app.

The app does not need the Store's own Renderer; it draws the cluster through cluster-render and
uses the head unit's normal centre-screen renderer for its page.

## Install

### From the Store

1. In the MGU Store, add the source `robertnisipeanu/idrive-apps` and install **Cluster renderer**
   (0.5.1 or newer).
2. Add the source `onurciner/roi-cluster`, following the **main** branch.
3. Install **Roiteam Cluster Media**. The head unit builds the package itself.

The app repository is [github.com/onurciner/roi-cluster](https://github.com/onurciner/roi-cluster).

### From a USB stick

Clone the Store and this repository, then write both to the stick and install from the Store's
**USB** page:

```sh
git clone https://github.com/robertnisipeanu/mgu-store.git
git clone https://github.com/onurciner/roi-cluster.git
node mgu-store/deploy/mgu-install.js usb-repo /media/<your-stick> /path/to/roi-cluster
```

Run the command again after an update; the Store offers the app again when its `version` in
`app.json` goes up.

### Build a package yourself

With an `oap-sdk/` extracted from your own unit (see `docs/cluster-media.md`), run:

```sh
python3 kit/tools/build.py roiteam_cluster_media
```

This writes two packages in `dist/`:

- `roiteam_cluster_media@<version>.tgz` — the Store's npm-format app package
- `roiteam_cluster_media@<version>.mgu` — the app bundle for the Store's deploy tool

Give the `.tgz` (or `.mgu`) to `usb-repo` as an input; do not copy it to the stick separately:

```sh
node mgu-store/deploy/mgu-install.js usb-repo /media/<your-stick> dist/roiteam_cluster_media@<version>.tgz
```

Then plug the stick in and install it from the Store's **USB** page. Keep the files to yourself:
they contain BMW's SDK.

## Safety

Cluster Media draws over BMW's own instrument cluster. The information is provided for convenience
and is not a replacement for BMW's warnings, telltales or service information. Use **Off** whenever
you need the original cluster, and drive with your own judgement. Use at your own risk.

The app is read-only: it does not send anything to the car. Its log and diagnostic file live in
`/var/opt/public/oap/oap_<uid>/data/` on the unit.

## Development

The repository contains the cluster engine, the one layout and the font tooling. Node 18+ and
Python 3 are needed on the computer; the app itself runs on the unit's Node 8.

```sh
python3 kit/tools/build.py --preview-only roiteam_cluster_media   # stage without an SDK
python3 kit/tools/build.py roiteam_cluster_media                  # build a package (needs oap-sdk/)
node kit/tools/emu.js roiteam_cluster_media                       # live emulator: http://localhost:8077
node kit/tools/test_cluster_media.js                             # stage, start, draw the Media overlay
node bench/server.js                                              # cluster bench: http://localhost:8078
```

- The layout: `apps/roiteam_cluster_media/hud/layouts/media.json`
- Colours: `shared/hud_themes.js`
- Centre-screen page: `apps/roiteam_cluster_media/page.js`
- Engine: `shared/hud.js` (the widget reference is at the top of the file)
- Full development notes: [docs/cluster-media.md](docs/cluster-media.md)
- Bench and signal controls: [bench/README.md](bench/README.md)

The project is currently **0.3.10**.

## Credits and licences

Cluster Media is based on [bimmer-lab](https://github.com/bimmer-lab/apps)'s Cluster Themes
(0.19.0, MIT). The Media overlay, the drawing engine, the bench and the tools are their work; this
repository keeps that credit and adds the switch-first interface, the single-theme build, the
install fix and the renderer/preview fixes. The complete app manual is in
[apps/roiteam_cluster_media/README.md](apps/roiteam_cluster_media/README.md).

- **Cluster renderer** and its client: [robertnisipeanu/idrive-apps](https://github.com/robertnisipeanu/idrive-apps),
  MPL-2.0 for `shared/cluster_render_client.js`.
- **MGU App Kit** and emulator: [cauliflowermossgrape/idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps),
  MIT; fonts under the Ubuntu Font Licence and SIL OFL; the emulator's draw engine is GPL-3.0-or-later.
- **Cluster Themes app:** bimmer-lab, MIT, Copyright (c) 2026 bimmer-lab.
- **BMW's SDK** and packages containing it are never published in this repository.

The full notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[apps/roiteam_cluster_media/NOTICE](apps/roiteam_cluster_media/NOTICE).
