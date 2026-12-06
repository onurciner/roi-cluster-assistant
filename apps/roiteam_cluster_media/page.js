'use strict';
/**
 * page.js - Cluster Media's centre-screen page: one switch.
 *
 * On draws the Media overlay on the right-hand media area of the instrument cluster. Off draws nothing,
 * so BMW's own cluster shows. The switch writes the "hudLayout" setting (true / false, see shared/hud.js
 * _chosenName); the engine listens and rebuilds at once. The page also shows a picture of the theme and
 * a short line about what the engine is doing.
 *
 * Drawn on the kit's canvas screen (kit/runtime/display.js). Plain Node 8, like the rest of the app.
 */
const G = require('./kit/gauges');
const previews = require('./previews');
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
    toggle() {
        const on = !this.isOn();
        this.ctx.settings.set('hudLayout', on);
        this.kick();
    }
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
        cv.text('Album art, now playing and speed-camera alerts', lx, y + 172, 20, C.dim, { literal: true });
        cv.text('on the right side of the cluster.', lx, y + 200, 20, C.dim, { literal: true });

        this.switchCard(cv, lx, y + 232, lw, on);
        const st = this.statusLine();
        const line = fit(cv, st.text, 15, lw, 'label');
        cv.circle(lx + 5, y + h - 30, 4, st.color);
        cv.text(line, lx + 18, y + h - 25, 15, st.color, { font: 'label', literal: true });

        this.preview(cv, x + 748, y + 54, w - 748 - 48, bottom - y - 100, on);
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

    preview(cv, x, y, w, h, on) {
        const ph = Math.min(h - 96, w * 333 / 888), pw = ph * 888 / 333;
        const px = x + (w - pw) / 2;
        label(cv, x, y - 12, 'WHAT IT LOOKS LIKE');
        cv.card(px - 8, y + 12, pw + 16, ph + 16, 14, [[0, '#0c1522'], [1, '#05080d']]);
        const p = previews.get('media', 'big');
        if (p) {
            cv.image(p.id, px, y + 20, pw, ph);
            if (!on) cv.fillRect(px, y + 20, pw, ph, '#00000073');
        } else {
            cv.roundRect(px, y + 20, pw, ph, 10, '#0a0f17');
            cv.text('Cluster Media', px + pw / 2, y + 20 + ph / 2 + 8, 24, C.dim, { align: 'center', font: 'bold', literal: true });
        }
        cv.strokeRoundRect(px - 8, y + 12, pw + 16, ph + 16, 14, 1, A(C.accent, 0.28));
        const cy = y + 20 + ph + 38;
        cv.text("BMW's speed, map and gauges stay visible.", px, cy, 18, C.text, { literal: true });
        cv.text('Only the right-hand media area is covered.', px, cy + 26, 16, C.dim, { literal: true });
        cv.text(readyText(on), px, cy + 58, 15, on ? C.on : C.dim, { font: 'label', literal: true });
    }
}

/* ---------- small pieces ---------- */
function label(cv, x, y, s) {
    cv.text(s.toUpperCase(), x, y, 14, C.label, { font: 'bold', spacing: 2.4, literal: true });
}
function readyText(on) {
    return on ? 'OVERLAY ON · BMW CLUSTER UNDERNEATH' : 'OVERLAY OFF · BMW CLUSTER IN FULL';
}
function fit(cv, s, size, w, font) {
    s = String(s || '');
    if (cv.textWidth(s, size, { font, literal: true }) <= w) return s;
    while (s.length > 4 && cv.textWidth(s + '...', size, { font, literal: true }) > w) s = s.slice(0, -1);
    return s + '...';
}

module.exports = Page;
