'use strict';
/**
 * video_mirror.js - the video playing in RideTube, shown in the instrument cluster's map window.
 *
 * RideTube's video decoder (ytdec, the onurciner/ridetube-c fork, service 0.5.14+) copies every frame it shows on the
 * centre screen to /dev/shm/mgu-video-ridetube-mirror: mgu-render's MGVF format (a 64-byte header, then `nslot` I420
 * frames), readable by other apps. While the "centerVideo" setting is on, this reads the newest frame about 20 times a
 * second and sends it to cluster-render as a video layer over BMW's map window (1088x480 at 416,120 of the panel),
 * the picture at its own aspect, centred. When no new frame has come for STALE_MS (RideTube closed, paused, the video
 * ended, or RideTube stopped the picture while driving), the layer goes and BMW's map shows again.
 *
 * While wanted, it also touches WANT_PATH every WANT_MS: RideTube (the fork, app 0.7.3+) then keeps decoding while its
 * player is not on the centre screen (the car's menu, another app), so the cluster's picture goes on; RideTube's own
 * while-driving rule still stops it. The file goes when the setting is off.
 *
 * Frames go at half size (SCALE) and the cluster scales them up: cluster-render's upload cap is 5500 KB/s for every
 * client together, and a whole 1088x480 frame is 783 KB.
 *
 * A long press on BC (toggleBig) shows the picture over the whole cluster (WIN_BIG, filled edge to edge: a 16:9 video
 * loses its top and bottom; frames at 1/SCALE_BIG so the upload stays about the same) in class "overlay", above the media widgets and BMW's gauges and under
 * the speed-camera card; held again, back to the map window.
 *
 * Rounded corners (RADIUS): cluster-render's video layers are plain rectangles, so the frame goes as an r8 asset (the
 * same 4:2:0 atlas, one byte a pixel) drawn by an effect layer (YUV_FS): BT.709 limited range to RGB, the corners cut
 * with an antialiased rounded rect, BMW's map showing there. Should the service refuse that pair or put it in error,
 * this falls back to a plain video layer (square corners) for as long as the app runs.
 *
 *   const vm = new VideoMirror({ log, socketPath, app: ctx.spec.id, want: () => ... });
 *   vm.start(); vm.check(); vm.info(); vm.stop();
 *
 * Node 8: no ?., ??, object spread or optional catch binding; no mmap, so the file is read with pread.
 */
const fs = require('fs');
const { ClusterRender } = require('./cluster_render_client');

const PATH = '/dev/shm/mgu-video-ridetube-mirror';
const WANT_PATH = '/dev/shm/roiteam-cluster-video-want';
const WANT_MS = 2000;
const MAGIC = 0x4656474d;               // "MGVF"
const HEAD = 64;                        // magic, version, w, h, seq, slot, nslot, matrix, full, pad[7] (u32 each)
const POLL_MS = 50;
const STALE_MS = 2500;
const SCALE = 2;                        // frames go at 1/SCALE of the shown size
const FPS = 20;
const WIN = { x: 416, y: 120, w: 1088, h: 480 };   // BMW's map window on the 1920x720 panel (waze.js)
// The big picture (a long press on BC): the whole 1920x720 panel, over the gauges, filled (the video's top and bottom,
// or sides, cut off); frames at 1/SCALE_BIG so the upload stays about the size of the map window's (548x204 frames)
const WIN_BIG = { x: 0, y: 0, w: 1920, h: 720 };
// BMW's drive mode and gear letter in the bottom strip (COMFORT, P): a layer whose RECTANGLE covers them makes BMW
// paint a solid black box at x 1406..1597, y 342..419; see-through pixels there are not enough (vucko-adv/apps Zeiger
// 0.29 -> 0.39, tried on a G20: "a layer counts by its rectangle, not its pixels"; Zeiger keeps x 1380..1460 from y 660
// clear, adivro-hub/Cluster-threeads x 1190..1450). So the big picture is three layers round GEAR, one asset between
// them (PIECES); the square fallback, a plain video layer, stops above the strip (WIN_BIG_SQUARE).
const GEAR = [1190, 660, 270, 60];
const PIECES = [
    [0, 0, 1920, GEAR[1]],
    [0, GEAR[1], GEAR[0], 720 - GEAR[1]],
    [GEAR[0] + GEAR[2], GEAR[1], 1920 - GEAR[0] - GEAR[2], 720 - GEAR[1]],
];
const WIN_BIG_SQUARE = { x: 0, y: 0, w: 1920, h: 656 };
const SCALE_BIG = 3.5;
const MAX_SIDE = 2048;
const RADIUS = 16;                      // px on the panel

// The atlas (r8, vw x vh*1.5: Y on top, then U and V side by side in vh/2 rows) to RGB, BT.709 limited range (ytdec's
// MGVF header: matrix 1, full 0), with rounded corners. v_uv (0,0) is the layer's top left, as the atlas's first row.
// A layer may be one piece of the picture (u_piece: x, y, w, h in the picture's px of u_size); the pieces of one
// picture share its asset and its rounded corners.
const YUV_FS = `precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_yuv;
uniform vec2 u_size;
uniform float u_radius;
uniform vec4 u_piece;
void main() {
    vec2 p = u_piece.xy + v_uv * u_piece.zw;
    vec2 f = clamp(p / u_size, 0.0, 1.0);
    float y = texture2D(u_yuv, vec2(f.x, f.y / 1.5)).r;
    float cy = (1.0 + f.y * 0.5) / 1.5;
    float u = texture2D(u_yuv, vec2(f.x * 0.5, cy)).r - 0.5;
    float v = texture2D(u_yuv, vec2(0.5 + f.x * 0.5, cy)).r - 0.5;
    float l = (y - 0.0627451) * 1.1643836;
    vec3 rgb = clamp(vec3(l + 1.7927411 * v, l - 0.2132486 * u - 0.5329093 * v, l + 2.1124018 * u), 0.0, 1.0);
    vec2 hs = u_size * 0.5;
    vec2 q = abs(p - hs) - (hs - vec2(u_radius));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_radius;
    gl_FragColor = vec4(rgb, clamp(0.5 - d, 0.0, 1.0));
}
`;

class VideoMirror {
    constructor(opts) {
        this.log = opts.log || { info: function () {}, warn: function () {} };
        // ROI_VIDEO_MIRROR / ROI_VIDEO_WANT: other paths for the bench on a PC (no /dev/shm there)
        this.path = opts.path || process.env.ROI_VIDEO_MIRROR || PATH;
        this.wantPath = opts.wantPath || process.env.ROI_VIDEO_WANT || WANT_PATH;
        this.wantAt = 0;                 // Date.now() of the last touch of wantPath, 0 while it is not ours
        this.want = opts.want || function () { return false; };
        this.app = (opts.app || 'roiteam_cluster_media') + '_video';
        this.socketPath = opts.socketPath;
        this.client = null;
        this.ref = 0;                    // the layer (an effect, or a video in the fallback), 0 while none
        this.refs = [];                  // every layer of the picture: the big one is three effects round BMW's gear
        this.tex = 0;                    // the effect's r8 asset, 0 while none
        this.rounded = opts.rounded !== false;   // false after the service refused the rounded pair
        this.userHidden = false;         // the BC button hid the video (map shows) until pressed again
        this.big = false;                // a long press on BC: the video fills the whole cluster until held again
        this.geo = null;                 // { sw, sh, vw, vh, x, y, w, h } of the layer
        this.head = Buffer.alloc(HEAD);
        this.src = null;                 // one I420 frame as read
        this.atlas = null;               // one 4:2:0 atlas as sent
        this.maps = null;                // nearest-neighbour index tables for the current geometry
        this.lastSeq = null;             // seq when last looked (null: not looked since the mirror was wanted)
        this.changedAt = 0;              // Date.now() of the last new frame
        this.state = 'off';              // off | waiting | playing
        this.sent = 0;
        this.fpsAt = 0; this.fpsN = 0; this.fps = 0;
        this.timer = null;
        this.problem = '';
    }

    start() {
        if (this.timer) return;
        this.timer = setInterval(() => {
            try { this._tick(); } catch (e) { this._warn('tick: ' + e.message); }
        }, POLL_MS);
        if (this.timer.unref) this.timer.unref();
    }

    stop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this._hide();
        this._unwant();
        if (this.client) this.client.close();
        this.client = null;
    }

    /** A setting changed: off at once when no longer wanted (the next tick would do it too). */
    check() { if (!this.want()) this._off(); }

    /** The "videoRounded" setting: rounded corners (r8 asset + effect) or square (a plain video layer); from the next frame. */
    setRounded(on) {
        on = on !== false;
        if (on === this.rounded) return;
        this.rounded = on;
        this.log.info('video mirror: ' + (on ? 'rounded corners (asset + effect)' : 'square corners (video layer)'));
        this._hide();
    }

    /** The BC button: hide the video (BMW's map shows) or show it again. RideTube keeps decoding meanwhile. */
    toggleHidden() {
        this.userHidden = !this.userHidden;
        this.log.info('video mirror: BC button, video ' + (this.userHidden ? 'hidden, the map shows' : 'shown again'));
        if (this.userHidden) this._hide();
    }

    /**
     * A long press on BC: the video fills the whole cluster (over the gauges, under the speed-camera card), or goes
     * back to the map window. Shows a hidden video too. From the next frame.
     */
    toggleBig() {
        this.big = !this.big;
        this.userHidden = false;
        this.log.info('video mirror: BC held, video ' + (this.big ? 'over the whole cluster' : 'back in the map window'));
        this._hide();
    }

    /** For the settings page: state (off, waiting, playing, hidden), the frame size and the frames sent a second. */
    info() {
        return { state: this.state, big: this.big, w: this.geo ? this.geo.sw : 0, h: this.geo ? this.geo.sh : 0, fps: this.fps, problem: this.problem };
    }

    _warn(msg) {
        if (msg === this.problem) return;
        this.problem = msg;
        this.log.warn('video mirror: ' + msg);
    }

    _off() {
        this._hide();
        this._unwant();
        this.userHidden = false;
        this.big = false;
        this.lastSeq = null;
        this.state = 'off';
    }

    /** Tell RideTube the cluster shows its video: the want file's mtime now (made 0644 when missing). */
    _touchWant(now) {
        try {
            const t = now / 1000;
            try { fs.utimesSync(this.wantPath, t, t); } catch (e) {
                if (e.code !== 'ENOENT') throw e;
                fs.writeFileSync(this.wantPath, 'roiteam_cluster_media centerVideo\n', { mode: 0o644 });
            }
            this.wantAt = now;
        } catch (e) { this._warn('want file: ' + e.message); this.wantAt = now; }
    }

    _unwant() {
        if (!this.wantAt) return;
        this.wantAt = 0;
        try { fs.unlinkSync(this.wantPath); } catch (e) { /* gone already */ }
    }

    _client() {
        if (this.client) return this.client;
        const c = new ClusterRender(this.app, this.socketPath);
        c.on('layer', (ref, state, reason) => {
            if (this.refs.indexOf(ref) < 0 || (state !== 'error' && state !== 'stalled')) return;
            if (state === 'error' && this.tex) return this._fallback('layer error' + (reason ? ': ' + reason : ''));
            this._warn('layer ' + state + (reason ? ': ' + reason : ''));
        });
        c.on('refused', (op, ref, reason) => {
            if (this.refs.indexOf(ref) < 0 && !(ref === this.tex && this.tex)) return;
            if (this.tex) return this._fallback(op + ' refused: ' + reason);
            this._warn(op + ' refused: ' + reason);
        });
        c.connect();
        this.client = c;
        return c;
    }

    _hide() {
        if (this.client) this.refs.forEach((ref) => this.client.drop(ref));
        if (this.tex && this.client) this.client.drop(this.tex);   // after its layer: an asset a layer samples is kept
        if (this.ref) this.log.info('video mirror: hidden, the map shows');
        this.ref = 0;
        this.refs = [];
        this.tex = 0;
        this.geo = null;
    }

    /** The rounded pair refused or in error: a plain video layer from the next frame on. */
    _fallback(why) {
        if (!this.rounded) return;
        this.rounded = false;
        this.log.warn('video mirror: rounded corners unavailable (' + why + '), square video layer instead');
        this._hide();
    }

    _tick() {
        if (!this.want()) { if (this.state !== 'off') this._off(); return; }
        if (this.state === 'off') this.state = 'waiting';
        const now = Date.now();
        if (now - this.wantAt >= WANT_MS) this._touchWant(now);
        if (this.userHidden) { if (this.ref) this._hide(); this.state = 'hidden'; return; }
        let fd;
        try { fd = fs.openSync(this.path, 'r'); } catch (e) {
            // no mirror: RideTube (the fork) never played a video since the unit started
            if (this.ref) this._hide();
            this.state = 'waiting';
            this.lastSeq = null;
            return;
        }
        try { this._read(fd, now); } finally { fs.closeSync(fd); }
    }

    _read(fd, now) {
        if (fs.readSync(fd, this.head, 0, HEAD, 0) !== HEAD || this.head.readUInt32LE(0) !== MAGIC) return this._stale(now);
        const w = this.head.readUInt32LE(8), h = this.head.readUInt32LE(12);
        const seq = this.head.readUInt32LE(16), slot = this.head.readUInt32LE(20), nslot = this.head.readUInt32LE(24);
        if (w < 16 || h < 16 || w > MAX_SIDE || h > MAX_SIDE || w % 2 || h % 2 || nslot < 1 || nslot > 4 || slot >= nslot) return this._stale(now);
        if (this.lastSeq === null) {
            // first look: whatever is there is an old frame until seq moves
            this.lastSeq = seq;
            return this._stale(now);
        }
        if (seq === this.lastSeq) return this._stale(now);
        this.lastSeq = seq;
        this.changedAt = now;
        const size = w * h * 3 / 2;
        if (!this.src || this.src.length !== size) this.src = Buffer.alloc(size);
        if (fs.readSync(fd, this.src, 0, size, HEAD + slot * size) !== size) return;
        // the writer fills the slot after the newest one: two more frames while we read and ours may be half new
        const after = fs.readSync(fd, this.head, 0, 24, 0) === 24 ? this.head.readUInt32LE(16) : seq;
        if (nslot > 1 && ((after - seq) >>> 0) >= nslot - 1) return;
        this._show(w, h);
    }

    _stale(now) {
        if (this.ref && now - this.changedAt > STALE_MS) this._hide();
        if (!this.ref) this.state = 'waiting';
    }

    /**
     * The map window: w x h fitted at its own aspect, centred. Big: the whole panel filled, the source cropped to the
     * panel's aspect (crop: cx, cy, cw, ch in source pixels, even). The frame at 1/SCALE (SCALE_BIG), width a multiple
     * of 4, height even.
     */
    _geometry(sw, sh) {
        if (this.big) {
            const win = this.rounded ? WIN_BIG : WIN_BIG_SQUARE, ta = win.w / win.h;
            let cw = sw, ch = sh;
            if (sw / sh < ta) ch = Math.min(sh, Math.round(sw / ta / 2) * 2); else cw = Math.min(sw, Math.round(sh * ta / 2) * 2);
            const crop = { cx: Math.floor((sw - cw) / 4) * 2, cy: Math.floor((sh - ch) / 4) * 2, cw: cw, ch: ch };
            const vw = Math.max(16, Math.floor(win.w / SCALE_BIG / 4) * 4), vh = Math.max(16, Math.floor(win.h / SCALE_BIG / 2) * 2);
            return { sw: sw, sh: sh, vw: vw, vh: vh, w: win.w, h: win.h, x: win.x, y: win.y, big: true, crop: crop };
        }
        const k = Math.min(WIN.w / sw, WIN.h / sh);
        const vw = Math.max(16, Math.floor(sw * k / SCALE / 4) * 4), vh = Math.max(16, Math.floor(sh * k / SCALE / 2) * 2);
        const lw = vw * SCALE, lh = vh * SCALE;
        return { sw: sw, sh: sh, vw: vw, vh: vh, w: lw, h: lh, big: false, crop: { cx: 0, cy: 0, cw: sw, ch: sh },
            x: WIN.x + Math.round((WIN.w - lw) / 2), y: WIN.y + Math.round((WIN.h - lh) / 2) };
    }

    _show(sw, sh) {
        const c = this._client();
        if (!this.geo || this.geo.sw !== sw || this.geo.sh !== sh || this.geo.big !== this.big) {
            this._hide();
            const g = this._geometry(sw, sh);
            this.geo = g;
            // the map window: under the overlay's widgets; big: over them and the gauges (class overlay), still under
            // the speed-camera card (class alert)
            const place = { target: 'panel', klass: g.big ? 'overlay' : 'content', z: g.big ? 0 : -100, x: g.x, y: g.y, w: g.w, h: g.h };
            if (this.rounded) {
                this.tex = c.asset({ target: 'panel', format: 'r8', w: g.vw, h: g.vh * 3 / 2, sampling: 'bilinear' });
                // the map window: one layer; big: three round BMW's mode and gear zone, its rectangle uncovered
                const pieces = g.big ? PIECES.map((q) => [q[0] - g.x, q[1] - g.y, q[2], q[3]]) : [[0, 0, g.w, g.h]];
                this.refs = pieces.map((q) => {
                    const ref = c.effect(Object.assign({ fs: YUV_FS }, place, { x: g.x + q[0], y: g.y + q[1], w: q[2], h: q[3] }));
                    c.bind(ref, 'u_yuv', this.tex);
                    c.uniform(ref, 'u_size', [g.w, g.h]);
                    c.uniform(ref, 'u_radius', [RADIUS]);
                    c.uniform(ref, 'u_piece', q);
                    return ref;
                });
                this.ref = this.refs[0];
            } else {
                this.ref = c.video(Object.assign({ vw: g.vw, vh: g.vh, fps: FPS }, place));
                this.refs = [this.ref];
            }
            this.atlas = Buffer.alloc(g.vw * g.vh * 3 / 2);
            this.maps = this._maps(g);
            this.problem = '';
            this.log.info('video mirror: ' + sw + 'x' + sh + ' shown at ' + g.w + 'x' + g.h + ' (' + g.x + ',' + g.y + '), frames ' + g.vw + 'x' + g.vh);
        }
        this._pack();
        if (this.tex ? c.pixels(this.tex, null, this.atlas) !== false : c.frame(this.ref, this.atlas)) {
            this.state = 'playing';
            this.sent++;
            this.fpsN++;
            const now = Date.now();
            if (now - this.fpsAt >= 2000) { this.fps = Math.round(this.fpsN * 1000 / Math.max(1, now - this.fpsAt)); this.fpsAt = now; this.fpsN = 0; }
        }
    }

    _maps(g) {
        const col = (n, from) => { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = Math.min(from - 1, Math.floor((i + 0.5) * from / n)); return a; };
        const c = g.crop, off = (a, d) => { for (let i = 0; i < a.length; i++) a[i] += d; return a; };
        return { yx: off(col(g.vw, c.cw), c.cx), yy: off(col(g.vh, c.ch), c.cy),
            cx: off(col(g.vw / 2, c.cw / 2), c.cx / 2), cy: off(col(g.vh / 2, c.ch / 2), c.cy / 2) };
    }

    /**
     * I420 (Y w x h, U w/2 x h/2, V w/2 x h/2) to cluster-render's atlas at vw x vh (Y vw x vh, then U and V side by
     * side, vw/2 each, in vh/2 rows), nearest neighbour.
     */
    _pack() {
        const g = this.geo, m = this.maps, s = this.src, d = this.atlas;
        const sw = g.sw, sh = g.sh, vw = g.vw, vh = g.vh, cw = vw / 2, ch = vh / 2, scw = sw / 2;
        let o = 0;
        for (let r = 0; r < vh; r++) {
            const row = m.yy[r] * sw;
            for (let i = 0; i < vw; i++) d[o++] = s[row + m.yx[i]];
        }
        const u0 = sw * sh, v0 = u0 + scw * (sh / 2);
        for (let r = 0; r < ch; r++) {
            const ur = u0 + m.cy[r] * scw, vr = v0 + m.cy[r] * scw;
            for (let i = 0; i < cw; i++) d[o + i] = s[ur + m.cx[i]];
            for (let i = 0; i < cw; i++) d[o + cw + i] = s[vr + m.cx[i]];
            o += vw;
        }
    }
}

module.exports = { VideoMirror, PATH, WANT_PATH, WIN, WIN_BIG, STALE_MS, YUV_FS, RADIUS };
