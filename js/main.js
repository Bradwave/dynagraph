// dynagraph main.js

const State = {
    functions: {
        f: { enabled: true, expr: 'x + 1', color: '#1484e6', compiled: null },
        g: { enabled: false, expr: 'x^2 / 2', color: '#e64a19', compiled: null },
        h: { enabled: false, expr: 'sin(x)', color: '#4caf50', compiled: null } // composition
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
        sampling: false,
        samplingDensity: 10,
        trace: false,
        syncResize: true,
        axisDistance: 150,
        compConnection: '2_to_3' // '2_to_3', '1_to_3', 'both'
    },
    view: {
        offsetX: 0, // Pan offset
        scaleF: 50,  // pixels per unit
        scaleG: 50,
        scaleH: 50,
        scaleInput: 50 // Common scale for input axes if syncResize is true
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
    }
};

let canvas, ctx;
let activeColorTarget = null;

// Initialization
function init() {
    canvas = document.getElementById('dynagraph-canvas');
    ctx = canvas.getContext('2d');
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    initUI();
    compileMath();
    
    // Start render loop
    requestAnimationFrame(render);
}

function resizeCanvas() {
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth * window.devicePixelRatio;
    canvas.height = parent.clientHeight * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    render();
}

// UI Setup
function initUI() {
    // Collapsibles
    document.querySelectorAll('.section-header-collapsible').forEach(header => {
        header.addEventListener('click', () => {
            const targetId = header.getAttribute('data-target');
            const content = document.getElementById(targetId);
            const icon = header.querySelector('.dropdown-icon');
            if (content.classList.contains('expanded')) {
                content.classList.remove('expanded');
                icon.classList.add('collapsed');
            } else {
                content.classList.add('expanded');
                icon.classList.remove('collapsed');
            }
        });
    });

    // Sidebar Toggle
    const toggleBtn = document.getElementById('toggle-sidebar-btn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            document.body.classList.toggle('sidebar-collapsed');
            resizeCanvas();
        });
    }

    // Function inputs
    ['f', 'g', 'h'].forEach(key => {
        // Text input
        const inputEl = document.getElementById(`input-${key}`);
        inputEl.addEventListener('input', (e) => {
            State.functions[key].expr = e.target.value;
            compileMath();
            clearTraces();
        });

        // Toggle
        const toggleEl = document.getElementById(`enable-${key}`);
        toggleEl.addEventListener('change', (e) => {
            State.functions[key].enabled = e.target.checked;
            if (key === 'h') {
                document.getElementById('composition-options').style.display = e.target.checked ? 'flex' : 'none';
            }
            clearTraces();
        });

        // Color indicator
        const indEl = document.getElementById(`indicator-${key}`);
        indEl.style.backgroundColor = State.functions[key].color;
        indEl.addEventListener('click', () => openColorPicker(key));
    });

    // Link Inputs
    document.getElementById('link-inputs').addEventListener('change', (e) => {
        State.linkInputs = e.target.checked;
        if (State.linkInputs) {
            State.inputs.g = State.inputs.f;
            clearTraces();
        }
    });

    // Composition Options
    document.getElementById('comp-connection-type').addEventListener('change', (e) => {
        State.options.compConnection = e.target.value;
    });

    // Options Toggles
    const updateSamplingSubcontrol = () => {
        const sub = document.getElementById('sampling-density').parentElement;
        if (State.options.sampling) sub.classList.add('active');
        else sub.classList.remove('active');
    };

    document.getElementById('enable-sampling').addEventListener('change', (e) => {
        State.options.sampling = e.target.checked;
        updateSamplingSubcontrol();
    });
    
    document.getElementById('sampling-density').addEventListener('input', (e) => {
        State.options.samplingDensity = parseInt(e.target.value);
        document.getElementById('density-display').innerText = e.target.value;
    });

    document.getElementById('enable-trace').addEventListener('change', (e) => {
        State.options.trace = e.target.checked;
        if (!State.options.trace) clearTraces();
    });

    document.getElementById('sync-resize').addEventListener('change', (e) => {
        State.options.syncResize = e.target.checked;
        if (e.target.checked) {
            // sync scales to input scale
            State.view.scaleF = State.view.scaleInput;
            State.view.scaleG = State.view.scaleInput;
            State.view.scaleH = State.view.scaleInput;
        }
    });

    document.getElementById('axis-distance').addEventListener('input', (e) => {
        State.options.axisDistance = parseInt(e.target.value);
    });

    // Reset View
    document.getElementById('reset-view-btn').addEventListener('click', () => {
        State.view.offsetX = 0;
        State.view.scaleInput = 50;
        State.view.scaleF = 50;
        State.view.scaleG = 50;
        State.view.scaleH = 50;
        State.inputs.f = 1.0;
        State.inputs.g = 1.0;
        clearTraces();
    });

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
        try {
            const expr = State.functions[key].expr;
            State.functions[key].compiled = math.compile(expr);
        } catch (e) {
            State.functions[key].compiled = null;
        }
    });
}

function evalFunc(key, x) {
    const compiled = State.functions[key].compiled;
    if (!compiled) return NaN;
    try {
        const result = compiled.evaluate({ x: x });
        if (typeof result === 'number' && !isNaN(result)) {
            return result;
        }
        // Handle complex or other types gracefully (return NaN for real plot)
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
    // Mouse Events
    canvas.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    
    // Touch Events
    canvas.addEventListener('touchstart', handleTouchDown, {passive: false});
    window.addEventListener('touchmove', handleTouchMove, {passive: false});
    window.addEventListener('touchend', handleTouchUp);

    // Zoom
    canvas.addEventListener('wheel', handleWheel, {passive: false});
}

// Transform utilities
// Physical X to Logical X (for input lines)
function pxToLogicX(px, scale) {
    const centerX = canvas.clientWidth / 2;
    return (px - centerX - State.view.offsetX) / scale;
}

// Logical X to Physical X
function logicXToPx(logicX, scale) {
    const centerX = canvas.clientWidth / 2;
    return logicX * scale + centerX + State.view.offsetX;
}

// Interaction Handlers (Simplified for Plan implementation)
function handlePointerDown(e) {
    if (e.button !== 0) return; // Left click only
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const centerY = canvas.clientHeight / 2;
    const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;
    
    let y1, y2, y3;
    const d = State.options.axisDistance;
    if (numAxes === 2) {
        y1 = centerY - d/2;
        y2 = centerY + d/2;
    } else {
        y1 = centerY - d;
        y2 = centerY;
        y3 = centerY + d;
    }

    const hitRadius = 20;
    const hitArea = 40; // larger area for picking an axis to resize
    
    if (e.shiftKey) {
        State.dragState.active = true;
        State.dragState.startX = x;
        State.dragState.isShift = true;
        
        if (Math.abs(y - y2) < hitArea) {
            State.dragState.axisTarget = 'output';
            State.dragState.startScale = State.options.syncResize ? State.view.scaleInput : State.view.scaleF;
        } else if (numAxes === 3 && Math.abs(y - y3) < hitArea) {
            State.dragState.axisTarget = 'comp';
            State.dragState.startScale = State.options.syncResize ? State.view.scaleInput : State.view.scaleH;
        } else {
            State.dragState.axisTarget = 'input';
            State.dragState.startScale = State.view.scaleInput;
        }
        return;
    }

    let hit = null;

    if (Math.abs(y - y1) < hitRadius) {
        // Check dots
        const pxF = logicXToPx(State.inputs.f, State.options.syncResize ? State.view.scaleInput : State.view.scaleInput);
        const pxG = logicXToPx(State.inputs.g, State.options.syncResize ? State.view.scaleInput : State.view.scaleInput);
        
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
            State.dragState.startX = x;
            State.dragState.startOffset = State.view.offsetX;
        }
    } else {
        // Pan
        State.dragState.active = true;
        State.dragState.axisTarget = 'pan';
        State.dragState.startX = x;
        State.dragState.startOffset = State.view.offsetX;
    }
}

function handlePointerMove(e) {
    if (!State.dragState.active) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;

    if (State.dragState.target) {
        // Move input dot
        const scale = State.options.syncResize ? State.view.scaleInput : State.view.scaleInput;
        const newLogicX = pxToLogicX(x, scale);
        
        State.inputs[State.dragState.target] = newLogicX;
        if (State.linkInputs) {
            State.inputs.f = newLogicX;
            State.inputs.g = newLogicX;
        }
        
        // Add trace point
        if (State.options.trace) {
            // We'll record trace during render or here
            const k = State.dragState.target;
            const res = evalFunc(k, newLogicX);
            State.traces[k].push({in: newLogicX, out: res});
            if (State.traces[k].length > 100) State.traces[k].shift();
            
            if (State.functions.h.enabled) {
                const resH = evalFunc('h', res);
                State.traces[`h_${k}`].push({in: res, out: resH});
                if (State.traces[`h_${k}`].length > 100) State.traces[`h_${k}`].shift();
            }
        }
    } else if (State.dragState.axisTarget === 'pan') {
        State.view.offsetX = State.dragState.startOffset + (x - State.dragState.startX);
    } else if (State.dragState.isShift) {
        // Zoom/Resize
        const dx = x - State.dragState.startX;
        let newScale = State.dragState.startScale + dx * 0.5;
        if (newScale < 5) newScale = 5;
        if (newScale > 500) newScale = 500;
        
        if (State.options.syncResize) {
            State.view.scaleInput = newScale;
            State.view.scaleF = newScale;
            State.view.scaleG = newScale;
            State.view.scaleH = newScale;
        } else {
            if (State.dragState.axisTarget === 'output') {
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
            } else if (State.dragState.axisTarget === 'comp') {
                State.view.scaleH = newScale;
            } else {
                State.view.scaleInput = newScale;
            }
        }
    }
}

function handlePointerUp() {
    State.dragState.active = false;
    State.dragState.target = null;
    State.dragState.axisTarget = null;
}

// Basic Touch Handlers (Mapping to pointer logic)
function handleTouchDown(e) {
    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.button = 0;
        handlePointerDown(e);
    }
}
function handleTouchMove(e) {
    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        handlePointerMove(e);
    }
}
function handleTouchUp(e) { handlePointerUp(); }

function handleWheel(e) {
    e.preventDefault();
    // Scroll to pan
    State.view.offsetX -= e.deltaX;
}

// Rendering
function render() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    
    ctx.clearRect(0, 0, w, h);
    
    // Determine axes positions
    const numAxes = (State.functions.h.enabled && (State.functions.f.enabled || State.functions.g.enabled)) ? 3 : 2;
    const centerY = h / 2;
    const d = State.options.axisDistance;
    
    let y1, y2, y3;
    if (numAxes === 2) {
        y1 = centerY - d/2;
        y2 = centerY + d/2;
    } else {
        y1 = centerY - d;
        y2 = centerY;
        y3 = centerY + d;
    }
    
    // Draw Axes
    drawAxis(y1, "Input (x)", State.view.scaleInput);
    if (numAxes === 2) {
        drawAxis(y2, "Output", State.options.syncResize ? State.view.scaleInput : State.view.scaleF); // Simplified scale
    } else {
        drawAxis(y2, "Intermediate", State.options.syncResize ? State.view.scaleInput : State.view.scaleF);
        drawAxis(y3, "Composition Output", State.options.syncResize ? State.view.scaleInput : State.view.scaleH);
    }
    
    // Draw Functions
    ['g', 'f'].forEach(key => {
        if (!State.functions[key].enabled) return;
        
        const scaleIn = State.view.scaleInput;
        const scaleOut = State.options.syncResize ? State.view.scaleInput : State.view[key === 'f' ? 'scaleF' : 'scaleG'];
        const color = State.functions[key].color;
        const inputX = State.inputs[key];
        
        // Sampling
        if (State.options.sampling) {
            drawSamples(key, inputX, y1, y2, scaleIn, scaleOut, color);
        }
        
        // Traces
        if (State.options.trace) {
            drawTraces(State.traces[key], y1, y2, scaleIn, scaleOut, color);
        }
        
        // Main Arrow
        const outX = evalFunc(key, inputX);
        drawDynagraphPair(inputX, outX, y1, y2, scaleIn, scaleOut, color, true);
        
        // Composition
        if (State.functions.h.enabled) {
            const outH = evalFunc('h', outX);
            const scaleH = State.options.syncResize ? State.view.scaleInput : State.view.scaleH;
            const compColor = State.functions.h.color;
            
            // Connection logic
            const conn = State.options.compConnection;
            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(outX, outH, y2, y3, scaleOut, scaleH, compColor, true, true);
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(inputX, outH, y1, y3, scaleIn, scaleH, color, true, true);
            }
        }
    });

    requestAnimationFrame(render);
}

function drawAxis(y, label, scale) {
    const w = canvas.clientWidth;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.strokeStyle = '#cfcfcf';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // Ticks
    const startX = pxToLogicX(0, scale);
    const endX = pxToLogicX(w, scale);
    
    // Simple tick spacing
    let step = 1;
    if (scale < 20) step = 5;
    if (scale < 5) step = 10;
    
    const startTick = Math.floor(startX / step) * step;
    
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '10px "Space Mono"';
    ctx.fillStyle = '#888';
    
    for (let x = startTick; x <= endX; x += step) {
        const px = logicXToPx(x, scale);
        ctx.beginPath();
        ctx.moveTo(px, y - 5);
        ctx.lineTo(px, y + 5);
        ctx.stroke();
        if (x !== 0 || true) {
            ctx.fillText(x.toString(), px, y + 8);
        }
    }
    
    // Label
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, 10, y - 5);
}

function drawDynagraphPair(logicIn, logicOut, y1, y2, scaleIn, scaleOut, color, isMain, isComp = false) {
    const pxIn = logicXToPx(logicIn, scaleIn);
    
    // Draw Input point
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pxIn, y1, isMain ? 6 : 3, 0, Math.PI * 2);
    ctx.fill();
    
    if (isNaN(logicOut)) {
        // Out of domain - draw cross at input
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        const s = 6;
        ctx.beginPath();
        ctx.moveTo(pxIn - s, y1 - s); ctx.lineTo(pxIn + s, y1 + s);
        ctx.moveTo(pxIn + s, y1 - s); ctx.lineTo(pxIn - s, y1 + s);
        ctx.stroke();
        return; // don't draw arrow or output
    }
    
    const pxOut = logicXToPx(logicOut, scaleOut);
    
    // Output point
    ctx.beginPath();
    ctx.arc(pxOut, y2, isMain ? 6 : 3, 0, Math.PI * 2);
    ctx.fill();
    
    // Arrow
    ctx.strokeStyle = color;
    ctx.lineWidth = isMain ? 2 : 1;
    ctx.globalAlpha = isMain ? 1.0 : 0.4;
    if(isComp) {
        ctx.setLineDash([5, 5]); // dashed for composition if we want, or solid
    }
    
    drawArrow(pxIn, y1 + (isMain ? 6 : 3), pxOut, y2 - (isMain ? 6 : 3));
    
    ctx.setLineDash([]);
    ctx.globalAlpha = 1.0;
}

function drawArrow(x1, y1, x2, y2) {
    const headlen = 10;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    
    // Arrow head
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
    ctx.lineTo(x2, y2);
    ctx.fill();
}

function drawSamples(key, currentX, y1, y2, scaleIn, scaleOut, color) {
    const w = canvas.clientWidth;
    const logicLeft = pxToLogicX(0, scaleIn);
    const logicRight = pxToLogicX(w, scaleIn);
    
    const density = State.options.samplingDensity;
    // ensure at least 1 step
    const step = Math.max((logicRight - logicLeft) / density, 0.001);
    
    for (let x = logicLeft; x <= logicRight; x += step) {
        if (Math.abs(x - currentX) < 0.001) continue; // skip exact center
        const y = evalFunc(key, x);
        drawDynagraphPair(x, y, y1, y2, scaleIn, scaleOut, color, false);
    }
}

function drawTraces(traceArray, y1, y2, scaleIn, scaleOut, color) {
    if(!traceArray) return;
    traceArray.forEach(pt => {
        drawDynagraphPair(pt.in, pt.out, y1, y2, scaleIn, scaleOut, color, false);
    });
}

window.onload = init;
