'use strict';
/**
 * page.js - Cluster Media's centre-screen page: the main switch and the media settings.
 *
 * On draws the Media overlay inside the right-hand tachometer's inner area. Off draws nothing,
 * so BMW's own cluster shows. The switch writes the "hudLayout" setting (true / false, see shared/hud.js
 * _chosenName); the engine listens and rebuilds at once. The right-hand panel carries the album-art
 * and speed-camera switches, and a line about what the engine is doing.
 *
 * Drawn on the kit's canvas screen (kit/runtime/display.js). Plain Node 8, like the rest of the app.
 */
const G = require('./kit/gauges');
const themes = require('./kit/themes');

const W = 1600;
const A = G.withAlpha;

// Cool near-black with the media theme's BMW blue.
const C = {
    bg: '#05070b', glow: '#0b1a2e', cardTop: '#0d1725', cardBottom: '#060a10',
    text: '#f3f7ff', dim: '#8a9bb2', label: '#6c83a1', line: '#ffffff12',
    accent: '#4b9bff', accentHi: '#a8d4ff', accentDeep: '#1e5ea8', on: '#5fd6a0', warn: '#e0a340',
    off: '#2a3544', knob: '#ffffff',
};

// the kit's own chrome (header, bar, sheets) in the page's blue-black
Object.assign(themes.THEMES.m_tricolour, {
    bg: C.bg, text: C.text, dim: C.dim, tab: C.text, panelTop: C.cardTop, panelBottom: C.cardBottom,
    panelEdge: '#1a2a40', track: '#111a27', tick: '#566a83', accent: C.accent, accent2: C.accentHi,
    sel: C.accent, selText: '#ffffff', glow: '#4b9bff30', ok: C.accent, marker: C.accentHi,
});

class Page {
    constructor(ctx, hud, cfg) {
        this.ctx = ctx;
        this.hud = hud;
        this.cfg = cfg || {};
        this.loop = null;
    }

    start() {
        this.loop = this.ctx.loop('MAIN', 10, () => this.render());
        this.ctx.settings.onChange(() => this.kick());
        this.ctx.onLayout(() => this.kick());
        this.hud.onStatus(() => this.kick());
        this.render();
    }
    kick() { if (this.loop && this.loop.kick) this.loop.kick(); }

    /* ---------- state ---------- */
    isOn() { return this.hud.setting('hudLayout') === true; }
    get(key) { return this.ctx.settings.get(key) === true; }
    set(key, value) { this.ctx.settings.set(key, value); this.kick(); }
    toggle() { this.set('hudLayout', !this.isOn()); }
    toggleSetting(key) { this.set(key, !this.get(key)); }
    statusLine() {
        if (!this.isOn()) return { text: "BMW's own instrument cluster", color: C.dim };
        if (this.hud.problem) return { text: 'Problem: ' + this.hud.problem, color: C.warn };
        const last = this.hud.lastStatus || '';
        if (/not installed|not running|no answer|unusable|failed|off:/i.test(last)) return { text: last, color: C.warn };
        if (this.hud.activeName === 'media') return { text: 'On the instrument cluster', color: C.on };
        return { text: 'Turning on...', color: C.accentHi };
    }

    /* ---------- drawing ---------- */
    render() {
        const cv = this.ctx.canvas(W, 520);
        const bottom = G.pageBottom(cv);
        cv.clear(C.bg);
        cv.gradientRect(0, 0, W, bottom, [[0, C.glow], [0.45, '#070c13'], [1, C.bg]]);
        cv.gradientRect(0, 50, 560, bottom - 50, [[0, A(C.accent, 0.06)], [1, '#00000000']]);
        cv.fillRect(0, 49, W, 1, A(C.accent, 0.18));
        const on = this.isOn();
        G.frame(cv, this.theme(), [], -1, [
            { text: on ? 'CLUSTER MEDIA ON' : 'CLUSTER MEDIA OFF', color: on ? C.on : C.dim },
        ]);
        this.mainCard(cv, bottom, on);
        return this.ctx.ui.image('MAIN_GFX', cv);
    }
    theme() { return this.ctx.theme(); }

    mainCard(cv, bottom, on) {
        const x = 72, y = 70, w = W - 144, h = bottom - y - 20;
        cv.card(x, y, w, h, 26, [[0, C.cardTop], [1, C.cardBottom]]);
        cv.strokeRoundRect(x, y, w, h, 26, 1, A(C.accent, 0.16));
        cv.fillRect(x + 28, y, w - 56, 2, A(C.accent, on ? 0.55 : 0.25));

        const lx = x + 48, lw = 620;
        cv.text('INSTRUMENT CLUSTER', lx, y + 54, 14, C.label, { font: 'bold', spacing: 2.6, literal: true });
        cv.text('Cluster Media', lx, y + 112, 50, C.text, { font: 'bold', literal: true });
        cv.fillRect(lx, y + 132, 78, 2, on ? C.accent : A(C.accent, 0.45));
        cv.text('Album art, synced lyrics, speed-camera alerts', lx, y + 172, 20, C.dim, { literal: true });
        cv.text('and RideTube video on the cluster.', lx, y + 200, 20, C.dim, { literal: true });

        this.switchCard(cv, lx, y + 232, lw, on);
        const st = this.statusLine();
        const line = fit(cv, st.text, 15, lw, 'label');
        cv.circle(lx + 5, y + h - 30, 4, st.color);
        cv.text(line, lx + 18, y + h - 25, 15, st.color, { font: 'label', literal: true });

        this.settingsPanel(cv, x + 748, y + 54, w - 748 - 48, bottom - y - 100);
    }

    switchCard(cv, x, y, w, on) {
        const h = 92;
        cv.card(x, y, w, h, 18, on
            ? [[0, A(C.accent, 0.18)], [1, A(C.accent, 0.03)]]
            : [[0, '#ffffff08'], [1, '#ffffff02']]);
        cv.strokeRoundRect(x, y, w, h, 18, 1, on ? A(C.accentHi, 0.55) : A(C.accent, 0.14));
        cv.text('Cluster Media', x + 24, y + 38, 22, C.text, { font: 'bold', literal: true });
        cv.text(on ? 'On the cluster now' : "Off · BMW's own cluster", x + 24, y + 65, 16, on ? C.on : C.dim, { literal: true });
        this.switch(cv, x + w - 24 - 116, y + 16, 116, 60, on);
        cv.target(x, y, w, h, () => this.toggle(), 'clusterMedia', 18);
    }

    switch(cv, x, y, w, h, on) {
        cv.roundRect(x, y, w, h, h / 2, on ? C.accentDeep : C.off);
        if (on) cv.roundRect(x + 3, y + 3, w - 6, h - 6, (h - 6) / 2, A(C.accentHi, 0.18));
        cv.strokeRoundRect(x, y, w, h, h / 2, 1, on ? A(C.accentHi, 0.8) : '#ffffff1c');
        const kx = on ? x + w - h / 2 : x + h / 2;
        if (on) cv.circle(kx, y + h / 2, h / 2 + 6, A(C.accent, 0.22));
        cv.circle(kx, y + h / 2, h / 2 - 6, C.knob);
        cv.text(on ? 'ON' : 'OFF', on ? x + 24 : x + w - 24, y + h / 2 + 5, 15,
            on ? '#ffffff' : C.dim, { align: on ? 'left' : 'right', font: 'bold', literal: true });
    }

    /** The right-hand panel: the media switches from Settings, applied at once. */
    settingsPanel(cv, x, y, w, h) {
        label(cv, x, y - 12, 'SETTINGS');
        const gap = 8;
        const rows = [
            ['lyrics', 'Lyrics', this.get('lyrics') ? 'Synced lyrics · blurred cover' : 'Off · cover, title and artist'],
            ['coverArt', 'Album art', this.get('coverArt') ? 'Covers shown · car cover first' : 'Covers hidden'],
            ['speedCameras', 'Speed camera warnings', this.get('speedCameras') ? this.radarLine() : { text: 'Off · no camera alerts' }],
            ['centerVideo', this.get('centerVideo') ? 'Centre: Video' : 'Centre: Maps', this.get('centerVideo') ? this.videoLine() : { text: "Maps · BMW's map, as always" }],
            ['videoRounded', 'Video corners', this.get('videoRounded') ? 'Rounded · drawn as a texture' : "Square · the cluster's video layer"],
        ];
        const rh = Math.min(88, Math.floor((h - 10 - gap * (rows.length - 1)) / rows.length));
        rows.forEach((r, i) => this.settingRow(cv, x, y + 10 + i * (rh + gap), w, rh, r[0], r[1], r[2]));
        const fy = y + 10 + rows.length * rh + (rows.length - 1) * gap + 24;
        if (fy < y + h - 12) {
            cv.circle(x + 5, fy - 5, 4, C.accent);
            cv.text('Changes apply immediately.', x + 18, fy, 15, C.dim, { font: 'label', literal: true });
        }
    }

    /**
     * The camera warning's live state: the car's position, the camera list around it and the nearest camera,
     * e.g. "GPS 3D · 47 cameras / 50 km · nearest 1.8 km". Amber while something it needs is missing.
     */
    radarLine() {
        const r = this.hud.radarInfo ? this.hud.radarInfo() : null;
        if (!r || !r.running) return { text: this.isOn() ? 'Starting...' : 'Runs while Cluster Media is on' };
        const l = r.loc || {}, c = r.cam || {};
        const km = (m) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
        const gps = l.valid ? 'GPS ' + (l.source === 'gps' ? l.fix : 'nav') : l.lat !== null && l.lat !== undefined ? 'GPS: no fix' : 'No GPS position';
        let list;
        if (c.count) list = c.count + ' cameras / ' + Math.round((c.radius || 0) / 1000) + ' km';
        else if (c.status === 'loading') list = 'loading cameras';
        else if (c.status === 'offline' || c.error === 'no internet') list = 'no internet for cameras';
        else if (c.status === 'error') list = 'camera list failed';
        else list = 'no cameras yet';
        const near = c.nearest && c.nearest[0];
        const tail = r.alert ? 'CAMERA ' + km(r.alert.dist) + ' ahead' : near ? 'nearest ' + km(near.dist) : '';
        const ok = l.valid && c.count > 0;
        return { text: [gps, list, tail].filter(Boolean).join(' · '), color: r.alert ? C.warn : ok ? C.on : C.warn };
    }

    /** The centre video's live state: playing (size, frames a second) or waiting for RideTube, the map showing. */
    videoLine() {
        const v = this.hud.videoMirror ? this.hud.videoMirror.info() : null;
        if (!this.isOn()) return { text: 'Runs while Cluster Media is on' };
        if (!v) return { text: 'Starting...' };
        if (v.problem && v.state !== 'playing') return { text: 'Video · ' + v.problem, color: C.warn };
        if (v.state === 'hidden') return { text: 'Video · hidden (BC button), the map shows', color: C.accentHi };
        if (v.state === 'playing') return { text: 'Video · RideTube ' + v.w + 'x' + v.h + (v.big ? ' · full cluster' : '') + (v.fps ? ' · ' + v.fps + ' fps' : ''), color: C.on };
        return { text: 'Video · map until a RideTube video plays' };
    }

    settingRow(cv, x, y, w, h, key, title, sub) {
        if (typeof sub === 'string') sub = { text: sub };
        const on = this.get(key);
        cv.card(x, y, w, h, 18, on
            ? [[0, A(C.accent, 0.14)], [1, A(C.accent, 0.02)]]
            : [[0, '#ffffff08'], [1, '#ffffff02']]);
        cv.strokeRoundRect(x, y, w, h, 18, 1, on ? A(C.accentHi, 0.42) : A(C.accent, 0.12));
        this.rowIcon(cv, key, x + 24, y + (h - 42) / 2, on);
        // title and line centred as a pair in the row (rows shrink when the page has more of them)
        const ty = y + Math.round(h * 0.47), gap = h < 80 ? 23 : 30;
        cv.text(title, x + 84, ty, 22, C.text, { font: 'bold', literal: true });
        cv.text(fit(cv, sub.text, 15, w - 84 - 124, null), x + 84, ty + gap, 15, on ? (sub.color || C.on) : C.dim, { literal: true });
        this.toggleSwitch(cv, x + w - 24 - 84, y + (h - 44) / 2, 84, 44, on);
        cv.target(x, y, w, h, () => this.toggleSetting(key), 'set:' + key, 18);
    }

    toggleSwitch(cv, x, y, w, h, on) {
        cv.roundRect(x, y, w, h, h / 2, on ? C.accentDeep : C.off);
        if (on) cv.roundRect(x + 3, y + 3, w - 6, h - 6, (h - 6) / 2, A(C.accentHi, 0.18));
        cv.strokeRoundRect(x, y, w, h, h / 2, 1, on ? A(C.accentHi, 0.8) : '#ffffff1c');
        const kx = on ? x + w - h / 2 : x + h / 2;
        if (on) cv.circle(kx, y + h / 2, h / 2 + 4, A(C.accent, 0.2));
        cv.circle(kx, y + h / 2, h / 2 - 6, C.knob);
    }

    rowIcon(cv, key, x, y, on) {
        const c = on ? C.accentHi : C.dim;
        cv.roundRect(x, y, 42, 42, 12, on ? A(C.accent, 0.18) : '#ffffff0a');
        cv.strokeRoundRect(x, y, 42, 42, 12, 1, on ? A(C.accentHi, 0.44) : '#ffffff12');
        if (key === 'coverArt') {
            cv.roundRect(x + 9, y + 9, 24, 24, 6, c);
            cv.quad([[x + 17, y + 14], [x + 17, y + 28], [x + 28, y + 21], [x + 28, y + 21]], C.bg);
        } else if (key === 'videoRounded') {
            cv.strokeRoundRect(x + 9, y + 11, 24, 20, 7, 2, c);
        } else if (key === 'centerVideo') {
            cv.strokeRoundRect(x + 7, y + 11, 28, 20, 4, 2, c);
            cv.quad([[x + 18, y + 16], [x + 18, y + 26], [x + 26, y + 21], [x + 26, y + 21]], c);
        } else if (key === 'lyrics') {
            cv.line(x + 11, y + 14, x + 31, y + 14, 2.2, c);
            cv.line(x + 11, y + 21, x + 27, y + 21, 2.2, c);
            cv.line(x + 11, y + 28, x + 31, y + 28, 2.2, c);
        } else {
            cv.roundRect(x + 8, y + 15, 26, 18, 4, c);
            cv.roundRect(x + 14, y + 11, 8, 5, 2, c);
            cv.circle(x + 21, y + 24, 5, C.bg);
        }
    }
}

/* ---------- small pieces ---------- */
function label(cv, x, y, s) {
    cv.text(s.toUpperCase(), x, y, 14, C.label, { font: 'bold', spacing: 2.4, literal: true });
}
function fit(cv, s, size, w, font) {
    s = String(s || '');
    if (cv.textWidth(s, size, { font, literal: true }) <= w) return s;
    while (s.length > 4 && cv.textWidth(s + '...', size, { font, literal: true }) > w) s = s.slice(0, -1);
    return s + '...';
}

module.exports = Page;
