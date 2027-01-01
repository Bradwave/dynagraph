// Functions written in JavaScript: a gallery of strange ones, and the editor with its preview.

const Code = (() => {
    // Name, what is strange about it, the interval to look at, and the body of the function
    const PRESETS = [
        ['Weierstrass', 'Continuous everywhere, with a slope nowhere', [-1.1, 1.1], `
let y = 0;
for (let n = 0, a = 1, b = Math.PI; n < 12; n++) {
    y += a * Math.cos(b * x);
    a /= 2;
    b *= 3;
}
return y;`],
        ['Takagi', 'Triangle waves, each half of the one before', [0, 4], `
let y = 0;
for (let s = 0.25; s < 1e6; s *= 2) {
    y += Math.abs(s * x - Math.round(s * x)) / s;
}
return y;`],
        ['Riemann', 'It has a slope only at some fractions of π', [-0.5, 6.8], `
let y = 0;
for (let n = 1; n <= 60; n++) {
    y += Math.sin(n * n * x) / (n * n);
}
return y;`],
        ['Cantor', 'It climbs, with slope 0 almost everywhere', [0, 3], `
x /= 3;
let y = Math.floor(x);
let t = x - y;
for (let s = 0.5; s > 1e-9; s /= 2) {
    const digit = Math.floor(3 * t); // in base 3
    if (digit > 0) y += s;
    if (digit === 1) break;
    t = 3 * t - digit;
}
return 3 * y;`],
        ['Minkowski', 'It turns square roots into fractions', [0, 4], `
x /= 4;
let y = Math.floor(x);
let r = x - y;
let s = 2;
while (r > 1e-9 && Math.abs(s) > 1e-9) {
    const a = Math.floor(1 / r); // continued fraction
    r = 1 / r - a;
    s /= 2 ** a;
    y += s;
    s = -s;
}
return 4 * y;`],
        ['Mandelbrot', 'Steps before z² + c escapes, as powers of 2', [-5, 3], `
const re = x / 3 - 0.2, im = 0.65;
let a = 0, b = 0;
for (let n = 1; n < 200; n++) {
    const t = a * a - b * b + re;
    b = 2 * a * b + im;
    a = t;
    if (a * a + b * b > 4) return Math.log2(n);
}
return NaN; // it never escapes`],
        ['Newton', 'The root of x³ − 4x that Newton finds from x', [0.85, 1.2], `
for (let n = 0; n < 60; n++) {
    x -= (x * x * x - 4 * x) / (3 * x * x - 4);
}
const root = Math.round(x);
return Math.abs(root) <= 2 ? root : NaN; // too far to arrive`],
        ['Logistic', 'A population grows x times: order, then chaos', [2.6, 4], `
let p = 0.5;
for (let year = 0; year < 300; year++) {
    p = x * p * (1 - p);
}
return p;`],
        ['Gray', 'From each step to the next, one bit changes', [0, 8], `
const n = Math.floor(Math.abs(x) * 256);
if (n >= 2 ** 31) return NaN;
return Math.sign(x) * (n ^ (n >> 1)) / 256;`],
        ['Thomae', '1/q at each fraction p/q, 0 at the irrationals', [-0.1, 1.1], `
let a = Math.abs(Math.round(x * 60)); // x in 60ths
let b = 60;
while (b > 0) [a, b] = [b, a % b];
return a / 60;`],
        ['Conway', 'It takes every value in every interval', [0, 1], `
// The digits of x in base 13, as many as there are:
// a is a plus, b is a minus, c is a point
const digits = x.toString(13).replace('.', '');
const end = digits.match(/([ab])(\\d+)c(\\d+)$/);
if (!end) return 0;
const y = Number(end[2] + '.' + end[3]);
return end[1] === 'a' ? y : -y;`],
        ['Collatz', 'n/2 if even, 3n + 1 if odd: steps to reach 1', [1, 30], `
let n = Math.round(x);
if (n < 1) return NaN;
let steps = 0;
while (n !== 1 && steps < 1000) {
    n = n % 2 ? 3 * n + 1 : n / 2;
    steps++;
}
return steps;`],
        ['Primes', 'How many primes there are up to x', [0, 60], `
if (x > 1000) return NaN; // too many to count
let count = 0;
for (let n = 2; n <= x; n++) {
    let d = 2;
    while (d * d <= n && n % d) d++;
    if (d * d > n) count++;
}
return count;`],
        ['Waves', 'Infinitely many waves on the way to 0', [-1.5, 1.5], `
return 3 * Math.sin(3 / x);`],
        ['Flat', 'Not 0, yet all its derivatives at 0 are 0', [-5, 5], `
if (x === 0) return 0;
return 4 * Math.exp(-4 / x ** 2);`]
    ].map(([name, note, view, body]) => ({ name, note, view, code: `// ${note}${body}` }));

    const $ = id => document.getElementById(id);
    const presetOf = code => PRESETS.find(preset => preset.code === code.trim());

    // The values of a function along an interval, and where it jumps: halve the distance and see if the outputs get
    // closer. It runs in another thread too, so it uses nothing from outside
    function sample(f, from, to, n) {
        let error = null, answers = 0;
        const at = x => {
            try {
                const y = f(x);
                if (y !== undefined) answers++;
                return typeof y === 'number' && isFinite(y) ? y : NaN;
            } catch (e) {
                error = e.message;
                return NaN;
            }
        };
        const X = i => from + (to - from) * i / n;
        const ys = Array.from({ length: n + 1 }, (_, i) => at(X(i)));
        if (!answers && !error) error = 'return …?';

        const sorted = ys.filter(y => !isNaN(y)).sort((a, b) => a - b); // a few very far points do not count
        let low = sorted[Math.floor(sorted.length * 0.02)] ?? -1, high = sorted[Math.ceil(sorted.length * 0.98) - 1] ?? 1;
        if (high - low < 1e-9) { low -= 1; high += 1; }

        const jumps = ys.map((y, i) => {
            let a = ys[i - 1], b = y, left = X(i - 1), right = X(i);
            const first = Math.abs(b - a);
            if (!(first < Infinity)) return true;
            if (first < (high - low) * 0.04) return false;
            for (let k = 0; k < 14; k++) {
                const middle = (left + right) / 2, m = at(middle);
                if (isNaN(m)) return true;
                if (Math.abs(m - a) > Math.abs(b - m)) { b = m; right = middle; } else { a = m; left = middle; }
            }
            return Math.abs(b - a) > first / 2;
        });
        return { ys, jumps, low, high, error };
    }

    // ---- Trying the code in another thread, where a loop that never ends can be stopped ----

    const WORK = `const sample = ${sample};
        onmessage = ({ data: { code, from, to, n } }) => {
            try { postMessage(sample(new Function('x', code), from, to, n)); }
            catch (e) { postMessage({ error: e.message }); }
        };`;
    let worker = null, stop = null;

    function attempt(code, from, to, n) {
        stop?.();
        const here = () => { // where no other thread is allowed
            try { return sample(new Function('x', code), from, to, n); }
            catch (e) { return { error: e.message }; }
        };
        return new Promise(done => {
            const end = (result, kill) => {
                clearTimeout(timer);
                stop = null;
                if (kill) { worker?.terminate(); worker = null; }
                done(result);
            };
            const timer = setTimeout(() => end({ slow: true, error: 'It never ends' }, true), 1000);
            stop = () => end(null, true);
            try {
                worker ||= new Worker(URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' })));
                worker.onmessage = e => end(e.data);
                worker.onerror = () => end(here(), true);
                worker.postMessage({ code, from, to, n });
            } catch (e) {
                end(here(), true);
            }
        });
    }

    // ---- The words for a function in code ----

    // Its name when it comes from the gallery, what it gives back when that is all it does
    function label(code) {
        const preset = presetOf(code);
        if (preset) return preset.name;
        const only = code.replace(/\/\/.*$/gm, '').trim().match(/^return\s+([^;\n]+);?$/);
        return only ? only[1] : '{ … }';
    }

    // A formula written as code
    const SAME = { ln: 'log', log: 'log', nthRoot: null };
    function fromFormula(text) {
        const write = (node, options) => {
            const args = () => node.args.map(arg => arg.toString(options));
            if (node.isConstantNode) return String(node.value);
            if (node.isSymbolNode) return { pi: 'Math.PI', e: 'Math.E' }[node.name] || node.name;
            if (node.isOperatorNode && node.fn === 'pow') {
                const [a, b] = args();
                return b === '(1 / 3)' ? `Math.cbrt(${a})` : /^[\w.]+$|^\(.*\)$|^Math\.\w+\([^()]*\)$/.test(a) ? `${a} ** ${b}` : `(${a}) ** ${b}`;
            }
            if (node.isOperatorNode && node.fn === 'unaryMinus') return args()[0].includes('**') ? `-(${args()[0]})` : `-${args()[0]}`;
            if (node.isOperatorNode && args().length === 2) return args().join(` ${node.op} `);
            if (node.isFunctionNode) {
                const name = node.name in SAME ? SAME[node.name] : node.name;
                if (typeof Math[name] !== 'function' || (name === 'log' && node.args.length > 1)) throw new Error(name);
                return `Math.${name}(${args().join(', ')})`;
            }
        };
        try {
            const code = `return ${math.parse(text).toString({ handler: write })};`;
            new Function('x', code);
            return code;
        } catch (e) {
            return 'return x;';
        }
    }

    // ---- The editor ----

    let editing = null, opened = '', shown = null, before = null, result = Promise.resolve(null), waiting = null;

    const escape = text => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const WORDS = /(\/\/.*|\/\*[\s\S]*?\*\/)|('[^'\n]*'|"[^"\n]*"|`[^`]*`)|\b(return|const|let|var|if|else|for|while|do|break|continue|function|new|of|in|typeof|switch|case|true|false|null|undefined|NaN|Infinity)\b|\b(\d[\w.]*)|\b(x)\b/g;
    const paint = code => {
        let html = '', last = 0;
        for (const match of code.matchAll(WORDS)) {
            const kind = ['note', 'text', 'word', 'number', 'x'][match.slice(1).findIndex(Boolean)];
            html += escape(code.slice(last, match.index)) + `<i class="${kind}">${escape(match[0])}</i>`;
            last = match.index + match[0].length;
        }
        return html + escape(code.slice(last)) + '\n ';
    };

    const interval = code => presetOf(code)?.view || [0, stage.w].map(px => pxToLogicX(px, State.view.scaleInput, State.view.offsetIn));

    // After each change: the colors at once, the curve a moment later
    function refresh(delay = 200) {
        const code = $('code-text').value, preset = presetOf(code);
        $('code-paint').innerHTML = paint(code);
        $('code-name').textContent = preset ? ` = ${preset.name}` : '';
        document.querySelectorAll('.code-card').forEach((card, i) => {
            card.classList.toggle('active', PRESETS[i] === preset);
            card.setAttribute('aria-pressed', PRESETS[i] === preset);
        });
        clearTimeout(waiting);
        waiting = setTimeout(preview, delay);
    }

    function preview() {
        clearTimeout(waiting);
        const code = $('code-text').value, [from, to] = interval(code);
        result = attempt(code, from, to, 640).then(answer => {
            if (!answer) return null; // another one has started
            $('code-error').textContent = answer.error || '';
            show($('code-error'), Boolean(answer.error));
            $('code-curve').classList.toggle('off', !answer.ys);
            if (answer.ys) {
                before = shown && mixed(Motion.get('code'));
                shown = { ...answer, from, to };
                Motion.set('code', before ? 0 : 1);
                Motion.aim('code', 1);
                wake();
                frame();
            }
            return { ...answer, code };
        });
    }

    // The old curve becomes the new one
    function mixed(t) {
        if (!before || t === 1) return shown;
        const mix = (a, b) => isNaN(a) ? b : a + (b - a) * t;
        return { ...shown, low: mix(before.low, shown.low), high: mix(before.high, shown.high), ys: shown.ys.map((y, i) => mix(before.ys[i], y)) };
    }

    function frame() {
        drawPreview();
        if (Motion.get('code') < 1 && editing) requestAnimationFrame(frame);
    }

    // The path of a curve: a jump lifts the pen
    function trace(pen, { ys, jumps, low, high }, w, h, space) {
        const Y = y => Math.max(-h, Math.min(2 * h, h - space - (y - low) / (high - low) * (h - 2 * space)));
        ys.forEach((y, i) => {
            if (isNaN(y)) return;
            const x = i / (ys.length - 1) * w;
            if (jumps[i] || isNaN(ys[i - 1])) pen.moveTo(x, Y(y));
            pen.lineTo(x + 0.01, Y(y));
        });
        return Y;
    }

    function drawPreview() {
        const canvas = $('code-curve'), w = canvas.clientWidth, h = canvas.clientHeight, ratio = devicePixelRatio || 1;
        if (!shown || !w) return;
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
            canvas.width = Math.round(w * ratio);
            canvas.height = Math.round(h * ratio);
        }
        const c = canvas.getContext('2d'), now = mixed(Motion.get('code')), { from, to } = now;
        c.setTransform(ratio, 0, 0, ratio, 0, 0);
        c.clearRect(0, 0, w, h);
        c.lineCap = c.lineJoin = 'round';

        const curve = new Path2D(), Y = trace(curve, now, w, h, 22), X = x => (x - from) / (to - from) * w;
        const V = y => now.low + (h - 22 - y) / (h - 44) * (now.high - now.low);
        const lines = (a, b, size) => {
            const step = calculateStep(b - a, size), list = [];
            for (let i = Math.ceil(a / step); i <= b / step; i++) list.push([i * step, tickText(i * step, step)]);
            return list;
        };
        const line = (x1, y1, x2, y2, color) => {
            c.strokeStyle = color;
            c.lineWidth = 1;
            c.beginPath();
            c.moveTo(x1, y1);
            c.lineTo(x2, y2);
            c.stroke();
        };
        c.font = '10px "Space Mono"';
        const number = (text, x, y) => {
            c.lineWidth = 4;
            c.strokeStyle = getThemeColor('bg');
            c.strokeText(text, x, y);
            c.fillStyle = getThemeColor('muted');
            c.fillText(text, x, y);
        };
        const numbers = []; // above all the lines
        lines(from, to, w * 1.4).forEach(([v, text]) => {
            const x = Math.round(X(v)) + 0.5;
            line(x, 0, x, h, getThemeColor(v ? 'grid-faint' : 'axis-moving'));
            if (x > 44 && x < w - 14) numbers.push(['center', text, x, h - 7]);
        });
        lines(V(h), V(0), h * 1.6).forEach(([v, text]) => {
            const y = Math.round(Y(v)) + 0.5;
            line(0, y, w, y, getThemeColor(v ? 'grid-faint' : 'axis-moving'));
            if (y > 14 && y < h - 20) numbers.push(['left', text, 8, y + 3]);
        });
        numbers.forEach(([align, ...rest]) => { c.textAlign = align; number(...rest); });
        c.strokeStyle = State.functions[editing]?.color || getThemeColor('text');
        c.lineWidth = 1.75;
        c.stroke(curve);
    }

    // A new text that can be undone with the keyboard
    function write(text) {
        const field = $('code-text');
        const keyboard = matchMedia('(hover: hover)').matches;
        if (keyboard) {
            field.focus({ preventScroll: true });
            field.select();
        }
        if (!keyboard || !document.execCommand('insertText', false, text)) field.value = text;
        field.setSelectionRange(0, 0);
        document.querySelector('.code-field').scrollTo(0, 0);
        refresh(0);
    }

    function buildGallery() {
        const gallery = $('code-gallery');
        if (gallery.children.length) return;
        PRESETS.forEach(({ name, note, view, code }) => {
            let d = '';
            const pen = ['moveTo', 'lineTo'].reduce((all, way) => ({ ...all, [way]: (x, y) => { d += `${way[0].toUpperCase()}${x.toFixed(1)} ${y.toFixed(1)}`; } }), {});
            trace(pen, sample(new Function('x', code), ...view, 192), 96, 44, 5);
            const card = document.createElement('button');
            card.className = 'code-card';
            card.dataset.tip = note;
            card.innerHTML = `<svg viewBox="0 0 96 44" aria-hidden="true"><path d="${d}"/></svg><span>${name}</span>`;
            card.addEventListener('click', () => {
                write(code);
                card.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: Motion.still() ? 'auto' : 'smooth' });
            });
            gallery.appendChild(card);
        });
    }

    function open(key) {
        const func = State.functions[key];
        buildGallery();
        editing = key;
        opened = func.isJS ? func.jsCode : fromFormula(func.expr);
        shown = before = null;
        const modal = $('code-modal');
        modal.style.setProperty('--func-color', func.color);
        $('code-title').textContent = `${nameOf(key)}(x)`;
        $('code-text').value = opened;
        show($('code-error'), false);
        show(modal, true);
        refresh(0);
        $('code-gallery').scrollTo(0, 0);
        const chosen = document.querySelector('.code-card.active');
        if (chosen) $('code-gallery').scrollTo(chosen.offsetLeft - $('code-gallery').offsetLeft - 60, 0);
        if (matchMedia('(hover: hover)').matches) $('code-text').focus({ preventScroll: true });
    }

    function leave() {
        editing = null;
        stop?.();
        show($('code-modal'), false);
        document.activeElement?.blur();
    }

    // Nothing changed: it stays a formula if it was one. What never ends is not taken
    async function close() {
        const key = editing, code = $('code-text').value;
        if (!key) return;
        if (code === opened) return leave();
        preview();
        const answer = await result;
        if (!answer || answer.slow || editing !== key) return;
        setCode(key, code);
        leave();
    }

    function init() {
        const field = $('code-text'), modal = $('code-modal');
        ['f', 'g', 'h'].forEach(key => {
            $(`code-${key}`).addEventListener('click', e => { e.stopPropagation(); open(key); });
            const input = $(`input-${key}`);
            input.addEventListener('click', () => { if (State.functions[key].isJS) open(key); });
            input.addEventListener('keydown', e => { if (e.key === 'Enter' && State.functions[key].isJS) open(key); });
        });
        field.addEventListener('input', () => refresh());
        field.addEventListener('keydown', e => {
            if (e.key === 'Tab' && !e.shiftKey) {
                e.preventDefault();
                document.execCommand('insertText', false, '    ');
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) close();
            else if (e.key === 'Enter') { // the next line starts where this one does
                e.preventDefault();
                const line = field.value.slice(0, field.selectionStart).split('\n').pop();
                document.execCommand('insertText', false, '\n' + line.match(/^ */)[0] + (/[{[(]$/.test(line) ? '    ' : ''));
            }
        });
        $('code-done').addEventListener('click', close);
        $('code-formula').addEventListener('click', () => { setCode(editing, null); leave(); });
        modal.addEventListener('pointerdown', e => { if (e.target === modal) close(); });
        new ResizeObserver(() => editing && drawPreview()).observe($('code-curve'));
    }

    return { PRESETS, init, open, close, label, presetOf };
})();
