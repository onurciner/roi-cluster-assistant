'use strict';
/**
 * volume.js - the car's audio volume as it changes, for the cluster's volume card.
 *
 * The car's audio manager (org.genivi.am.commandinterface.CommandControl, instance 1) tells each change of the main
 * sink: the 0..100 "visual" volume BMW shows (main sink sound property 44, or sinkNotification 91 / 1) and the raw
 * volumeChanged, used only until a visual one has come. Read the way RideTube (jap_ridetube main.js) reads it.
 * Listen-only, besides asking for the sinks once at the start.
 *
 *   const vol = new Volume(ctx.signals, log, (st) => ...);   // st: { v, max, muted, dir (-1, 0, 1) }
 *   vol.start();
 *
 * Node 8: no ?., ??, object spread or optional catch binding.
 */
const IFACE = 'org.genivi.am.commandinterface.CommandControl';
const VIS_MAX = 100, RAW_MAX = 60;            // the visual scale is 0..100; the raw one starts at 60 and grows
const MSP_ENT_VOL = 44, NT_ENT_VOL = 1, NT_ACT_VOL = 91;

class Volume {
    constructor(signals, log, onChange) {
        this.signals = signals;
        this.log = log || { info: function () {}, warn: function () {} };
        this.onChange = onChange || function () {};
        this.started = false;
        this.sink = 1;
        this.muted = false;
        this.vis = null; this.visSeen = false;
        this.raw = null; this.rawMax = RAW_MAX;
        this.logs = 0;
    }

    start() {
        if (this.started || !this.signals || typeof this.signals.proxy !== 'function') return;
        this.started = true;
        const s = this.signals;
        Promise.resolve().then(() => s.proxy(IFACE, '1')).then((p) => {
            s.call(p, 'getListMainSinks', {}).then((r) => {
                const l = (r && r.listMainSinks) || [];
                const ms = l.filter((k) => k && /^mainsink$/i.test(String(k.name || '')))[0] || l.filter((k) => k && k.sinkID === 1)[0];
                if (ms) {
                    if (typeof ms.sinkID === 'number') this.sink = ms.sinkID;
                    if (typeof ms.volume === 'number' && ms.volume >= 0) { this.raw = ms.volume; this.rawMax = Math.max(this.rawMax, ms.volume); }
                    this.muted = ms.muteState === 'MS_MUTED' || ms.muteState === 1;
                }
                return s.call(p, 'getListMainSinkSoundProperties', { sinkID: this.sink }).then((sp) => {
                    const ent = ((sp && sp.listSoundProperties) || []).filter((k) => k && k.type === MSP_ENT_VOL)[0];
                    if (ent && isVis(ent.value) && this.vis === null) this.vis = ent.value;
                }, () => {});
            }, (e) => this.log.warn('volume: sinks ' + e));
            s.on(p, 'mainSinkSoundPropertyChanged', (m) => {
                if (m && m.soundProperty && m.soundProperty.type === MSP_ENT_VOL) this._visual(m.sinkID, m.soundProperty.value);
            }, this.log);
            s.on(p, 'sinkNotification', (m) => {
                const n = m && m.notification;
                if (n && (n.type === NT_ACT_VOL || n.type === NT_ENT_VOL)) this._visual(m.sinkID, n.value);
            }, this.log);
            s.on(p, 'volumeChanged', (m) => { if (m) this._raw(m.sinkID, m.volume); }, this.log);
            s.on(p, 'sinkMuteStateChanged', (m) => {
                if (!m || m.sinkID !== this.sink) return;
                const next = m.muteState === 'MS_MUTED' || m.muteState === 1;
                if (next === this.muted) return;
                this.muted = next;
                const cur = this.visSeen ? this.vis : this.raw;
                this._tell(cur, this.visSeen ? VIS_MAX : this.rawMax, cur);
            }, this.log);
        }).catch((e) => this.log.warn('volume: ' + e));
    }

    _visual(sink, v) {
        if (sink !== this.sink || !isVis(v)) return;
        const was = this.vis;
        this.vis = v; this.visSeen = true;
        this._tell(v, VIS_MAX, was);
    }

    _raw(sink, v) {
        if (sink !== this.sink || typeof v !== 'number' || v < 0) return;
        const was = this.raw;
        this.raw = v; this.rawMax = Math.max(this.rawMax, v);
        if (!this.visSeen) this._tell(v, this.rawMax, was);
    }

    _tell(v, max, was) {
        if (typeof v !== 'number') return;
        const dir = typeof was === 'number' ? Math.sign(v - was) : 0;
        if (this.logs < 10) { this.logs++; this.log.info('volume: ' + v + '/' + max + (this.muted ? ' muted' : '')); }
        try { this.onChange({ v: v, max: max, muted: this.muted, dir: dir }); } catch (e) { this.log.warn('volume: ' + e); }
    }
}

function isVis(v) { return typeof v === 'number' && v >= 0 && v <= VIS_MAX; }

module.exports = { Volume, IFACE, VIS_MAX };
