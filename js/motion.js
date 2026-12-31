// Everything that moves on the canvas: a value glides from where it is to where it should be.

const Motion = (() => {
    const DURATION = 440;
    const values = {};
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const ease = t => 1 - Math.pow(1 - t, 4);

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

    function step(time) {
        Object.values(values).forEach(v => {
            if (v.now === v.to) return;
            const t = v.duration ? Math.min(1, Math.max(0, (time - v.start) / v.duration)) : 1;
            v.now = t === 1 ? v.to : v.from + (v.to - v.from) * ease(t);
        });
    }

    // Glide the numbers of an object to new ones; scales go by ratio, the rest by difference.
    let glide = null;
    function glideTo(object, target, duration = 560) {
        const from = {};
        Object.keys(target).forEach(k => { from[k] = object[k] || 0; });
        glide = { object, target, from, start: performance.now(), duration: still.matches ? 0 : duration };
    }

    function stepGlide(time) {
        if (!glide) return;
        const t = glide.duration ? Math.min(1, Math.max(0, (time - glide.start) / glide.duration)) : 1;
        const e = ease(t);
        Object.entries(glide.target).forEach(([k, to]) => {
            const from = glide.from[k];
            glide.object[k] = t === 1 ? to
                : k.startsWith('scale') ? from * Math.pow(to / from, e)
                    : from + (to - from) * e;
        });
        if (t === 1) glide = null;
    }

    return {
        aim, set, get, glideTo,
        stopGlide() { glide = null; },
        step(time) { step(time); stepGlide(time); },
        busy: () => Boolean(glide) || Object.values(values).some(v => v.now !== v.to),
        still: () => still.matches
    };
})();
