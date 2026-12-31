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

const nameOf = key => State.functions[key].name || key;
const isSelected = key => key !== 'h' && (innerKey() ? key === innerKey() : State.linkInputs || key === State.selectedFunction);

function setCompose(mode) {
    State.options.compose = mode;
    if (innerKey()) {
        State.functions.f.enabled = State.functions.g.enabled = true;
        State.selectedFunction = innerKey();
    }
    clearTraces();
    updateUIFromState();
    wake();
}

// g(f(x)) written out, when both are formulas
function composedFormula() {
    const inner = State.functions[innerKey()];
    const outer = State.functions[outerKey()];
    if (inner.isJS || outer.isJS) return '(JS)';
    try {
        const inside = math.parse(inner.expr);
        const wrapped = inside.isSymbolNode || inside.isConstantNode ? inside : new math.ParenthesisNode(inside);
        return math.parse(outer.expr).transform(node => node.isSymbolNode && node.name === 'x' ? wrapped : node).toString();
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
            const traceBtn = document.getElementById(`trace-${k}`);
            if (traceBtn) traceBtn.classList.toggle('active', State.functions[k].trace);
            const sampBtn = document.getElementById(`samp-${k}`);
            if (sampBtn) sampBtn.classList.toggle('active', State.functions[k].sampling);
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
    document.getElementById('btn-sync').disabled = Boolean(inner);
    Wires.update();

    const cartBoxH = document.getElementById('cartesian-box-h');
    if (cartBoxH.classList.contains('hidden') === hasThirdAxis()) {
        cartBoxH.classList.toggle('hidden', !hasThirdAxis());
        resizeCanvas();
    }

    const syncBtn = document.getElementById('btn-sync');
    if (syncBtn) {
        syncBtn.classList.toggle('active', State.linkInputs);
        setIcon(syncBtn.querySelector('.icon'), State.linkInputs ? 'link' : 'unlink');
        syncBtn.title = State.linkInputs ? 'The two inputs move together' : 'Each input moves on its own';
        syncBtn.setAttribute('aria-label', syncBtn.title);
        for (const k of ['f', 'g']) syncBtn.style.setProperty(`--color-${k}`, State.functions[k].color);
    }

    const dragPanBtn = document.getElementById('btn-drag-pan');
    if (dragPanBtn) {
        if (State.options.dragPanActive) dragPanBtn.classList.add('active');
        else dragPanBtn.classList.remove('active');
    }
    document.body.classList.toggle('drag-pan-active', State.options.dragPanActive);

    const btnDark = document.getElementById('btn-toggle-dark');
    if (btnDark) {
        setIcon(btnDark.querySelector('.icon'), State.options.darkMode ? 'dark_mode' : 'light_mode');
    }

    const btnAnim = document.getElementById('btn-toggle-anim');
    if (btnAnim) btnAnim.classList.toggle('active', State.options.animations);

    const btnCart = document.getElementById('btn-toggle-cartesian');
    if (btnCart) btnCart.classList.toggle('active', State.options.cartesianMode);

    const btnLabels = document.getElementById('btn-toggle-labels');
    if (btnLabels) btnLabels.classList.toggle('active', State.options.fullLabels);

    const compOptions = document.getElementById('composition-options');
    if (compOptions) {
        compOptions.classList.toggle('disabled', !hasThirdAxis());
    }

    const compBtns = document.querySelectorAll('#comp-connection-type .segmented-btn');
    compBtns.forEach(btn => {
        if (btn.getAttribute('data-val') === State.options.compConnection) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    document.getElementById('sampling-density').value = State.options.samplingDensity;
    wake();

    applyCartesianDimensions();
}

function applyCartesianDimensions() {
    const boxFg = document.getElementById('cartesian-box-fg');
    const boxH = document.getElementById('cartesian-box-h');
    if (boxFg) {
        boxFg.style.setProperty('--cart-w', State.cartesianDimensions.fg.w + 'px');
        boxFg.style.setProperty('--cart-h', State.cartesianDimensions.fg.h + 'px');
    }
    if (boxH) {
        boxH.style.setProperty('--cart-w', State.cartesianDimensions.h.w + 'px');
        boxH.style.setProperty('--cart-h', State.cartesianDimensions.h.h + 'px');
    }

    const resetCartBtn = document.getElementById('btn-reset-cart-size');
    if (resetCartBtn) {
        resetCartBtn.style.display = State.cartesianDimensions.isCustom ? 'inline-flex' : 'none';
    }
    resizeCanvas();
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

// Whatever the hand does may change the graph
function watchForChanges() {
    const always = ['mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click', 'dblclick', 'input', 'change', 'keydown', 'keyup'];
    always.forEach(type => window.addEventListener(type, wake, { capture: true, passive: true }));
    window.addEventListener('mousemove', e => {
        if (State.dragState.active || State.cartDragState.active || e.target.closest?.('.canvas-wrapper')) wake();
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
    document.querySelectorAll('.cartesian-box:not(.hidden)').forEach(box => {
        const graph = box.querySelector('canvas');
        if (!box.clientWidth) return;
        emptied = fitCanvas(graph, graph.getContext('2d'), box.clientWidth, box.clientHeight) || emptied;
        stage.graphs = Math.max(stage.graphs, box.offsetTop + box.parentElement.offsetTop + box.offsetHeight);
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
        tuneBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            advancedTuneOptions.classList.toggle('hidden');
            const isOpen = !advancedTuneOptions.classList.contains('hidden');
            tuneBtn.classList.toggle('active', isOpen);
            if (isOpen) {
                syncStateToLimitsUI();
            }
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

        const updateDensitySlider = () => {
            const densitySlider = document.getElementById('sampling-density');
            if (densitySlider) {
                const densityLabel = densitySlider.previousElementSibling;
                if (State.options.samplingExactInterval !== null) {
                    densitySlider.disabled = true;
                    densitySlider.style.opacity = '0.5';
                    if (densityLabel) densityLabel.style.opacity = '0.5';
                } else {
                    densitySlider.disabled = false;
                    densitySlider.style.opacity = '1';
                    if (densityLabel) densityLabel.style.opacity = '1';
                }
            }
        };

        document.getElementById('sample-start-input').addEventListener('change', (e) => {
            State.options.samplingStartVal = e.target.value !== '' ? parseFloat(e.target.value) : null;
            scheduleSave();
        });
        document.getElementById('sample-end-input').addEventListener('change', (e) => {
            State.options.samplingEndVal = e.target.value !== '' ? parseFloat(e.target.value) : null;
            scheduleSave();
        });
        document.getElementById('sample-interval-input').addEventListener('change', (e) => {
            State.options.samplingExactInterval = e.target.value !== '' ? parseFloat(e.target.value) : null;
            updateDensitySlider();
            scheduleSave();
        });
        updateDensitySlider();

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
                document.getElementById('js-editor-title').textContent = `Define ${key}(x) using JS`;
                jsModal.classList.remove('hidden');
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
            jsModal.classList.add('hidden');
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
        jsModal.classList.add('hidden');
    });

    jsModal.addEventListener('click', (e) => {
        if (e.target === jsModal) {
            document.getElementById('js-editor-close').click();
        }
    });
}

// UI Setup
function initUI() {
    initTuneMenu();
    // Settings Menu Toggle
    const settingsBtn = document.getElementById('btn-settings');
    const settingsMenu = document.getElementById('settings-menu');

    // Fullscreen Toggle
    const btnFullscreen = document.getElementById('btn-fullscreen');
    const btnDragPan = document.getElementById('btn-drag-pan');

    if (btnDragPan) {
        btnDragPan.addEventListener('click', () => {
            State.options.dragPanActive = !State.options.dragPanActive;
            if (State.options.dragPanActive) btnDragPan.classList.add('active');
            else btnDragPan.classList.remove('active');
            document.body.classList.toggle('drag-pan-active', State.options.dragPanActive);
            saveState();
        });
    }

    if (btnFullscreen) {
        btnFullscreen.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(err => console.log(err));
            } else {
                document.exitFullscreen();
            }
        });
        document.addEventListener('fullscreenchange', () => {
            const icon = btnFullscreen.querySelector('.icon');
            if (document.fullscreenElement) {
                setIcon(icon, 'fullscreen_exit');
            } else {
                setIcon(icon, 'fullscreen');
            }
        });
    }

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

    if (settingsBtn) {
        settingsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            settingsMenu.classList.toggle('hidden');
        });
        document.addEventListener('click', (e) => {
            if (!settingsMenu.contains(e.target) && !settingsBtn.contains(e.target)) {
                settingsMenu.classList.add('hidden');
            }
        });
    }

    const btnDark = document.getElementById('btn-toggle-dark');
    if (btnDark) {
        btnDark.addEventListener('click', () => {
            State.options.darkMode = !State.options.darkMode;
            if (State.options.darkMode) document.body.classList.add('dark-mode');
            else document.body.classList.remove('dark-mode');
            setIcon(btnDark.querySelector('.icon'), State.options.darkMode ? 'dark_mode' : 'light_mode');
            scheduleSave();
        });
    }

    const btnAnim = document.getElementById('btn-toggle-anim');
    if (btnAnim) {
        btnAnim.addEventListener('click', () => {
            State.options.animations = !State.options.animations;
            document.body.classList.toggle('animations-enabled', State.options.animations);
            btnAnim.classList.toggle('active', State.options.animations);
            scheduleSave();
        });
    }

    const btnLabels = document.getElementById('btn-toggle-labels');
    if (btnLabels) {
        btnLabels.addEventListener('click', () => {
            State.options.fullLabels = !State.options.fullLabels;
            btnLabels.classList.toggle('active', State.options.fullLabels);
            updateUIFromState();
            scheduleSave();
        });
    }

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
            if (palettePopup) {
                State.palette.forEach(c => {
                    const dot = document.createElement('div');
                    dot.className = 'palette-color';
                    dot.style.backgroundColor = c;
                    dot.addEventListener('click', (e) => {
                        e.stopPropagation();
                        State.functions[key].color = c;
                        updateUIFromState();
                        palettePopup.classList.add('hidden');
                        const box = palettePopup.closest('.function-box');
                        if (box) box.style.overflow = '';
                    });
                    palettePopup.appendChild(dot);
                });

                document.addEventListener('click', (e) => {
                    if (!palettePopup.contains(e.target) && !visBtn.contains(e.target)) {
                        palettePopup.classList.add('hidden');
                        const box = palettePopup.closest('.function-box');
                        if (box) box.style.overflow = '';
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
                        palettePopup.classList.remove('hidden');
                        const box = palettePopup.closest('.function-box');
                        if (box) box.style.overflow = 'visible';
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
                State.inputs.g = State.inputs.f;
                clearTraces();
            }
            updateUIFromState();
        });
    }

    // Floating Menu Inputs
    const compBtns = document.querySelectorAll('#comp-connection-type .segmented-btn');
    compBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const currentBtn = e.currentTarget;
            State.options.compConnection = currentBtn.getAttribute('data-val');
            compBtns.forEach(b => b.classList.remove('active'));
            currentBtn.classList.add('active');
            scheduleSave();
        });
    });

    const densitySlider = document.getElementById('sampling-density');
    const densityVal = document.getElementById('density-val');
    if (densitySlider) {
        densitySlider.addEventListener('input', (e) => {
            State.options.samplingDensity = parseFloat(e.target.value);
            if (densityVal) densityVal.textContent = Math.round(State.options.samplingDensity);
            scheduleSave();
        });
    }

    // Cartesian Mode Toggle
    const cartToggleBtn = document.getElementById('btn-toggle-cartesian');
    const cartContainer = document.getElementById('cartesian-container');
    if (cartToggleBtn) {
        if (State.options.cartesianMode && cartContainer) {
            cartContainer.classList.remove('hidden');
        }

        cartToggleBtn.addEventListener('click', () => {
            State.options.cartesianMode = !State.options.cartesianMode;
            cartToggleBtn.classList.toggle('active', State.options.cartesianMode);

            const sizeGroup = document.getElementById('cartesian-size-group');
            if (sizeGroup) {
                if (State.options.cartesianMode) sizeGroup.classList.remove('disabled');
                else sizeGroup.classList.add('disabled');
            }

            if (cartContainer) {
                if (State.options.cartesianMode) {
                    cartContainer.classList.remove('hidden');
                    resizeCanvas();
                } else {
                    cartContainer.classList.add('hidden');
                }
            }
            scheduleSave();
        });
    }

    const sizeGroup = document.getElementById('cartesian-size-group');
    if (sizeGroup) {
        if (!State.options.cartesianMode) sizeGroup.classList.add('disabled');
    }
    const sizeSlider = document.getElementById('cartesian-size');
    const resetCartBtn = document.getElementById('btn-reset-cart-size');
    let lastCartesianSliderValue = sizeSlider ? parseInt(sizeSlider.value) : 220;

    if (sizeSlider) {
        sizeSlider.addEventListener('input', (e) => {
            const current = parseInt(e.target.value);
            const ratio = current / lastCartesianSliderValue;
            State.cartesianDimensions.fg.w *= ratio;
            State.cartesianDimensions.fg.h *= ratio;
            State.cartesianDimensions.h.w *= ratio;
            State.cartesianDimensions.h.h *= ratio;
            lastCartesianSliderValue = current;
            applyCartesianDimensions();
        });
    }

    if (resetCartBtn) {
        resetCartBtn.addEventListener('click', () => {
            State.cartesianDimensions.isCustom = false;
            State.cartesianDimensions.fg = { w: 220, h: 220 };
            State.cartesianDimensions.h = { w: 220, h: 220 };
            if (sizeSlider) {
                sizeSlider.value = 220;
                lastCartesianSliderValue = 220;
            }
            applyCartesianDimensions();
        });
    }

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

            const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
            const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';
            const scaleKeyY = isFg ? 'scaleF' : 'scaleH';
            const offsetKeyY = isFg ? 'offsetOut' : 'offsetComp';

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
    const resetView = () => {
        Motion.glideTo(State.view, { offsetIn: 0, offsetOut: 0, offsetComp: 0, offsetY: 0, scaleInput: 40, scaleF: 40, scaleG: 40, scaleH: 40 });
        Object.assign(State.options, { dist12: 150, dist23: 150, spacingSet: false });
        State.inputs.f = 1.0;
        State.inputs.g = 1.0;
        clearTraces();
        updateUIFromState();
    };

    const resetViewBtn = document.getElementById('reset-view-btn');
    if (resetViewBtn) resetViewBtn.addEventListener('click', resetView);
    const navResetBtn = document.getElementById('btn-reset-nav');
    if (navResetBtn) navResetBtn.addEventListener('click', resetView);

    const clearBtn = document.getElementById('clear-storage-btn');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            localStorage.removeItem('dynagraph_state');
            location.reload();
        });
    }

    // Hint Overlay Logic
    let hintTimeout = null;
    function hideHint() {
        const hintEl = document.getElementById('hint-overlay');
        if (hintEl) hintEl.classList.add('gone');

        // Collapse detailed hints when hiding
        const detailed = document.getElementById('detailed-hints');
        if (detailed && !detailed.classList.contains('hidden')) {
            detailed.classList.add('hidden');
            const showMoreBtn = document.getElementById('show-more-hints-btn');
            if (showMoreBtn) showMoreBtn.classList.remove('expanded');
        }
    }
    function showHint() {
        const hintEl = document.getElementById('hint-overlay');
        if (hintEl) hintEl.classList.remove('gone');
        if (hintTimeout) clearTimeout(hintTimeout);

        const detailed = document.getElementById('detailed-hints');
        if (detailed && !detailed.classList.contains('hidden')) {
            // Keep open if detailed is visible
        } else {
            hintTimeout = setTimeout(hideHint, 10000);
        }
    }

    // Start initial hint timer
    hintTimeout = setTimeout(hideHint, 5000);

    const showHelpBtn = document.getElementById('show-help-btn');
    if (showHelpBtn) {
        showHelpBtn.addEventListener('click', showHint);
    }

    const showMoreHintsBtn = document.getElementById('show-more-hints-btn');
    if (showMoreHintsBtn) {
        showMoreHintsBtn.addEventListener('click', () => {
            const detailed = document.getElementById('detailed-hints');
            if (detailed) {
                if (detailed.classList.contains('hidden')) {
                    detailed.classList.remove('hidden');
                    showMoreHintsBtn.classList.add('expanded');
                    if (hintTimeout) clearTimeout(hintTimeout); // Keep open while reading
                } else {
                    detailed.classList.add('hidden');
                    showMoreHintsBtn.classList.remove('expanded');
                    hintTimeout = setTimeout(hideHint, 5000); // Re-arm hide timer
                }
            }
        });
    }

    const closeHintsBtn = document.getElementById('close-hints-btn');
    if (closeHintsBtn) {
        closeHintsBtn.addEventListener('click', () => {
            if (hintTimeout) clearTimeout(hintTimeout);
            hideHint();
        });
    }

    setupCanvasInteractions();
}

// Math Evaluation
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
        if (typeof result === 'number' && !isNaN(result)) {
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
            Motion.glideTo(State.inputs, State.linkInputs ? { f: newLogicX, g: newLogicX } : { [selected]: newLogicX }, 440);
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
        if (b.classList.contains('hidden')) return;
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
    const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
    const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';
    const scaleKeyY = isFg ? 'scaleF' : 'scaleH';
    const offsetKeyY = isFg ? 'offsetOut' : 'offsetComp';

    const minLogicX = (0 - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
    const maxLogicX = (dynaW - dynaW / 2 - State.view[offsetKeyX]) / State.view[scaleKeyX];
    const minLogicY = (0 - dynaW / 2 - State.view[offsetKeyY]) / State.view[scaleKeyY];
    const maxLogicY = (dynaW - dynaW / 2 - State.view[offsetKeyY]) / State.view[scaleKeyY];

    const logicToPxX = (logicX, minL, maxL, wBox) => ((logicX - minL) / (maxL - minL)) * wBox;
    const logicToPxY = (logicY, minL, maxL, hBox) => hBox - ((logicY - minL) / (maxL - minL)) * hBox;

    const clamp = (v, max) => Math.max(0, Math.min(max, v));

    if (isFg) {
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
        if (isBoth) {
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

    let hoverBox = null;
    document.querySelectorAll('.cartesian-box').forEach(b => {
        if (b.classList.contains('hidden')) return;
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

        State.cartDragState.startScaleX = State.view[isFg ? 'scaleInput' : 'scaleF'];
        State.cartDragState.startScaleY = State.view[isFg ? 'scaleF' : 'scaleH'];
        State.cartDragState.startOffsetX = State.view[isFg ? 'offsetIn' : 'offsetOut'];
        State.cartDragState.startOffsetY = State.view[isFg ? 'offsetOut' : 'offsetComp'];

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
            State.cartDragState.startOffsetX = State.view[isFg ? 'offsetIn' : 'offsetOut'];
            State.cartDragState.startOffsetY = State.view[isFg ? 'offsetOut' : 'offsetComp'];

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
            const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
            const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';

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
            const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
            const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';
            const scaleKeyY = isFg ? 'scaleF' : 'scaleH';
            const offsetKeyY = isFg ? 'offsetOut' : 'offsetComp';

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
            const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
            const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';
            const offsetKeyY = isFg ? 'offsetOut' : 'offsetComp';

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
        State.cartesianDimensions[boxKey].w = 220;
        State.cartesianDimensions[boxKey].h = 220;
        State.cartesianDimensions.isCustom = (State.cartesianDimensions.fg.w !== 220 || State.cartesianDimensions.h.w !== 220);
        applyCartesianDimensions();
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

        State.cartPinchState.initialScaleX = State.view[isFg ? 'scaleInput' : 'scaleF'];
        State.cartPinchState.initialScaleY = State.view[isFg ? 'scaleF' : 'scaleH'];
        State.cartPinchState.initialOffsetX = State.view[isFg ? 'offsetIn' : 'offsetOut'];
        State.cartPinchState.initialOffsetY = State.view[isFg ? 'offsetOut' : 'offsetComp'];

        const rect = box.getBoundingClientRect();
        State.cartPinchState.centerX = ((t1.clientX + t2.clientX) / 2) - rect.left;
        State.cartPinchState.centerY = ((t1.clientY + t2.clientY) / 2) - rect.top;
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

        const scaleKeyX = isFg ? 'scaleInput' : 'scaleF';
        const offsetKeyX = isFg ? 'offsetIn' : 'offsetOut';
        const scaleKeyY = isFg ? 'scaleF' : 'scaleH';
        const offsetKeyY = isFg ? 'offsetOut' : 'offsetComp';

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

        const w2 = box.clientWidth / 2;
        const h2 = box.clientHeight / 2;

        const logicX = (State.cartPinchState.centerX - w2 - startOffsetX) / startScaleX;
        const logicY = (h2 - State.cartPinchState.centerY - startOffsetY) / startScaleY;

        let newScaleX = startScaleX * rX;
        let newScaleY = startScaleY * rY;

        if (newScaleX < 1e-15) newScaleX = 1e-15;
        if (newScaleX > 1e15) newScaleX = 1e15;
        if (newScaleY < 1e-15) newScaleY = 1e-15;
        if (newScaleY > 1e15) newScaleY = 1e15;

        State.view[scaleKeyX] = newScaleX;
        State.view[offsetKeyX] = State.cartPinchState.centerX - w2 - logicX * newScaleX;

        State.view[scaleKeyY] = newScaleY;
        State.view[offsetKeyY] = h2 - State.cartPinchState.centerY - logicY * newScaleY;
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
    Motion.stopGlide();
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
    dark: { text: '#e0e0e0', muted: '#8f889f', bg: '#0f0e15', panel: '#16141f', border: '#332f40', grid: '#454056', 'grid-faint': 'rgba(190,178,240,0.07)', outline: '#0f0e15', axis: '#8a839c', 'axis-moving': '#5b5568' },
    light: { text: '#333333', muted: '#77737f', bg: '#ffffff', panel: '#ffffff', border: '#dcdae2', grid: '#b0adb8', 'grid-faint': 'rgba(40,30,80,0.06)', outline: '#ffffff', axis: '#8b8794', 'axis-moving': '#c0bdc8' }
};
const ACTIVE_GREEN = '#80e535';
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
    Motion.step(time);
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
    let { dist12, dist23 } = State.options;
    if (!State.options.spacingSet) {
        const span = mix(dist12, dist12 + dist23);
        const fit = Math.max(0.3, Math.min(1.3, (room - 130) / span));
        dist12 *= fit;
        dist23 *= fit;
    }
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
}

// Say where every moving value should be; Motion takes it there
let shownOuter = null;
let shownLink = '';
function aimMotion() {
    const outer = outerKey();
    if (outer) shownOuter = outer;

    const wait = introStart === null ? 0 : Math.max(0, introStart + 700 - performance.now());
    ['f', 'g'].forEach((k, i) => {
        Motion.aim(k, startsAt(k) ? 1 : 0, { delay: wait + (wait ? i * 140 : 0), duration: wait ? 620 : 440 });
        Motion.aim(`samples_${k}`, State.functions[k].sampling && startsAt(k) ? 1 : 0, { delay: wait && wait + 400, duration: 700 });
    });
    Motion.aim('axes', 1, { duration: 1000 });
    Motion.aim('third', hasThirdAxis() ? 1 : 0, { delay: wait && wait / 2 });
    Motion.aim('graphs', State.options.cartesianMode ? 1 : 0);

    const link = `${State.options.compose}|${State.options.compConnection}`;
    if (link !== shownLink) {
        shownLink = link;
        if (outer) Motion.set('link', 0);
    }
    Motion.aim('link', hasThirdAxis() ? 1 : 0, { delay: hasThirdAxis() ? wait + 260 : 0, duration: hasThirdAxis() ? 520 : 200 });
}

const secondColor = key => shownOuter === 'h' ? shadeColor(State.functions[key].color, 20) : State.functions[shownOuter].color;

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
    const outer = shownOuter;
    const link = Motion.get('link');
    const inner = innerKey();

    // Axes
    const thirdName = inner ? [`OUT ${nameOf(inner)} / IN ${nameOf(outer)}`, `OUT ${nameOf(outer)}`] : ['OUT 1 / IN 2', 'OUT 2'];
    const two = numAxes === 2;
    drawAxis(y1, two || inner ? 'IN' : 'IN 1', view.scaleInput, isAxisActive('input'), view.offsetIn, isScrolled('in'), axes);
    drawAxis(y2, two ? 'OUT' : thirdName[0], view.scaleF, isAxisActive('output'), view.offsetOut, isScrolled('out'), axes);
    if (third > 0) drawAxis(y3, thirdName[1], view.scaleH, isAxisActive('comp'), view.offsetComp, isScrolled('comp'), Math.min(axes, third));
    drawSpacingHandle(layout);

    const shown = ['g', 'f'].filter(k => Motion.get(k) > 0);
    const active = ['g', 'f'].filter(startsAt);
    const linked = State.linkInputs && active.length === 2;
    const conn = options.compConnection;
    const show12 = numAxes === 2 || conn !== '1_to_3';
    const show23 = conn !== '1_to_3';
    const show13 = conn !== '2_to_3';

    // Samples and traces lie under everything else
    shown.forEach(key => {
        const color = State.functions[key].color;
        const compColor = outer ? secondColor(key) : color;
        const args = [y1, y2, y3, view.scaleInput, view.scaleF, view.scaleH, color, compColor];
        if (Motion.get(`samples_${key}`) > 0) drawSamples(key, State.inputs[key], ...args, view.offsetIn, view.offsetOut, view.offsetComp);
        if (State.functions[key].trace && startsAt(key)) drawTraces(State.traces[key], ...args, key, view.offsetIn, view.offsetOut, view.offsetComp);
    });

    // Values, labels and their places
    const places = {};
    shown.forEach(key => {
        const text = getThemeColor('text');
        const inX = State.inputs[key];
        const outX = evalFunc(key, inX);
        const color = State.functions[key].color;
        const inText = formatVal(inX, view.scaleInput);
        const outText = formatVal(outX, view.scaleF);

        const p = places[key] = {
            inX, outX, color,
            labelTop: linked && key === 'g' ? null : inText,
            labelColor: linked ? mixColors(State.functions.f.color, State.functions.g.color) : color,
            labelBottom: options.fullLabels ? [
                { text: nameOf(key), color }, { text: '(', color: text }, { text: inText, color }, { text: ') = ', color: text }, { text: outText, color }
            ] : outText
        };
        p.widthIn = measureLabelWidth(ctx, p.labelTop);
        p.widthOut = measureLabelWidth(ctx, p.labelBottom);
        p.in = labelX(logicXToPx(inX, view.scaleInput, view.offsetIn), p.widthIn);
        p.out = labelX(logicXToPx(outX, view.scaleF, view.offsetOut), p.widthOut);

        showValue(`in-val-${key}`, inText, color);
        showValue(`out-val-${key}`, outText, color);

        if (outer && !isNaN(outX)) {
            const compColor = secondColor(key);
            p.outH = evalFunc(outer, outX);
            const compText = formatVal(p.outH, view.scaleH);
            p.labelComp = options.fullLabels ? [
                { text: nameOf(outer), color: compColor }, { text: '(', color: text }, { text: nameOf(key), color }, { text: '(', color: text }, { text: inText, color },
                { text: ')) = ', color: text }, { text: nameOf(outer), color: compColor }, { text: '(', color: text }, { text: outText, color }, { text: ') = ', color: text },
                { text: compText, color: compColor }
            ] : compText;
            p.widthComp = measureLabelWidth(ctx, p.labelComp);
            p.comp = labelX(logicXToPx(p.outH, view.scaleH, view.offsetComp), p.widthComp);
        }
    });

    // Boxes of the second step
    ['f', 'g'].forEach(key => {
        const p = numAxes === 3 && startsAt(key) ? places[key] : null;
        const usable = p && !isNaN(p.outX);
        const first = usable && (inner ? formatVal(p.inX, view.scaleInput) : formatVal(p.outX, view.scaleF));
        showValue(`in-val-h-${key}`, usable ? first : null, usable && p.color);
        showValue(`out-val-h-${key}`, usable && !isNaN(p.outH) ? formatVal(p.outH, view.scaleH) : null, usable && secondColor(key));
    });
    if (inner && places[inner]) {
        const p = places[inner];
        showValue(`in-val-${outer}`, formatVal(p.outX, view.scaleF), p.color);
        showValue(`out-val-${outer}`, formatVal(p.outH ?? NaN, view.scaleH), secondColor(inner));
    }

    // Arrows and points
    const labels = [];
    pulses.length = 0;
    shown.forEach(key => {
        const p = places[key];
        const grow = Motion.get(key);
        const split = linked ? (key === 'g' ? 'left' : 'right') : null;
        const crowded = (at, width) => key === 'g' && places.f && places.f[at] !== undefined && Math.abs(places.g[at] - places.f[at]) < (places.g[width] + places.f[width]) / 2 + 10;
        const touched = [State.hoverState.target, State.dragState.target];

        drawDynagraphPair(p.inX, p.outX, y1, y2, view.scaleInput, view.scaleF, view.offsetIn, view.offsetOut, p.color, true, false, {
            labelTop: p.labelTop, labelBottom: p.labelBottom, labelColor: p.labelColor, labelsToDraw: labels, splitMode: split,
            anchorIn: crowded('in', 'widthIn') ? 'top' : 'bottom', labelOffsetIn: crowded('in', 'widthIn') ? 18 : -18,
            anchorOut: crowded('out', 'widthOut') ? 'bottom' : 'top', labelOffsetOut: crowded('out', 'widthOut') ? -16 : 22,
            isHovered: touched.includes(key) || (linked && touched.some(k => k === 'f' || k === 'g')),
            skipLine: !show12, grow, pulse: 0
        });

        if (!outer || link === 0 || grow < 1 || isNaN(p.outX)) return;
        const compColor = secondColor(key);
        const comp = {
            parentColor: p.color, labelsToDraw: labels, labelBottom: p.labelComp, grow: link,
            anchorOut: crowded('comp', 'widthComp') ? 'bottom' : 'top', labelOffsetOut: crowded('comp', 'widthComp') ? -16 : 22
        };
        if (show23) drawDynagraphPair(p.outX, p.outH, y2, y3, view.scaleF, view.scaleH, view.offsetOut, view.offsetComp, compColor, true, true, { ...comp, pulse: 1 });
        if (show13) {
            drawDynagraphPair(p.inX, p.outH, y1, y3, view.scaleInput, view.scaleH, view.offsetIn, view.offsetComp, show23 ? p.color : compColor, true, true, {
                ...comp, labelsToDraw: show23 ? null : labels, skipInputPoint: true, pulse: show23 ? null : 0
            });
        }
    });
    labels.forEach(fn => fn());

    if (options.cartesianMode) renderCartesian();
    const tune = document.getElementById('advanced-tune-options');
    if (tune && !tune.classList.contains('hidden')) syncStateToLimitsUI();
}

function isAxisActive(name) {
    const cart = State.cartDragState;
    if (cart.active && cart.type === 'axis') {
        const pair = cart.box === 'cartesian-box-fg' ? ['input', 'output'] : ['output', 'comp'];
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

    ctx.strokeStyle = ACTIVE_GREEN;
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
let pulsesShown = false;
function drawPulses(time) {
    const wanted = State.options.animations && !Motion.still() && pulses.length > 0;
    if (!wanted && !pulsesShown) return false;
    pulseCtx.clearRect(0, 0, stage.w, stage.h);
    pulsesShown = wanted;
    if (!wanted) return false;

    const steps = 1 + Math.max(...pulses.map(p => p.step));
    const travel = 900;
    const now = time % (steps * travel + 900);
    pulseCtx.lineCap = 'round';
    pulseCtx.lineWidth = 2.5;
    pulses.forEach(p => {
        const t = (now - p.step * travel) / travel;
        if (t <= 0 || t >= 1.25) return;
        const at = u => [p.x1 + (p.x2 - p.x1) * u, p.y1 + (p.y2 - p.y1) * u];
        const [ax, ay] = at(Math.max(0, t - 0.25));
        const [bx, by] = at(Math.min(1, t));
        const light = pulseCtx.createLinearGradient(ax, ay, bx, by);
        light.addColorStop(0, withAlpha(p.color, 0));
        light.addColorStop(1, State.options.darkMode ? '#ffffff' : p.color);
        pulseCtx.strokeStyle = light;
        pulseCtx.beginPath();
        pulseCtx.moveTo(ax, ay);
        pulseCtx.lineTo(bx, by);
        pulseCtx.stroke();
    });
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

function drawAxis(y, label, scale, isHovered = false, offset = 0, isScrolled = false, grow = 1) {
    const w = stage.w;
    const reach = w / 2 * grow;
    if (reach < 1) return;

    let color = getThemeColor('axis');
    if (isHovered) color = ACTIVE_GREEN;
    else if (isScrolled) color = getThemeColor('axis-moving');
    else if (State.options.dragPanActive) color = '#80e53588';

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
    const decimals = step >= 1 ? 0 : Math.max(0, -Math.floor(Math.log10(step)));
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
    ctx.fillStyle = isHovered ? ACTIVE_GREEN : getThemeColor('muted');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = first; i <= last; i++) {
        const px = logicXToPx(i * step, scale, offset);
        if (near(px)) ctx.fillText((i * step).toFixed(decimals), px, y + 9);
    }

    if (grow > 0.9) {
        ctx.globalAlpha = (grow - 0.9) * 10;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, 12, y - 8);
    }
    ctx.restore();
}

const LABEL_FONT = 'bold 12px "Space Mono"';

function measureLabelWidth(ctx, labelObj) {
    if (!labelObj) return 0;
    ctx.font = LABEL_FONT;
    const text = Array.isArray(labelObj) ? labelObj.map(seg => seg.text).join('') : labelObj;
    return ctx.measureText(text).width + 16;
}

// Keep a label whole at the edges of the window; one that belongs to a point far outside goes with it
function labelX(px, width) {
    const edge = width / 2 + 6;
    if (px < 0 || px > stage.w || width > stage.w - 12) return px;
    return Math.max(edge, Math.min(stage.w - edge, px));
}

function drawLabelBox(ctx, labelObj, x, y, defaultColor, anchor = 'bottom', alpha = 1) {
    const segments = Array.isArray(labelObj) ? labelObj : [{ text: labelObj, color: defaultColor }];
    const w = measureLabelWidth(ctx, labelObj);
    const h = 22;
    const bx = Math.round(labelX(x, w) - w / 2) + 0.5;
    const by = Math.round(anchor === 'bottom' ? y - h : y) + 0.5;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 3);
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
    let currX = bx + 8;
    segments.forEach(seg => {
        ctx.fillStyle = seg.color || defaultColor;
        ctx.fillText(seg.text, currX, by + h / 2 + 1);
        currX += ctx.measureText(seg.text).width;
    });
    ctx.restore();
}

// Half a circle or a whole one: two linked inputs share the same point
function dot(x, y, r, side = null) {
    ctx.beginPath();
    if (side === 'left') ctx.arc(x, y, r, Math.PI / 2, Math.PI * 1.5);
    else if (side === 'right') ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
    else ctx.arc(x, y, r, 0, Math.PI * 2);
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
        labelOffsetIn = -18, labelOffsetOut = 22, anchorIn = 'bottom', anchorOut = 'top',
        isHovered = false, parentColor = null, customAlpha = 1, splitMode = null, grow = 1, pulse = null,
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
            const ring = isHovered ? 15 : 12;
            ctx.fillStyle = withAlpha(color, isHovered ? 0.32 : 0.18);
            ctx.strokeStyle = withAlpha(color, isHovered ? 1 : 0.6);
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
            if (labelTop) drawLabelBox(ctx, labelTop, pxIn, y1 + labelOffsetIn, labelColor || color, anchorIn, appear);
            if (labelBottom && !undefinedHere && arrived > 0) drawLabelBox(ctx, labelBottom, pxOut, y2 + labelOffsetOut, color, anchorOut, arrived);
        });
    }
}

function drawSamples(key, currentX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, offsetIn, offsetOut, offsetComp) {
    const density = State.options.samplingDensity;
    const pixelsPerSample = 100 / density;
    const w = stage.w;
    const logicLeft = pxToLogicX(0, scaleIn, offsetIn);
    const logicRight = pxToLogicX(w, scaleIn, offsetIn);

    let step, startLogic;
    if (State.options.samplingExactInterval !== null && State.options.samplingExactInterval > 0) {
        step = State.options.samplingExactInterval;
        const refStart = State.options.samplingStartVal !== null ? State.options.samplingStartVal : 0;
        startLogic = refStart + Math.ceil((logicLeft - refStart) / step) * step;
    } else {
        step = Math.max(pixelsPerSample / scaleIn, 0.001);
        startLogic = Math.floor(logicLeft / step) * step;
    }
    const outer = hasThirdAxis() ? outerKey() : null;
    const conn = State.options.compConnection;

    ctx.globalAlpha = 0.3;

    let skipRate = 1;
    if (density >= 25) skipRate = 5;
    else if (density >= 15) skipRate = 4;
    else if (density >= 10) skipRate = 3;
    else if (density >= 5) skipRate = 2;

    let i = 0;
    let maxLogic = logicRight;
    if (State.options.samplingEndVal !== null && State.options.samplingEndVal < logicRight) {
        maxLogic = State.options.samplingEndVal;
    }
    // The samples spread out from the point when they are switched on
    const spread = Motion.get(`samples_${key}`) * (logicRight - logicLeft);
    for (let x = startLogic; x <= maxLogic; x += step) {
        i++;
        if (Math.abs(x - currentX) > spread) continue;
        if (Math.abs(x - currentX) < 0.001) continue;

        const evalX = Math.round(x * 1e7) / 1e7;
        const out = evalFunc(key, evalX);
        if (isNaN(out) && skipRate > 1 && i % skipRate !== 0) continue;

        const show12 = !outer || (conn === '2_to_3' || conn === 'both');
        drawDynagraphPair(x, out, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, false, false, { customAlpha: State.options.sampleOpacity, skipLine: !show12 });

        // draw h sample if enabled
        if (outer && !isNaN(out)) {
            const evalOut = Math.round(out * 1e7) / 1e7;
            const hOut = evalFunc(outer, evalOut);
            if (isNaN(hOut) && skipRate > 1 && i % skipRate !== 0) continue;

            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(out, hOut, y2, y3, scaleOut, scaleH, offsetOut, offsetComp, compColor, false, true, { customAlpha: State.options.sampleOpacity, parentColor: color });
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(x, hOut, y1, y3, scaleIn, scaleH, offsetIn, offsetComp, color, false, false, { customAlpha: State.options.sampleOpacity });
            }
        }
    }
    ctx.globalAlpha = 1.0;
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

const formatVal = (v, scale = null) => {
    if (isNaN(v)) return "NaN";
    const absV = Math.abs(v);
    if (absV === 0) return "0";

    if (absV >= 1e6 || absV <= 1e-3) {
        return v.toExponential(2);
    }

    let dec = 2;
    if (scale && typeof canvas !== 'undefined' && canvas && typeof calculateStep !== 'undefined') {
        const w = stage.w;
        if (w > 0) {
            const step = calculateStep(w / scale, w);
            if (step < 1) {
                const axisDec = Math.ceil(-Math.log10(step));
                if (axisDec >= 2) dec = axisDec + 1;
            }
        }
    }
    return v.toFixed(dec);
};

function renderCartesian() {
    const fgCanvas = document.getElementById('cartesian-canvas-fg');
    const hCanvas = document.getElementById('cartesian-canvas-h');
    if (!fgCanvas || !hCanvas) return;

    const fgCtx = fgCanvas.getContext('2d');
    const hCtx = hCanvas.getContext('2d');

    const wFg = fgCanvas.clientWidth;
    const hFg = fgCanvas.clientHeight;
    const wH = hCanvas.clientWidth;
    const hH = hCanvas.clientHeight;

    fgCtx.clearRect(0, 0, wFg, hFg);
    hCtx.clearRect(0, 0, wH, hH);

    const dynaW = stage.w;

    const minLogicX_fg = pxToLogicX(0, State.view.scaleInput, State.view.offsetIn);
    const maxLogicX_fg = pxToLogicX(dynaW, State.view.scaleInput, State.view.offsetIn);
    const minLogicY_fg = pxToLogicX(0, State.view.scaleF, State.view.offsetOut);
    const maxLogicY_fg = pxToLogicX(dynaW, State.view.scaleF, State.view.offsetOut);

    const minLogicX_h = pxToLogicX(0, State.view.scaleF, State.view.offsetOut);
    const maxLogicX_h = pxToLogicX(dynaW, State.view.scaleF, State.view.offsetOut);
    const minLogicY_h = pxToLogicX(0, State.view.scaleH, State.view.offsetComp);
    const maxLogicY_h = pxToLogicX(dynaW, State.view.scaleH, State.view.offsetComp);

    const logicToPxX = (logicX, minL, maxL, w) => ((logicX - minL) / (maxL - minL)) * w;
    const logicToPxY = (logicY, minL, maxL, h) => h - ((logicY - minL) / (maxL - minL)) * h;

    const drawCartesianAxes = (ctx, minX, maxX, minY, maxY, cw, ch, scaleX, scaleY) => {
        if (cw <= 0 || ch <= 0) return;

        const isHoverBox = State.cartDragState.hover && State.cartDragState.hover.type === 'axis' &&
            ((ctx === fgCtx && State.cartDragState.hover.box === 'cartesian-box-fg') ||
                (ctx === hCtx && State.cartDragState.hover.box === 'cartesian-box-h'));

        const isDragBox = State.cartDragState.active && State.cartDragState.type === 'axis' &&
            ((ctx === fgCtx && State.cartDragState.box === 'cartesian-box-fg') ||
                (ctx === hCtx && State.cartDragState.box === 'cartesian-box-h'));

        let hoverX = (isHoverBox && State.cartDragState.hover.target === 'axis-x') ||
            (isDragBox && State.cartDragState.target === 'axis-x');
        let hoverY = (isHoverBox && State.cartDragState.hover.target === 'axis-y') ||
            (isDragBox && State.cartDragState.target === 'axis-y');

        if (State.dragState.active && State.dragState.axisTarget) {
            const dt = State.dragState.axisTarget;
            if (ctx === fgCtx) {
                if (dt === 'input' || dt === 'in_out' || dt === 'all') hoverX = true;
                if (dt === 'output' || dt === 'in_out' || dt === 'out_comp' || dt === 'all') hoverY = true;
            } else if (ctx === hCtx) {
                if (dt === 'output' || dt === 'in_out' || dt === 'out_comp' || dt === 'all') hoverX = true;
                if (dt === 'comp' || dt === 'out_comp' || dt === 'all') hoverY = true;
            }
        }

        const y0 = logicToPxY(0, minY, maxY, ch);
        const x0 = logicToPxX(0, minX, maxX, cw);

        // Grid
        const stepX = calculateStep(maxX - minX, cw);
        const startTickX = Math.floor(minX / stepX) * stepX;
        const stepY = calculateStep(maxY - minY, ch);
        const startTickY = Math.floor(minY / stepY) * stepY;

        ctx.beginPath();
        ctx.strokeStyle = getThemeColor('grid-faint');
        ctx.lineWidth = 1;
        for (let x = startTickX; x <= maxX; x += stepX) {
            const px = logicToPxX(x, minX, maxX, cw);
            ctx.moveTo(px, 0); ctx.lineTo(px, ch);
        }
        for (let y = startTickY; y <= maxY; y += stepY) {
            const py = logicToPxY(y, minY, maxY, ch);
            ctx.moveTo(0, py); ctx.lineTo(cw, py);
        }
        ctx.stroke();

        // Main Axes
        const axisColorX = hoverX ? '#80e535' : (State.options.dragPanActive ? 'rgba(128, 229, 53, 0.4)' : getThemeColor('grid'));
        const axisColorY = hoverY ? '#80e535' : (State.options.dragPanActive ? 'rgba(128, 229, 53, 0.4)' : getThemeColor('grid'));

        ctx.lineWidth = 1;
        if (0 >= minY && 0 <= maxY) {
            ctx.beginPath();
            ctx.strokeStyle = axisColorX;
            ctx.moveTo(0, y0); ctx.lineTo(cw, y0);
            ctx.stroke();
        }
        if (0 >= minX && 0 <= maxX) {
            ctx.beginPath();
            ctx.strokeStyle = axisColorY;
            ctx.moveTo(x0, 0); ctx.lineTo(x0, ch);
            ctx.stroke();
        }

        // Ticks and numbers
        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const y0_c = clamp(y0, ch);
        const x0_c = clamp(x0, cw);

        ctx.font = '10px "Space Mono"';

        ctx.beginPath();
        ctx.strokeStyle = axisColorX;
        ctx.lineWidth = 1;
        for (let x = startTickX; x <= maxX; x += stepX) {
            if (Math.abs(x) < 1e-9) continue;
            const px = logicToPxX(x, minX, maxX, cw);
            ctx.moveTo(px, y0_c - 4); ctx.lineTo(px, y0_c + 4);

            ctx.textAlign = 'center';
            if (y0_c >= ch - 15) { // off bottom
                ctx.textBaseline = 'bottom';
                const str = formatVal(x, scaleX);
                ctx.stroke();
                ctx.lineWidth = 3; ctx.strokeStyle = getThemeColor('outline'); ctx.strokeText(str, px, y0_c - 6);
                ctx.fillStyle = hoverX ? '#80e535' : getThemeColor('text'); ctx.fillText(str, px, y0_c - 6);
            } else {
                ctx.textBaseline = 'top';
                const str = formatVal(x, scaleX);
                ctx.stroke();
                ctx.lineWidth = 3; ctx.strokeStyle = getThemeColor('outline'); ctx.strokeText(str, px, y0_c + 6);
                ctx.fillStyle = hoverX ? '#80e535' : getThemeColor('text'); ctx.fillText(str, px, y0_c + 6);
            }
            ctx.beginPath(); ctx.strokeStyle = axisColorX; ctx.lineWidth = 1;
        }

        ctx.stroke();
        ctx.beginPath();
        ctx.strokeStyle = axisColorY;
        ctx.lineWidth = 1;

        for (let y = startTickY; y <= maxY; y += stepY) {
            if (Math.abs(y) < 1e-9) continue;
            const py = logicToPxY(y, minY, maxY, ch);
            ctx.moveTo(x0_c - 4, py); ctx.lineTo(x0_c + 4, py);

            ctx.textBaseline = 'middle';
            if (x0_c <= 15) { // off left
                ctx.textAlign = 'left';
                const str = formatVal(y, scaleY);
                ctx.stroke();
                ctx.lineWidth = 3; ctx.strokeStyle = getThemeColor('outline'); ctx.strokeText(str, x0_c + 6, py);
                ctx.fillStyle = hoverY ? '#80e535' : getThemeColor('text'); ctx.fillText(str, x0_c + 6, py);
            } else {
                ctx.textAlign = 'right';
                const str = formatVal(y, scaleY);
                ctx.stroke();
                ctx.lineWidth = 3; ctx.strokeStyle = getThemeColor('outline'); ctx.strokeText(str, x0_c - 6, py);
                ctx.fillStyle = hoverY ? '#80e535' : getThemeColor('text'); ctx.fillText(str, x0_c - 6, py);
            }
            ctx.beginPath(); ctx.strokeStyle = axisColorY; ctx.lineWidth = 1;
        }
    };

    drawCartesianAxes(fgCtx, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, State.view.scaleInput, State.view.scaleF);
    if (hasThirdAxis()) {
        drawCartesianAxes(hCtx, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, State.view.scaleF, State.view.scaleH);
    }

    const drawArrowHead = (ctx, x, y, dx, dy, size = 6) => {
        const angle = Math.atan2(dy, dx);
        ctx.moveTo(x, y);
        ctx.lineTo(x - size * Math.cos(angle - Math.PI / 6), y - size * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x - size * Math.cos(angle + Math.PI / 6), y - size * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
    };

    const drawCartesianPoint = (ctx, logicX, logicY, minX, maxX, minY, maxY, cw, ch, color, isDashed = false, labelsToDraw = null, isComp = false, splitMode = null, labelColor = null, scaleX = null, scaleY = null, funcKey = null) => {
        if (isNaN(logicX)) return;
        const px = logicToPxX(logicX, minX, maxX, cw);

        const y0 = logicToPxY(0, minY, maxY, ch);
        const x0 = logicToPxX(0, minX, maxX, cw);

        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const y0_c = clamp(y0, ch);
        const x0_c = clamp(x0, cw);

        let py;
        if (!isNaN(logicY)) {
            py = logicToPxY(logicY, minY, maxY, ch);
            ctx.strokeStyle = color;
            ctx.globalAlpha = 0.5;
            if (isDashed) ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(px, y0); ctx.lineTo(px, py); ctx.lineTo(x0, py);
            ctx.stroke();

            ctx.setLineDash([]);

            const isHovered = State.cartDragState.hover && State.cartDragState.hover.type === 'input' && State.cartDragState.hover.target === funcKey;
            const isDragging = State.cartDragState.active && State.cartDragState.type === 'input' && State.cartDragState.target === funcKey;
            const isActive = isHovered || isDragging;

            // Draw Input point outline (Halo)
            if (!isComp) {
                ctx.fillStyle = color;
                ctx.globalAlpha = isActive ? 0.4 : 0.2;
                ctx.beginPath();
                if (splitMode === 'left') {
                    ctx.arc(px, y0_c, 7, Math.PI / 2, Math.PI * 1.5);
                } else if (splitMode === 'right') {
                    ctx.arc(px, y0_c, 7, -Math.PI / 2, Math.PI / 2);
                } else {
                    ctx.arc(px, y0_c, 7, 0, Math.PI * 2);
                }
                ctx.fill();

                ctx.globalAlpha = 1.0;
                ctx.strokeStyle = getThemeColor('outline');
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }

            // Draw filled input point
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = color;
            ctx.beginPath();
            if (splitMode === 'left') {
                ctx.arc(px, y0_c, 3.5, Math.PI / 2, Math.PI * 1.5);
            } else if (splitMode === 'right') {
                ctx.arc(px, y0_c, 3.5, -Math.PI / 2, Math.PI / 2);
            } else {
                ctx.arc(px, y0_c, 3.5, 0, Math.PI * 2);
            }
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(px, y0);

            // Draw arrow head at output axis
            ctx.fillStyle = color;
            ctx.globalAlpha = 1.0;
            const dirX = Math.sign(x0 - px) || 1;
            if (Math.abs(x0 - px) > 15) {
                ctx.beginPath();
                drawArrowHead(ctx, x0 - dirX * 4.5, py, dirX, 0, 6);
                ctx.fill();
            }

            // Draw filled output point
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x0, py, 3.5, 0, Math.PI * 2);
            ctx.fill();

            // Draw output point outline
            ctx.strokeStyle = getThemeColor('outline');
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x0, py, 4.25, 0, Math.PI * 2);
            ctx.stroke();
        } else {
            // Out of domain
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.globalAlpha = 1.0;

            if (isComp) {
                ctx.beginPath();
                ctx.arc(px, y0_c, 3.5, 0, Math.PI * 2);
                ctx.fillStyle = getThemeColor('bg');
                ctx.fill();
                ctx.stroke();
            }

            const s = 3;
            ctx.lineWidth = isComp ? 1 : 2;
            if (splitMode === 'left') {
                ctx.beginPath();
                ctx.moveTo(px - s, y0_c - s); ctx.lineTo(px, y0_c);
                ctx.moveTo(px, y0_c); ctx.lineTo(px - s, y0_c + s);
                ctx.stroke();
            } else if (splitMode === 'right') {
                ctx.beginPath();
                ctx.moveTo(px + s, y0_c - s); ctx.lineTo(px, y0_c);
                ctx.moveTo(px, y0_c); ctx.lineTo(px + s, y0_c + s);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.moveTo(px - s, y0_c - s); ctx.lineTo(px + s, y0_c + s);
                ctx.moveTo(px + s, y0_c - s); ctx.lineTo(px - s, y0_c + s);
                ctx.stroke();
            }

            if (labelsToDraw) {
                labelsToDraw.push(() => {
                    if (splitMode !== 'left') {
                        const strX = formatVal(logicX, scaleX);
                        ctx.font = 'bold 12px "Space Mono"';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'bottom';

                        ctx.strokeStyle = getThemeColor('outline');
                        ctx.lineWidth = 3;
                        ctx.strokeText(strX, px, y0_c - 10);
                        ctx.fillStyle = labelColor || color;
                        ctx.fillText(strX, px, y0_c - 10);
                    }
                });
            }
            return;
        }

        if (labelsToDraw) {
            labelsToDraw.push(() => {
                const isUp = py < y0_c;

                if (splitMode !== 'left') {
                    const strX = formatVal(logicX, scaleX);
                    ctx.font = 'bold 12px "Space Mono"';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = isUp ? 'top' : 'bottom';

                    ctx.strokeStyle = getThemeColor('outline');
                    ctx.lineWidth = 3;
                    ctx.strokeText(strX, px, y0_c + (isUp ? 10 : -10));
                    ctx.fillStyle = labelColor || color;
                    ctx.fillText(strX, px, y0_c + (isUp ? 10 : -10));
                }

                const isRight = px > x0_c;
                const strY = formatVal(logicY, scaleY);
                ctx.font = 'bold 12px "Space Mono"';
                ctx.textAlign = isRight ? 'right' : 'left';
                ctx.textBaseline = 'middle';

                let textY = py;
                if (textY < 15) textY = 15;
                if (textY > ch - 15) textY = ch - 15;

                ctx.strokeStyle = getThemeColor('outline');
                ctx.lineWidth = 3;
                ctx.strokeText(strY, x0_c + (isRight ? -10 : 10), textY);
                ctx.fillStyle = color;
                ctx.fillText(strY, x0_c + (isRight ? -10 : 10), textY);
            });
        }
    };

    const drawCartTraces = (traces, ctx, minX, maxX, minY, maxY, cw, ch, color, isDashed = false) => {
        if (!traces) return;
        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const y0_c = clamp(logicToPxY(0, minY, maxY, ch), ch);
        const x0_c = clamp(logicToPxX(0, minX, maxX, cw), cw);

        traces.forEach((t, idx) => {
            const px = logicToPxX(t.in, minX, maxX, cw);
            const alphaRatio = (idx / (traces.length - 1 || 1));

            if (!isNaN(t.out)) {
                const py = logicToPxY(t.out, minY, maxY, ch);

                ctx.strokeStyle = color;
                ctx.globalAlpha = 0.2 * alphaRatio;
                if (isDashed) ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(px, y0_c); ctx.lineTo(px, py); ctx.lineTo(x0_c, py);
                ctx.stroke();

                ctx.setLineDash([]);

                ctx.fillStyle = color;
                ctx.globalAlpha = 0.5 * alphaRatio;
                ctx.beginPath();
                ctx.arc(px, py, 1.0, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.strokeStyle = color;
                ctx.globalAlpha = 0.5 * alphaRatio;
                ctx.lineWidth = 1;
                const s = 1.5;
                ctx.beginPath();
                ctx.moveTo(px - s, y0_c - s); ctx.lineTo(px + s, y0_c + s);
                ctx.moveTo(px + s, y0_c - s); ctx.lineTo(px - s, y0_c + s);
                ctx.stroke();
            }
        });
        ctx.globalAlpha = 1.0;
    };

    const drawCartSamples = (key, ctx, minX, maxX, minY, maxY, cw, ch, color, isDashed = false, innerKey = null, innerMin = null, innerMax = null) => {
        const density = State.options.samplingDensity;
        const pixelsPerSample = 100 / density;

        let sampleMin = minX;
        let sampleMax = maxX;
        if (State.options.samplingEndVal !== null) {
            sampleMax = State.options.samplingEndVal;
        }
        let sampleCw = cw;
        if (innerKey) {
            sampleMin = innerMin;
            sampleMax = innerMax;
            sampleCw = document.getElementById('cartesian-box-fg').clientWidth;
        }

        let step, startT;
        if (State.options.samplingExactInterval !== null && State.options.samplingExactInterval > 0) {
            step = State.options.samplingExactInterval;
            const refStart = State.options.samplingStartVal !== null ? State.options.samplingStartVal : 0;
            startT = refStart + Math.ceil((sampleMin - refStart) / step) * step;
        } else {
            step = Math.max((sampleMax - sampleMin) / sampleCw * pixelsPerSample, 0.001);
            startT = sampleMin;
        }

        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const y0_c = clamp(logicToPxY(0, minY, maxY, ch), ch);
        const x0_c = clamp(logicToPxX(0, minX, maxX, cw), cw);

        const sampleRadius = density > 25 ? 1 : (density > 15 ? 1.5 : (density > 8 ? 2 : 3));
        let skipRate = 1;
        if (density >= 25) skipRate = 5;
        else if (density >= 15) skipRate = 4;
        else if (density >= 10) skipRate = 3;
        else if (density >= 5) skipRate = 2;

        let i = 0;
        for (let t = startT; t <= sampleMax; t += step) {
            i++;
            const evalT = Math.round(t * 1e7) / 1e7;

            let evalX = evalT;
            if (innerKey) {
                evalX = evalFunc(innerKey, evalT);
                if (isNaN(evalX)) continue; // skip if inner function is undefined
            }

            const out = evalFunc(key, evalX);
            const px = logicToPxX(evalX, minX, maxX, cw);
            if (!isNaN(out)) {
                const py = logicToPxY(out, minY, maxY, ch);

                ctx.strokeStyle = color;
                ctx.globalAlpha = 0.4 * State.options.sampleOpacity;
                if (isDashed) ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(px, y0_c); ctx.lineTo(px, py); ctx.lineTo(x0_c, py);
                ctx.stroke();

                ctx.setLineDash([]);

                ctx.fillStyle = color;
                ctx.globalAlpha = 1.0 * State.options.sampleOpacity; // less transparent so it mixes nicely
                ctx.beginPath();
                ctx.arc(px, py, sampleRadius, 0, Math.PI * 2);
                ctx.fill();
            } else {
                if (skipRate > 1 && i % skipRate !== 0) continue;
                ctx.strokeStyle = color;
                ctx.globalAlpha = 1.0 * State.options.sampleOpacity;
                ctx.lineWidth = 1.5;
                const s = 1.0;
                ctx.beginPath();
                ctx.moveTo(px - s, y0_c - s); ctx.lineTo(px + s, y0_c + s);
                ctx.moveTo(px + s, y0_c - s); ctx.lineTo(px - s, y0_c + s);
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1.0;
    };

    const activeKeys = ['g', 'f'].filter(startsAt);

    activeKeys.forEach(key => {
        const color = State.functions[key].color;
        if (State.functions[key].sampling) drawCartSamples(key, fgCtx, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, color, false);
        if (State.functions[key].trace) drawCartTraces(State.traces[key], fgCtx, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, color, false);
    });

    if (hasThirdAxis()) {
        activeKeys.forEach(key => {
            const compColor = secondColor(key);
            if (State.functions[key].sampling) drawCartSamples(outerKey(), hCtx, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, compColor, false, key, minLogicX_fg, maxLogicX_fg);
            if (State.functions[key].trace) drawCartTraces(State.traces[`h_${key}`], hCtx, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, compColor, false);
        });
    }

    const cartLabels = [];

    activeKeys.forEach(key => {
        const color = State.functions[key].color;
        const inX = State.inputs[key];
        const outY = evalFunc(key, inX);
        let splitMode = null;
        let labelColor = null;
        if (State.linkInputs && activeKeys.length === 2) {
            splitMode = key === 'g' ? 'left' : 'right';
            if (key === 'f') {
                labelColor = mixColors(State.functions.f.color, State.functions.g.color);
            }
        }
        drawCartesianPoint(fgCtx, inX, outY, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, color, false, cartLabels, false, splitMode, labelColor, State.view.scaleInput, State.view.scaleF, key);
    });

    if (hasThirdAxis()) {
        activeKeys.forEach(key => {
            const inX = State.inputs[key];
            const outY = evalFunc(key, inX);
            const outH = evalFunc(outerKey(), outY);
            const compColor = secondColor(key);
            drawCartesianPoint(hCtx, outY, outH, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, compColor, false, cartLabels, true, null, null, State.view.scaleF, State.view.scaleH, null);
        });
    }

    cartLabels.forEach(fn => fn());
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
