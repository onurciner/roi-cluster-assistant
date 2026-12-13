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
const MAX_SIDE = 2048;

class VideoMirror {
    constructor(opts) {
        this.log = opts.log || { info: function () {}, warn: function () {} };
        this.path = opts.path || PATH;
        this.wantPath = opts.wantPath || WANT_PATH;
        this.wantAt = 0;                 // Date.now() of the last touch of wantPath, 0 while it is not ours
        this.want = opts.want || function () { return false; };
        this.app = (opts.app || 'roiteam_cluster_media') + '_video';
        this.socketPath = opts.socketPath;
        this.client = null;
        this.ref = 0;                    // the video layer, 0 while none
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

    /** For the settings page: state (off, waiting, playing), the frame size and the frames sent a second. */
    info() {
        return { state: this.state, w: this.geo ? this.geo.sw : 0, h: this.geo ? this.geo.sh : 0, fps: this.fps, problem: this.problem };
    }

    _warn(msg) {
        if (msg === this.problem) return;
        this.problem = msg;
        this.log.warn('video mirror: ' + msg);
    }

    _off() {
        this._hide();
        this._unwant();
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
            if (ref === this.ref && (state === 'error' || state === 'stalled')) this._warn('layer ' + state + (reason ? ': ' + reason : ''));
        });
        c.on('refused', (op, ref, reason) => { if (ref === this.ref) this._warn(op + ' refused: ' + reason); });
        c.connect();
        this.client = c;
        return c;
    }

    _hide() {
        if (this.ref && this.client) this.client.drop(this.ref);
        if (this.ref) this.log.info('video mirror: hidden, the map shows');
        this.ref = 0;
        this.geo = null;
    }

    _tick() {
        if (!this.want()) { if (this.state !== 'off') this._off(); return; }
        if (this.state === 'off') this.state = 'waiting';
        const now = Date.now();
        if (now - this.wantAt >= WANT_MS) this._touchWant(now);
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

    /** Fit w x h into the map window at its own aspect; the frame at 1/SCALE, width a multiple of 4, height even. */
    _geometry(sw, sh) {
        const k = Math.min(WIN.w / sw, WIN.h / sh);
        const vw = Math.max(16, Math.floor(sw * k / SCALE / 4) * 4), vh = Math.max(16, Math.floor(sh * k / SCALE / 2) * 2);
        const lw = vw * SCALE, lh = vh * SCALE;
        return { sw: sw, sh: sh, vw: vw, vh: vh, w: lw, h: lh, x: WIN.x + Math.round((WIN.w - lw) / 2), y: WIN.y + Math.round((WIN.h - lh) / 2) };
    }

    _show(sw, sh) {
        const c = this._client();
        if (!this.geo || this.geo.sw !== sw || this.geo.sh !== sh) {
            this._hide();
            const g = this._geometry(sw, sh);
            this.geo = g;
            this.ref = c.video({ target: 'panel', klass: 'content', z: -100, x: g.x, y: g.y, w: g.w, h: g.h, vw: g.vw, vh: g.vh, fps: FPS });
            this.atlas = Buffer.alloc(g.vw * g.vh * 3 / 2);
            this.maps = this._maps(g);
            this.problem = '';
            this.log.info('video mirror: ' + sw + 'x' + sh + ' shown at ' + g.w + 'x' + g.h + ' (' + g.x + ',' + g.y + '), frames ' + g.vw + 'x' + g.vh);
        }
        this._pack();
        if (c.frame(this.ref, this.atlas)) {
            this.state = 'playing';
            this.sent++;
            this.fpsN++;
            const now = Date.now();
            if (now - this.fpsAt >= 2000) { this.fps = Math.round(this.fpsN * 1000 / Math.max(1, now - this.fpsAt)); this.fpsAt = now; this.fpsN = 0; }
        }
    }

    _maps(g) {
        const col = (n, from) => { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = Math.min(from - 1, Math.floor((i + 0.5) * from / n)); return a; };
        return { yx: col(g.vw, g.sw), yy: col(g.vh, g.sh), cx: col(g.vw / 2, g.sw / 2), cy: col(g.vh / 2, g.sh / 2) };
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

module.exports = { VideoMirror, PATH, WANT_PATH, WIN, STALE_MS };
