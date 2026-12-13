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
            want: () => hud.setting('hudLayout') === true && ctx.settings.get('centerVideo') === true });
        hud.videoMirror = video;
        ctx.settings.onChange((key) => { if (key === 'centerVideo' || key === 'hudLayout') video.check(); });
        video.start();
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
