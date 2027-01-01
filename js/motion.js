// Everything that moves on the canvas: a value glides from where it is to where it should be.

const Motion = (() => {
    const DURATION = 420; // --slow in css/style.css
    const values = {};
    const glides = new Map();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');

    // --ease in css/style.css, cubic-bezier(0.32, 0.72, 0, 1), so the canvas and the page move alike
    function ease(x) {
        let low = 0, high = 1, t = x;
        for (let i = 0; i < 18; i++) {
            t = (low + high) / 2;
            if (3 * (1 - t) ** 2 * t * 0.32 + t ** 3 < x) low = t;
            else high = t;
        }
        return 3 * (1 - t) ** 2 * t * 0.72 + 3 * (1 - t) * t * t + t ** 3;
    }
    const along = (v, time) => v.duration ? Math.min(1, Math.max(0, (time - v.start) / v.duration)) : 1;

    // Send a value towards a target. Asking for the same target again changes nothing.
    function aim(name, target, { duration = DURATION, delay = 0, from } = {}) {
        const v = values[name] || (values[name] = { now: from ?? 0, from: 0, to: from ?? 0, start: 0, duration: 0 });
        if (v.to === target) return;
        Object.assign(v, { from: v.now, to: target, start: performance.now() + delay, duration: still.matches ? 0 : duration });
    }

    function set(name, value) {
        values[name] = { now: value, from: value, to: value, start: 0, duration: 0 };
    }

    function get(name) {
        return values[name] ? values[name].now : 0;
    }

    // Glide the numbers of an object to new ones; scales go by ratio, the rest by difference.
    function glideTo(object, target, duration = DURATION) {
        const from = {};
        Object.keys(target).forEach(k => { from[k] = object[k] || 0; });
        glides.set(object, { target, from, start: performance.now(), duration: still.matches ? 0 : duration });
    }

    function step(time) {
        Object.values(values).forEach(v => {
            if (v.now === v.to) return;
            const t = along(v, time);
            v.now = t === 1 ? v.to : v.from + (v.to - v.from) * ease(t);
        });
        glides.forEach((glide, object) => {
            const t = along(glide, time), e = ease(t);
            Object.entries(glide.target).forEach(([k, to]) => {
                const from = glide.from[k];
                object[k] = t === 1 ? to
                    : k.startsWith('scale') ? from * Math.pow(to / from, e)
                        : from + (to - from) * e;
            });
            if (t === 1) glides.delete(object);
        });
    }

    return {
        aim, set, get, step, glideTo,
        stopGlide: (...objects) => objects.forEach(object => glides.delete(object)),
        gliding: object => glides.has(object),
        busy: () => glides.size > 0 || Object.values(values).some(v => v.now !== v.to),
        still: () => still.matches
    };
})();
