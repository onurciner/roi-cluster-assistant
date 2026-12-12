'use strict';
/**
 * HUD colour themes. Layouts name colour *roles* ("fg", "dim", "arc", ...) and
 * the active theme fills them in, so every layout works in every theme.
 *
 * Cluster Media has one cluster theme: the Media overlay (layout media.json).
 * Its colours are opaque; black is solid black on the cluster LCD, and the
 * layout covers only the right-hand media area, so the rest of BMW's cluster
 * stays visible around it.
 *
 * Colours are [r, g, b, a] 0-255.
 *
 * bar: the shift bar's three zones (kept for the engine's shared widget types).
 */
const THEMES = {
    // Cluster Media (layout media.json): a small overlay over the right-hand media area only. The rest of
    // BMW's cluster stays visible; black panel, cool BMW blue accent.
    media: {
        name: 'Cluster Media',
        fg: [243, 246, 250, 255], dim: [148, 158, 174, 255], track: [38, 44, 54, 255], arc: [66, 146, 255, 255],
        glow: 0, stripe: false,
        bar: { low: [66, 146, 255], mid: [130, 205, 255], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [66, 146, 255], to: [130, 205, 255] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [62, 74, 92, 255], head: [10, 14, 20, 255],
        ink: [243, 246, 250, 255], accent: [66, 146, 255, 255], accent2: [166, 214, 255, 255], well: [0, 0, 0, 255],
        // lyrics on: the lyric lines inside the right tachometer's panel, brightest at the current line
        lyricPast: [200, 210, 224, 140], lyricNear: [230, 236, 244, 215], lyricFar: [214, 222, 232, 165],
        overlay: true,              // draws only its own area; BMW's cluster stays visible around it
    },
};
// every theme: the shift-point red, used by "hot" (the gear and SHIFT at the shift point, the rev bar past it)
Object.keys(THEMES).forEach((k) => { THEMES[k].hot = [255, 42, 42, 255]; });

// Shift lights, badges and the M stripe are part of the engine's shared drawing vocabulary; the Media
// overlay does not draw them, but the same engine can still resolve them without another theme file.
const LIGHTS = { green: [47, 210, 122], yellow: [255, 194, 26], red: [255, 42, 42], blue: [40, 110, 255] };
const VERDICT = {
    'SPOT ON': [47, 210, 122, 255], EARLY: [255, 194, 26, 255], LATE: [255, 138, 26, 255],
    LIMITER: [255, 42, 42, 255], 'COLD REV': [61, 139, 255, 255], COLD: [61, 139, 255, 255],
};

// The M tricolour stripe: light blue, dark blue, red (brightened for the HUD).
const M_STRIPE = [[79, 180, 255, 255], [47, 91, 216, 255], [232, 38, 45, 255]];

/** A colour from a role name ("fg") or a literal [r,g,b,a]. */
function color(theme, c) {
    if (Array.isArray(c)) return c;
    return theme[c] || theme.fg;
}

module.exports = { THEMES, M_STRIPE, LIGHTS, VERDICT, color };
