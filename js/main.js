// dynagraph main.js

const State = {
    functions: {
        f: { enabled: true, expr: 'x + 1', isJS: false, jsCode: 'return x + 1;', color: '#1484e6', compiled: null, name: 'f', trace: false, sampling: false },
        g: { enabled: true, expr: 'x^2 / 2', isJS: false, jsCode: 'return (x * x) / 2;', color: '#d81b60', compiled: null, name: 'g', trace: false, sampling: false },
        h: { enabled: false, expr: 'sin(x)', isJS: false, jsCode: 'return Math.sin(x);', color: '#80e535', compiled: null, name: 'h' } // composition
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
        animations: false,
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

let canvas, ctx;
let activeColorTarget = null;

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
            h: { enabled: State.functions.h.enabled, expr: State.functions.h.expr, color: State.functions.h.color, name: State.functions.h.name, isJS: State.functions.h.isJS, jsCode: State.functions.h.jsCode }
        }
    };
    localStorage.setItem('dynagraph_state', JSON.stringify(s));
}

function loadState() {
    const saved = localStorage.getItem('dynagraph_state');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            Object.assign(State.options, parsed.options);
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
                mathInput.value = State.functions[k].expr;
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
        if (nameEl) nameEl.value = State.functions[k].name;

        const box = document.getElementById(`box-${k}`);
        const visIcon = document.getElementById(`vis-icon-${k}`);
        if (box && visIcon) {
            const hexToRgba = (hex, alpha) => {
                const r = parseInt(hex.slice(1, 3), 16),
                    g = parseInt(hex.slice(3, 5), 16),
                    b = parseInt(hex.slice(5, 7), 16);
                return `rgba(${r}, ${g}, ${b}, ${alpha})`;
            };
            box.style.setProperty('--func-color', State.functions[k].color);
            box.style.setProperty('--func-color-transparent', hexToRgba(State.functions[k].color, 0.15));
            if (k !== 'h') visIcon.style.color = State.functions[k].color;
            else visIcon.style.color = '';
            if (State.functions[k].enabled) {
                box.classList.remove('hidden');
                visIcon.textContent = 'visibility';
            } else {
                box.classList.add('hidden');
                visIcon.textContent = 'visibility_off';
            }
            if (State.linkInputs && (k === 'f' || k === 'g')) {
                box.classList.add('selected');
            } else if (k === State.selectedFunction) {
                box.classList.add('selected');
            } else {
                box.classList.remove('selected');
            }
        }

        if (k !== 'h') {
            const traceBtn = document.getElementById(`trace-${k}`);
            if (traceBtn) traceBtn.classList.toggle('active', State.functions[k].trace);
            const sampBtn = document.getElementById(`samp-${k}`);
            if (sampBtn) sampBtn.classList.toggle('active', State.functions[k].sampling);
        }
    });

    const cartBoxH = document.getElementById('cartesian-box-h');
    if (cartBoxH) {
        const wasHidden = cartBoxH.classList.contains('hidden');
        if (State.functions.h.enabled) {
            cartBoxH.classList.remove('hidden');
            if (wasHidden) resizeCanvas();
        } else {
            cartBoxH.classList.add('hidden');
        }
    }

    const syncBtn = document.getElementById('btn-sync');
    if (syncBtn) {
        if (State.linkInputs) syncBtn.classList.add('active');
        else syncBtn.classList.remove('active');
    }

    const dragPanBtn = document.getElementById('btn-drag-pan');
    if (dragPanBtn) {
        if (State.options.dragPanActive) dragPanBtn.classList.add('active');
        else dragPanBtn.classList.remove('active');
    }
    document.body.classList.toggle('drag-pan-active', State.options.dragPanActive);

    const btnDark = document.getElementById('btn-toggle-dark');
    if (btnDark) {
        btnDark.classList.toggle('active', State.options.darkMode);
        const iconSpan = btnDark.querySelector('.material-symbols-outlined');
        if (iconSpan) iconSpan.textContent = State.options.darkMode ? 'dark_mode' : 'light_mode';
    }

    const btnAnim = document.getElementById('btn-toggle-anim');
    if (btnAnim) btnAnim.classList.toggle('active', State.options.animations);

    const btnCart = document.getElementById('btn-toggle-cartesian');
    if (btnCart) btnCart.classList.toggle('active', State.options.cartesianMode);

    const btnLabels = document.getElementById('btn-toggle-labels');
    if (btnLabels) btnLabels.classList.toggle('active', State.options.fullLabels);

    const compOptions = document.getElementById('composition-options');
    if (compOptions) {
        if (State.functions.h.enabled) {
            compOptions.style.opacity = '1';
            compOptions.style.pointerEvents = 'auto';
        } else {
            compOptions.style.opacity = '0.5';
            compOptions.style.pointerEvents = 'none';
        }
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

    loadState();

    if (State.options.darkMode) document.body.classList.add('dark-mode');
    if (State.options.animations) document.body.classList.add('animations-enabled');

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    initUI();
    updateUIFromState();
    compileMath();

    // Start render loop
    requestAnimationFrame(render);
}

// Mobile Expand Toggles Logic
function updateMobileLayout() {
    const getTextWidth = (text, font) => {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.font = font;
        return context.measureText(text).width;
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

        const controlsWidth = box.id === 'box-h' ? 56 : 136;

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

    const baseFuncs = document.querySelector('.base-functions');
    const compFunc = document.querySelector('.comp-function');
    if (baseFuncs && compFunc) {
        // Reset to natural width first
        baseFuncs.style.width = '';
        compFunc.style.width = '';

        // Check if they are stacked vertically (i.e. compFunc wrapped below baseFuncs)
        if (compFunc.offsetTop > baseFuncs.offsetTop) {
            const maxW = Math.max(baseFuncs.offsetWidth, compFunc.offsetWidth);
            baseFuncs.style.width = `${maxW}px`;
            compFunc.style.width = `${maxW}px`;
        }
    }
}

function resizeCanvas() {
    updateMobileLayout();
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth * window.devicePixelRatio;
    canvas.height = parent.clientHeight * window.devicePixelRatio;
    canvas.style.width = `${parent.clientWidth}px`;
    canvas.style.height = `${parent.clientHeight}px`;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    const fgCanvas = document.getElementById('cartesian-canvas-fg');
    if (fgCanvas && fgCanvas.parentElement && fgCanvas.parentElement.clientWidth > 0) {
        fgCanvas.width = fgCanvas.parentElement.clientWidth * window.devicePixelRatio;
        fgCanvas.height = fgCanvas.parentElement.clientHeight * window.devicePixelRatio;
        fgCanvas.getContext('2d').scale(window.devicePixelRatio, window.devicePixelRatio);
    }
    const hCanvas = document.getElementById('cartesian-canvas-h');
    if (hCanvas && hCanvas.parentElement && hCanvas.parentElement.clientWidth > 0) {
        hCanvas.width = hCanvas.parentElement.clientWidth * window.devicePixelRatio;
        hCanvas.height = hCanvas.parentElement.clientHeight * window.devicePixelRatio;
        hCanvas.getContext('2d').scale(window.devicePixelRatio, window.devicePixelRatio);
    }
}

function pxToLogicX_global(px, scale, offset) {
    const canvas = document.getElementById('dynagraph-canvas');
    if (!canvas) return 0;
    return (px - canvas.clientWidth / 2 - offset) / scale;
}

function syncStateToLimitsUI() {
    const dynaW = document.getElementById('dynagraph-canvas').clientWidth;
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
    const dynaW = document.getElementById('dynagraph-canvas').clientWidth;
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
                render();
                scheduleSave();
            });
        });

        document.getElementById('trace-length-input').addEventListener('change', (e) => {
            State.options.traceLength = parseInt(e.target.value) || 200;
            scheduleSave();
        });
        document.getElementById('trace-opacity-slider').addEventListener('input', (e) => {
            State.options.traceOpacity = parseFloat(e.target.value);
            render();
            scheduleSave();
        });
        document.getElementById('sample-opacity-slider').addEventListener('input', (e) => {
            State.options.sampleOpacity = parseFloat(e.target.value);
            render();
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
            render();
            scheduleSave();
        });
        document.getElementById('sample-end-input').addEventListener('change', (e) => {
            State.options.samplingEndVal = e.target.value !== '' ? parseFloat(e.target.value) : null;
            render();
            scheduleSave();
        });
        document.getElementById('sample-interval-input').addEventListener('change', (e) => {
            State.options.samplingExactInterval = e.target.value !== '' ? parseFloat(e.target.value) : null;
            updateDensitySlider();
            render();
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
                render();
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
                render();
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
            render();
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
            const icon = btnFullscreen.querySelector('span');
            if (document.fullscreenElement) {
                icon.textContent = 'fullscreen_exit';
            } else {
                icon.textContent = 'fullscreen';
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
                    const controlsWidth = box.id === 'box-h' ? 56 : 136;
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
            btnDark.classList.toggle('active', State.options.darkMode);
            const iconSpan = btnDark.querySelector('.material-symbols-outlined');
            if (iconSpan) iconSpan.textContent = State.options.darkMode ? 'dark_mode' : 'light_mode';
            render();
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
            render();
            scheduleSave();
        });
    }

    // Function inputs
    ['f', 'g', 'h'].forEach(key => {
        const boxEl = document.getElementById(`box-${key}`);
        if (boxEl && key !== 'h') {
            const selectFunc = () => {
                State.selectedFunction = key;
                document.querySelectorAll('.function-box').forEach(c => c.classList.remove('selected'));
                if (State.linkInputs && (key === 'f' || key === 'g')) {
                    const boxF = document.getElementById('box-f');
                    const boxG = document.getElementById('box-g');
                    if (boxF) boxF.classList.add('selected');
                    if (boxG) boxG.classList.add('selected');
                } else {
                    boxEl.classList.add('selected');
                }
            };
            boxEl.addEventListener('mousedown', selectFunc);
            boxEl.addEventListener('touchstart', selectFunc, { passive: true });
            boxEl.addEventListener('focusin', selectFunc);

            if (State.linkInputs && (key === 'f' || key === 'g')) {
                boxEl.classList.add('selected');
            } else if (State.selectedFunction === key) {
                boxEl.classList.add('selected');
            }
        }

        const inputEl = document.getElementById(`input-${key}`);
        inputEl.addEventListener('input', (e) => {
            State.functions[key].expr = e.target.value;
            compileMath();
            clearTraces();
        });

        const nameEl = document.getElementById(`name-${key}`);
        if (nameEl) {
            nameEl.addEventListener('input', (e) => {
                State.functions[key].name = e.target.value;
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
            render();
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
            render();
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

            const dynaW = canvas.clientWidth;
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
        State.view.offsetIn = 0;
        State.view.offsetOut = 0;
        State.view.offsetComp = 0;
        State.view.scaleInput = 40;
        State.view.scaleF = 40;
        State.view.scaleG = 40;
        State.view.scaleH = 40;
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
        if (hintEl) hintEl.style.opacity = '0';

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
        if (hintEl) hintEl.style.opacity = '1';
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

    // Color Picker Modal
    const modal = document.getElementById('color-palette-modal');
    modal.querySelector('.close-btn').addEventListener('click', () => {
        modal.classList.add('hidden');
    });

    const swatchesContainer = document.getElementById('color-swatches');
    State.palette.forEach(color => {
        const swatch = document.createElement('div');
        swatch.className = 'swatch';
        swatch.style.backgroundColor = color;
        swatch.addEventListener('click', () => {
            if (activeColorTarget) {
                State.functions[activeColorTarget].color = color;
                document.getElementById(`indicator-${activeColorTarget}`).style.backgroundColor = color;
                modal.classList.add('hidden');
                clearTraces();
            }
        });
        swatchesContainer.appendChild(swatch);
    });

    setupCanvasInteractions();
}

function openColorPicker(targetKey) {
    activeColorTarget = targetKey;
    document.getElementById('color-palette-modal').classList.remove('hidden');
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
        if (targetAxes.includes('in') && State.selectedFunction && State.selectedFunction !== 'h') {
            const newLogicX = pxToLogicX(x, State.view.scaleInput, State.view.offsetIn);
            State.inputs[State.selectedFunction] = newLogicX;
            if (State.linkInputs && State.selectedFunction === 'f') {
                State.inputs.g = newLogicX;
            } else if (State.linkInputs && State.selectedFunction === 'g') {
                State.inputs.f = newLogicX;
            }
            updateUIFromState();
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
    return canvas.clientWidth / 2 + (logicX * scale) + offset;
}

function pxToLogicX(px, scale, offset = 0) {
    return (px - offset - canvas.clientWidth / 2) / scale;
}

function getPanTarget(y) {
    const rect = canvas.getBoundingClientRect();
    const h = rect.height;
    const centerY = h / 2 + (State.view.offsetY || 0);
    const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;

    let y1, y2, y3;
    if (numAxes === 2) {
        y1 = centerY - State.options.dist12 / 2;
        y2 = centerY + State.options.dist12 / 2;
    } else {
        y2 = centerY;
        y1 = y2 - State.options.dist12;
        y3 = y2 + State.options.dist23;
    }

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
    const isBoth = State.functions.h.enabled;

    const px = e.clientX - hoverBoxRect.left;
    const py = e.clientY - hoverBoxRect.top;
    const w = hoverBox.clientWidth;
    const h = hoverBox.clientHeight;

    const dynaW = canvas.clientWidth;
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
        if (State.functions.f.enabled) {
            const pxF = logicToPxX(State.inputs.f, minLogicX, maxLogicX, w);
            const pyF = clamp(logicToPxY(0, minLogicY, maxLogicY, h), h);
            if (Math.hypot(px - pxF, py - pyF) < 12) return { type: 'input', box: hoverBox.id, target: 'f' };
        }
        if (State.functions.g.enabled && !State.linkInputs) {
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

            const dynaW = canvas.clientWidth;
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
                if (State.functions[k].enabled && State.functions[k].trace) {
                    const res = evalFunc(k, newLogicX);
                    const traces = State.traces[k];
                    const lastTrace = traces[traces.length - 1];

                    const pxIn = logicXToPx(newLogicX, State.view.scaleInput, State.view.offsetIn);
                    const lastPxIn = lastTrace ? logicXToPx(lastTrace.in, State.view.scaleInput, State.view.offsetIn) : -999;

                    if (!lastTrace || Math.abs(pxIn - lastPxIn) > 8) {
                        traces.push({ in: newLogicX, out: res });
                        if (traces.length > State.options.traceLength) traces.shift();

                        if (State.functions.h.enabled) {
                            const resH = evalFunc('h', res);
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

            if (State.functions.h.enabled) {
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
                const w2 = canvas.clientWidth / 2;
                const startScale = State.cartDragState.startScaleX;
                const startOffset = State.cartDragState.startOffsetX;

                const minLogic = (0 - w2 - startOffset) / startScale;
                const maxLogic = (canvas.clientWidth - w2 - startOffset) / startScale;
                const anchorLogic = Math.max(minLogic, Math.min(maxLogic, 0));

                let newScale = startScale * ratio;
                if (newScale < 1e-15) newScale = 1e-15;
                if (newScale > 1e15) newScale = 1e15;

                State.view[scaleKeyX] = newScale;
                State.view[offsetKeyX] = startOffset + anchorLogic * (startScale - newScale);
            } else if (State.cartDragState.target === 'axis-y') {
                const ratio = Math.exp(-dy * 0.01);
                const w2 = canvas.clientWidth / 2;
                const startScale = State.cartDragState.startScaleY;
                const startOffset = State.cartDragState.startOffsetY;

                const minLogic = (0 - w2 - startOffset) / startScale;
                const maxLogic = (canvas.clientWidth - w2 - startOffset) / startScale;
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
            const dynaDx = dx * (canvas.clientWidth / box.clientWidth);
            const dynaDy = dy * (canvas.clientWidth / box.clientHeight);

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
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const centerY = canvas.clientHeight / 2 + (State.view.offsetY || 0);
    const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;

    let y1, y2, y3;
    if (numAxes === 2) {
        y1 = centerY - State.options.dist12 / 2;
        y2 = centerY + State.options.dist12 / 2;
    } else {
        y2 = centerY;
        y1 = y2 - State.options.dist12;
        y3 = y2 + State.options.dist23;
    }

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

        if (State.functions.f.enabled && Math.abs(x - pxF) < hitRadius) {
            hit = 'f';
        } else if (State.functions.g.enabled && Math.abs(x - pxG) < hitRadius && !State.linkInputs) {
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
        const centerY = canvas.clientHeight / 2 + (State.view.offsetY || 0);
        const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;

        let y1, y2, y3;
        if (numAxes === 2) {
            y1 = centerY - State.options.dist12 / 2;
            y2 = centerY + State.options.dist12 / 2;
        } else {
            y2 = centerY;
            y1 = y2 - State.options.dist12;
            y3 = y2 + State.options.dist23;
        }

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
            if (State.functions.f.enabled && Math.abs(x - pxF) < hitRadius) {
                newHoverTarget = 'f';
            } else if (State.functions.g.enabled && Math.abs(x - pxG) < hitRadius && !State.linkInputs) {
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
            if (State.functions[k].enabled && State.functions[k].trace) {
                const res = evalFunc(k, newLogicX);
                const traces = State.traces[k];
                const lastTrace = traces[traces.length - 1];

                const pxIn = logicXToPx(newLogicX, State.view.scaleInput, State.view.offsetIn);
                const lastPxIn = lastTrace ? logicXToPx(lastTrace.in, State.view.scaleInput, State.view.offsetIn) : -999;

                if (!lastTrace || Math.abs(pxIn - lastPxIn) > 8) {
                    traces.push({ in: newLogicX, out: res });
                    if (traces.length > State.options.traceLength) traces.shift();

                    if (State.functions.h.enabled) {
                        const resH = evalFunc('h', res);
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
            const centerY = canvas.clientHeight / 2 + (State.view.offsetY || 0);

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

            const w2 = canvas.clientWidth / 2;
            const getAnchorLogic = (startOffset) => {
                const minLogic = (0 - w2 - startOffset) / State.dragState.startScale;
                const maxLogic = (canvas.clientWidth - w2 - startOffset) / State.dragState.startScale;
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

        const canvasCenterY = canvas.clientHeight / 2 + (State.view.offsetY || 0);
        const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;
        let axisY1, axisY2, axisY3;
        if (numAxes === 2) {
            axisY1 = canvasCenterY - State.options.dist12 / 2;
            axisY2 = canvasCenterY + State.options.dist12 / 2;
        } else {
            axisY2 = canvasCenterY;
            axisY1 = axisY2 - State.options.dist12;
            axisY3 = axisY2 + State.options.dist23;
        }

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
            const w2 = canvas.clientWidth / 2;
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
    }, 150);
}

// Rendering

const getThemeColor = (colorName) => {
    const isDark = State.options.darkMode;
    switch (colorName) {
        case 'text': return isDark ? '#e0e0e0' : '#333333';
        case 'bg': return isDark ? '#0f0e15' : '#ffffff';
        case 'border': return isDark ? '#332f40' : '#e0e0e0';
        case 'grid': return isDark ? '#454056' : '#b0b0b0';
        case 'grid-faint': return isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        case 'outline': return isDark ? '#0f0e15' : 'white';
        case 'halo': return 'rgba(255, 255, 255, 0.85)';
        default: return colorName;
    }
};

function render() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;

    ctx.clearRect(0, 0, w, h);
    ctx.setLineDash([]);

    // Determine axes positions
    const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;
    const centerY = h / 2 + (State.view.offsetY || 0);

    let y1, y2, y3;
    if (numAxes === 2) {
        y1 = centerY - State.options.dist12 / 2;
        y2 = centerY + State.options.dist12 / 2;
    } else {
        y2 = centerY;
        y1 = y2 - State.options.dist12;
        y3 = y2 + State.options.dist23;
    }

    const isAxisActive = (name) => {
        if (State.cartDragState.active && State.cartDragState.type === 'axis') {
            const isFg = State.cartDragState.box === 'cartesian-box-fg';
            const tgt = State.cartDragState.target;
            if (isFg) {
                if (tgt === 'axis-x' && name === 'input') return true;
                if (tgt === 'axis-y' && name === 'output') return true;
            } else {
                if (tgt === 'axis-x' && name === 'output') return true;
                if (tgt === 'axis-y' && name === 'comp') return true;
            }
        }

        const h = State.dragState.active ? State.dragState.axisTarget : State.hoverState.axisTarget;
        if (!h || h === 'pan' || h === 'spacing') return false;
        if (h === 'all') return true;
        if (h === 'in_out' && (name === 'input' || name === 'output')) return true;
        if (h === 'out_comp' && (name === 'output' || name === 'comp')) return true;
        return h === name;
    };

    const isScrolled = (name) => {
        if (State.dragState.active && State.dragState.axisTarget === 'pan') {
            return State.dragState.panTargetAxes.includes(name);
        }
        return State.scrollState.activeAxes.includes(name);
    }

    // Draw Axes
    if (numAxes === 2) {
        drawAxis(y1, "IN", State.view.scaleInput, isAxisActive('input'), State.view.offsetIn, isScrolled('in'));
        drawAxis(y2, "OUT", State.view.scaleF, isAxisActive('output'), State.view.offsetOut, isScrolled('out'));
    } else {
        drawAxis(y1, "IN 1", State.view.scaleInput, isAxisActive('input'), State.view.offsetIn, isScrolled('in'));
        drawAxis(y2, "OUT 1 / IN 2", State.view.scaleF, isAxisActive('output'), State.view.offsetOut, isScrolled('out'));
        drawAxis(y3, "OUT 2", State.view.scaleH, isAxisActive('comp'), State.view.offsetComp, isScrolled('comp'));
    }

    // Draw vertical double-sided arrow for spacing resize highlighting
    if (State.hoverState.axisTarget === 'spacing' || State.dragState.axisTarget === 'spacing' || State.pinchState.axisTarget === 'spacing') {
        let isRight = false;
        if (State.dragState.active) isRight = State.dragState.startX > canvas.clientWidth / 2;
        else if (State.hoverState.axisTarget === 'spacing') isRight = State.hoverState.x > canvas.clientWidth / 2;

        const edgeX = isRight ? canvas.clientWidth - 20 : 20;

        let target = State.hoverState.spacingTarget;
        if (State.dragState.active) target = State.dragState.spacingTarget;
        if (State.pinchState.active && State.pinchState.axisTarget === 'spacing') target = State.pinchState.spacingTarget;

        let topY, botY;
        let isMoveArrows = false;
        if (target === 'pan') {
            topY = y1;
            botY = (numAxes === 3) ? y3 : y2;
            isMoveArrows = true;
        } else if (target === 'all') {
            topY = y1;
            botY = (numAxes === 3) ? y3 : y2;
        } else if (target === 'top') {
            topY = y1;
            botY = y2;
        } else if (target === 'bottom') {
            topY = y2;
            botY = y3;
        } else {
            topY = y1;
            botY = y2;
        }

        ctx.strokeStyle = '#80e535';
        ctx.lineWidth = 1.5;

        if (isMoveArrows) {
            ctx.beginPath();
            ctx.moveTo(edgeX, topY);
            ctx.lineTo(edgeX, topY - 30);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(edgeX - 5, topY - 20);
            ctx.lineTo(edgeX, topY - 30);
            ctx.lineTo(edgeX + 5, topY - 20);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(edgeX, botY);
            ctx.lineTo(edgeX, botY + 30);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(edgeX - 5, botY + 20);
            ctx.lineTo(edgeX, botY + 30);
            ctx.lineTo(edgeX + 5, botY + 20);
            ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.moveTo(edgeX, topY);
            ctx.lineTo(edgeX, botY);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(edgeX - 5, topY + 10);
            ctx.lineTo(edgeX, topY);
            ctx.lineTo(edgeX + 5, topY + 10);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(edgeX - 5, botY - 10);
            ctx.lineTo(edgeX, botY);
            ctx.lineTo(edgeX + 5, botY - 10);
            ctx.stroke();
        }
    }

    let lastCompY = null;
    const activeKeys = ['g', 'f'].filter(k => State.functions[k].enabled);
    const renderedHKeys = [];

    const labelsToDraw = [];

    // Draw Functions

    // First draw samples and traces
    activeKeys.forEach(key => {
        const inputX = State.inputs[key];
        const outX = evalFunc(key, inputX);
        const color = State.functions[key].color;
        const compColor = shadeColor(color, 20); // Lighter shaded color for h

        const scaleIn = State.view.scaleInput;
        const scaleOut = State.view[key === 'f' ? 'scaleF' : 'scaleG'];
        const scaleH = State.view.scaleH;

        // Sampling
        if (State.functions[key].sampling) {
            drawSamples(key, inputX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, State.view.offsetIn, State.view.offsetOut, State.view.offsetComp);
        }

        // Traces
        if (State.functions[key].trace) {
            drawTraces(State.traces[key], y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, key, State.view.offsetIn, State.view.offsetOut, State.view.offsetComp);

            // Draw h traces
            if (State.functions.h.enabled) {
                drawTraces(State.traces[`h_${key}`], y2, y3, y3, scaleOut, scaleH, scaleH, compColor, compColor, `h_${key}`, State.view.offsetIn, State.view.offsetOut, State.view.offsetComp, color);
            }
        }
    });

    // Pre-calculate positions and label sizes to detect overlap
    const positions = {};
    activeKeys.forEach(k => {
        const inX = State.inputs[k];
        const outX = evalFunc(k, inX);
        const color = State.functions[k].color;

        let labelTop = formatVal(inX, State.view.scaleInput);
        let labelColor = color;
        if (State.linkInputs && activeKeys.length === 2) {
            if (k === 'g') {
                labelTop = null;
            } else {
                labelColor = mixColors(State.functions.f.color, State.functions.g.color);
            }
        }

        const labelBottom = State.options.fullLabels ? [
            { text: State.functions[k].name || k, color: color },
            { text: '(', color: getThemeColor('text') },
            { text: formatVal(inX, State.view.scaleInput), color: color },
            { text: ')', color: getThemeColor('text') },
            { text: ' = ', color: getThemeColor('text') },
            { text: formatVal(outX, State.view.scaleF), color: color }
        ] : formatVal(outX, State.view.scaleF);

        positions[k] = {
            in: logicXToPx(inX, State.view.scaleInput, State.view.offsetIn),
            out: logicXToPx(outX, State.view[k === 'f' ? 'scaleF' : 'scaleG'], State.view.offsetOut),
            labelTop,
            labelColor,
            labelBottom,
            widthIn: measureLabelWidth(ctx, labelTop),
            widthOut: measureLabelWidth(ctx, labelBottom)
        };
        if (State.functions.h.enabled && !isNaN(outX)) {
            const outH = evalFunc('h', outX);
            const compColor = shadeColor(color, 20);
            const labelHBottom = State.options.fullLabels ? [
                { text: State.functions.h.name || 'h', color: compColor },
                { text: '(', color: getThemeColor('text') },
                { text: State.functions[k].name || k, color: color },
                { text: '(', color: getThemeColor('text') },
                { text: formatVal(inX, State.view.scaleInput), color: color },
                { text: '))', color: getThemeColor('text') },
                { text: ' = ', color: getThemeColor('text') },
                { text: State.functions.h.name || 'h', color: compColor },
                { text: '(', color: getThemeColor('text') },
                { text: formatVal(outX, State.view.scaleF), color: color },
                { text: ')', color: getThemeColor('text') },
                { text: ' = ', color: getThemeColor('text') },
                { text: formatVal(outH, State.view.scaleH), color: compColor }
            ] : formatVal(outH, State.view.scaleH);

            positions[k].comp = logicXToPx(outH, State.view.scaleH, State.view.offsetComp);
            positions[k].labelHBottom = labelHBottom;
            positions[k].widthComp = measureLabelWidth(ctx, labelHBottom);
        }
    });

    // Then draw main points and collect labels
    activeKeys.forEach(key => {
        const inputX = State.inputs[key];
        const outX = evalFunc(key, inputX);
        const color = State.functions[key].color;
        const compColor = shadeColor(color, 20);

        const scaleIn = State.view.scaleInput;
        const scaleOut = State.view[key === 'f' ? 'scaleF' : 'scaleG'];
        const scaleH = State.view.scaleH;

        const inEl = document.getElementById(`in-val-${key}`);
        const outEl = document.getElementById(`out-val-${key}`);

        if (inEl) {
            const val = formatVal(inputX, State.view.scaleInput);
            if (inEl.getAttribute('data-val') !== val) {
                inEl.innerText = val;
                inEl.setAttribute('data-val', val);
            }
            if (inEl.style.color !== color) inEl.style.color = color;
        }
        if (outEl) {
            const val = formatVal(outX, State.view.scaleF);
            if (outEl.getAttribute('data-val') !== val) {
                outEl.innerText = val;
                outEl.setAttribute('data-val', val);
            }
            if (outEl.style.color !== color) outEl.style.color = color;
        }

        let splitMode = null;
        if (State.linkInputs && activeKeys.length === 2) {
            splitMode = key === 'g' ? 'left' : 'right';
        }

        let labelTopAnchor = 'bottom';
        let labelTopOffset = -10;
        let labelBottomAnchor = 'top';
        let labelBottomOffset = 15;

        if (key === 'g' && activeKeys.includes('f')) {
            const wIn = (positions.g.widthIn + positions.f.widthIn) / 2 + 10;
            if (Math.abs(positions.g.in - positions.f.in) < wIn) {
                labelTopAnchor = 'top';
                labelTopOffset = 10;
            }
            const wOut = (positions.g.widthOut + positions.f.widthOut) / 2 + 10;
            if (Math.abs(positions.g.out - positions.f.out) < wOut) {
                labelBottomAnchor = 'bottom';
                labelBottomOffset = -15;
            }
        }

        let labelTop = positions[key].labelTop;
        let labelColor = positions[key].labelColor;
        const labelBottom = positions[key].labelBottom;

        let isHovered = State.hoverState.target === key || State.dragState.target === key;
        if (State.linkInputs && activeKeys.length === 2 && ['f', 'g'].includes(key) &&
            (['f', 'g'].includes(State.hoverState.target) || ['f', 'g'].includes(State.dragState.target))) {
            isHovered = true;
        }

        const conn = State.options.compConnection;
        const isCompEnabled = State.functions.h.enabled;
        const show12 = !isCompEnabled || (conn === '2_to_3' || conn === 'both');

        drawDynagraphPair(inputX, outX, y1, y2, scaleIn, scaleOut, State.view.offsetIn, State.view.offsetOut, color, true, false, {
            labelTop, labelBottom, labelsToDraw, splitMode,
            anchorIn: labelTopAnchor, labelOffsetIn: labelTopOffset,
            anchorOut: labelBottomAnchor, labelOffsetOut: labelBottomOffset,
            isHovered: isHovered,
            labelColor: labelColor,
            skipLine: !show12
        });

        if (!isNaN(outX)) {
            renderedHKeys.push(key);
            const outH = evalFunc('h', outX);
            const isHovered = false;

            const inHEl = document.getElementById(`in-val-h-${key}`);
            const outHEl = document.getElementById(`out-val-h-${key}`);
            if (inHEl) {
                const val = formatVal(outX, scaleOut);
                if (inHEl.getAttribute('data-val') !== val) {
                    inHEl.innerText = val;
                    inHEl.setAttribute('data-val', val);
                }
                if (inHEl.style.display !== 'block') inHEl.style.display = 'block';
                if (inHEl.style.color !== color) inHEl.style.color = color;
            }
            if (outHEl && !isNaN(outH)) {
                const val = formatVal(outH, State.view.scaleH);
                if (outHEl.getAttribute('data-val') !== val) {
                    outHEl.innerText = val;
                    outHEl.setAttribute('data-val', val);
                }
                if (outHEl.style.display !== 'block') outHEl.style.display = 'block';
                if (outHEl.style.color !== compColor) outHEl.style.color = compColor;
            } else if (outHEl) {
                if (outHEl.style.display !== 'none') outHEl.style.display = 'none';
            }

            if (State.functions.h.enabled) {
                let labelHBottomAnchor = 'top';
                let labelHBottomOffset = 15;
                if (key === 'g' && activeKeys.includes('f') && positions.g.comp !== undefined && positions.f.comp !== undefined) {
                    const wComp = (positions.g.widthComp + positions.f.widthComp) / 2 + 10;
                    if (Math.abs(positions.g.comp - positions.f.comp) < wComp) {
                        labelHBottomAnchor = 'bottom';
                        labelHBottomOffset = -15;
                    }
                }

                const labelHTop = null; // Prevent double rendering since f/g already draws bottom label
                const labelHBottom = positions[key].labelHBottom;

                const conn = State.options.compConnection;
                const show23 = (conn === '2_to_3' || conn === 'both');
                const show13 = (conn === '1_to_3' || conn === 'both');

                if (show23) {
                    drawDynagraphPair(outX, outH, y2, y3, scaleOut, scaleH, State.view.offsetOut, State.view.offsetComp, compColor, true, true, {
                        labelTop: labelHTop, labelBottom: labelHBottom, labelsToDraw, isHovered, parentColor: color,
                        anchorOut: labelHBottomAnchor, labelOffsetOut: labelHBottomOffset
                    });
                }
                if (show13) {
                    const passLabels = !show23;
                    drawDynagraphPair(inputX, outH, y1, y3, scaleIn, scaleH, State.view.offsetIn, State.view.offsetComp, passLabels ? compColor : color, true, true, {
                        labelBottom: passLabels ? labelHBottom : null,
                        labelsToDraw: passLabels ? labelsToDraw : null,
                        isHovered, parentColor: color,
                        anchorOut: labelHBottomAnchor, labelOffsetOut: labelHBottomOffset,
                        skipInputPoint: true
                    });
                }
            }
        }
    });

    // Hide any h elements that were not rendered this frame
    ['f', 'g'].forEach(key => {
        if (!renderedHKeys.includes(key)) {
            const inHEl = document.getElementById(`in-val-h-${key}`);
            const outHEl = document.getElementById(`out-val-h-${key}`);
            if (inHEl && inHEl.style.display !== 'none') inHEl.style.display = 'none';
            if (outHEl && outHEl.style.display !== 'none') outHEl.style.display = 'none';
        }
    });

    labelsToDraw.forEach(fn => fn());

    scheduleSave();

    if (State.options.cartesianMode) {
        renderCartesian();
    }
    const advancedTuneOptions = document.getElementById('advanced-tune-options');
    if (advancedTuneOptions && !advancedTuneOptions.classList.contains('hidden')) {
        syncStateToLimitsUI();
    }
    requestAnimationFrame(render);
}

function renderCartesian() {
    // Cartesian implementation placeholder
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

function drawAxis(y, label, scale, isHovered = false, offset = 0, isScrolled = false) {
    const w = canvas.clientWidth;

    const normalColor = State.options.darkMode ? '#aaaaaa' : '#777777';
    const scrolledColor = State.options.darkMode ? '#555555' : '#aaaaaa';
    const paleGreen = 'rgba(128, 229, 53, 0.4)';
    const axisColor = isHovered ? '#80e535' : (isScrolled ? scrolledColor : (State.options.dragPanActive ? paleGreen : normalColor));

    // Line
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Ticks
    const startX = pxToLogicX(0, scale, offset);
    const endX = pxToLogicX(w, scale, offset);

    // Dynamic tick spacing for infinite zoom
    const logicWidth = endX - startX;
    let step = calculateStep(logicWidth, w);

    const startTick = Math.floor(startX / step) * step;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '10px "Space Mono"';
    ctx.fillStyle = getThemeColor('text');

    ctx.lineWidth = 1;
    ctx.strokeStyle = axisColor;
    ctx.fillStyle = axisColor;

    for (let x = startTick; x <= endX; x += step) {
        const px = logicXToPx(x, scale, offset);

        ctx.beginPath();
        ctx.moveTo(px, y - 5);
        ctx.lineTo(px, y + 5);
        ctx.stroke();

        // Format tick labels
        let labelStr;
        if (step >= 1) labelStr = Math.round(x).toString();
        else {
            const dec = Math.max(0, -Math.floor(Math.log10(step)));
            labelStr = x.toFixed(dec);
        }
        ctx.fillText(labelStr, px, y + 8);
    }

    // Label
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, 10, y - 5);
}
function measureLabelWidth(ctx, labelObj) {
    if (!labelObj) return 0;
    const segments = Array.isArray(labelObj) ? labelObj : [{ text: labelObj }];
    ctx.font = 'bold 12px "Space Mono"';
    let totalW = 0;
    segments.forEach(seg => {
        totalW += ctx.measureText(seg.text).width;
    });
    return totalW + 16;
}

function drawLabelBox(ctx, labelObj, x, y, defaultColor, anchor = 'bottom') {
    const segments = Array.isArray(labelObj) ? labelObj : [{ text: labelObj, color: defaultColor }];
    ctx.font = 'bold 12px "Space Mono"';
    let totalW = 0;
    segments.forEach(seg => {
        totalW += ctx.measureText(seg.text).width;
    });
    const w = totalW + 16;
    const h = 22;

    let bx = x - w / 2;
    let by = anchor === 'bottom' ? y - h : y;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.1)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = getThemeColor('bg');
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 4);
    else ctx.rect(bx, by, w, h);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = getThemeColor('border');
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let currX = bx + 8;
    segments.forEach(seg => {
        ctx.fillStyle = seg.color || defaultColor;
        ctx.fillText(seg.text, currX, by + h / 2 + 1);
        currX += ctx.measureText(seg.text).width;
    });
}

function drawDynagraphPair(logicIn, logicOut, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, isMain, isComp = false, opts = {}) {
    const {
        labelTop = null,
        labelBottom = null,
        isIntermediate = false,
        labelColor = null,
        labelOffsetIn = -10,
        labelOffsetOut = 15,
        anchorIn = 'bottom',
        anchorOut = 'top',
        isHovered = false,
        parentColor = null,
        labelsToDraw = null,
        customAlpha = null,
        splitMode = null
    } = opts;

    const pxIn = logicXToPx(logicIn, scaleIn, offsetIn);
    const pxOut = logicXToPx(logicOut, scaleOut, offsetOut);

    const sampleRadius = State.options.samplingDensity > 25 ? 1 : (State.options.samplingDensity > 15 ? 1.5 : (State.options.samplingDensity > 8 ? 2 : 3));
    const radius = isMain ? 6 : sampleRadius;

    const isOut = isNaN(logicOut);
    const baseAlpha = customAlpha !== null ? customAlpha : 1.0;

    if (isOut) {
        if (isComp && parentColor) {
            const r = isMain ? 6 : sampleRadius;
            ctx.beginPath();
            ctx.arc(pxIn, y1, r, 0, Math.PI * 2);
            ctx.globalAlpha = baseAlpha;
            ctx.fillStyle = getThemeColor('bg');
            ctx.fill();
            ctx.globalAlpha = (isMain ? 1.0 : 0.4) * baseAlpha;
            ctx.strokeStyle = parentColor;
            ctx.lineWidth = isMain ? 2 : 1;
            ctx.stroke();

            ctx.strokeStyle = color;
            ctx.lineWidth = isMain ? 1.5 : 1;
            const s = isMain ? 3 : 1.5;
            if (splitMode === 'left') {
                ctx.beginPath();
                ctx.moveTo(pxIn - s, y1 - s); ctx.lineTo(pxIn, y1);
                ctx.moveTo(pxIn, y1); ctx.lineTo(pxIn - s, y1 + s);
                ctx.stroke();
            } else if (splitMode === 'right') {
                ctx.beginPath();
                ctx.moveTo(pxIn + s, y1 - s); ctx.lineTo(pxIn, y1);
                ctx.moveTo(pxIn, y1); ctx.lineTo(pxIn + s, y1 + s);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.moveTo(pxIn - s, y1 - s); ctx.lineTo(pxIn + s, y1 + s);
                ctx.moveTo(pxIn + s, y1 - s); ctx.lineTo(pxIn - s, y1 + s);
                ctx.stroke();
            }
        } else {
            // Out of domain - draw cross at input
            if (isMain && !isComp) {
                ctx.fillStyle = color;
                ctx.globalAlpha = isHovered ? 0.4 : 0.2;
                ctx.beginPath();
                if (splitMode === 'left') {
                    ctx.arc(pxIn, y1, 12, Math.PI / 2, Math.PI * 1.5);
                } else if (splitMode === 'right') {
                    ctx.arc(pxIn, y1, 12, -Math.PI / 2, Math.PI / 2);
                } else {
                    ctx.arc(pxIn, y1, 12, 0, Math.PI * 2);
                }
                ctx.fill();

                ctx.globalAlpha = 1.0;
                ctx.strokeStyle = getThemeColor('halo');
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            ctx.globalAlpha = 1.0;
            ctx.strokeStyle = color;
            ctx.lineWidth = isMain ? 2 : 1.5;
            const s = isMain ? 6 : Math.max(1.0, sampleRadius * 1.5);
            if (splitMode === 'left') {
                ctx.beginPath();
                ctx.moveTo(pxIn - s, y1 - s); ctx.lineTo(pxIn, y1);
                ctx.moveTo(pxIn, y1); ctx.lineTo(pxIn - s, y1 + s);
                ctx.stroke();
            } else if (splitMode === 'right') {
                ctx.beginPath();
                ctx.moveTo(pxIn + s, y1 - s); ctx.lineTo(pxIn, y1);
                ctx.moveTo(pxIn, y1); ctx.lineTo(pxIn + s, y1 + s);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.moveTo(pxIn - s, y1 - s); ctx.lineTo(pxIn + s, y1 + s);
                ctx.moveTo(pxIn + s, y1 - s); ctx.lineTo(pxIn - s, y1 + s);
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1.0;
        if (isMain && labelsToDraw && labelTop) {
            labelsToDraw.push(() => {
                drawLabelBox(ctx, labelTop, pxIn, y1 - 10, labelColor || color, 'bottom');
            });
        }
        return; // don't draw arrow or output
    }

    // Draw Arrow/Line BEFORE output point so points can cover the line if needed
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = isMain ? 2 : 1;
    ctx.globalAlpha = (isMain ? 1.0 : 0.4) * baseAlpha;

    if (!opts.skipLine) {
        if (isMain) {
            // Connect from center to center
            ctx.beginPath();
            ctx.moveTo(pxIn, y1);
            ctx.lineTo(pxOut, y2);
            ctx.stroke();
        } else {
            // For sampling/tracing, just a simple line
            ctx.beginPath();
            ctx.moveTo(pxIn, y1);
            ctx.lineTo(pxOut, y2);
            ctx.stroke();
        }
    }

    // Draw Input point outline
    if (isMain && !isComp) {
        ctx.fillStyle = color;
        ctx.globalAlpha = isHovered ? 0.4 : 0.2;
        ctx.beginPath();
        if (splitMode === 'left') {
            ctx.arc(pxIn, y1, 12, Math.PI / 2, Math.PI * 1.5);
        } else if (splitMode === 'right') {
            ctx.arc(pxIn, y1, 12, -Math.PI / 2, Math.PI / 2);
        } else {
            ctx.arc(pxIn, y1, 12, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.globalAlpha = 1.0;
        ctx.strokeStyle = getThemeColor('halo');
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    // Draw Input point
    if (!opts.skipInputPoint) {
        if (isComp && parentColor) {
            ctx.globalAlpha = (isMain ? 1.0 : 0.5) * baseAlpha;

            // Top half
            ctx.fillStyle = parentColor;
            ctx.beginPath();
            ctx.arc(pxIn, y1, radius, Math.PI, 0);
            ctx.fill();

            // Bottom half
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(pxIn, y1, radius, 0, Math.PI);
            ctx.fill();

            if (isMain) {
                ctx.strokeStyle = getThemeColor('halo');
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(pxIn, y1, radius + 1, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else {
            ctx.fillStyle = color;
            ctx.globalAlpha = (isMain ? 1.0 : 0.5) * baseAlpha;
            ctx.beginPath();
            if (splitMode === 'left') {
                ctx.arc(pxIn, y1, radius, Math.PI / 2, Math.PI * 1.5);
            } else if (splitMode === 'right') {
                ctx.arc(pxIn, y1, radius, -Math.PI / 2, Math.PI / 2);
            } else {
                ctx.arc(pxIn, y1, radius, 0, Math.PI * 2);
            }
            ctx.fill();
        }
    }

    // Output point
    if (isIntermediate) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5 * baseAlpha;
        ctx.beginPath();
        ctx.arc(pxOut, y2, radius, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.fillStyle = color;
        ctx.globalAlpha = (isMain ? 1.0 : 0.5) * baseAlpha;
        ctx.beginPath();
        ctx.arc(pxOut, y2, radius, 0, Math.PI * 2);
        ctx.fill();

        if (isMain) {
            ctx.strokeStyle = getThemeColor('halo');
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(pxOut, y2, radius + 1, 0, Math.PI * 2);
            ctx.stroke();

            // Draw arrow head ON TOP of output circle and outline
            if (!opts.skipLine) {
                const angle = Math.atan2(y2 - y1, pxOut - pxIn);
                const tipX = pxOut - (radius + 2) * Math.cos(angle);
                const tipY = y2 - (radius + 2) * Math.sin(angle);

                const headlen = 10;
                ctx.fillStyle = color;
                ctx.globalAlpha = 1.0;
                ctx.beginPath();
                ctx.moveTo(tipX, tipY);
                ctx.lineTo(tipX - headlen * Math.cos(angle - Math.PI / 6), tipY - headlen * Math.sin(angle - Math.PI / 6));
                ctx.lineTo(tipX - headlen * Math.cos(angle + Math.PI / 6), tipY - headlen * Math.sin(angle + Math.PI / 6));
                ctx.lineTo(tipX, tipY);
                ctx.fill();
            }
        }
    }

    if (isMain && labelsToDraw) {
        labelsToDraw.push(() => {
            if (labelTop) drawLabelBox(ctx, labelTop, pxIn, y1 + labelOffsetIn, labelColor || color, anchorIn);
            if (labelBottom) drawLabelBox(ctx, labelBottom, pxOut, y2 + labelOffsetOut, color, anchorOut);
        });
    }
}


function drawSamples(key, currentX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, offsetIn, offsetOut, offsetComp) {
    const density = State.options.samplingDensity;
    const pixelsPerSample = 100 / density;
    const w = canvas.clientWidth;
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
    const isCompEnabled = State.functions.h.enabled;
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
    for (let x = startLogic; x <= maxLogic; x += step) {
        i++;
        if (Math.abs(x - currentX) < 0.001) continue;

        const evalX = Math.round(x * 1e7) / 1e7;
        const out = evalFunc(key, evalX);
        if (isNaN(out) && skipRate > 1 && i % skipRate !== 0) continue;

        const show12 = !isCompEnabled || (conn === '2_to_3' || conn === 'both');
        drawDynagraphPair(x, out, y1, y2, scaleIn, scaleOut, offsetIn, offsetOut, color, false, false, { customAlpha: State.options.sampleOpacity, skipLine: !show12 });

        // draw h sample if enabled
        if (isCompEnabled && key !== 'h' && !isNaN(out)) {
            const evalOut = Math.round(out * 1e7) / 1e7;
            const hOut = evalFunc('h', evalOut);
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
    const isCompEnabled = State.functions.h.enabled;
    const conn = State.options.compConnection;

    traceArray.forEach((pt, idx) => {
        const offIn = key.startsWith('h_') ? offsetOut : offsetIn;
        const offOut = key.startsWith('h_') ? offsetComp : offsetOut;

        const alpha = (State.options.traceOpacity / 0.5) * 0.8 * (idx / (traceArray.length - 1 || 1));

        const show12 = !isCompEnabled || (conn === '2_to_3' || conn === 'both');
        drawDynagraphPair(pt.in, pt.out, y1, y2, scaleIn, scaleOut, offIn, offOut, key.startsWith('h_') ? compColor : color, false, false, { customAlpha: alpha, skipLine: !show12 });

        if (isCompEnabled && !key.startsWith('h_')) {
            const outH = evalFunc('h', pt.out);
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
        const w = canvas.clientWidth;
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

    const dynaW = canvas.clientWidth;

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

        ctx.lineWidth = 2;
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
    if (State.functions.h.enabled) {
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
                ctx.strokeStyle = getThemeColor('halo');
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
            ctx.strokeStyle = getThemeColor('halo');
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

    const activeKeys = ['g', 'f'].filter(k => State.functions[k].enabled);

    activeKeys.forEach(key => {
        const color = State.functions[key].color;
        if (State.functions[key].sampling) drawCartSamples(key, fgCtx, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, color, false);
        if (State.functions[key].trace) drawCartTraces(State.traces[key], fgCtx, minLogicX_fg, maxLogicX_fg, minLogicY_fg, maxLogicY_fg, wFg, hFg, color, false);
    });

    if (State.functions.h.enabled) {
        activeKeys.forEach(key => {
            const compColor = shadeColor(State.functions[key].color, 20);
            if (State.functions[key].sampling) drawCartSamples('h', hCtx, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, compColor, false, key, minLogicX_fg, maxLogicX_fg);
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

    if (State.functions.h.enabled) {
        activeKeys.forEach(key => {
            const inX = State.inputs[key];
            const outY = evalFunc(key, inX);
            const outH = evalFunc('h', outY);
            const compColor = shadeColor(State.functions[key].color, 20);
            drawCartesianPoint(hCtx, outY, outH, minLogicX_h, maxLogicX_h, minLogicY_h, maxLogicY_h, wH, hH, compColor, false, cartLabels, true, null, null, State.view.scaleF, State.view.scaleH, null);
        });
    }

    cartLabels.forEach(fn => fn());
}

window.onload = init;

// PWA Install Logic
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const installBtn = document.getElementById('install-pwa-btn');
    if (installBtn) installBtn.classList.remove('hidden');
});

const installBtn = document.getElementById('install-pwa-btn');
if (installBtn) {
    installBtn.addEventListener('click', async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            if (outcome === 'accepted') {
                console.log('User accepted the PWA install prompt');
            }
            deferredPrompt = null;
            installBtn.classList.add('hidden');
        } else {
            // Fallback for iOS or if already installed
            alert("To install this app on your device, tap the Share icon and select 'Add to Home Screen'.");
        }
    });

    // Check if running in standalone mode (already installed)
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (isStandalone) {
        installBtn.classList.add('hidden');
    }
}

window.addEventListener('appinstalled', (evt) => {
    console.log('PWA was installed');
    if (installBtn) installBtn.classList.add('hidden');
});
