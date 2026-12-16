'use strict';
/**
 * cameras.js - fixed speed cameras around the car, from OpenStreetMap's Overpass API.
 *
 * Once an hour (and sooner after a long drive) the app asks Overpass for the fixed speed cameras
 * within 50 km, keeps the nearest few thousand in <data>/cameras/cameras.json and warns when the
 * car gets close to one. With no internet the last answer stays; with no GPS fix nothing is fetched
 * or shown. Only the car's position is sent, no account or key; data (c) OpenStreetMap contributors.
 *
 *   const c = new Cameras({ request, dataDir, log, location: () => loc.state(), online: () => net.online() });
 *   c.onChange(fn).start(true);
 *   c.nearest(loc, 5) / c.alert(loc)
 *
 * Node 8: no ?., ??, object spread or optional catch binding.
 */
const fs = require('fs');
const path = require('path');
const Net = require('./net');
const CA_ROOTS = require('./ca_roots').ROOTS;

const EVERY_MS = 60 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const MOVE_MS = 10 * 60 * 1000;
const MOVE_KM = 20;
const ALERT_M = 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_CAMERAS = 2500;
const RADII = [50000, 25000, 10000];
// Overpass mirrors, tried in turn. maps.mail.ru often queues a query for 20-40 s before it answers, and
// overpass-api.de is not reachable from every network (Turkish mobile networks among them).
const HOSTS = [
    { host: 'maps.mail.ru', path: '/osm/tools/overpass/api/interpreter' },
    { host: 'overpass-api.de', path: '/api/interpreter' },
    { host: 'overpass.private.coffee', path: '/api/interpreter' },
    { host: 'overpass.kumi.systems', path: '/api/interpreter' },
];
const QUERY_S = 60;                          // Overpass's own [timeout:], the server gives up after this
const WAIT_MS = 75 * 1000;                   // how long we wait for one answer (the queue plus the query)
const AGAIN_MS = 15 * 1000;                  // a busy first mirror (504) is asked once more after this pause
const UA = 'ClusterThemes/0.67.0 (iDrive 7 head-unit app; OpenStreetMap speed cameras)';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function rad(d) { return d * Math.PI / 180; }
function distance(aLat, aLon, bLat, bLon) {
    const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
    const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function bearing(aLat, aLon, bLat, bLon) {
    const y = Math.sin(rad(bLon - aLon)) * Math.cos(rad(bLat));
    const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLon - aLon));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function limitOf(tags) {
    const s = String((tags && tags.maxspeed) || '').trim();
    if (!s) return '';
    const m = /(\d+(?:[.,]\d+)?)/.exec(s);
    return m ? m[1].replace(',', '.') + (/(mph)/i.test(s) ? ' mph' : '') : s;
}
function nameOf(tags) {
    const t = tags || {};
    return String(t.name || t.ref || t.road || t.description || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** The Overpass answer -> [{id, lat, lon, limit, name, type}], nearest first if loc is given. */
function parse(body, loc) {
    let j;
    try { j = JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : String(body || '')); } catch (e) { throw new Error('Overpass: bad JSON'); }
    if (!j || !Array.isArray(j.elements)) throw new Error('Overpass: no elements');
    // a query the server cut short comes back as 200 with a remark and no (or only some) elements
    if (j.remark && /runtime error|timed out|out of memory/i.test(String(j.remark))) throw new Error('Overpass: ' + String(j.remark).slice(0, 100));
    const out = [];
    j.elements.forEach((e) => {
        if (!e || e.type !== 'node' || !isNum(e.lat) || !isNum(e.lon)) return;
        const tags = e.tags || {};
        const kind = String(tags.highway || '');
        if (kind !== 'speed_camera' && kind !== 'avg_speed_camera') return;
        const c = { id: String(e.id || ''), lat: Math.round(e.lat * 1e7) / 1e7, lon: Math.round(e.lon * 1e7) / 1e7,
            limit: limitOf(tags), name: nameOf(tags), type: kind === 'avg_speed_camera' ? 'average' : 'fixed' };
        out.push(c);
    });
    if (loc && isNum(loc.lat) && isNum(loc.lon)) out.sort((a, b) => distance(loc.lat, loc.lon, a.lat, a.lon) - distance(loc.lat, loc.lon, b.lat, b.lon));
    return out.slice(0, MAX_CAMERAS);
}

class Cameras {
    constructor(opts) {
        this.log = opts.log || { info: function () {}, warn: function () {} };
        this.net = opts.net || new Net(opts.dataDir, this.log);
        this.location = opts.location || function () { return { valid: false }; };
        this.online = opts.online || function () { return this.net ? this.net.online() : false; }.bind(this);
        this.dir = path.join(opts.dataDir, 'cameras');
        this.file = path.join(this.dir, 'cameras.json');
        this.listeners = [];
        this.list = [];
        this.at = 0;
        this.center = null;
        this.radius = 0;
        this.error = '';
        this.loading = false;
        this.enabled = true;
        this.started = false;
        this.timer = null;
        this.failAt = 0;
        this.status = 'waiting';
    }

    onChange(fn) { this.listeners.push(fn); return this; }
    _notify() { this.listeners.forEach((fn) => { try { fn(); } catch (e) { this.log.warn('cameras onChange: ' + e.message); } }); }

    start(enabled) {
        this.enabled = enabled !== false;
        this.started = true;
        this._load();
        this._tick();
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(() => { try { this._tick(); } catch (e) { this.log.warn('cameras tick: ' + e.message); } }, 60000);
        if (this.timer.unref) this.timer.unref();
    }

    stop() {
        this.started = false;
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    setEnabled(v) {
        this.enabled = v !== false;
        if (this.enabled) this._tick();
        this._notify();
    }

    _load() {
        try {
            const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (j && Array.isArray(j.list)) {
                this.list = j.list.filter((c) => c && isNum(c.lat) && isNum(c.lon)).slice(0, MAX_CAMERAS);
                this.at = isNum(j.at) ? j.at : 0;
                this.center = j.lat && j.lon ? { lat: j.lat, lon: j.lon } : null;
                this.radius = isNum(j.radius) ? j.radius : 0;
                this.status = this.list.length ? 'cached' : 'waiting';
                this.log.info('cameras: ' + this.list.length + ' cached' + (this.at ? ' from ' + new Date(this.at).toISOString() : ''));
            }
        } catch (e) { /* no cache */ }
    }

    _save() {
        try {
            try { fs.mkdirSync(this.dir); } catch (e) { if (e.code !== 'EEXIST') { try { fs.mkdirSync(path.dirname(this.dir)); } catch (e2) { /* */ } try { fs.mkdirSync(this.dir); } catch (e2) { /* */ } } }
            const body = JSON.stringify({ v: 1, at: this.at, lat: this.center ? this.center.lat : null, lon: this.center ? this.center.lon : null,
                radius: this.radius, list: this.list });
            fs.writeFileSync(this.file + '.tmp', body);
            fs.renameSync(this.file + '.tmp', this.file);
        } catch (e) { this.log.warn('cameras: cache: ' + e.message + ' (kept in memory)'); }
    }

    tick() { this._tick(); }

    _tick() {
        if (!this.started || !this.enabled || this.loading) return;
        const loc = this.location();
        if (!loc || !loc.valid || !isNum(loc.lat) || !isNum(loc.lon)) { this.status = this.list.length ? 'cached' : 'waiting'; return; }
        const now = Date.now();
        const moved = this.center ? distance(this.center.lat, this.center.lon, loc.lat, loc.lon) : Infinity;
        const due = !this.list.length || now - this.at >= EVERY_MS || (moved > MOVE_KM * 1000 && now - this.at >= MOVE_MS);
        if (!due) { this.status = this.list.length ? 'ready' : this.status; return; }
        // after a failed fetch, wait RETRY_MS before asking the mirrors again (not on every position update)
        if (this.failAt && now - this.failAt < RETRY_MS) return;
        // no hard "online" gate: like the covers and lyrics, just try (the lease may sit where we do not look)
        this.fetch(loc);
    }

    _query(host, radius, loc) {
        const query = '[out:json][timeout:' + QUERY_S + '];node["highway"~"^(speed_camera|avg_speed_camera)$"](around:' + radius + ',' +
            loc.lat.toFixed(7) + ',' + loc.lon.toFixed(7) + ');out body;';
        const body = 'data=' + encodeURIComponent(query);
        const url = 'https://' + host.host + host.path;
        const self = this;
        return new Promise(function (resolve, reject) {
            self.net.request(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Accept: 'application/json' },
                body: body, limit: MAX_BYTES, timeout: WAIT_MS, ca: CA_ROOTS }, function (err, r) {
                if (err) {
                    // the mirror could not be reached or did not answer: a smaller circle will not help there
                    err.skipHost = true;
                    err.message = host.host + ': ' + (err.message || err.code || 'could not connect');
                    return reject(err);
                }
                if (r.status !== 200) {
                    // busy or refusing (429/503/504) or broken: a smaller circle on the same mirror will not help
                    const e = new Error(host.host + ': Overpass HTTP ' + r.status);
                    e.skipHost = r.status !== 400;
                    return reject(e);
                }
                try { resolve({ list: parse(r.body, loc), radius: radius }); } catch (e) {
                    // not JSON at all (an HTML error page): the mirror is broken; a cut-short query: try a smaller circle
                    e.skipHost = /bad JSON|no elements/.test(e.message);
                    e.message = host.host + ': ' + e.message;
                    reject(e);
                }
            });
        });
    }

    fetch(loc) {
        if (this.loading || !this.started || !this.enabled) return Promise.resolve();
        this.loading = true;
        this.status = 'loading';
        this._notify();
        const self = this;
        let last = null;
        const attempts = [];
        HOSTS.forEach((h) => RADII.forEach((r) => attempts.push({ host: h, radius: r })));
        // the first mirror once more after a pause: it is the one that usually answers, when it is not busy
        RADII.forEach((r, k) => attempts.push({ host: HOSTS[0], radius: r, wait: k === 0 ? AGAIN_MS : 0 }));
        const next = (i) => {
            if (i >= attempts.length) throw last || new Error('Overpass unavailable');
            const a = attempts[i];
            const pause = a.wait ? new Promise((res) => { const t = setTimeout(res, a.wait); if (t.unref) t.unref(); }) : Promise.resolve();
            return pause.then(() => self._query(a.host, a.radius, loc)).catch((e) => {
                last = e;
                self.log.warn('cameras: ' + String(e && e.message || e).slice(0, 160) + ' (radius ' + Math.round(a.radius / 1000) + ' km)');
                let j = i + 1;
                if (e && e.skipHost) while (j < attempts.length && attempts[j].host === a.host) j++;
                return next(j);
            });
        };
        return next(0).then((res) => {
            self.list = res.list;
            self.at = Date.now();
            self.center = { lat: loc.lat, lon: loc.lon };
            self.radius = res.radius;
            self.error = '';
            self.failAt = 0;
            self.status = 'ready';
            self._save();
            self.log.info('cameras: ' + res.list.length + ' within ' + Math.round(res.radius / 1000) + ' km of ' + loc.lat.toFixed(3) + ',' + loc.lon.toFixed(3));
            self._notify();
        }).catch((e) => {
            self.error = String(e && e.message || e).slice(0, 160);
            self.failAt = Date.now();
            self.status = self.list.length ? 'cached' : 'error';
            self.log.warn('cameras: ' + self.error + (self.list.length ? ' (keeping the cache)' : ''));
            self._notify();
        }).then(() => { self.loading = false; self._notify(); });
    }

    nearest(loc, n) {
        if (!loc || !loc.valid || !isNum(loc.lat) || !isNum(loc.lon) || !this.list.length) return [];
        const out = this.list.map((c) => ({ cam: c, dist: distance(loc.lat, loc.lon, c.lat, c.lon), bearing: bearing(loc.lat, loc.lon, c.lat, c.lon) }));
        out.sort((a, b) => a.dist - b.dist);
        return out.slice(0, n || 5);
    }

    /**
     * The nearest camera ahead within 1 km, or null. A camera behind is still warned about very close. skip: ids to pass
     * over (hud's cameras already passed).
     */
    alert(loc, skip) {
        if (!this.enabled || !loc || !loc.valid) return null;
        const near = this.nearest(loc, 20);
        for (let i = 0; i < near.length; i++) {
            const x = near[i];
            if (x.dist > ALERT_M) continue;
            if (skip && skip[x.cam.id]) continue;
            if (isNum(loc.heading) && loc.heading >= 0 && loc.heading <= 360) {
                const diff = Math.abs(((x.bearing - loc.heading + 540) % 360) - 180);
                if (x.dist > 300 && diff > 75) continue;
            }
            return x;
        }
        return null;
    }

    state(loc) {
        const now = Date.now();
        let status = this.status;
        if (!this.enabled) status = 'disabled';
        else if (!loc || !loc.valid) status = this.list.length ? 'cached' : 'waiting';
        else if (this.loading) status = 'loading';
        else if (this.list.length) status = this.online() ? 'ready' : 'offline';
        else if (this.error) status = 'error';
        return { status: status, count: this.list.length, radius: this.radius, at: this.at, error: this.error,
            loading: this.loading, enabled: this.enabled, nearest: this.nearest(loc, 5), age: this.at ? now - this.at : null };
    }

    summary() {
        return { status: this.status, count: this.list.length, radius: this.radius, at: this.at, error: this.error,
            enabled: this.enabled, loading: this.loading, center: this.center };
    }
}

module.exports = { Cameras, parse, distance, bearing, limitOf, nameOf, EVERY_MS, ALERT_M, MAX_CAMERAS, RADII, HOSTS };
