// dynagraph main.js

const State = {
    functions: {
        f: { enabled: true, expr: 'x + 1', isJS: false, jsCode: 'return x + 1;', color: '#1484e6', compiled: null, name: 'f', trace: false, sampling: false },
        g: { enabled: true, expr: 'x^2 / 2', isJS: false, jsCode: 'return (x * x) / 2;', color: '#d81b60', compiled: null, name: 'g', trace: false, sampling: false },
        h: { expr: 'sin(x)', isJS: false, jsCode: 'return Math.sin(x);', color: '#80e535', compiled: null, name: 'h' } // composition
    },
    // Harmonious predefined palette
    palette: [
        '#1484e6', '#e64a19', '#4caf50', '#9c27b0',
        '#ffb300', '#00bcd4', '#e91e63', '#607d8b'
    ],
    inputs: {
        f: 1.0, // Initial input pos
        g: 1.0
    },
    linkInputs: false,
    options: {
        darkMode: window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches,
        sampling: false,
        samplingDensity: 10,
        samplingExactInterval: null,
        samplingStartVal: null,
        samplingEndVal: null,
        advancedInput: false,
        traceOpacity: 0.5,
        sampleOpacity: 0.5,
        traceLength: 200,
        dragPanActive: false,
        dist12: 150,
        dist23: 150,
        spacingSet: false, // false: the axes use the room there is
        animations: true,
        compose: 'off', // 'off', 'h' (h of f and of g), 'gf' (g of f), 'fg' (f of g)
        compConnection: '2_to_3', // '2_to_3', '1_to_3', 'both'
        cartesianMode: false,
        fullLabels: true
    },
    cartesianDimensions: {
        fg: { w: 220, h: 220 },
        h: { w: 220, h: 220 }
    },
    view: {
        scaleInput: 40,
        scaleF: 40,
        scaleG: 40,
        scaleH: 40,
        offsetIn: 0,
        offsetOut: 0,
        offsetComp: 0,
        offsetY: 0
    },
    scrollState: {
        activeAxes: [],
        timer: null
    },
    traces: {
        f: [], // array of {in, out}
        g: [],
        h_f: [], // composition f->h
        h_g: []  // composition g->h
    },
    dragState: {
        active: false,
        target: null, // 'f' or 'g' or null
        axisTarget: null, // for resizing/panning
        startX: 0,
        startInput: 0,
        isShift: false
    },
    selectedFunction: 'f',
    hoverState: {
        x: 0,
        y: 0,
        target: null,
        axisTarget: null,
        spacingTarget: null
    },
    cartDragState: {
        active: false,
        hover: null, // the result of getCartesianHoverTarget
        startX: 0, startY: 0, startW: 0, startH: 0,
        startScaleX: 0, startScaleY: 0
    },
    cartPinchState: {
        active: false
    },
    pinchState: {
        active: false,
        initialDist: 0,
        initialScale: 0,
        initialSpacing: 0,
        axisTarget: null,
        spacingTarget: null,
        isVertical: false
    }
};

let canvas, ctx, pulseCanvas, pulseCtx;

// Composition: which function takes its input from the first axis, and which one comes second
const INNER = { gf: 'f', fg: 'g' };
const OUTER = { h: 'h', gf: 'g', fg: 'f' };
const innerKey = () => INNER[State.options.compose] || null;
const outerKey = () => OUTER[State.options.compose] || null;
const startsAt = key => State.functions[key].enabled && (!innerKey() || innerKey() === key);
const hasThirdAxis = () => Boolean(outerKey()) && (startsAt('f') || startsAt('g'));

// The axes of a graph. The first one goes from x to f(x) and g(x). The second one goes from there to h, or from x
// straight to g(f(x)) when one function feeds the other
const KEYS = { input: ['scaleInput', 'offsetIn'], output: ['scaleF', 'offsetOut'], comp: ['scaleH', 'offsetComp'] };
const graphAxes = first => first ? ['input', 'output'] : [shownInner ? 'input' : 'output', 'comp'];
function graphKeys(first) {
    const [x, y] = graphAxes(first).map(name => KEYS[name]);
    return { scaleX: x[0], offsetX: x[1], scaleY: y[0], offsetY: y[1] };
}

const nameOf = key => State.functions[key].name || key;
const isSelected = key => key !== 'h' && (innerKey() ? key === innerKey() : State.linkInputs || key === State.selectedFunction);

// The chain before its order changed: the new one starts from there
let was = null;

function setCompose(mode) {
    const first = innerKey() || (outerKey() && INNER[mode] && startsAt(INNER[mode]) ? INNER[mode] : null);
    const before = first && { first, then: outerKey() };
    State.options.compose = mode;
    if (innerKey()) {
        State.functions.f.enabled = State.functions.g.enabled = true;
        State.selectedFunction = innerKey();
        if (before) {
            Motion.stopGlide(State.inputs);
            State.inputs[innerKey()] = State.inputs[first]; // the same x, in the other order
            was = before;
            Motion.set('swap', 1 - Motion.get('swap'));
            const changed = before.then === 'h' ? '#cartesian-canvas-h, .composed > *' : '.composed > *, .func-live-val, .func-live-val-stack';
            if (!Motion.still()) document.querySelectorAll(changed).forEach(el => el.animate({ opacity: [0, 1] }, { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }));
        }
    }
    clearTraces();
    updateUIFromState();
    wake();
}

const wide = window.matchMedia('(max-height: 500px) and (min-width: 560px)'); // a phone on its side

// A button that is on or off, and the words that go with it
function press(id, on, label) {
    const button = document.getElementById(id);
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', on);
    if (label) button.setAttribute('aria-label', label);
}

function show(element, on) {
    element.classList.toggle('gone', !on);
}

// g(f(x)) written out, when both are formulas
function composedFormula() {
    const inner = State.functions[innerKey()];
    const outer = State.functions[outerKey()];
    if (inner.isJS || outer.isJS) return '(JS)';
    try {
        const inside = math.parse(inner.expr);
        const wrapped = inside.isSymbolNode || inside.isConstantNode ? inside : new math.ParenthesisNode(inside);
        return math.parse(outer.expr).transform(node => node.isSymbolNode && node.name === 'x' ? wrapped : node).toString().replace(/ \^ /g, '^');
    } catch (e) {
        return '';
    }
}

function withAlpha(hex, alpha) {
    return hex.slice(0, 7) + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

function setIcon(svg, name) {
    svg.firstElementChild.setAttribute('href', `#i-${name}`);
}

function shadeColor(color, percent) {
    let R = parseInt(color.substring(1, 3), 16);
    let G = parseInt(color.substring(3, 5), 16);
    let B = parseInt(color.substring(5, 7), 16);

    R = parseInt(R * (100 + percent) / 100);
    G = parseInt(G * (100 + percent) / 100);
    B = parseInt(B * (100 + percent) / 100);

    R = (R < 255) ? R : 255;
    G = (G < 255) ? G : 255;
    B = (B < 255) ? B : 255;

    let RR = ((R.toString(16).length == 1) ? "0" + R.toString(16) : R.toString(16));
    let GG = ((G.toString(16).length == 1) ? "0" + G.toString(16) : G.toString(16));
    let BB = ((B.toString(16).length == 1) ? "0" + B.toString(16) : B.toString(16));

    return "#" + RR + GG + BB;
}

function mixColors(color1, color2, weight = 0.5) {
    let r1 = parseInt(color1.substring(1, 3), 16);
    let g1 = parseInt(color1.substring(3, 5), 16);
    let b1 = parseInt(color1.substring(5, 7), 16);

    let r2 = parseInt(color2.substring(1, 3), 16);
    let g2 = parseInt(color2.substring(3, 5), 16);
    let b2 = parseInt(color2.substring(5, 7), 16);

    let R = Math.round(r1 * weight + r2 * (1 - weight));
    let G = Math.round(g1 * weight + g2 * (1 - weight));
    let B = Math.round(b1 * weight + b2 * (1 - weight));

    let RR = ((R.toString(16).length == 1) ? "0" + R.toString(16) : R.toString(16));
    let GG = ((G.toString(16).length == 1) ? "0" + G.toString(16) : G.toString(16));
    let BB = ((B.toString(16).length == 1) ? "0" + B.toString(16) : B.toString(16));
    return "#" + RR + GG + BB;
}

let saveTimeout = null;
let savedText = '';
function scheduleSave() {
    if (!saveTimeout) {
        saveTimeout = setTimeout(() => {
            saveState();
            saveTimeout = null;
        }, 500);
    }
}

function saveState() {
    const s = {
        options: State.options, view: State.view, inputs: State.inputs, linkInputs: State.linkInputs,
        cartesianDimensions: State.cartesianDimensions,
        functions: {
            f: { enabled: State.functions.f.enabled, expr: State.functions.f.expr, color: State.functions.f.color, name: State.functions.f.name, trace: State.functions.f.trace, sampling: State.functions.f.sampling, isJS: State.functions.f.isJS, jsCode: State.functions.f.jsCode },
            g: { enabled: State.functions.g.enabled, expr: State.functions.g.expr, color: State.functions.g.color, name: State.functions.g.name, trace: State.functions.g.trace, sampling: State.functions.g.sampling, isJS: State.functions.g.isJS, jsCode: State.functions.g.jsCode },
            h: { expr: State.functions.h.expr, color: State.functions.h.color, name: State.functions.h.name, isJS: State.functions.h.isJS, jsCode: State.functions.h.jsCode }
        }
    };
    const text = JSON.stringify(s);
    if (text === savedText) return;
    savedText = text;
    localStorage.setItem('dynagraph_state', text);
}

function loadState() {
    const saved = localStorage.getItem('dynagraph_state');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            Object.assign(State.options, parsed.options);
            if (!parsed.options.compose) { // saved by an earlier version
                State.options.compose = parsed.functions.h?.enabled ? 'h' : 'off';
                State.options.spacingSet = parsed.options.dist12 !== 150 || parsed.options.dist23 !== 150;
                State.options.animations = true;
            }
            Object.assign(State.view, parsed.view);
            Object.assign(State.inputs, parsed.inputs);
            if (parsed.cartesianDimensions) {
                State.cartesianDimensions.fg = { ...parsed.cartesianDimensions.fg };
                State.cartesianDimensions.h = { ...parsed.cartesianDimensions.h };
            }
            State.linkInputs = parsed.linkInputs;
            ['f', 'g', 'h'].forEach(k => {
                if (parsed.functions[k]) Object.assign(State.functions[k], parsed.functions[k]);
            });
        } catch (e) { console.error("Failed to load state", e); }
    }
}

function updateUIFromState() {
    ['f', 'g', 'h'].forEach(k => {
        const mathInput = document.getElementById(`input-${k}`);
        if (mathInput) {
            if (State.functions[k].isJS) {
                mathInput.value = '(JS)';
                mathInput.disabled = true;
            } else {
                if (document.activeElement !== mathInput) mathInput.value = State.functions[k].expr;
                mathInput.disabled = false;
            }
        }
        const codeBtn = document.getElementById(`code-${k}`);
        if (codeBtn) {
            if (State.options.advancedInput) {
                codeBtn.classList.remove('hidden');
                codeBtn.classList.toggle('active', State.functions[k].isJS);
            } else {
                codeBtn.classList.add('hidden');
                codeBtn.classList.remove('active');
            }
        }
        const nameEl = document.getElementById(`name-${k}`);
        if (nameEl && document.activeElement !== nameEl) nameEl.value = State.functions[k].name;

        const box = document.getElementById(`box-${k}`);
        const visIcon = document.getElementById(`vis-icon-${k}`);
        if (box) {
            const color = k === 'h' && innerKey() ? State.functions[outerKey()].color : State.functions[k].color;
            box.style.setProperty('--func-color', color);
            if (k === 'h') box.style.setProperty('--func-from', innerKey() ? State.functions[innerKey()].color : color);
            if (visIcon) {
                visIcon.style.color = State.functions[k].color;
                box.classList.toggle('off', !State.functions[k].enabled);
                setIcon(visIcon, State.functions[k].enabled ? 'visibility' : 'visibility_off');
            }
            box.classList.toggle('selected', isSelected(k));
        }

        if (k !== 'h') {
            press(`trace-${k}`, State.functions[k].trace);
            press(`samp-${k}`, State.functions[k].sampling);
            document.documentElement.style.setProperty(`--color-${k}`, State.functions[k].color);
        }
    });

    // Composition
    const inner = innerKey();
    const boxH = document.getElementById('box-h');
    boxH.classList.toggle('is-composed', Boolean(inner));
    boxH.classList.toggle('off', !outerKey());
    if (inner) {
        document.getElementById('composed-name').textContent = `${nameOf(outerKey())}(${nameOf(inner)}(x)) =`;
        document.getElementById('composed-formula').textContent = composedFormula();
        document.getElementById('code-h').classList.add('hidden');
    }
    // What would do nothing is not there
    const apply = (id, on) => {
        show(document.getElementById(id), on);
        document.getElementById(id).inert = !on;
    };
    apply('sync-group', !inner);
    apply('cartesian-size-group', State.options.cartesianMode);
    apply('connection-group', hasThirdAxis());
    Wires.update();

    press('btn-sync', State.linkInputs, State.linkInputs ? 'The two inputs move together' : 'Each input moves on its own');
    press('btn-drag-pan', State.options.dragPanActive);
    document.body.classList.toggle('drag-pan-active', State.options.dragPanActive);
    press('btn-toggle-dark', false, State.options.darkMode ? 'Light' : 'Dark');
    setIcon(document.querySelector('#btn-toggle-dark .icon'), State.options.darkMode ? 'dark_mode' : 'light_mode');
    document.querySelector('meta[name="theme-color"]').content = COLORS[State.options.darkMode ? 'dark' : 'light'].bg;
    press('btn-toggle-anim', State.options.animations);
    press('btn-toggle-labels', State.options.fullLabels);

    // Graphs
    press('btn-toggle-cartesian', State.options.cartesianMode);
    show(document.getElementById('cartesian-container'), State.options.cartesianMode);
    show(document.getElementById('cartesian-box-h'), hasThirdAxis());
    document.querySelector('.canvas-wrapper').classList.toggle('graphs-on', State.options.cartesianMode);

    const ways = document.getElementById('comp-connection-type');
    [...ways.children].forEach((btn, i) => {
        const on = btn.dataset.val === State.options.compConnection;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on);
        if (on) ways.style.setProperty('--at', i);
    });
    document.getElementById('limit-out-name').textContent = inner ? nameOf(inner) : ['f', 'g'].filter(startsAt).map(nameOf).join(' ') || 'f';
    document.getElementById('limit-comp-name').textContent = nameOf(outerKey() || 'h');
    document.getElementById('sampling-density').value = State.options.samplingDensity;
    paintSliders();
    wake();

    applyCartesianDimensions();
}

function applyCartesianDimensions() {
    const { fg, h, isCustom } = State.cartesianDimensions;
    Object.entries({ fg, h }).forEach(([k, size]) => {
        const box = document.getElementById(`cartesian-box-${k}`);
        box.style.setProperty('--cart-w', `${size.w}px`);
        box.style.setProperty('--cart-h', `${size.h}px`);
    });
    document.querySelector('.canvas-wrapper').style.setProperty('--graphs-w', `${fg.w + (hasThirdAxis() ? h.w + 16 : 0)}px`);
    show(document.getElementById('btn-reset-cart-size'), isCustom || Math.abs(fg.w - 220) > 1);
    const slider = document.getElementById('cartesian-size');
    if (document.activeElement !== slider || Motion.gliding(fg)) slider.value = fg.w;
    paintSliders();
    resizeCanvas();
}

// The part of a slider that is filled
function paintSliders() {
    document.querySelectorAll('input[type="range"]').forEach(el => {
        el.style.setProperty('--part', (el.value - el.min) / (el.max - el.min));
    });
}

// Initialization
function init() {
    canvas = document.getElementById('dynagraph-canvas');
    ctx = canvas.getContext('2d');
    pulseCanvas = document.getElementById('pulse-canvas');
    pulseCtx = pulseCanvas.getContext('2d');

    loadState();
    document.body.classList.toggle('dark-mode', State.options.darkMode);
    document.body.classList.toggle('animations-enabled', State.options.animations);

    initUI();
    initTips();
    compileMath();
    updateUIFromState();
    resizeCanvas();
    new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
    watchForChanges();

    // Everything comes in together, once the letters are there: first the axes, then the arrows and the boxes
    Promise.race([document.fonts.ready, new Promise(done => setTimeout(done, 1500))]).then(() => {
        introStart = performance.now();
        updateMobileLayout();
        document.body.classList.replace('waiting', 'entering');
        setTimeout(() => document.body.classList.remove('entering'), 2000);
        wake();
    });
}

// The words of a button come up when the mouse rests on it, or when the keyboard gets to it
function initTips() {
    const tip = document.getElementById('tip');
    const NAMED = 'button[aria-label], a[aria-label], [data-tip]';
    let timer = null;
    let over = null;

    const hide = () => {
        clearTimeout(timer);
        over = null;
        show(tip, false);
    };
    const ask = (element, delay) => {
        if (element === over) return;
        hide();
        if (!element) return;
        over = element;
        timer = setTimeout(() => {
            if (!element.isConnected || !element.checkVisibility?.({ visibilityProperty: true })) return;
            tip.textContent = element.dataset.tip || element.getAttribute('aria-label');
            const box = element.getBoundingClientRect();
            const left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, box.left + box.width / 2 - tip.offsetWidth / 2));
            const above = box.top - tip.offsetHeight - 8;
            tip.style.left = `${left}px`;
            tip.style.top = `${above > 4 ? above : box.bottom + 8}px`;
            show(tip, true);
        }, delay);
    };
    document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') ask(e.target.closest?.(NAMED) || null, 450); });

    // With a finger: hold a button to read what it does. Then letting go does not press it
    let held = null;
    document.addEventListener('pointerdown', e => {
        hide();
        held = null;
        const element = e.target.closest?.(NAMED);
        if (e.pointerType === 'mouse' || !element || e.target.matches('input') || element.id.startsWith('vis-')) return; // that one opens the colors
        held = { x: e.clientX, y: e.clientY };
        ask(element, 450);
    }, { capture: true, passive: true });
    document.addEventListener('pointermove', e => {
        if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 14) hide();
    }, { passive: true });
    document.addEventListener('pointerup', () => {
        if (!held) return;
        held.read = !tip.classList.contains('gone');
        if (held.read) timer = setTimeout(hide, 1200);
        else hide();
    });
    document.addEventListener('pointercancel', hide);
    document.addEventListener('contextmenu', e => { if (held && over) e.preventDefault(); });
    document.addEventListener('click', e => {
        if (held?.read) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        held = null;
    }, true);

    document.addEventListener('focusin', e => { if (e.target.matches(':focus-visible') && e.target.matches(NAMED)) ask(e.target, 0); });
    ['focusout', 'keydown', 'wheel'].forEach(type => document.addEventListener(type, () => { if (!held?.read) hide(); }, { capture: true, passive: true }));
    document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });

    // The lights of the page and those of the canvas follow the same clock
    document.addEventListener('animationstart', e => {
        if (e.animationName !== 'step' && e.animationName !== 'run') return;
        e.target.getAnimations().forEach(a => { if (a.animationName === e.animationName) a.startTime = 0; });
    });
}

// Whatever the hand does may change the graph
function watchForChanges() {
    const always = ['mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click', 'dblclick', 'input', 'change', 'keydown', 'keyup'];
    always.forEach(type => window.addEventListener(type, wake, { capture: true, passive: true }));
    window.addEventListener('mousemove', e => {
        const { dragState, cartDragState, hoverState } = State;
        if (dragState.active || cartDragState.active || hoverState.target || hoverState.axisTarget || cartDragState.hover || e.target.closest?.('.canvas-wrapper')) wake();
    }, { capture: true, passive: true });
}

// Mobile Expand Toggles Logic
const measuring = document.createElement('canvas').getContext('2d');
function updateMobileLayout() {
    const getTextWidth = (text, font) => {
        measuring.font = font;
        return measuring.measureText(text).width;
    };

    document.querySelectorAll('.function-box').forEach(box => {
        const mathInput = box.querySelector('.math-input');
        const nameInput = box.querySelector('.name-input');

        let mathW = 120;
        if (mathInput) {
            const style = window.getComputedStyle(mathInput);
            const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            mathW = getTextWidth(mathInput.value || mathInput.placeholder || '', font);
            mathInput.style.width = `${mathW + 8}px`; // Add small padding buffer
        }

        let nameW = 14;
        if (nameInput) {
            const style = window.getComputedStyle(nameInput);
            const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            nameW = getTextWidth(nameInput.value || nameInput.placeholder || '', font);
            nameInput.style.width = `${nameW + 4}px`;
        }

        const controlsWidth = box.querySelector('.func-controls').offsetWidth;

        // Sum up the required width for everything before the controls:
        // drag-handle = ~24px
        // gaps/padding inside func-main-content = ~36px
        // ' (x) = ' text = ~45px
        // Total fixed overhead ~105px
        const fixedOverhead = 105;
        const totalRequired = mathW + nameW + fixedOverhead + controlsWidth;

        if (totalRequired > box.clientWidth) {
            box.classList.add('compact-mode');
        } else {
            box.classList.remove('compact-mode');
            box.classList.remove('expanded');
        }
    });

    Wires.draw();
}

function fitCanvas(element, context, w, h) {
    const ratio = window.devicePixelRatio;
    const width = Math.round(w * ratio);
    const height = Math.round(h * ratio);
    if (element.width === width && element.height === height) return false;
    element.width = width;
    element.height = height;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return true;
}

function resizeCanvas() {
    updateMobileLayout();
    const parent = canvas.parentElement;
    stage.w = parent.clientWidth;
    stage.h = parent.clientHeight;
    let emptied = fitCanvas(canvas, ctx, stage.w, stage.h);
    fitCanvas(pulseCanvas, pulseCtx, stage.w, stage.h);

    stage.graphs = 0;
    document.querySelectorAll('.cartesian-box').forEach(box => {
        const graph = box.querySelector('canvas');
        if (!box.clientWidth) return;
        emptied = fitCanvas(graph, graph.getContext('2d'), box.clientWidth, box.clientHeight) || emptied;
        if (!wide.matches && !box.classList.contains('gone')) stage.graphs = Math.max(stage.graphs, box.parentElement.offsetTop + box.offsetHeight);
    });
    if (emptied && introStart !== null) draw(); // now, or it would be empty for a frame
    wake();
}

function pxToLogicX_global(px, scale, offset) {
    return (px - stage.w / 2 - offset) / scale;
}

function syncStateToLimitsUI() {
    const dynaW = stage.w;
    if (!dynaW) return;

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el && el.value !== String(val)) {
            el.value = val;
        }
    };

    setVal('limit-in-min', pxToLogicX_global(0, State.view.scaleInput, State.view.offsetIn).toFixed(2));
    setVal('limit-in-max', pxToLogicX_global(dynaW, State.view.scaleInput, State.view.offsetIn).toFixed(2));

    setVal('limit-out-min', pxToLogicX_global(0, State.view.scaleF, State.view.offsetOut).toFixed(2));
    setVal('limit-out-max', pxToLogicX_global(dynaW, State.view.scaleF, State.view.offsetOut).toFixed(2));

    setVal('limit-comp-min', pxToLogicX_global(0, State.view.scaleH, State.view.offsetComp).toFixed(2));
    setVal('limit-comp-max', pxToLogicX_global(dynaW, State.view.scaleH, State.view.offsetComp).toFixed(2));

    setVal('trace-length-input', State.options.traceLength);
    setVal('trace-opacity-slider', State.options.traceOpacity);
    setVal('sample-opacity-slider', State.options.sampleOpacity);

    setVal('sample-start-input', State.options.samplingStartVal !== null ? State.options.samplingStartVal : '');
    setVal('sample-end-input', State.options.samplingEndVal !== null ? State.options.samplingEndVal : '');
    setVal('sample-interval-input', State.options.samplingExactInterval !== null ? State.options.samplingExactInterval : '');

    paintSliders();

    const advToggle = document.getElementById('toggle-advanced-input');
    if (advToggle && document.activeElement !== advToggle && advToggle.checked !== State.options.advancedInput) {
        advToggle.checked = State.options.advancedInput;
    }
}

function applyLimitFromUI(minId, maxId, scaleKey, offsetKey) {
    const dynaW = stage.w;
    const minVal = parseFloat(document.getElementById(minId).value);
    const maxVal = parseFloat(document.getElementById(maxId).value);
    if (!isNaN(minVal) && !isNaN(maxVal) && maxVal > minVal) {
        State.view[scaleKey] = dynaW / (maxVal - minVal);
        State.view[offsetKey] = - (dynaW / 2) - minVal * State.view[scaleKey];
    }
}

function initTuneMenu() {
    const tuneBtn = document.getElementById('btn-tune-in-settings');
    const advancedTuneOptions = document.getElementById('advanced-tune-options');

    if (tuneBtn && advancedTuneOptions) {
        tuneBtn.addEventListener('click', () => {
            const open = advancedTuneOptions.classList.contains('gone');
            show(advancedTuneOptions, open);
            press('btn-tune-in-settings', open);
            if (open) syncStateToLimitsUI();
        });

        const limitInputs = ['limit-in-min', 'limit-in-max', 'limit-out-min', 'limit-out-max', 'limit-comp-min', 'limit-comp-max'];
        limitInputs.forEach(id => {
            document.getElementById(id).addEventListener('change', () => {
                applyLimitFromUI('limit-in-min', 'limit-in-max', 'scaleInput', 'offsetIn');
                applyLimitFromUI('limit-out-min', 'limit-out-max', 'scaleF', 'offsetOut');
                applyLimitFromUI('limit-comp-min', 'limit-comp-max', 'scaleH', 'offsetComp');
                scheduleSave();
            });
        });

        document.getElementById('trace-length-input').addEventListener('change', (e) => {
            State.options.traceLength = parseInt(e.target.value) || 200;
            scheduleSave();
        });
        document.getElementById('trace-opacity-slider').addEventListener('input', (e) => {
            State.options.traceOpacity = parseFloat(e.target.value);
            scheduleSave();
        });
        document.getElementById('sample-opacity-slider').addEventListener('input', (e) => {
            State.options.sampleOpacity = parseFloat(e.target.value);
            scheduleSave();
        });

        document.getElementById('sample-start-input').addEventListener('change', (e) => {
            State.options.samplingStartVal = e.target.value !== '' ? parseFloat(e.target.value) : null;
            scheduleSave();
        });
        document.getElementById('sample-end-input').addEventListener('change', (e) => {
            State.options.samplingEndVal = e.target.value !== '' ? parseFloat(e.target.value) : null;
            scheduleSave();
        });
        document.getElementById('sample-interval-input').addEventListener('change', (e) => {
            State.options.samplingExactInterval = parseFloat(e.target.value) > 0 ? parseFloat(e.target.value) : null;
            scheduleSave();
        });

        document.getElementById('toggle-advanced-input').addEventListener('change', (e) => {
            State.options.advancedInput = e.target.checked;
            if (!State.options.advancedInput) {
                ['f', 'g', 'h'].forEach(key => {
                    State.functions[key].isJS = false;
                });
                compileMath();
            }
            updateUIFromState();
            syncStateToLimitsUI();
            scheduleSave();
        });
    }

    // Advanced JS Modal
    let editingJSKey = null;
    const jsModal = document.getElementById('js-editor-modal');
    const jsTextarea = document.getElementById('js-editor-textarea');

    ['f', 'g', 'h'].forEach(key => {
        const codeBtn = document.getElementById(`code-${key}`);
        if (codeBtn) {
            codeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                editingJSKey = key;
                jsTextarea.value = State.functions[key].jsCode || `return ${State.functions[key].expr};`;
                const title = document.getElementById('js-editor-title');
                title.textContent = `${nameOf(key)}(x)`;
                title.style.color = State.functions[key].color;
                show(jsModal, true);
                jsTextarea.focus();
            });
        }
    });

    let isClearing = false;
    const clearBtn = document.getElementById('js-editor-clear');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            isClearing = true;
            if (editingJSKey) {
                State.functions[editingJSKey].isJS = false;
                State.functions[editingJSKey].jsCode = '';
                updateUIFromState();
                compileMath();
                scheduleSave();
            }
            show(jsModal, false);
            setTimeout(() => { isClearing = false; }, 0);
        });
    }

    document.getElementById('js-editor-close').addEventListener('click', () => {
        if (isClearing) return;
        if (editingJSKey) {
            State.functions[editingJSKey].isJS = true;
            State.functions[editingJSKey].jsCode = jsTextarea.value;
            updateUIFromState();
            compileMath();
            scheduleSave();
        }
        show(jsModal, false);
    });

    jsModal.addEventListener('click', (e) => {
        if (e.target === jsModal) {
            document.getElementById('js-editor-close').click();
        }
    });
}

// The settings open from their button, the information above everything, the first hint goes away by itself
function initPanels() {
    const settings = document.getElementById('settings-menu');
    const settingsBtn = document.getElementById('btn-settings');
    const info = document.getElementById('info-modal');
    const hint = document.getElementById('hint-overlay');
    const isOpen = panel => !panel.classList.contains('gone');

    const openSettings = on => {
        if (on) {
            const place = (wide.matches ? document.querySelector('.options-container').getBoundingClientRect().bottom : settingsBtn.parentElement.getBoundingClientRect().top - 10);
            settings.style.setProperty('--room', `${place - 10}px`);
        }
        show(settings, on);
        settingsBtn.classList.toggle('active', on);
        settingsBtn.setAttribute('aria-expanded', on);
    };
    const openInfo = on => {
        show(info, on);
        if (on) show(hint, false);
        (on ? document.getElementById('info-close') : document.activeElement)?.[on ? 'focus' : 'blur']({ focusVisible: false });
    };

    settingsBtn.addEventListener('click', () => openSettings(!isOpen(settings)));
    document.addEventListener('pointerdown', e => {
        if (isOpen(settings) && !e.target.closest('#settings-menu, #btn-settings, .modal')) openSettings(false);
    });
    window.addEventListener('resize', () => isOpen(settings) && openSettings(true));

    document.getElementById('show-help-btn').addEventListener('click', () => openInfo(true));
    document.getElementById('hint-more-btn').addEventListener('click', () => openInfo(true));
    document.getElementById('info-close').addEventListener('click', () => openInfo(false));
    info.addEventListener('click', e => { if (e.target === info) openInfo(false); });
    document.getElementById('close-hints-btn').addEventListener('click', () => show(hint, false));
    if (localStorage.getItem('dynagraph_state')) hint.classList.add('gone'); // only on the first visit
    else setTimeout(() => show(hint, false), 8000);

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        const editor = document.getElementById('js-editor-modal');
        if (isOpen(editor)) document.getElementById('js-editor-close').click();
        else if (isOpen(info)) openInfo(false);
        else openSettings(false);
    });
}

// The graphs go back to their first size
function resetGraphs(...keys) {
    keys.forEach(k => Motion.glideTo(State.cartesianDimensions[k], { w: 220, h: 220 }));
    const other = ['fg', 'h'].filter(k => !keys.includes(k));
    State.cartesianDimensions.isCustom = other.some(k => State.cartesianDimensions[k].w !== 220 || State.cartesianDimensions[k].h !== 220);
    wake();
}

// UI Setup
function initUI() {
    initTuneMenu();

    document.getElementById('btn-drag-pan').addEventListener('click', () => {
        State.options.dragPanActive = !State.options.dragPanActive;
        updateUIFromState();
    });

    const btnFullscreen = document.getElementById('btn-fullscreen');
    btnFullscreen.hidden = !document.fullscreenEnabled;
    btnFullscreen.addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
    });
    document.addEventListener('fullscreenchange', () => {
        const full = Boolean(document.fullscreenElement);
        press('btn-fullscreen', full);
        setIcon(btnFullscreen.querySelector('.icon'), full ? 'fullscreen_exit' : 'fullscreen');
    });

    initPanels();

    // Mobile Expand Toggles
    document.querySelectorAll('.math-input').forEach(input => {
        input.addEventListener('input', updateMobileLayout);
    });
    document.querySelectorAll('.name-input').forEach(input => {
        input.addEventListener('input', updateMobileLayout);
    });

    document.querySelectorAll('.mobile-expand-toggle').forEach(toggle => {
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const box = e.target.closest('.function-box');
            if (box && box.classList.contains('compact-mode')) {
                const isExpanding = !box.classList.contains('expanded');
                if (isExpanding) {
                    const controlsWidth = box.querySelector('.func-controls').offsetWidth;
                    box.style.setProperty('--slide-content-x', `-${controlsWidth}px`);
                    box.style.setProperty('--slide-toggle-x', `-${controlsWidth}px`);
                }

                document.querySelectorAll('.function-box.expanded').forEach(other => {
                    if (other !== box) other.classList.remove('expanded');
                });
                box.classList.toggle('expanded');
            }
        });
    });
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.function-box')) {
            document.querySelectorAll('.function-box.expanded').forEach(box => {
                box.classList.remove('expanded');
            });
        }
    });

    // Everything changes colour at once: the browser fades from one picture to the other
    document.getElementById('btn-toggle-dark').addEventListener('click', () => {
        const change = () => {
            State.options.darkMode = !State.options.darkMode;
            document.body.classList.toggle('dark-mode', State.options.darkMode);
            updateUIFromState();
            draw();
        };
        if (document.startViewTransition && !Motion.still()) document.startViewTransition(change);
        else change();
    });

    document.getElementById('btn-toggle-anim').addEventListener('click', () => {
        State.options.animations = !State.options.animations;
        document.body.classList.toggle('animations-enabled', State.options.animations);
        updateUIFromState();
    });

    document.getElementById('btn-toggle-labels').addEventListener('click', () => {
        State.options.fullLabels = !State.options.fullLabels;
        updateUIFromState();
    });

    // Function inputs
    ['f', 'g', 'h'].forEach(key => {
        const boxEl = document.getElementById(`box-${key}`);
        if (boxEl && key !== 'h') {
            const selectFunc = () => {
                State.selectedFunction = key;
                ['f', 'g'].forEach(k => document.getElementById(`box-${k}`).classList.toggle('selected', isSelected(k)));
            };
            boxEl.addEventListener('mousedown', selectFunc);
            boxEl.addEventListener('touchstart', selectFunc, { passive: true });
            boxEl.addEventListener('focusin', selectFunc);

        }

        const inputEl = document.getElementById(`input-${key}`);
        inputEl.addEventListener('input', (e) => {
            State.functions[key].expr = e.target.value;
            compileMath();
            clearTraces();
            updateUIFromState();
        });

        const nameEl = document.getElementById(`name-${key}`);
        if (nameEl) {
            nameEl.addEventListener('input', (e) => {
                State.functions[key].name = e.target.value;
                updateUIFromState();
            });
        }

        const visBtn = document.getElementById(`vis-${key}`);
        const palettePopup = document.getElementById(`palette-${key}`);

        if (visBtn) {
            const closePalette = () => {
                if (palettePopup.classList.contains('gone')) return;
                show(palettePopup, false);
                setTimeout(() => { palettePopup.closest('.function-box').style.overflow = ''; }, 200);
            };
            if (palettePopup) {
                State.palette.forEach(c => {
                    const dot = document.createElement('div');
                    dot.className = 'palette-color';
                    dot.style.backgroundColor = c;
                    dot.addEventListener('click', (e) => {
                        e.stopPropagation();
                        State.functions[key].color = c;
                        updateUIFromState();
                        closePalette();
                    });
                    palettePopup.appendChild(dot);
                });

                document.addEventListener('click', (e) => {
                    if (!palettePopup.contains(e.target) && !visBtn.contains(e.target)) {
                        closePalette();
                    }
                });
            }

            let pressTimer;
            let isLongPress = false;

            const startPress = (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                isLongPress = false;
                if (palettePopup) {
                    pressTimer = setTimeout(() => {
                        isLongPress = true;
                        palettePopup.closest('.function-box').style.overflow = 'visible';
                        show(palettePopup, true);
                    }, 400);
                }
            };
            const cancelPress = () => { clearTimeout(pressTimer); };

            visBtn.addEventListener('mousedown', startPress);
            visBtn.addEventListener('touchstart', startPress, { passive: true });
            visBtn.addEventListener('mouseup', cancelPress);
            visBtn.addEventListener('mouseleave', cancelPress);
            visBtn.addEventListener('touchend', cancelPress);
            visBtn.addEventListener('touchcancel', cancelPress);

            visBtn.addEventListener('click', (e) => {
                if (isLongPress) {
                    e.preventDefault();
                    return;
                }
                State.functions[key].enabled = !State.functions[key].enabled;
                if (innerKey()) setCompose('off'); // one of the two is gone
                updateUIFromState();
                clearTraces();
            });
        }

        if (key !== 'h') {
            const traceBtn = document.getElementById(`trace-${key}`);
            if (traceBtn) {
                traceBtn.addEventListener('click', () => {
                    State.functions[key].trace = !State.functions[key].trace;
                    updateUIFromState();
                });
            }
            const sampBtn = document.getElementById(`samp-${key}`);
            if (sampBtn) {
                sampBtn.addEventListener('click', () => {
                    State.functions[key].sampling = !State.functions[key].sampling;
                    updateUIFromState();
                });
            }
        }
    });

    Wires.init();

    // Options

    const btnSync = document.getElementById('btn-sync');
    if (btnSync) {
        btnSync.addEventListener('click', () => {
            State.linkInputs = !State.linkInputs;
            if (State.linkInputs) {
                const together = State.inputs[State.selectedFunction];
                Motion.glideTo(State.inputs, { f: together, g: together });
                clearTraces();
            }
            updateUIFromState();
        });
    }

    // Floating Menu Inputs
    const compBtns = document.querySelectorAll('#comp-connection-type .segmented-btn');
    compBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            State.options.compConnection = e.currentTarget.dataset.val;
            updateUIFromState();
        });
    });

    const densitySlider = document.getElementById('sampling-density');
    if (densitySlider) {
        densitySlider.addEventListener('input', (e) => {
            State.options.samplingDensity = parseFloat(e.target.value);
            State.options.samplingExactInterval = null; // one or the other
            document.getElementById('sample-interval-input').value = '';
            paintSliders();
            scheduleSave();
        });
    }

    // Graphs
    const cartContainer = document.getElementById('cartesian-container');
    document.getElementById('btn-toggle-cartesian').addEventListener('click', () => {
        State.options.cartesianMode = !State.options.cartesianMode;
        show(document.getElementById('hint-overlay'), false);
        updateUIFromState();
    });

    const sizeSlider = document.getElementById('cartesian-size');
    sizeSlider.addEventListener('input', () => {
        const { fg, h } = State.cartesianDimensions;
        const ratio = sizeSlider.value / fg.w;
        [fg, h].forEach(size => { size.w *= ratio; size.h *= ratio; });
        applyCartesianDimensions();
    });
    document.getElementById('btn-reset-cart-size').addEventListener('click', () => resetGraphs('fg', 'h'));

    if (cartContainer) {
        cartContainer.addEventListener('wheel', (e) => {
            if (!State.options.cartesianMode || !e.target.closest('.cartesian-box')) return;
            e.preventDefault();
            e.stopPropagation();

            const box = e.target.closest('.cartesian-box');
            const isFg = box.id === 'cartesian-box-fg';

            const zoomSpeed = 0.002;
            const zoomRatio = Math.exp(-e.deltaY * zoomSpeed);

            const rect = box.getBoundingClientRect();
            const px = e.clientX - rect.left;
            const py = e.clientY - rect.top;

            const fx = px / box.clientWidth;
            const fy = 1 - (py / box.clientHeight);

            const dynaW = stage.w;
            const dynaCenterPx_X = fx * dynaW;
            const dynaCenterPx_Y = fy * dynaW;

            const scaleKeyX = graphKeys(isFg).scaleX;
            const offsetKeyX = graphKeys(isFg).offsetX;
            const scaleKeyY = graphKeys(isFg).scaleY;
            const offsetKeyY = graphKeys(isFg).offsetY;

            let newScaleX = State.view[scaleKeyX] * zoomRatio;
            let newScaleY = State.view[scaleKeyY] * zoomRatio;
            if (newScaleX < 1e-15) newScaleX = 1e-15;
            if (newScaleX > 1e15) newScaleX = 1e15;
            if (newScaleY < 1e-15) newScaleY = 1e-15;
            if (newScaleY > 1e15) newScaleY = 1e15;

            const w2 = dynaW / 2;
            const logicX = (dynaCenterPx_X - w2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
            State.view[scaleKeyX] = newScaleX;
            State.view[offsetKeyX] = dynaCenterPx_X - w2 - logicX * newScaleX;

            const logicY = (dynaCenterPx_Y - w2 - State.view[offsetKeyY]) / State.view[scaleKeyY];
            State.view[scaleKeyY] = newScaleY;
            State.view[offsetKeyY] = dynaCenterPx_Y - w2 - logicY * newScaleY;
        }, { passive: false });
    }

    // Reset View
    document.getElementById('btn-reset-nav').addEventListener('click', () => {
        Motion.glideTo(State.view, { offsetIn: 0, offsetOut: 0, offsetComp: 0, offsetY: 0, scaleInput: 40, scaleF: 40, scaleG: 40, scaleH: 40 });
        Motion.glideTo(State.inputs, { f: 1, g: 1 });
        State.options.spacingSet = false;
        clearTraces();
        updateUIFromState();
    });

    // Erase everything: the first click asks, the second one does it
    const clearBtn = document.getElementById('clear-storage-btn');
    let asking = null;
    const ask = on => {
        clearTimeout(asking);
        press('clear-storage-btn', on, on ? 'Click again to erase everything' : 'Erase everything');
        asking = on ? setTimeout(() => ask(false), 3000) : null;
    };
    clearBtn.addEventListener('click', () => {
        if (!asking) return ask(true);
        clearTimeout(saveTimeout);
        saveTimeout = -1; // nothing is saved any more
        localStorage.removeItem('dynagraph_state');
        location.reload();
    });

    setupCanvasInteractions();
}

// Math Evaluation
// Only real numbers: x^(1/3) has a value for a negative x, sqrt(x) has none
window.math?.config({ predictable: true });

function compileMath() {
    ['f', 'g', 'h'].forEach(key => {
        const func = State.functions[key];
        try {
            if (func.isJS) {
                func.compiled = new Function('x', func.jsCode);
            } else {
                func.compiled = math.compile(func.expr);
            }
        } catch (e) {
            func.compiled = null;
        }
    });
    wake();
}

function evalFunc(key, x) {
    const compiled = State.functions[key].compiled;
    if (!compiled) return NaN;
    if (Math.abs(x) < 1e-10) x = 0;
    try {
        let result;
        if (State.functions[key].isJS) {
            result = compiled(x);
        } else {
            result = compiled.evaluate({ x: x });
        }
        if (typeof result === 'number' && isFinite(result)) { // 1/0 is not a number either
            return result;
        }
        return NaN;
    } catch (e) {
        return NaN;
    }
}

function clearTraces() {
    State.traces = { f: [], g: [], h_f: [], h_g: [] };
}

// Canvas Interactivity
function setupCanvasInteractions() {
    canvas.addEventListener('dblclick', (e) => {
        const rect = canvas.getBoundingClientRect();
        const y = e.clientY - rect.top;
        const x = e.clientX - rect.left;

        const targetAxes = getPanTarget(y);
        const selected = innerKey() || State.selectedFunction;
        if (targetAxes.includes('in') && startsAt(selected)) {
            const newLogicX = pxToLogicX(x, State.view.scaleInput, State.view.offsetIn);
            Motion.glideTo(State.inputs, State.linkInputs ? { f: newLogicX, g: newLogicX } : { [selected]: newLogicX });
            clearTraces();
        }
    });

    // Mouse Events
    canvas.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);

    const cartContainer = document.getElementById('cartesian-container');
    if (cartContainer) {
        cartContainer.addEventListener('mousedown', handleCartesianDown);
        window.addEventListener('mousemove', handleCartesianMove);
        window.addEventListener('mouseup', handleCartesianUp);
        cartContainer.addEventListener('dblclick', handleCartesianDblClick);
        cartContainer.addEventListener('touchstart', handleCartesianTouchDown, { passive: false });
        window.addEventListener('touchmove', handleCartesianTouchMove, { passive: false });
        window.addEventListener('touchend', handleCartesianTouchUp);
    }
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);

    // Touch Events
    canvas.addEventListener('touchstart', handleTouchDown, { passive: false });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchUp);

    // Zoom
    canvas.addEventListener('wheel', handleWheel, { passive: false });
}

// Transform utilities
function logicXToPx(logicX, scale, offset = 0) {
    return stage.w / 2 + (logicX * scale) + offset;
}

function pxToLogicX(px, scale, offset = 0) {
    return (px - offset - stage.w / 2) / scale;
}

function getPanTarget(y) {
    const { numAxes, y1, y2, y3 } = axisLayout();

    const maxHit = 40;

    if (y < y1 - maxHit) return ['in', 'out', 'comp'];
    if (y <= y1) return ['in'];

    if (y > y1 && y < y2) {
        const margin = Math.min(maxHit, (y2 - y1) * 0.25);
        if (y > y1 + margin && y < y2 - margin) return ['in', 'out'];
        return Math.abs(y - y1) < Math.abs(y - y2) ? ['in'] : ['out'];
    }

    if (numAxes === 2) {
        if (y >= y2 && y < y2 + maxHit) return ['out'];
        return ['in', 'out', 'comp'];
    }

    if (y === y2) return ['out'];
    if (y > y2 && y < y3) {
        const margin = Math.min(maxHit, (y3 - y2) * 0.25);
        if (y > y2 + margin && y < y3 - margin) return ['out', 'comp'];
        return Math.abs(y - y2) < Math.abs(y - y3) ? ['out'] : ['comp'];
    }

    if (y >= y3 && y < y3 + maxHit) return ['comp'];

    return ['in', 'out', 'comp'];
}

// Cartesian Drag Handlers
function getCartesianHoverTarget(e) {
    if (!State.options.cartesianMode) return null;

    let hoverBox = null;
    let hoverBoxRect = null;
    const THRESHOLD = 10;

    document.querySelectorAll('.cartesian-box').forEach(b => {
        if (b.classList.contains('gone')) return;
        const rect = b.getBoundingClientRect();
        if (e.clientX >= rect.left - THRESHOLD && e.clientX <= rect.right + THRESHOLD &&
            e.clientY >= rect.top - THRESHOLD && e.clientY <= rect.bottom + THRESHOLD) {
            hoverBox = b;
            hoverBoxRect = rect;
        }
    });

    if (!hoverBox) return null;

    const isFg = hoverBox.id === 'cartesian-box-fg';
    const isH = hoverBox.id === 'cartesian-box-h';

    const px = e.clientX - hoverBoxRect.left;
    const py = e.clientY - hoverBoxRect.top;
    const w = hoverBox.clientWidth;
    const h = hoverBox.clientHeight;

    const dynaW = stage.w;
    const scaleKeyX = graphKeys(isFg).scaleX;
    const offsetKeyX = graphKeys(isFg).offsetX;
    const scaleKeyY = graphKeys(isFg).scaleY;
    const offsetKeyY = graphKeys(isFg).offsetY;

    const minLogicX = (0 - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
    const maxLogicX = (dynaW - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
    const minLogicY = (0 - dynaW / 2 - State.view[offsetKeyY]) / State.view[scaleKeyY];
    const maxLogicY = (dynaW - dynaW / 2 - State.view[offsetKeyY]) / State.view[scaleKeyY];

    const logicToPxX = (logicX, minL, maxL, wBox) => ((logicX - minL) / (maxL - minL)) * wBox;
    const logicToPxY = (logicY, minL, maxL, hBox) => hBox - ((logicY - minL) / (maxL - minL)) * hBox;

    const clamp = (v, max) => Math.max(0, Math.min(max, v));

    if (isFg || innerKey()) { // x is on both graphs when there is a chain
        if (startsAt('f')) {
            const pxF = logicToPxX(State.inputs.f, minLogicX, maxLogicX, w);
            const pyF = clamp(logicToPxY(0, minLogicY, maxLogicY, h), h);
            if (Math.hypot(px - pxF, py - pyF) < 12) return { type: 'input', box: hoverBox.id, target: 'f' };
        }
        if (startsAt('g') && !(State.linkInputs && startsAt('f'))) {
            const pxG = logicToPxX(State.inputs.g, minLogicX, maxLogicX, w);
            const pyG = clamp(logicToPxY(0, minLogicY, maxLogicY, h), h);
            if (Math.hypot(px - pxG, py - pyG) < 12) return { type: 'input', box: hoverBox.id, target: 'g' };
        }
    }

    if (!e.shiftKey && !State.options.dragPanActive) return null;

    const RESIZE_MARGIN = 20;
    const AXIS_MARGIN = 8;

    let resizeTarget = null;
    if (py > h - RESIZE_MARGIN && px < RESIZE_MARGIN) resizeTarget = 'corner-bl';
    else if (py > h - RESIZE_MARGIN && px > w - RESIZE_MARGIN) resizeTarget = 'corner-br';
    else if (py > h - RESIZE_MARGIN) resizeTarget = 'edge-bottom';
    else if (px < RESIZE_MARGIN) resizeTarget = 'edge-left';
    else if (px > w - RESIZE_MARGIN) resizeTarget = 'edge-right';

    if (resizeTarget) {
        if (hasThirdAxis()) { // two graphs: only the outer sides
            if (isFg && !['edge-left', 'edge-bottom', 'corner-bl'].includes(resizeTarget)) resizeTarget = null;
            if (isH && !['edge-right', 'edge-bottom', 'corner-br'].includes(resizeTarget)) resizeTarget = null;
        }
    }

    if (resizeTarget) return { type: 'resize', box: hoverBox.id, target: resizeTarget };

    const x0 = logicToPxX(0, minLogicX, maxLogicX, w);
    const y0 = logicToPxY(0, minLogicY, maxLogicY, h);

    if (Math.abs(px - x0) < AXIS_MARGIN) return { type: 'axis', box: hoverBox.id, target: 'axis-y' };
    if (Math.abs(py - y0) < AXIS_MARGIN) return { type: 'axis', box: hoverBox.id, target: 'axis-x' };

    return null;
}

function handleCartesianDown(e) {
    if (!State.options.cartesianMode) return;
    Motion.stopGlide(State.view, State.inputs);

    let hoverBox = null;
    document.querySelectorAll('.cartesian-box').forEach(b => {
        if (b.classList.contains('gone')) return;
        const rect = b.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right &&
            e.clientY >= rect.top && e.clientY <= rect.bottom) {
            hoverBox = b;
        }
    });

    const hover = getCartesianHoverTarget(e);

    if (hover) {
        State.cartDragState.active = true;
        State.cartDragState.type = hover.type;
        State.cartDragState.box = hover.box;
        State.cartDragState.target = hover.target;
        State.cartDragState.startX = e.clientX;
        State.cartDragState.startY = e.clientY;

        if (hover.type === 'input') {
            document.body.style.cursor = 'grabbing';
        }

        const isFg = hover.box === 'cartesian-box-fg';
        const boxKey = isFg ? 'fg' : 'h';
        State.cartDragState.startW = State.cartesianDimensions[boxKey].w;
        State.cartDragState.startH = State.cartesianDimensions[boxKey].h;

        State.cartDragState.startScaleX = State.view[graphKeys(isFg).scaleX];
        State.cartDragState.startScaleY = State.view[graphKeys(isFg).scaleY];
        State.cartDragState.startOffsetX = State.view[graphKeys(isFg).offsetX];
        State.cartDragState.startOffsetY = State.view[graphKeys(isFg).offsetY];

        e.preventDefault();
        e.stopPropagation();
        return;
    }

    if (!e.shiftKey && !State.options.dragPanActive) {
        if (hoverBox) {
            State.cartDragState.active = true;
            State.cartDragState.type = 'pan';
            State.cartDragState.box = hoverBox.id;
            State.cartDragState.startX = e.clientX;
            State.cartDragState.startY = e.clientY;

            const isFg = hoverBox.id === 'cartesian-box-fg';
            State.cartDragState.startOffsetX = State.view[graphKeys(isFg).offsetX];
            State.cartDragState.startOffsetY = State.view[graphKeys(isFg).offsetY];

            e.preventDefault();
            e.stopPropagation();
        } else {
            handlePointerDown(e);
        }
        return;
    }
}

function handleCartesianMove(e) {
    const cartContainer = document.getElementById('cartesian-container');
    if (!State.options.cartesianMode || !cartContainer) return;

    if (State.cartDragState.active) {
        State.hoverState.axisTarget = null; // Clear dynagraph hover while dragging cartesian

        const dx = e.clientX - State.cartDragState.startX;
        const dy = e.clientY - State.cartDragState.startY;

        const isFg = State.cartDragState.box === 'cartesian-box-fg';
        const boxKey = isFg ? 'fg' : 'h';

        if (State.cartDragState.type === 'input') {
            document.body.style.cursor = 'grabbing';
            const isFg = State.cartDragState.box === 'cartesian-box-fg';
            const scaleKeyX = graphKeys(isFg).scaleX;
            const offsetKeyX = graphKeys(isFg).offsetX;

            const box = document.getElementById(State.cartDragState.box);
            const rect = box.getBoundingClientRect();
            const px = e.clientX - rect.left;

            const dynaW = stage.w;
            const minLogicX = (0 - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
            const maxLogicX = (dynaW - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];

            const newLogicX = minLogicX + (px / box.clientWidth) * (maxLogicX - minLogicX);
            const targetKey = State.cartDragState.target;

            State.inputs[targetKey] = newLogicX;
            if (State.linkInputs) {
                State.inputs.f = newLogicX;
                State.inputs.g = newLogicX;
            }

            const keysToTrace = State.linkInputs ? ['f', 'g'] : [targetKey];
            keysToTrace.forEach(k => {
                if (startsAt(k) && State.functions[k].trace) {
                    const res = evalFunc(k, newLogicX);
                    const traces = State.traces[k];
                    const lastTrace = traces[traces.length - 1];

                    const pxIn = logicXToPx(newLogicX, State.view.scaleInput, State.view.offsetIn);
                    const lastPxIn = lastTrace ? logicXToPx(lastTrace.in, State.view.scaleInput, State.view.offsetIn) : -999;

                    if (!lastTrace || Math.abs(pxIn - lastPxIn) > 8) {
                        traces.push({ in: newLogicX, out: res });
                        if (traces.length > State.options.traceLength) traces.shift();

                        if (outerKey()) {
                            const resH = evalFunc(outerKey(), res);
                            State.traces[`h_${k}`].push({ in: res, out: resH });
                            if (State.traces[`h_${k}`].length > State.options.traceLength) State.traces[`h_${k}`].shift();
                        }
                    }
                }
            });
        } else if (State.cartDragState.type === 'resize') {
            let newW = State.cartDragState.startW;
            let newH = State.cartDragState.startH;
            const t = State.cartDragState.target;

            if (t.includes('right')) newW = State.cartDragState.startW + dx * 2;
            if (t.includes('left')) newW = State.cartDragState.startW - dx * 2;
            if (t.includes('bottom')) newH = State.cartDragState.startH + dy;

            if (t === 'corner-bl') {
                newW = State.cartDragState.startW - dx * 2;
                newH = newW * (State.cartDragState.startH / State.cartDragState.startW);
            }
            if (t === 'corner-br') {
                newW = State.cartDragState.startW + dx * 2;
                newH = newW * (State.cartDragState.startH / State.cartDragState.startW);
            }

            if (newW < 50) newW = 50;
            if (newH < 50) newH = 50;

            if (outerKey()) {
                const otherKey = isFg ? 'h' : 'fg';
                const otherW = State.cartesianDimensions[otherKey].w;
                const otherH = State.cartesianDimensions[otherKey].h;

                let snapped = false;
                const isWChanging = t.includes('left') || t.includes('right') || t.includes('corner');
                const isHChanging = t.includes('bottom') || t.includes('corner');

                if (isWChanging && Math.abs(newW - otherW) < 15) {
                    newW = otherW;
                    snapped = true;
                    if (t.includes('corner')) {
                        newH = newW * (State.cartDragState.startH / State.cartDragState.startW);
                    }
                }
                if (isHChanging && Math.abs(newH - otherH) < 15) {
                    newH = otherH;
                    snapped = true;
                    if (t.includes('corner')) {
                        newW = newH * (State.cartDragState.startW / State.cartDragState.startH);
                    }
                }

                const otherBoxId = isFg ? 'cartesian-box-h' : 'cartesian-box-fg';
                const otherBox = document.getElementById(otherBoxId);
                if (snapped) otherBox.classList.add('snap-hover');
                else otherBox.classList.remove('snap-hover');
            }

            State.cartesianDimensions[boxKey].w = newW;
            State.cartesianDimensions[boxKey].h = newH;
            State.cartesianDimensions.isCustom = true;
            applyCartesianDimensions();
        } else if (State.cartDragState.type === 'axis') {
            const scaleKeyX = graphKeys(isFg).scaleX;
            const offsetKeyX = graphKeys(isFg).offsetX;
            const scaleKeyY = graphKeys(isFg).scaleY;
            const offsetKeyY = graphKeys(isFg).offsetY;

            const box = document.getElementById(State.cartDragState.box);
            const rect = box.getBoundingClientRect();

            if (State.cartDragState.target === 'axis-x') {
                const ratio = Math.exp(dx * 0.01);
                const w2 = stage.w / 2;
                const startScale = State.cartDragState.startScaleX;
                const startOffset = State.cartDragState.startOffsetX;

                const minLogic = (0 - w2 - startOffset) / startScale;
                const maxLogic = (stage.w - w2 - startOffset) / startScale;
                const anchorLogic = Math.max(minLogic, Math.min(maxLogic, 0));

                let newScale = startScale * ratio;
                if (newScale < 1e-15) newScale = 1e-15;
                if (newScale > 1e15) newScale = 1e15;

                State.view[scaleKeyX] = newScale;
                State.view[offsetKeyX] = startOffset + anchorLogic * (startScale - newScale);
            } else if (State.cartDragState.target === 'axis-y') {
                const ratio = Math.exp(-dy * 0.01);
                const w2 = stage.w / 2;
                const startScale = State.cartDragState.startScaleY;
                const startOffset = State.cartDragState.startOffsetY;

                const minLogic = (0 - w2 - startOffset) / startScale;
                const maxLogic = (stage.w - w2 - startOffset) / startScale;
                const anchorLogic = Math.max(minLogic, Math.min(maxLogic, 0));

                let newScale = startScale * ratio;
                if (newScale < 1e-15) newScale = 1e-15;
                if (newScale > 1e15) newScale = 1e15;

                State.view[scaleKeyY] = newScale;
                State.view[offsetKeyY] = startOffset + anchorLogic * (startScale - newScale);
            }
        } else if (State.cartDragState.type === 'pan') {
            const scaleKeyX = graphKeys(isFg).scaleX;
            const offsetKeyX = graphKeys(isFg).offsetX;
            const offsetKeyY = graphKeys(isFg).offsetY;

            const box = document.getElementById(State.cartDragState.box);
            const dynaDx = dx * (stage.w / box.clientWidth);
            const dynaDy = dy * (stage.w / box.clientHeight);

            State.view[offsetKeyX] = State.cartDragState.startOffsetX + dynaDx;
            State.view[offsetKeyY] = State.cartDragState.startOffsetY - dynaDy;
        }
    } else {
        if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;

        const hover = getCartesianHoverTarget(e);
        State.cartDragState.hover = hover;

        cartContainer.querySelectorAll('.cartesian-box').forEach(b => {
            b.classList.remove('resize-hover');
            b.classList.remove('snap-hover');
        });

        if (hover) {
            State.hoverState.axisTarget = null; // Prioritize cartesian hover
            if (hover.type === 'resize') {
                document.getElementById(hover.box).classList.add('resize-hover');
            }
            let c = 'default';
            if (hover.type === 'input') {
                c = 'grab';
            } else if (hover.type === 'resize') {
                if (hover.target === 'edge-bottom') c = 'ns-resize';
                else if (hover.target.includes('left') || hover.target.includes('right')) c = 'ew-resize';
                if (hover.target === 'corner-bl') c = 'nesw-resize';
                else if (hover.target === 'corner-br') c = 'nwse-resize';
            } else if (hover.type === 'axis') {
                if (hover.target === 'axis-y') c = 'ns-resize';
                else c = 'ew-resize';
            }
            document.body.style.cursor = c;
        } else {
            let def = 'default';
            if (State.cartDragState.active && State.cartDragState.type === 'input') def = 'grabbing';
            else if (State.dragState.active || State.pinchState.active) def = 'grabbing';
            document.body.style.cursor = def;
        }
    }
}

function handleCartesianUp(e) {
    if (State.cartDragState.active) {
        State.cartDragState.active = false;
        document.querySelectorAll('.cartesian-box').forEach(b => b.classList.remove('snap-hover'));
    }
}

function handleCartesianDblClick(e) {
    if (!State.options.cartesianMode || (!e.shiftKey && !State.options.dragPanActive)) return;
    const hover = getCartesianHoverTarget(e);
    if (hover && hover.type === 'resize') {
        const isFg = hover.box === 'cartesian-box-fg';
        const boxKey = isFg ? 'fg' : 'h';
        resetGraphs(boxKey);
    }
}

function handleCartesianTouchDown(e) {
    if (!State.options.cartesianMode) return;
    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.button = 0;
        e.shiftKey = State.options.dragPanActive;
        handleCartesianDown(e);
    } else if (e.touches.length === 2) {
        // Cancel any lingering 1-finger drag to prevent snaps when fingers lift
        State.cartDragState.active = false;

        e.preventDefault();
        e.stopPropagation();

        const box = e.target.closest('.cartesian-box');
        if (!box) return;

        const isFg = box.id === 'cartesian-box-fg';

        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dx = t2.clientX - t1.clientX;
        const dy = t2.clientY - t1.clientY;

        State.cartPinchState.active = true;
        State.cartPinchState.box = box.id;
        State.cartPinchState.initialDistX = Math.abs(dx);
        State.cartPinchState.initialDistY = Math.abs(dy);

        State.cartPinchState.initialScaleX = State.view[graphKeys(isFg).scaleX];
        State.cartPinchState.initialScaleY = State.view[graphKeys(isFg).scaleY];
        State.cartPinchState.initialOffsetX = State.view[graphKeys(isFg).offsetX];
        State.cartPinchState.initialOffsetY = State.view[graphKeys(isFg).offsetY];

        const rect = box.getBoundingClientRect();
        State.cartPinchState.centerX = ((t1.clientX + t2.clientX) / 2) - rect.left - box.clientLeft;
        State.cartPinchState.centerY = ((t1.clientY + t2.clientY) / 2) - rect.top - box.clientTop;
    }
}

function handleCartesianTouchMove(e) {
    if (!State.options.cartesianMode) return;

    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.shiftKey = State.options.dragPanActive;
        handleCartesianMove(e);
    } else if (State.cartPinchState.active && e.touches.length === 2) {
        e.preventDefault();
        e.stopPropagation();

        const box = document.getElementById(State.cartPinchState.box);
        if (!box) return;
        const isFg = box.id === 'cartesian-box-fg';

        const scaleKeyX = graphKeys(isFg).scaleX;
        const offsetKeyX = graphKeys(isFg).offsetX;
        const scaleKeyY = graphKeys(isFg).scaleY;
        const offsetKeyY = graphKeys(isFg).offsetY;

        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dx = Math.abs(t2.clientX - t1.clientX);
        const dy = Math.abs(t2.clientY - t1.clientY);

        // Calculate pinch direction to determine scaling axes
        const isHorizontal = dx > dy * 1.5;
        const isVertical = dy > dx * 1.5;
        const scaleBoth = !isHorizontal && !isVertical;

        const ratioX = State.cartPinchState.initialDistX > 0 ? dx / State.cartPinchState.initialDistX : 1;
        const ratioY = State.cartPinchState.initialDistY > 0 ? dy / State.cartPinchState.initialDistY : 1;
        const uniformRatio = Math.max(ratioX, ratioY); // fallback for diagonal

        let rX = (isHorizontal || scaleBoth) ? (scaleBoth ? uniformRatio : ratioX) : 1;
        let rY = (isVertical || scaleBoth) ? (scaleBoth ? uniformRatio : ratioY) : 1;

        const startScaleX = State.cartPinchState.initialScaleX;
        const startOffsetX = State.cartPinchState.initialOffsetX;
        const startScaleY = State.cartPinchState.initialScaleY;
        const startOffsetY = State.cartPinchState.initialOffsetY;

        // The centre of the fingers in pixels of the axes: the graph shows the same interval in less room
        const fromX = (State.cartPinchState.centerX / box.clientWidth - 0.5) * stage.w;
        const fromY = (0.5 - State.cartPinchState.centerY / box.clientHeight) * stage.w;

        const logicX = (fromX - startOffsetX) / startScaleX;
        const logicY = (fromY - startOffsetY) / startScaleY;

        let newScaleX = startScaleX * rX;
        let newScaleY = startScaleY * rY;

        if (newScaleX < 1e-15) newScaleX = 1e-15;
        if (newScaleX > 1e15) newScaleX = 1e15;
        if (newScaleY < 1e-15) newScaleY = 1e-15;
        if (newScaleY > 1e15) newScaleY = 1e15;

        State.view[scaleKeyX] = newScaleX;
        State.view[offsetKeyX] = fromX - logicX * newScaleX;

        State.view[scaleKeyY] = newScaleY;
        State.view[offsetKeyY] = fromY - logicY * newScaleY;
    }
}

function handleCartesianTouchUp(e) {
    if (e.touches.length < 2) {
        State.cartPinchState.active = false;
    }
    if (e.touches.length === 0) {
        handleCartesianUp(e);
    }
}

// Interaction Handlers (Simplified for Plan implementation)
function handlePointerDown(e) {
    if (e.button !== 0) return; // Left click only
    Motion.stopGlide(State.view, State.inputs);
    document.getElementById('hint-overlay').classList.add('gone');
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const { numAxes, y1, y2, y3 } = axisLayout();

    const hitRadius = 20;
    const hitArea = 40; // larger area for picking an axis to resize

    if (e.shiftKey || State.options.dragPanActive) {
        State.dragState.active = true;
        State.dragState.startX = x;
        State.dragState.startY = y;
        State.dragState.isShift = true;
        State.dragState.startOffsetIn = State.view.offsetIn;
        State.dragState.startOffsetOut = State.view.offsetOut;
        State.dragState.startOffsetComp = State.view.offsetComp;

        const edgeArea = 50;
        if (x < edgeArea || x > rect.width - edgeArea) {
            State.dragState.axisTarget = 'spacing';
            if (numAxes === 3) {
                if (Math.abs(y - y2) < 60) {
                    State.dragState.spacingTarget = 'all';
                } else if (y < y1 - 30 || y > y3 + 30) {
                    State.dragState.spacingTarget = 'pan';
                } else if (y < y2) {
                    State.dragState.spacingTarget = 'top';
                } else {
                    State.dragState.spacingTarget = 'bottom';
                }
            } else {
                if (y < y1 - 30 || y > y2 + 30) {
                    State.dragState.spacingTarget = 'pan';
                } else {
                    State.dragState.spacingTarget = 'all';
                }
            }
            takeSpacing();
            State.dragState.startSpacing12 = State.options.dist12;
            State.dragState.startSpacing23 = State.options.dist23;
            State.dragState.startOffsetY = State.view.offsetY || 0;
            return;
        }

        const panTargets = getPanTarget(y);
        if (panTargets.length === 1) {
            if (panTargets[0] === 'in') {
                State.dragState.axisTarget = 'input';
                State.dragState.startScale = State.view.scaleInput;
            } else if (panTargets[0] === 'out') {
                State.dragState.axisTarget = 'output';
                State.dragState.startScale = State.view.scaleF;
            } else if (panTargets[0] === 'comp') {
                State.dragState.axisTarget = 'comp';
                State.dragState.startScale = State.view.scaleH;
            }
        } else if (panTargets.length === 2) {
            if (panTargets.includes('in') && panTargets.includes('out')) {
                State.dragState.axisTarget = 'in_out';
                State.dragState.startScale = State.view.scaleInput;
            } else if (panTargets.includes('out') && panTargets.includes('comp')) {
                State.dragState.axisTarget = 'out_comp';
                State.dragState.startScale = State.view.scaleF;
            }
        } else {
            State.dragState.axisTarget = 'all';
            State.dragState.startScale = State.view.scaleInput;
        }
        return;
    }

    let hit = null;

    if (Math.abs(y - y1) < hitRadius) {
        // Check dots
        const pxF = logicXToPx(State.inputs.f, State.view.scaleInput, State.view.offsetIn);
        const pxG = logicXToPx(State.inputs.g, State.view.scaleInput, State.view.offsetIn);

        if (startsAt('f') && Math.abs(x - pxF) < hitRadius) {
            hit = 'f';
        } else if (startsAt('g') && Math.abs(x - pxG) < hitRadius && !(State.linkInputs && startsAt('f'))) {
            hit = 'g';
        }

        if (hit) {
            State.dragState.active = true;
            State.dragState.target = hit;
        } else {
            // Pan
            State.dragState.active = true;
            State.dragState.axisTarget = 'pan';
            State.dragState.panTargetAxes = getPanTarget(y);
            State.dragState.startX = x;
            State.dragState.startOffsetIn = State.view.offsetIn;
            State.dragState.startOffsetOut = State.view.offsetOut;
            State.dragState.startOffsetComp = State.view.offsetComp;
        }
    } else {
        // Pan
        State.dragState.active = true;
        State.dragState.axisTarget = 'pan';
        State.dragState.panTargetAxes = getPanTarget(y);
        State.dragState.startX = x;
        State.dragState.startOffsetIn = State.view.offsetIn;
        State.dragState.startOffsetOut = State.view.offsetOut;
        State.dragState.startOffsetComp = State.view.offsetComp;
    }
}

function handlePointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!State.dragState.active) {
        if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;

        State.hoverState.x = x;
        State.hoverState.y = y;
        // Handle hovering logic
        const { numAxes, y1, y2, y3 } = axisLayout();

        const hitRadius = 20;
        const hitArea = 40;

        let newHoverTarget = null;
        let newHoverAxis = null;

        if (e.shiftKey || State.options.dragPanActive) {
            const edgeArea = 50;
            if (x < edgeArea || x > rect.width - edgeArea) {
                newHoverAxis = 'spacing';
                if (numAxes === 3) {
                    if (Math.abs(y - y2) < 60) {
                        State.hoverState.spacingTarget = 'all';
                    } else if (y < y1 - 30 || y > y3 + 30) {
                        State.hoverState.spacingTarget = 'pan';
                    } else if (y < y2) {
                        State.hoverState.spacingTarget = 'top';
                    } else {
                        State.hoverState.spacingTarget = 'bottom';
                    }
                } else {
                    if (y < y1 - 30 || y > y2 + 30) {
                        State.hoverState.spacingTarget = 'pan';
                    } else {
                        State.hoverState.spacingTarget = 'all';
                    }
                }
            } else {
                const panTargets = getPanTarget(y);
                if (panTargets.length === 1) {
                    if (panTargets[0] === 'in') newHoverAxis = 'input';
                    else if (panTargets[0] === 'out') newHoverAxis = 'output';
                    else if (panTargets[0] === 'comp') newHoverAxis = 'comp';
                } else if (panTargets.length === 2) {
                    if (panTargets.includes('in') && panTargets.includes('out')) newHoverAxis = 'in_out';
                    else if (panTargets.includes('out') && panTargets.includes('comp')) newHoverAxis = 'out_comp';
                } else {
                    newHoverAxis = 'all';
                }
            }
        } else if (Math.abs(y - y1) < hitRadius) {
            const pxF = logicXToPx(State.inputs.f, State.view.scaleInput, State.view.offsetIn);
            const pxG = logicXToPx(State.inputs.g, State.view.scaleInput, State.view.offsetIn);
            if (startsAt('f') && Math.abs(x - pxF) < hitRadius) {
                newHoverTarget = 'f';
            } else if (startsAt('g') && Math.abs(x - pxG) < hitRadius && !(State.linkInputs && startsAt('f'))) {
                newHoverTarget = 'g';
            }
        }

        State.hoverState.target = newHoverTarget;
        State.hoverState.axisTarget = newHoverAxis;

        // Update cursor
        if (State.hoverState.target) {
            canvas.style.cursor = 'grab';
        } else if (State.hoverState.axisTarget === 'spacing') {
            canvas.style.cursor = State.hoverState.spacingTarget === 'pan' ? 'move' : 'ns-resize';
        } else if (State.hoverState.axisTarget) {
            if (e.shiftKey || State.options.dragPanActive) {
                canvas.style.cursor = 'ew-resize';
            } else {
                canvas.style.cursor = 'grab';
            }
        } else {
            canvas.style.cursor = 'default';
        }
        return;
    }

    // if dragging
    canvas.style.cursor = State.dragState.target ? 'grabbing' : (State.dragState.axisTarget === 'spacing' ? (State.dragState.spacingTarget === 'pan' ? 'move' : 'ns-resize') : (State.dragState.isShift ? 'ew-resize' : 'grabbing'));

    if (State.dragState.target) {
        // Move input dot
        const scale = State.view.scaleInput;
        const newLogicX = pxToLogicX(x, scale, State.view.offsetIn);

        State.inputs[State.dragState.target] = newLogicX;
        if (State.linkInputs) {
            State.inputs.f = newLogicX;
            State.inputs.g = newLogicX;
        }

        // Add trace point
        const keysToTrace = State.linkInputs ? ['f', 'g'] : [State.dragState.target];
        keysToTrace.forEach(k => {
            if (startsAt(k) && State.functions[k].trace) {
                const res = evalFunc(k, newLogicX);
                const traces = State.traces[k];
                const lastTrace = traces[traces.length - 1];

                const pxIn = logicXToPx(newLogicX, State.view.scaleInput, State.view.offsetIn);
                const lastPxIn = lastTrace ? logicXToPx(lastTrace.in, State.view.scaleInput, State.view.offsetIn) : -999;

                if (!lastTrace || Math.abs(pxIn - lastPxIn) > 8) {
                    traces.push({ in: newLogicX, out: res });
                    if (traces.length > State.options.traceLength) traces.shift();

                    if (outerKey()) {
                        const resH = evalFunc(outerKey(), res);
                        State.traces[`h_${k}`].push({ in: res, out: resH });
                        if (State.traces[`h_${k}`].length > State.options.traceLength) State.traces[`h_${k}`].shift();
                    }
                }
            }
        });
    } else if (State.dragState.axisTarget === 'pan') {
        const dx = x - State.dragState.startX;
        if (State.dragState.panTargetAxes.includes('in')) State.view.offsetIn = State.dragState.startOffsetIn + dx;
        if (State.dragState.panTargetAxes.includes('out')) State.view.offsetOut = State.dragState.startOffsetOut + dx;
        if (State.dragState.panTargetAxes.includes('comp')) State.view.offsetComp = State.dragState.startOffsetComp + dx;
    } else if (State.dragState.isShift) {
        // Zoom/Resize
        if (State.dragState.axisTarget === 'spacing') {
            const dy = y - State.dragState.startY;
            let target = State.dragState.spacingTarget;
            let delta = 0;
            const { centerY } = axisLayout();

            if (target === 'all') {
                delta = Math.abs(y - centerY) - Math.abs(State.dragState.startY - centerY);
            } else if (target === 'top') {
                delta = -dy; // dragging UP increases distance
            } else if (target === 'bottom') {
                delta = dy; // dragging DOWN increases distance
            }

            if (target === 'pan') {
                State.view.offsetY = State.dragState.startOffsetY + dy;
            } else if (target === 'all') {
                const deltaAll = Math.abs(y - centerY) - Math.abs(State.dragState.startY - centerY);
                State.options.dist12 = Math.max(20, Math.min(1000, State.dragState.startSpacing12 + deltaAll));
                State.options.dist23 = Math.max(20, Math.min(1000, State.dragState.startSpacing23 + deltaAll));
            } else if (target === 'top') {
                State.options.dist12 = Math.max(20, Math.min(1000, State.dragState.startSpacing12 + delta));
            } else if (target === 'bottom') {
                State.options.dist23 = Math.max(20, Math.min(1000, State.dragState.startSpacing23 + delta));
            }
        } else {
            const dx = x - State.dragState.startX;
            // Exponential zoom for smooth, virtually infinite zooming
            let newScale = State.dragState.startScale * Math.exp(dx * 0.005);
            if (newScale < 1e-15) newScale = 1e-15;
            if (newScale > 1e15) newScale = 1e15;

            const w2 = stage.w / 2;
            const getAnchorLogic = (startOffset) => {
                const minLogic = (0 - w2 - startOffset) / State.dragState.startScale;
                const maxLogic = (stage.w - w2 - startOffset) / State.dragState.startScale;
                return Math.max(minLogic, Math.min(maxLogic, 0));
            };

            const logicIn = getAnchorLogic(State.dragState.startOffsetIn);
            const logicOut = getAnchorLogic(State.dragState.startOffsetOut);
            const logicComp = getAnchorLogic(State.dragState.startOffsetComp);

            if (State.dragState.axisTarget === 'all') {
                State.view.scaleInput = newScale;
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.scaleH = newScale;
                State.view.offsetIn = State.dragState.startOffsetIn + logicIn * (State.dragState.startScale - newScale);
                State.view.offsetOut = State.dragState.startOffsetOut + logicOut * (State.dragState.startScale - newScale);
                State.view.offsetComp = State.dragState.startOffsetComp + logicComp * (State.dragState.startScale - newScale);
            } else if (State.dragState.axisTarget === 'in_out') {
                State.view.scaleInput = newScale;
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.offsetIn = State.dragState.startOffsetIn + logicIn * (State.dragState.startScale - newScale);
                State.view.offsetOut = State.dragState.startOffsetOut + logicOut * (State.dragState.startScale - newScale);
            } else if (State.dragState.axisTarget === 'out_comp') {
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.scaleH = newScale;
                State.view.offsetOut = State.dragState.startOffsetOut + logicOut * (State.dragState.startScale - newScale);
                State.view.offsetComp = State.dragState.startOffsetComp + logicComp * (State.dragState.startScale - newScale);
            } else if (State.dragState.axisTarget === 'output') {
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.offsetOut = State.dragState.startOffsetOut + logicOut * (State.dragState.startScale - newScale);
            } else if (State.dragState.axisTarget === 'comp') {
                State.view.scaleH = newScale;
                State.view.offsetComp = State.dragState.startOffsetComp + logicComp * (State.dragState.startScale - newScale);
            } else {
                State.view.scaleInput = newScale;
                State.view.offsetIn = State.dragState.startOffsetIn + logicIn * (State.dragState.startScale - newScale);
            }
        }
    }
}

function handlePointerUp() {
    State.dragState.active = false;
    State.dragState.target = null;
    State.dragState.axisTarget = null;
    canvas.style.cursor = 'default';
}

// Basic Touch Handlers (Mapping to pointer logic and multi-touch)
function handleTouchDown(e) {
    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.button = 0;
        e.shiftKey = false;
        handlePointerDown(e);
    } else if (e.touches.length === 2) {
        State.dragState.active = false; // Cancel any 1-finger drag
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const t1 = e.touches[0];
        const t2 = e.touches[1];

        const x1 = t1.clientX - rect.left;
        const y1 = t1.clientY - rect.top;
        const x2 = t2.clientX - rect.left;
        const y2 = t2.clientY - rect.top;

        const dx = x2 - x1;
        const dy = y2 - y1;
        const initialDist = Math.hypot(dx, dy);

        const centerX = (x1 + x2) / 2;
        const centerY = (y1 + y2) / 2;

        State.pinchState.active = true;
        State.pinchState.initialDist = initialDist;
        State.pinchState.initialX = centerX;
        State.pinchState.initialOffsetIn = State.view.offsetIn;
        State.pinchState.initialOffsetOut = State.view.offsetOut;
        State.pinchState.initialOffsetComp = State.view.offsetComp;
        State.pinchState.initialOffsetComp = State.view.offsetComp;

        const { numAxes, y1: axisY1, y2: axisY2, y3: axisY3, centerY: canvasCenterY } = axisLayout();

        if (Math.abs(dy) > Math.abs(dx) * 1.5) {
            // Vertical pinch (spacing)
            State.pinchState.isVertical = true;
            State.pinchState.axisTarget = 'spacing';
            if (numAxes === 3) {
                if (Math.abs(centerY - canvasCenterY) < 40 || centerY < axisY1 - 20 || centerY > axisY3 + 20) {
                    State.pinchState.spacingTarget = 'all';
                } else if (centerY < canvasCenterY) {
                    State.pinchState.spacingTarget = 'top';
                } else {
                    State.pinchState.spacingTarget = 'bottom';
                }
            } else {
                State.pinchState.spacingTarget = 'all';
            }
            takeSpacing();
            State.pinchState.initialSpacing12 = State.options.dist12;
            State.pinchState.initialSpacing23 = State.options.dist23;
        } else {
            // Horizontal pinch (scaling)
            State.pinchState.isVertical = false;

            const hitArea = 60; // larger hit area for fingers
            if (Math.abs(centerY - axisY2) < hitArea) {
                State.pinchState.axisTarget = 'output';
                State.pinchState.initialScale = State.view.scaleF;
            } else if (numAxes === 3 && Math.abs(centerY - axisY3) < hitArea) {
                State.pinchState.axisTarget = 'comp';
                State.pinchState.initialScale = State.view.scaleH;
            } else if (Math.abs(centerY - axisY1) < hitArea) {
                State.pinchState.axisTarget = 'input';
                State.pinchState.initialScale = State.view.scaleInput;
            } else {
                State.pinchState.axisTarget = 'all';
                State.pinchState.initialScale = State.view.scaleInput;
            }

            State.dragState.active = true;
            State.dragState.axisTarget = State.pinchState.axisTarget;
        }
    }
}

function handleTouchMove(e) {
    if (e.touches.length === 1 && !State.pinchState.active) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.shiftKey = false;
        handlePointerMove(e);
    } else if (e.touches.length === 2 && State.pinchState.active) {
        e.preventDefault();

        const rect = canvas.getBoundingClientRect();
        const t1 = e.touches[0];
        const t2 = e.touches[1];

        const x1 = t1.clientX - rect.left;
        const y1 = t1.clientY - rect.top;
        const x2 = t2.clientX - rect.left;
        const y2 = t2.clientY - rect.top;

        const dx = x2 - x1;
        const dy = y2 - y1;
        const currentDist = Math.hypot(dx, dy);

        const ratio = currentDist / State.pinchState.initialDist;

        if (State.pinchState.isVertical) {
            if (State.pinchState.spacingTarget === 'all') {
                State.options.dist12 = Math.max(20, Math.min(1000, State.pinchState.initialSpacing12 * ratio));
                State.options.dist23 = Math.max(20, Math.min(1000, State.pinchState.initialSpacing23 * ratio));
            } else if (State.pinchState.spacingTarget === 'top') {
                State.options.dist12 = Math.max(20, Math.min(1000, State.pinchState.initialSpacing12 * ratio));
            } else if (State.pinchState.spacingTarget === 'bottom') {
                State.options.dist23 = Math.max(20, Math.min(1000, State.pinchState.initialSpacing23 * ratio));
            }
        } else {
            let newScale = State.pinchState.initialScale * ratio;
            if (newScale < 1e-15) newScale = 1e-15;
            if (newScale > 1e15) newScale = 1e15;

            const centerX = (x1 + x2) / 2;
            const w2 = stage.w / 2;
            const logicIn = (State.pinchState.initialX - State.pinchState.initialOffsetIn - w2) / State.pinchState.initialScale;
            const logicOut = (State.pinchState.initialX - State.pinchState.initialOffsetOut - w2) / State.pinchState.initialScale;
            const logicComp = (State.pinchState.initialX - State.pinchState.initialOffsetComp - w2) / State.pinchState.initialScale;

            if (State.pinchState.axisTarget === 'all') {
                State.view.scaleInput = newScale;
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.scaleH = newScale;
                State.view.offsetIn = centerX - w2 - logicIn * newScale;
                State.view.offsetOut = centerX - w2 - logicOut * newScale;
                State.view.offsetComp = centerX - w2 - logicComp * newScale;
            } else if (State.pinchState.axisTarget === 'output') {
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.offsetOut = centerX - w2 - logicOut * newScale;
            } else if (State.pinchState.axisTarget === 'comp') {
                State.view.scaleH = newScale;
                State.view.offsetComp = centerX - w2 - logicComp * newScale;
            } else {
                State.view.scaleInput = newScale;
                State.view.offsetIn = centerX - w2 - logicIn * newScale;
            }
        }
    }
}

function handleTouchUp(e) {
    handlePointerUp();
    if (e.touches.length < 2) {
        State.pinchState.active = false;
        State.pinchState.axisTarget = null;
    }
    if (e.touches.length === 0) {
        State.hoverState.target = null;
        State.hoverState.axisTarget = null;
        State.hoverState.spacingTarget = null;
    }
}

function handleWheel(e) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const targetAxes = getPanTarget(y);

    if (targetAxes.includes('in')) State.view.offsetIn -= e.deltaX;
    if (targetAxes.includes('out')) State.view.offsetOut -= e.deltaX;
    if (targetAxes.includes('comp')) State.view.offsetComp -= e.deltaX;

    State.scrollState.activeAxes = targetAxes;
    clearTimeout(State.scrollState.timer);
    State.scrollState.timer = setTimeout(() => {
        State.scrollState.activeAxes = [];
        wake();
    }, 150);
}

// Rendering

const COLORS = {
    dark: { text: '#e0e0e0', muted: '#8f889f', bg: '#0f0e15', panel: '#16141f', 'grid-faint': 'rgba(190,178,240,0.07)', axis: '#8a839c', 'axis-moving': '#5b5568', active: '#80e535' },
    light: { text: '#333333', muted: '#77737f', bg: '#ffffff', panel: '#ffffff', 'grid-faint': 'rgba(40,30,80,0.07)', axis: '#8b8794', 'axis-moving': '#c0bdc8', active: '#3f9c12' }
};
const getThemeColor = name => COLORS[State.options.darkMode ? 'dark' : 'light'][name] || name;

// The canvas is drawn only when something has changed; when all is still, nothing runs.
const stage = { w: 0, h: 0, graphs: 0 };
let dirty = true;
let frameAsked = false;
let introStart = null;

function wake() {
    dirty = true;
    askFrame();
}

function askFrame() {
    if (frameAsked) return;
    frameAsked = true;
    requestAnimationFrame(frame);
}

function frame(time) {
    frameAsked = false;
    if (introStart === null) return;
    const { fg, h } = State.cartesianDimensions;
    const resizing = Motion.gliding(fg) || Motion.gliding(h);
    Motion.step(time);
    if (resizing) applyCartesianDimensions();
    if (dirty || Motion.busy()) {
        dirty = false;
        draw();
        scheduleSave();
    }
    const pulsing = drawPulses(time);
    if (dirty || pulsing || Motion.busy()) askFrame();
}

// Where the axes are right now, also halfway through a change
function axisLayout() {
    const third = Motion.get('third');
    const mix = (a, b) => a + (b - a) * third;
    const top = Motion.get('graphs') * stage.graphs;
    const room = stage.h - top;
    const centerY = top + room / 2 + (State.view.offsetY || 0);
    // The spacing that uses the room there is, or the one chosen by hand
    const fit = Math.max(0.3, Math.min(1.3, (room - 100) / mix(150, 300))) * 150;
    const free = Motion.get('free');
    const dist12 = State.options.dist12 + (fit - State.options.dist12) * free;
    const dist23 = State.options.dist23 + (fit - State.options.dist23) * free;
    return {
        numAxes: hasThirdAxis() ? 3 : 2,
        centerY, dist12, dist23,
        y1: centerY - mix(dist12 / 2, dist12),
        y2: centerY + mix(dist12 / 2, 0),
        y3: centerY + mix(dist12 / 2 + dist23, dist23)
    };
}

// From the automatic spacing to one chosen by hand, without a jump
function takeSpacing() {
    const { dist12, dist23 } = axisLayout();
    Object.assign(State.options, { dist12, dist23, spacingSet: true });
    Motion.set('free', 0);
}

// Say where every moving value should be; Motion takes it there
const after = { f: null, g: null }; // what comes after each function, also while it fades away
let shownInner = null;
let shownLink = '';
function aimMotion() {
    const outer = outerKey();
    if (outer) shownInner = innerKey();
    ['f', 'g'].forEach(k => {
        if (outer && startsAt(k)) after[k] = outer;
        else if (!Motion.get(k)) after[k] = null;
    });
    Motion.aim('swap', 0);

    const wait = introStart === null ? 0 : Math.max(0, introStart + 700 - performance.now());
    ['f', 'g'].forEach((k, i) => {
        Motion.aim(k, startsAt(k) ? 1 : 0, { delay: wait + (wait ? i * 140 : 0), duration: wait ? 620 : undefined });
        Motion.aim(`second_${k}`, outer === k ? 1 : 0, { delay: wait, duration: wait ? 620 : undefined });
        Motion.aim(`samples_${k}`, State.functions[k].sampling && startsAt(k) ? 1 : 0, { delay: wait && wait + 400, duration: 700 });
    });
    Motion.aim('axes', 1, { duration: 1000 });
    Motion.aim('free', State.options.spacingSet ? 0 : 1, { from: State.options.spacingSet ? 0 : 1 });
    Motion.aim('linked', State.linkInputs ? 1 : 0, { from: State.linkInputs ? 1 : 0 });
    Motion.aim('stretch', State.options.dragPanActive ? 1 : 0);
    ['input', 'output', 'comp'].forEach(name => Motion.aim(`on_${name}`, isAxisActive(name) ? 1 : 0, { duration: 180 }));
    const { hoverState, dragState, cartDragState } = State;
    const held = cartDragState.active ? (cartDragState.type === 'input' ? cartDragState.target : null) : (cartDragState.hover?.type === 'input' ? cartDragState.hover.target : null);
    const touched = [hoverState.target, dragState.target, held];
    ['f', 'g'].forEach(k => Motion.aim(`hover_${k}`, touched.includes(k) || (State.linkInputs && !innerKey() && touched.some(Boolean)) ? 1 : 0, { duration: 180 }));
    Motion.aim('third', hasThirdAxis() ? 1 : 0, { delay: wait && wait / 2 });
    Motion.aim('graphs', State.options.cartesianMode ? 1 : 0);

    const link = `${State.options.compose}|${State.options.compConnection}`;
    if (link !== shownLink) {
        shownLink = link;
        if (outer && !Motion.get('swap')) Motion.set('link', 0);
    }
    Motion.aim('link', hasThirdAxis() ? 1 : 0, { delay: hasThirdAxis() ? wait + 200 : 0 });
}

const linkedColor = () => mixColors(State.functions.f.color, State.functions.g.color);

// What an axis measures: x, then f(x) and g(x), then h(f(x)) and h(g(x))
function axisName(axis) {
    if (axis === 'input') return [{ text: 'x', color: getThemeColor('text'), alpha: 1 }];
    const name = (k, then) => axis === 'output' ? { text: `${nameOf(k)}(x)`, color: State.functions[k].color }
        : { text: `${nameOf(then)}(${nameOf(k)}(x))`, color: secondColor(k, then) };
    return sideBySide(shownChains().filter(k => axis === 'output' || after[k]).map(k => {
        const mix = swapping(k), part = { ...name(k, after[k]), alpha: mix ? 1 : Motion.get(k) };
        const old = mix && name(was.first, was.then);
        return old && old.text !== part.text ? { ...part, was: old, mix } : part;
    }));
}

const sideBySide = parts => parts.filter(part => part.alpha > 0 && part.text !== ' ')
    .flatMap((part, i, all) => i ? [{ text: ' ', color: part.color, alpha: Math.min(all[i - 1].alpha, part.alpha) }, part] : [part]);

// A text that becomes another one rolls over: the old one leaves from the top, the new one comes from below
function roll(mix, write) {
    if (mix > 0.5) write(true, 10 * (mix - 1), mix * 2 - 1);
    else write(false, 10 * mix, 1 - mix * 2);
}

function nameWidth(context, name) {
    const width = part => context.measureText(part.text).width;
    return name.reduce((sum, part) => sum + (part.was ? width(part) + (width(part.was) - width(part)) * part.mix : width(part)) * part.alpha, 0);
}

function drawName(context, name, x, y, font, alpha = 1) {
    context.save();
    context.font = font;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.lineWidth = 4;
    context.lineJoin = 'round';
    context.strokeStyle = getThemeColor('bg');
    name.forEach(part => {
        const write = ({ text, color }, up, shown) => {
            context.globalAlpha = part.alpha * alpha * shown;
            context.strokeText(text, x, y + up);
            context.fillStyle = color;
            context.fillText(text, x, y + up);
        };
        if (part.was) roll(part.mix, (old, up, shown) => write(old ? part.was : part, up, shown));
        else write(part, 0, 1);
        x += nameWidth(context, [part]);
    });
    context.restore();
}

// The colour of an axis: green when it is the one that moves, a little green when it could
function axisColor(name) {
    return mixColors(getThemeColor('active'), getThemeColor('axis'), Math.max(Motion.get(`on_${name}`), 0.45 * Motion.get('stretch')));
}

// Two labels that would cover each other slide apart, and slide past each other when the points cross
function apart(name, a, b, widthA, widthB, amount = 1) {
    const room = (widthA + widthB) / 2 + 6;
    const towards = Math.sign(b - a) || Motion.get(name) || 1;
    Motion.aim(name, Math.sign(towards), { from: Math.sign(towards), duration: 260 });
    const push = Math.max(0, room - Math.abs(b - a)) / 2 * amount * Motion.get(name);
    return [a - push, b + push];
}

const secondColor = (key, then = after[key]) => then && then !== 'h' ? State.functions[then].color : shadeColor(State.functions[key].color, 20);

// The functions to draw from the first axis. While the order changes the old chain and the new one are the same drawing
const swapping = key => was && innerKey() === key ? Motion.get('swap') : 0;
const shownChains = () => ['f', 'g'].filter(k => swapping(k) || (Motion.get(k) > 0 && !(innerKey() && swapping(innerKey()) && k === was.first)));

// The values from an input on, and where they are: on their way from the old order, when it has just changed
function chainOf(key, x = State.inputs[key]) {
    const values = (first, then) => {
        const mid = evalFunc(first, x), color = State.functions[first].color;
        return { first, then, x, mid, end: then && !isNaN(mid) ? evalFunc(then, mid) : NaN, color, compColor: then ? secondColor(first, then) : color };
    };
    const now = values(key, after[key]), mix = swapping(key);
    if (!mix) return { ...now, atMid: now.mid, atEnd: now.end, alpha: Motion.get(key), growMid: 1, growEnd: 1 };
    const old = values(was.first, was.then), between = (a, b) => isNaN(b) ? a : a + (b - a) * mix;
    return {
        ...now, old, mix, alpha: 1,
        atMid: between(now.mid, old.mid), growMid: isNaN(old.mid) ? 1 - mix : 1,
        atEnd: between(now.end, old.end), growEnd: isNaN(old.end) ? 1 - mix : 1,
        color: mixColors(old.color, now.color, mix), compColor: mixColors(old.compColor, now.compColor, mix)
    };
}

// The words next to the three points of a chain
function wordsOf({ first, then, x, mid, end, color, compColor }, brief) {
    const { view, options } = State, text = getThemeColor('text');
    const a = formatVal(x, view.scaleInput), b = formatVal(mid, view.scaleF), c = formatVal(end, view.scaleH);
    if (!options.fullLabels) return { in: a, mid: b, end: c };
    const last = [{ text: nameOf(then || 'h'), color: compColor }, { text: '(', color: text }, { text: b, color }, { text: ') = ', color: text }, { text: c, color: compColor }];
    return {
        in: a,
        mid: [{ text: nameOf(first), color }, { text: '(', color: text }, { text: a, color }, { text: ') = ', color: text }, { text: b, color }],
        end: brief ? last : [
            { text: nameOf(then || 'h'), color: compColor }, { text: '(', color: text }, { text: nameOf(first), color }, { text: '(', color: text }, { text: a, color },
            { text: ')) = ', color: text }, ...last
        ]
    };
}

// Write a live value in a function box, only when it changes
function showValue(id, value, color) {
    const el = document.getElementById(id);
    if (!el) return;
    const visible = value !== null;
    if (el.hidden === visible) el.hidden = !visible;
    if (!visible) return;
    if (el.dataset.val !== value) {
        el.textContent = value;
        el.dataset.val = value;
    }
    if (el.dataset.color !== color) {
        el.style.color = color;
        el.dataset.color = color;
    }
}

function draw() {
    aimMotion();

    ctx.clearRect(0, 0, stage.w, stage.h);
    ctx.setLineDash([]);

    const layout = axisLayout();
    const { numAxes, y1, y2, y3 } = layout;
    const { view, options } = State;
    const third = Motion.get('third');
    const axes = Motion.get('axes');
    const outer = outerKey();
    const link = Motion.get('link');
    const inner = innerKey();

    // Axes
    const two = numAxes === 2;
    drawAxis(y1, 'input', view.scaleInput, view.offsetIn, isScrolled('in'), axes);
    drawAxis(y2, 'output', view.scaleF, view.offsetOut, isScrolled('out'), axes);
    if (third > 0) drawAxis(y3, 'comp', view.scaleH, view.offsetComp, isScrolled('comp'), Math.min(axes, third));
    drawSpacingHandle(layout);

    const shown = ['g', 'f'].filter(k => Motion.get(k) > 0);
    const chains = shownChains().reverse();
    const active = ['g', 'f'].filter(startsAt);
    const linked = State.linkInputs && active.length === 2;
    const conn = options.compConnection;
    const show12 = two || conn !== '1_to_3';
    const show23 = conn !== '1_to_3';
    const show13 = conn !== '2_to_3';

    // Samples and traces lie under everything else
    shown.forEach(key => {
        const color = State.functions[key].color;
        const compColor = secondColor(key);
        const args = [y1, y2, y3, view.scaleInput, view.scaleF, view.scaleH, color, compColor];
        if (Motion.get(`samples_${key}`) > 0) drawSamples(key, State.inputs[key], ...args, view.offsetIn, view.offsetOut, view.offsetComp);
        if (State.functions[key].trace && startsAt(key)) drawTraces(State.traces[key], ...args, key, view.offsetIn, view.offsetOut, view.offsetComp);
    });

    // Values, labels and their places
    const both = Math.min(Motion.get('f'), Motion.get('g'));
    const together = Motion.get('linked') * both;
    const brief = stage.w < (chains.length === 2 ? 760 : 380); // no room for the whole h(f(1)) = h(2) = 0.91
    const places = {};
    chains.forEach(key => {
        const p = places[key] = chainOf(key);
        const words = wordsOf(p, brief), old = p.old && wordsOf(p.old, brief);
        const label = at => old && labelText(old[at]) !== labelText(words[at]) ? { now: words[at], was: old[at], mix: p.mix } : words[at];
        p.labelTop = label('in');
        p.labelBottom = label('mid');
        p.labelColor = mixColors(linkedColor(), p.color, together);
        p.widthIn = measureLabelWidth(ctx, p.labelTop);
        p.widthOut = measureLabelWidth(ctx, p.labelBottom);
        p.in = labelX(logicXToPx(p.x, view.scaleInput, view.offsetIn), p.widthIn);
        p.out = labelX(logicXToPx(p.atMid, view.scaleF, view.offsetOut), p.widthOut);

        showValue(`in-val-${key}`, formatVal(p.x, view.scaleInput), State.functions[key].color);
        showValue(`out-val-${key}`, formatVal(p.mid, view.scaleF), State.functions[key].color);

        if (p.then && !isNaN(p.mid)) {
            p.labelComp = label('end');
            p.widthComp = measureLabelWidth(ctx, p.labelComp);
            p.comp = labelX(logicXToPx(p.atEnd, view.scaleH, view.offsetComp), p.widthComp);
        }
    });

    // Inputs above their axis, outputs below; side by side when they are close
    if (places.f && places.g) {
        const { f, g } = places;
        [['in', 'widthIn', both * (1 - together)], ['out', 'widthOut', both], ['comp', 'widthComp', both * link]].forEach(([at, width, amount]) => {
            if (isNaN(f[at] + g[at])) return;
            [g[at], f[at]] = apart(`side_${at}`, g[at], f[at], g[width], f[width], amount);
            const left = Math.min(g[at] - g[width] / 2, f[at] - f[width] / 2), right = Math.max(g[at] + g[width] / 2, f[at] + f[width] / 2);
            const close = Math.abs(g[at] - f[at]) < (g[width] + f[width]) / 2 + 8;
            const back = close ? Math.max(0, 6 - left) - Math.max(0, right - stage.w + 6) : 0;
            g[at] += back;
            f[at] += back;
        });
    }

    // Boxes of the second step
    ['f', 'g'].forEach(key => {
        const p = numAxes === 3 && startsAt(key) ? places[key] : null;
        const usable = p && !isNaN(p.mid);
        const first = usable && (inner ? formatVal(p.x, view.scaleInput) : formatVal(p.mid, view.scaleF));
        showValue(`in-val-h-${key}`, usable ? first : null, usable && State.functions[key].color);
        showValue(`out-val-h-${key}`, usable && !isNaN(p.end) ? formatVal(p.end, view.scaleH) : null, usable && secondColor(key));
    });
    if (inner && places[inner]) {
        const p = places[inner];
        showValue(`in-val-${outer}`, formatVal(p.mid, view.scaleF), State.functions[inner].color);
        showValue(`out-val-${outer}`, formatVal(p.end, view.scaleH), secondColor(inner));
    }

    // Arrows and points
    const labels = [];
    pulses.length = 0;
    chains.forEach(key => {
        const p = places[key];
        const grow = p.alpha * p.growMid;
        const split = linked ? (key === 'g' ? 'left' : 'right') : null;
        drawDynagraphPair(p.x, p.atMid, y1, y2, view.scaleInput, view.scaleF, view.offsetIn, view.offsetOut, p.color, true, false, {
            labelTop: p.labelTop, labelBottom: p.labelBottom, labelColor: p.labelColor, labelsToDraw: labels, splitMode: split,
            atIn: p.in, atOut: p.out, alphaIn: key === 'g' ? 1 - Motion.get('linked') * Motion.get('f') : 1,
            hover: Motion.get(`hover_${key}`), skipLine: !show12, grow, pulse: 0
        });

        // The second step starts when the first one is half way, and goes back before it
        const then = Math.min(link, Math.max(0, grow * 2 - 1)) * p.growEnd;
        if (!p.then || then === 0 || isNaN(p.mid)) return;
        const comp = { parentColor: p.color, labelsToDraw: labels, labelBottom: p.labelComp, grow: then, atOut: p.comp };
        if (show23) drawDynagraphPair(p.atMid, p.atEnd, y2, y3, view.scaleF, view.scaleH, view.offsetOut, view.offsetComp, p.compColor, true, true, { ...comp, pulse: 1 });
        if (show13) {
            drawDynagraphPair(p.x, p.atEnd, y1, y3, view.scaleInput, view.scaleH, view.offsetIn, view.offsetComp, show23 ? p.color : p.compColor, true, true, {
                ...comp, labelsToDraw: show23 ? null : labels, skipInputPoint: true, pulse: show23 ? null : 0
            });
        }
    });
    drawName(ctx, axisName('input'), 12, y1 - 13, LABEL_FONT, axes);
    drawName(ctx, axisName('output'), 12, y2 - 13, LABEL_FONT, axes);
    if (third > 0) drawName(ctx, axisName('comp'), 12, y3 - 13, LABEL_FONT, Math.min(axes, third));
    covers.length = 0;
    labels.forEach(fn => fn());

    if (Motion.get('graphs') > 0) Graphs.draw();
    if (!document.getElementById('advanced-tune-options').classList.contains('gone')) syncStateToLimitsUI();
}

function isAxisActive(name) {
    // The axis of a graph and the one of the dynagraph are the same: they light up together
    const cart = State.cartDragState.active ? State.cartDragState : State.cartDragState.hover;
    if (cart?.type === 'axis') {
        const pair = graphAxes(cart.box === 'cartesian-box-fg');
        if (name === pair[cart.target === 'axis-x' ? 0 : 1]) return true;
    }
    const target = State.dragState.active ? State.dragState.axisTarget : State.hoverState.axisTarget;
    if (target === 'all') return true;
    if (target === 'in_out') return name === 'input' || name === 'output';
    if (target === 'out_comp') return name === 'output' || name === 'comp';
    return target === name;
}

function isScrolled(name) {
    if (State.dragState.active && State.dragState.axisTarget === 'pan') return State.dragState.panTargetAxes.includes(name);
    return State.scrollState.activeAxes.includes(name);
}

// The double arrow at the edge while the distance between the axes changes
function drawSpacingHandle({ numAxes, y1, y2, y3 }) {
    const { hoverState, dragState, pinchState } = State;
    if (![hoverState, dragState, pinchState].some(s => s.axisTarget === 'spacing')) return;

    let right = false;
    if (dragState.active) right = dragState.startX > stage.w / 2;
    else if (hoverState.axisTarget === 'spacing') right = hoverState.x > stage.w / 2;
    const x = right ? stage.w - 20 : 20;

    let target = hoverState.spacingTarget;
    if (dragState.active) target = dragState.spacingTarget;
    if (pinchState.active && pinchState.axisTarget === 'spacing') target = pinchState.spacingTarget;

    const last = numAxes === 3 ? y3 : y2;
    const top = target === 'bottom' ? y2 : y1;
    const bottom = target === 'top' ? y2 : target === 'bottom' ? y3 : last;
    const tip = (y, dir) => {
        ctx.moveTo(x - 5, y - dir * 10);
        ctx.lineTo(x, y);
        ctx.lineTo(x + 5, y - dir * 10);
    };

    ctx.strokeStyle = getThemeColor('active');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (target === 'pan') {
        ctx.moveTo(x, top); ctx.lineTo(x, top - 30); tip(top - 30, -1);
        ctx.moveTo(x, bottom); ctx.lineTo(x, bottom + 30); tip(bottom + 30, 1);
    } else {
        ctx.moveTo(x, top); ctx.lineTo(x, bottom); tip(top, -1); tip(bottom, 1);
    }
    ctx.stroke();
}

// A light that runs along the arrows, from the input to the last output. It has its own canvas,
// so the graph itself is not drawn again for it.
const pulses = [];
const covers = []; // the labels: the light goes under them
let pulsesShown = false;
function drawPulses(time) {
    const wanted = State.options.animations && !Motion.still() && pulses.length > 0;
    if (!wanted && !pulsesShown) return false;
    pulseCtx.clearRect(0, 0, stage.w, stage.h);
    pulsesShown = wanted;
    if (!wanted) return false;

    const travel = 900;
    const now = time % (3 * travel); // --beat in css/style.css
    pulseCtx.lineCap = 'round';
    pulseCtx.lineWidth = 2.5;
    pulses.forEach(p => {
        const t = (now - p.step * travel) / travel;
        if (t <= 0 || t >= 1) return;
        const at = u => [p.x1 + (p.x2 - p.x1) * u, p.y1 + (p.y2 - p.y1) * u];
        const glide = u => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); };
        const [ax, ay] = at(glide((t - 0.18) / 0.82));
        const [bx, by] = at(glide(t / 0.82));
        if (ax === bx && ay === by) return;
        const light = pulseCtx.createLinearGradient(ax, ay, bx, by);
        light.addColorStop(0, withAlpha(p.color, 0));
        light.addColorStop(1, State.options.darkMode ? '#ffffff' : p.color);
        pulseCtx.strokeStyle = light;
        pulseCtx.beginPath();
        pulseCtx.moveTo(ax, ay);
        pulseCtx.lineTo(bx, by);
        pulseCtx.stroke();
    });
    covers.forEach(rect => pulseCtx.clearRect(...rect));
    return true;
}

function calculateStep(logicWidth, pixelWidth) {
    const targetTickCount = pixelWidth / 80;
    const rawStep = logicWidth / targetTickCount;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const normalized = rawStep / magnitude;
    let step;
    if (normalized < 1.5) step = 1 * magnitude;
    else if (normalized < 3.5) step = 2 * magnitude;
    else if (normalized < 7.5) step = 5 * magnitude;
    else step = 10 * magnitude;

    if (step <= 0 || !isFinite(step)) step = 1;
    return step;
}

// The number of a tick, with the digits that its step needs
function tickText(value, step) {
    if (!value) return '0';
    if (step >= 1e5 || step < 1e-5) return power(Number(value.toPrecision(8)));
    return value.toFixed(step >= 1 ? 0 : Math.max(0, -Math.floor(Math.log10(step) + 1e-9))).replace('-', '−');
}

function drawAxis(y, name, scale, offset, isScrolled = false, grow = 1) {
    const w = stage.w;
    const reach = w / 2 * grow;
    if (reach < 1) return;

    const color = isScrolled ? getThemeColor('axis-moving') : axisColor(name);

    ctx.save();
    ctx.globalAlpha = Math.min(1, grow * 1.5);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    const line = Math.round(y) + 0.5;
    ctx.beginPath();
    ctx.moveTo(w / 2 - reach, line);
    ctx.lineTo(w / 2 + reach, line);

    // Ticks: the spacing follows the zoom, with finer ones in between
    const startX = pxToLogicX(0, scale, offset);
    const endX = pxToLogicX(w, scale, offset);
    const step = calculateStep(endX - startX, w);
    const near = px => Math.abs(px - w / 2) <= reach;
    const first = Math.floor(startX / step);
    const last = Math.ceil(endX / step);

    for (let i = first; i <= last; i++) {
        const px = logicXToPx(i * step, scale, offset);
        if (!near(px)) continue;
        const reachDown = i === 0 ? 8 : 5;
        ctx.moveTo(px, line - reachDown);
        ctx.lineTo(px, line + reachDown);
    }
    ctx.stroke();

    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    for (let i = first * 5; i <= last * 5; i++) {
        if (i % 5 === 0) continue;
        const px = logicXToPx(i * step / 5, scale, offset);
        if (!near(px)) continue;
        ctx.moveTo(px, line - 2.5);
        ctx.lineTo(px, line + 2.5);
    }
    ctx.stroke();

    ctx.globalAlpha = Math.min(1, grow * 1.5);
    ctx.font = '10px "Space Mono"';
    ctx.fillStyle = mixColors(getThemeColor('active'), getThemeColor('muted'), Motion.get(`on_${name}`));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = first; i <= last; i++) {
        const px = logicXToPx(i * step, scale, offset);
        if (!near(px)) continue;
        const text = tickText(i * step, step);
        const half = ctx.measureText(text).width / 2;
        ctx.globalAlpha = Math.min(1, grow * 1.5) * Math.max(0, Math.min(1, (Math.min(px, w - px) - half) / 8)); // not cut at the border
        ctx.fillText(text, px, y + 9);
    }
    ctx.restore();
}

const LABEL_FONT = 'bold 12px "Space Mono"';

// A label is a text, parts in different colours, or one of these becoming another: { now, was, mix }
const labelText = label => Array.isArray(label) ? label.map(part => part.text).join('') : label;
function measureLabelWidth(ctx, label) {
    if (!label) return 0;
    if (label.was) {
        const now = measureLabelWidth(ctx, label.now);
        return now + (measureLabelWidth(ctx, label.was) - now) * label.mix;
    }
    ctx.font = LABEL_FONT;
    return ctx.measureText(labelText(label)).width + 16;
}

// Keep a label whole at the edges of the window; one that belongs to a point far outside goes with it
function labelX(px, width) {
    const edge = width / 2 + 6;
    if (width > stage.w - 12) return px;
    if (px < edge) return edge + Math.min(0, px);
    if (px > stage.w - edge) return stage.w - edge + Math.max(0, px - stage.w);
    return px;
}

function drawLabelBox(ctx, labelObj, x, y, defaultColor, anchor = 'bottom', alpha = 1) {
    const w = measureLabelWidth(ctx, labelObj);
    const h = 22;
    const bx = x - w / 2;
    const by = Math.round(anchor === 'bottom' ? y - h : y) + 0.5;
    if (alpha > 0.5) covers.push([bx, by, w, h]);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 6);
    else ctx.rect(bx, by, w, h);
    ctx.fillStyle = getThemeColor('panel');
    ctx.fill();
    const tint = ctx.createLinearGradient(bx, 0, bx + w, 0);
    tint.addColorStop(0, withAlpha(defaultColor, 0.22));
    tint.addColorStop(1, withAlpha(defaultColor, 0.05));
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.strokeStyle = withAlpha(defaultColor, 0.45);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = LABEL_FONT;
    const write = (label, up, shown) => {
        let currX = x - (measureLabelWidth(ctx, label) - 16) / 2;
        ctx.globalAlpha = alpha * shown;
        [label].flat().forEach(seg => {
            ctx.fillStyle = seg.color || defaultColor;
            ctx.fillText(seg.text ?? seg, currX, by + h / 2 + 1 + up);
            currX += ctx.measureText(seg.text ?? seg).width;
        });
    };
    if (labelObj.was) {
        ctx.clip(); // the box is still the path
        roll(labelObj.mix, (old, up, shown) => write(old ? labelObj.was : labelObj.now, up, shown));
    } else write(labelObj, 0, 1);
    ctx.restore();
}

// Half a circle or a whole one: two linked inputs share the same point
function dot(x, y, r, side = null, context = ctx) {
    context.beginPath();
    if (side === 'left') context.arc(x, y, r, Math.PI / 2, Math.PI * 1.5);
    else if (side === 'right') context.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
    else context.arc(x, y, r, 0, Math.PI * 2);
}

function cross(x, y, s, side = null) {
    const left = side === 'right' ? 0 : s;
    const right = side === 'left' ? 0 : s;
    ctx.beginPath();
    ctx.moveTo(x - left, y - left); ctx.lineTo(x, y); ctx.lineTo(x - left, y + left);
    ctx.moveTo(x + right, y - right); ctx.lineTo(x, y); ctx.lineTo(x + right, y + right);
    ctx.stroke();
}

// An input, its output and the arrow between them. opts.grow (0 to 1) draws the arrow only part of the way.
function drawDynagraphPair(logicIn, logicOut, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, isMain, isComp = false, opts = {}) {
    const {
        labelTop = null, labelBottom = null, labelColor = null, labelsToDraw = null,
        atIn = null, atOut = null, alphaIn = 1, hover = 0, parentColor = null, customAlpha = 1, splitMode = null, grow = 1, pulse = null,
        skipLine = false, skipInputPoint = false
    } = opts;

    const pxIn = logicXToPx(logicIn, scaleIn, offsetIn);
    const pxOut = logicXToPx(logicOut, scaleOut, offsetOut);
    const density = State.options.samplingDensity;
    const radius = isMain ? 5 : (density > 25 ? 1 : density > 15 ? 1.5 : density > 8 ? 2 : 3);
    const undefinedHere = isNaN(logicOut);

    // Samples and traces: a thin line and two dots
    if (!isMain) {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1;
        if (undefinedHere) {
            ctx.globalAlpha = customAlpha;
            cross(pxIn, y1, Math.max(1, radius * 1.5));
        } else {
            if (!skipLine) {
                ctx.globalAlpha = 0.4 * customAlpha;
                ctx.beginPath();
                ctx.moveTo(pxIn, y1);
                ctx.lineTo(pxOut, y2);
                ctx.stroke();
            }
            ctx.globalAlpha = 0.5 * customAlpha;
            dot(pxIn, y1, radius); ctx.fill();
            dot(pxOut, y2, radius); ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
    }

    const appear = Math.min(1, grow * 3);
    const arrived = Math.max(0, (grow - 0.85) / 0.15);
    const landed = Math.max(0, grow * 2 - 1); // its words, a little before
    const tipX = pxIn + (pxOut - pxIn) * grow;
    const tipY = y1 + (y2 - y1) * grow;

    if (!undefinedHere && !skipLine) {
        const fade = ctx.createLinearGradient(pxIn, y1, pxOut, y2);
        fade.addColorStop(0, withAlpha(color, 0.35));
        fade.addColorStop(1, color);
        ctx.save();
        if (State.options.darkMode) {
            ctx.shadowColor = withAlpha(color, 0.7);
            ctx.shadowBlur = 10;
        }
        ctx.strokeStyle = fade;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(pxIn, y1);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        ctx.restore();
        if (grow === 1 && pulse !== null) pulses.push({ x1: pxIn, y1, x2: pxOut, y2, color, step: pulse });
    }

    // Input: a handle to drag on the first axis, a point in two colours on the second
    if (!skipInputPoint) {
        ctx.globalAlpha = appear;
        if (isComp) {
            ctx.fillStyle = getThemeColor('bg');
            dot(pxIn, y1, radius + 2); ctx.fill();
            ctx.fillStyle = parentColor;
            ctx.beginPath(); ctx.arc(pxIn, y1, radius, Math.PI, 0); ctx.fill();
            ctx.fillStyle = color;
            ctx.beginPath(); ctx.arc(pxIn, y1, radius, 0, Math.PI); ctx.fill();
        } else {
            const ring = 12 + 3 * hover;
            ctx.fillStyle = withAlpha(color, 0.18 + 0.14 * hover);
            ctx.strokeStyle = withAlpha(color, 0.6 + 0.4 * hover);
            ctx.lineWidth = 1;
            dot(pxIn, y1, ring * appear, splitMode); ctx.fill(); ctx.stroke();
            ctx.fillStyle = color;
            if (!undefinedHere) { dot(pxIn, y1, radius, splitMode); ctx.fill(); }
        }
        if (undefinedHere) {
            ctx.strokeStyle = color;
            ctx.lineWidth = isComp ? 1.5 : 2;
            if (isComp) { ctx.fillStyle = getThemeColor('bg'); dot(pxIn, y1, radius); ctx.fill(); }
            cross(pxIn, y1, isComp ? 3 : 5, splitMode);
        }
        ctx.globalAlpha = 1;
    }

    // Output: the arrow head, then the point it reaches
    if (!undefinedHere) {
        const angle = Math.atan2(y2 - y1, pxOut - pxIn);
        if (!skipLine) {
            const back = arrived * (radius + 5);
            const x = tipX - back * Math.cos(angle);
            const y = tipY - back * Math.sin(angle);
            const wing = a => ctx.lineTo(x - 9 * Math.cos(angle + a), y - 9 * Math.sin(angle + a));
            ctx.globalAlpha = appear;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(x, y); wing(-0.42); wing(0.42);
            ctx.fill();
        }
        if (arrived > 0) {
            ctx.globalAlpha = arrived;
            ctx.fillStyle = getThemeColor('bg');
            dot(pxOut, y2, radius + 3.5); ctx.fill();
            ctx.strokeStyle = withAlpha(color, 0.7);
            ctx.lineWidth = 1;
            dot(pxOut, y2, radius + 3 + (1 - arrived) * 8); ctx.stroke();
            ctx.fillStyle = color;
            dot(pxOut, y2, radius); ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    if (labelsToDraw) {
        labelsToDraw.push(() => {
            if (labelTop && alphaIn > 0) drawLabelBox(ctx, labelTop, atIn ?? pxIn, y1 - 18, labelColor || color, 'bottom', appear * alphaIn);
            if (labelBottom && !undefinedHere && landed > 0) drawLabelBox(ctx, labelBottom, atOut ?? pxOut, y2 + 22, color, 'top', landed);
        });
    }
}

// The inputs to sample: every so many pixels of the first axis, or at the exact distance that was asked.
// "every" takes only one in so many, for a smaller picture of the same axis.
function sampleInputs(every = 1) {
    const { samplingDensity, samplingExactInterval, samplingStartVal, samplingEndVal } = State.options;
    const { scaleInput, offsetIn } = State.view;
    const step = samplingExactInterval || 100 / samplingDensity / scaleInput * every;
    const origin = samplingExactInterval ? samplingStartVal ?? 0 : 0;
    const from = Math.max(pxToLogicX(0, scaleInput, offsetIn), samplingStartVal ?? -Infinity);
    const to = Math.min(pxToLogicX(stage.w, scaleInput, offsetIn), samplingEndVal ?? Infinity);
    const list = [];
    for (let i = Math.ceil((from - origin) / step - 1e-6); origin + i * step <= to + step * 1e-6 && list.length < 3000; i++) {
        list.push(Number((origin + i * step).toPrecision(12)));
    }
    return list;
}

function drawSamples(key, currentX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, offsetIn, offsetOut, offsetComp) {
    const { samplingDensity: density, sampleOpacity: customAlpha, compConnection: conn } = State.options;
    const outer = Motion.get('third') > 0 ? after[key] : null;
    const rare = density >= 25 ? 5 : density >= 15 ? 4 : density >= 10 ? 3 : density >= 5 ? 2 : 1; // fewer crosses where there is no output

    // The samples spread out from the point when they are switched on
    const spread = Motion.get(`samples_${key}`) * stage.w / scaleIn;
    const second = customAlpha * Motion.get('link');
    sampleInputs().forEach((x, i) => {
        if (Math.abs(x - currentX) > spread) return;
        const out = evalFunc(key, x);
        if (isNaN(out) && i % rare) return;
        drawDynagraphPair(x, out, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, false, false, { customAlpha, skipLine: hasThirdAxis() && conn === '1_to_3' });

        if (!outer || isNaN(out) || !second) return;
        const last = evalFunc(outer, out);
        if (isNaN(last) && i % rare) return;
        if (conn !== '1_to_3') drawDynagraphPair(out, last, y2, y3, scaleOut, scaleH, offsetOut, offsetComp, compColor, false, true, { customAlpha: second });
        if (conn !== '2_to_3') drawDynagraphPair(x, last, y1, y3, scaleIn, scaleH, offsetIn, offsetComp, color, false, false, { customAlpha: second });
    });
}

function drawTraces(traceArray, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, key, offsetIn, offsetOut, offsetComp) {
    if (!traceArray) return;
    const outer = hasThirdAxis() ? outerKey() : null;
    const conn = State.options.compConnection;

    traceArray.forEach((pt, idx) => {
        const alpha = (State.options.traceOpacity / 0.5) * 0.8 * (idx / (traceArray.length - 1 || 1));

        const show12 = !outer || (conn === '2_to_3' || conn === 'both');
        drawDynagraphPair(pt.in, pt.out, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, false, false, { customAlpha: alpha, skipLine: !show12 });

        if (outer) {
            const outH = evalFunc(outer, pt.out);
            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(pt.out, outH, y2, y3, scaleOut, scaleH, offsetOut, offsetComp, compColor, false, false, { customAlpha: alpha });
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(pt.in, outH, y1, y3, scaleIn, scaleH, offsetIn, offsetComp, color, false, false, { customAlpha: alpha });
            }
        }
    });
}

// 1.23·10⁷
function power(v, digits) {
    const [front, exponent] = v.toExponential(digits).split('e');
    const small = [...exponent.replace('+', '')].map(c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('');
    return `${front}·10${small}`.replace('-', '−');
}

// A value with the digits that can be told apart at this zoom
function formatVal(v, scale = null) {
    if (isNaN(v)) return '—';
    if (Math.abs(v) >= 1e6) return power(v, 2);
    const step = scale && stage.w ? calculateStep(stage.w / scale, stage.w) : 1;
    const digits = step < 0.1 ? Math.min(12, Math.ceil(-Math.log10(step)) + 1) : 2;
    if (v && digits > 5 && Math.abs(v) < 1e-3) return power(v, 2);
    const text = v.toFixed(digits);
    return (Number(text) ? text : text.replace('-', '')).replace('-', '−');
}

document.addEventListener('DOMContentLoaded', init);

// Install: the browser offers it, or on an iPhone it is in the share menu
{
    const button = document.getElementById('install-pwa-btn');
    const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    const apple = /iPhone|iPad/.test(navigator.userAgent);
    let offer = null;

    button.classList.toggle('hidden', installed || !apple);
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        offer = e;
        button.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => button.classList.add('hidden'));
    button.addEventListener('click', async () => {
        if (!offer) {
            alert("To install this app, tap the Share icon and choose 'Add to Home Screen'.");
            return;
        }
        offer.prompt();
        if ((await offer.userChoice).outcome === 'accepted') button.classList.add('hidden');
        offer = null;
    });
}
