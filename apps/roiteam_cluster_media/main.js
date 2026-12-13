'use strict';
/**
 * Cluster Media: draws the media overlay on the right-hand side of the iDrive 7 instrument cluster
 * (the 1920x720 "panel" target) through cluster-render, leaving BMW's speed, map and gauges visible.
 *
 * The centre screen is one switch (page.js, a canvas screen). On saves "hudLayout": true and the shared
 * engine (hud.js) builds the Media layout; off saves false and draws nothing, so BMW's own cluster shows.
 * The choice is kept in the app's data/settings.json. The app keeps running after the page is closed
 * (OAP apps stay up in the background), so the cluster stays as last set.
 */
const mgu = require('./kit/mgu');
const HudApp = require('./hud');
const Page = require('./page');
const { VideoMirror } = require('./video_mirror');

mgu.run({
    start(ctx) {
        let hud;
        try {
            hud = new HudApp(ctx);
        } catch (e) {
            // nothing drawn, but stay up: an exit here would count as a crash on the car
            ctx.log.error('Cluster failed to start: ' + (e && e.stack || e));
            return;
        }
        hud.start();
        // "centerVideo": RideTube's video (the onurciner/ridetube-c fork's frame mirror) in the cluster's map window
        // while one plays; otherwise, and with the setting off, BMW's map as always
        const video = new VideoMirror({ log: ctx.log, socketPath: hud.socketPath, app: ctx.spec.id,
            rounded: ctx.settings.get('videoRounded') !== false,
            want: () => hud.setting('hudLayout') === true && ctx.settings.get('centerVideo') === true });
        hud.videoMirror = video;
        // the BC button on the indicator stalk (de.bmw.body.Light IndicatorSteeringColumn, operationColumnStalks bit 64,
        // as adivro-hub/Cluster-threeads reads it; listen-only): a short press hides the video (the map shows) or shows
        // it again, on release; held for BC_HOLD_MS the video fills the whole cluster, or goes back to the map window.
        // Subscribed only while Centre: Video is on.
        const BC_BIT = 64, BC_HOLD_MS = 700;
        let bcSub = null, bcPrev = 0, bcTimer = null, bcLong = false;
        const bcClear = () => { if (bcTimer) clearTimeout(bcTimer); bcTimer = null; };
        const bcSync = () => {
            const on = ctx.settings.get('centerVideo') === true;
            if (on && !bcSub) {
                bcSub = Promise.resolve().then(() => ctx.signals.watch('de.bmw.body.Light', '1', {
                    IndicatorSteeringColumn: (v) => {
                        const n = Number(v && typeof v === 'object' ? v.operationColumnStalks : v) || 0, down = n & BC_BIT;
                        if (down && !bcPrev) {
                            bcLong = false;
                            bcClear();
                            bcTimer = setTimeout(() => {
                                bcTimer = null; bcLong = true;
                                try { video.toggleBig(); } catch (e) { ctx.log.warn('BC button: ' + e); }
                            }, BC_HOLD_MS);
                        } else if (!down && bcPrev) {
                            bcClear();
                            if (!bcLong) video.toggleHidden();
                        }
                        bcPrev = down;
                    },
                }, ctx.log)).catch((e) => { ctx.log.warn('BC button: ' + e); return null; });
            } else if (!on && bcSub) {
                bcSub.then((r) => r && r.shutdown && r.shutdown()).catch(() => {});
                bcSub = null; bcPrev = 0; bcClear();
            }
        };
        ctx.settings.onChange((key) => {
            if (key === 'centerVideo' || key === 'hudLayout') video.check();
            if (key === 'centerVideo') bcSync();
            if (key === 'videoRounded') video.setRounded(ctx.settings.get('videoRounded') !== false);
        });
        video.start();
        bcSync();
        // The page carries every switch. Where the kit runs the screen (mgu-render), the Settings tab is
        // redundant and left out; on the HMI's standard layout it stays as the fallback for touchless units.
        ctx.hideButton('BTN_SETTINGS');
        new Page(ctx, hud, { title: ctx.spec.title, what: 'cluster' }).start();
        process.on('exit', () => {
            try { video.stop(); } catch (e) { /* exiting anyway */ }
            try { hud.stop(); } catch (e) { /* exiting anyway */ }
        });
    },
});
