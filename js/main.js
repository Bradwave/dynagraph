// dynagraph main.js

const State = {
    functions: {
        f: { enabled: true, expr: 'x + 1', color: '#1484e6', compiled: null, name: 'f' },
        g: { enabled: false, expr: 'x^2 / 2', color: '#e64a19', compiled: null, name: 'g' },
        h: { enabled: false, expr: 'sin(x)', color: '#4caf50', compiled: null, name: 'h' } // composition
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
    },
    hoverState: {
        target: null,
        axisTarget: null
    }
};

let canvas, ctx;
let activeColorTarget = null;

function shadeColor(color, percent) {
    let R = parseInt(color.substring(1,3),16);
    let G = parseInt(color.substring(3,5),16);
    let B = parseInt(color.substring(5,7),16);

    R = parseInt(R * (100 + percent) / 100);
    G = parseInt(G * (100 + percent) / 100);
    B = parseInt(B * (100 + percent) / 100);

    R = (R<255)?R:255;  
    G = (G<255)?G:255;  
    B = (B<255)?B:255;  

    let RR = ((R.toString(16).length==1)?"0"+R.toString(16):R.toString(16));
    let GG = ((G.toString(16).length==1)?"0"+G.toString(16):G.toString(16));
    let BB = ((B.toString(16).length==1)?"0"+B.toString(16):B.toString(16));

    return "#"+RR+GG+BB;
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
        functions: {
            f: { enabled: State.functions.f.enabled, expr: State.functions.f.expr, color: State.functions.f.color, name: State.functions.f.name },
            g: { enabled: State.functions.g.enabled, expr: State.functions.g.expr, color: State.functions.g.color, name: State.functions.g.name },
            h: { enabled: State.functions.h.enabled, expr: State.functions.h.expr, color: State.functions.h.color, name: State.functions.h.name }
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
            State.linkInputs = parsed.linkInputs;
            ['f', 'g', 'h'].forEach(k => {
                if (parsed.functions[k]) Object.assign(State.functions[k], parsed.functions[k]);
            });
        } catch (e) { console.error("Failed to load state", e); }
    }
}

function updateUIFromState() {
    ['f', 'g', 'h'].forEach(k => {
        document.getElementById(`input-${k}`).value = State.functions[k].expr;
        const nameEl = document.getElementById(`name-${k}`);
        if(nameEl) nameEl.value = State.functions[k].name;
        
        const box = document.getElementById(`box-${k}`);
        const visIcon = document.getElementById(`vis-icon-${k}`);
        if (box && visIcon) {
            if (State.functions[k].enabled) {
                box.classList.remove('hidden');
                visIcon.textContent = 'visibility';
            } else {
                box.classList.add('hidden');
                visIcon.textContent = 'visibility_off';
            }
        }
        
        document.getElementById(`indicator-${k}`).style.backgroundColor = State.functions[k].color;
    });
    
    const traceBtn = document.getElementById('btn-trace');
    if(traceBtn) {
        if(State.options.trace) traceBtn.classList.add('active');
        else traceBtn.classList.remove('active');
    }
    
    const sampBtn = document.getElementById('btn-sampling');
    if(sampBtn) {
        if(State.options.sampling) sampBtn.classList.add('active');
        else sampBtn.classList.remove('active');
    }
    
    const syncBtn = document.getElementById('btn-sync');
    if(syncBtn) {
        if(State.options.syncResize) syncBtn.classList.add('active');
        else syncBtn.classList.remove('active');
    }

    document.getElementById('composition-options').style.display = State.functions.h.enabled ? 'flex' : 'none';
    document.getElementById('link-inputs').checked = State.linkInputs;
    document.getElementById('comp-connection-type').value = State.options.compConnection;
    document.getElementById('sampling-density').value = State.options.samplingDensity;
    document.getElementById('density-display').innerText = State.options.samplingDensity;
    document.getElementById('axis-distance').value = State.options.axisDistance;
}

// Initialization
function init() {
    canvas = document.getElementById('dynagraph-canvas');
    ctx = canvas.getContext('2d');
    
    loadState();
    
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    initUI();
    updateUIFromState();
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
    // Settings Menu Toggle
    const settingsBtn = document.getElementById('btn-settings');
    const settingsMenu = document.getElementById('settings-menu');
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

    // Function inputs
    ['f', 'g', 'h'].forEach(key => {
        const inputEl = document.getElementById(`input-${key}`);
        inputEl.addEventListener('input', (e) => {
            State.functions[key].expr = e.target.value;
            compileMath();
            clearTraces();
        });
        
        const nameEl = document.getElementById(`name-${key}`);
        if(nameEl) {
            nameEl.addEventListener('input', (e) => {
                State.functions[key].name = e.target.value;
            });
        }

        const visBtn = document.getElementById(`vis-${key}`);
        if (visBtn) {
            visBtn.addEventListener('click', () => {
                State.functions[key].enabled = !State.functions[key].enabled;
                updateUIFromState();
                clearTraces();
            });
        }

        const indEl = document.getElementById(`indicator-${key}`);
        indEl.style.backgroundColor = State.functions[key].color;
        indEl.addEventListener('click', () => openColorPicker(key));
    });

    // Options Buttons
    const btnTrace = document.getElementById('btn-trace');
    if(btnTrace) {
        btnTrace.addEventListener('click', () => {
            State.options.trace = !State.options.trace;
            if (!State.options.trace) clearTraces();
            updateUIFromState();
        });
    }
    
    const btnSamp = document.getElementById('btn-sampling');
    if(btnSamp) {
        btnSamp.addEventListener('click', () => {
            State.options.sampling = !State.options.sampling;
            updateUIFromState();
        });
    }

    const btnSync = document.getElementById('btn-sync');
    if(btnSync) {
        btnSync.addEventListener('click', () => {
            State.options.syncResize = !State.options.syncResize;
            if (State.options.syncResize) {
                State.view.scaleF = State.view.scaleInput;
                State.view.scaleG = State.view.scaleInput;
                State.view.scaleH = State.view.scaleInput;
            }
            updateUIFromState();
        });
    }

    // Floating Menu Inputs
    document.getElementById('link-inputs').addEventListener('change', (e) => {
        State.linkInputs = e.target.checked;
        if (State.linkInputs) {
            State.inputs.g = State.inputs.f;
            clearTraces();
        }
    });

    document.getElementById('comp-connection-type').addEventListener('change', (e) => {
        State.options.compConnection = e.target.value;
    });
    
    document.getElementById('sampling-density').addEventListener('input', (e) => {
        State.options.samplingDensity = parseInt(e.target.value);
        document.getElementById('density-display').innerText = e.target.value;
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
        updateUIFromState();
    });

    const clearBtn = document.getElementById('clear-storage-btn');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            localStorage.removeItem('dynagraph_state');
            location.reload();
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
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!State.dragState.active) {
        // Handle hovering logic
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
        const hitArea = 40;
        
        let newHoverTarget = null;
        let newHoverAxis = null;
        
        if (e.shiftKey) {
            if (Math.abs(y - y2) < hitArea) {
                newHoverAxis = 'output';
            } else if (numAxes === 3 && Math.abs(y - y3) < hitArea) {
                newHoverAxis = 'comp';
            } else if (Math.abs(y - y1) < hitArea) {
                newHoverAxis = 'input';
            }
        } else if (Math.abs(y - y1) < hitRadius) {
            const pxF = logicXToPx(State.inputs.f, State.view.scaleInput);
            const pxG = logicXToPx(State.inputs.g, State.view.scaleInput);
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
        } else if (State.hoverState.axisTarget) {
            canvas.style.cursor = 'col-resize';
        } else {
            canvas.style.cursor = 'default';
        }
        return;
    }

    // if dragging
    canvas.style.cursor = State.dragState.target ? 'grabbing' : (State.dragState.isShift ? 'col-resize' : 'grabbing');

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
    canvas.style.cursor = 'default';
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
    
    const isAxisActive = (name) => {
        const h = State.dragState.active ? State.dragState.axisTarget : State.hoverState.axisTarget;
        if (!h || h === 'pan') return false;
        if (State.options.syncResize) return true;
        return h === name;
    };
    
    // Draw Axes
    if (numAxes === 2) {
        drawAxis(y1, "IN", State.view.scaleInput, isAxisActive('input'));
        drawAxis(y2, "OUT", State.options.syncResize ? State.view.scaleInput : State.view.scaleF, isAxisActive('output'));
    } else {
        drawAxis(y1, "IN 1", State.view.scaleInput, isAxisActive('input'));
        drawAxis(y2, "OUT 1 / IN 2", State.options.syncResize ? State.view.scaleInput : State.view.scaleF, isAxisActive('output'));
        drawAxis(y3, "OUT 2", State.options.syncResize ? State.view.scaleInput : State.view.scaleH, isAxisActive('comp'));
    }
    
    let lastCompY = null;
    const formatVal = (v) => isNaN(v) ? "NaN" : v.toFixed(2);
    
    // Reset h values display
    ['f', 'g'].forEach(key => {
        const inHEl = document.getElementById(`in-val-h-${key}`);
        const outHEl = document.getElementById(`out-val-h-${key}`);
        if (inHEl) inHEl.style.display = 'none';
        if (outHEl) outHEl.style.display = 'none';
    });
    
    // Draw Functions
    ['g', 'f'].forEach(key => {
        const inputX = State.inputs[key];
        const outX = evalFunc(key, inputX);
        
        // Update DOM elements for live values
        const inEl = document.getElementById(`in-val-${key}`);
        const outEl = document.getElementById(`out-val-${key}`);
        if (inEl) inEl.innerText = formatVal(inputX);
        if (outEl) outEl.innerText = formatVal(outX);
        
        if (!State.functions[key].enabled) return;
        
        const scaleIn = State.view.scaleInput;
        const scaleOut = State.options.syncResize ? State.view.scaleInput : State.view[key === 'f' ? 'scaleF' : 'scaleG'];
        const color = State.functions[key].color;
        
        // Sampling
        if (State.options.sampling) {
            drawSamples(key, inputX, y1, y2, scaleIn, scaleOut, color);
        }
        
        // Traces
        if (State.options.trace) {
            drawTraces(State.traces[key], y1, y2, scaleIn, scaleOut, color);
        }
        
        // Main Arrow
        const name = State.functions[key].name;
        const inStr = inputX.toFixed(2);
        const outStr = isNaN(outX) ? "NaN" : outX.toFixed(2);
        const labelTop = inStr;
        const labelBottom = `${name}(${inStr}) = ${outStr}`;
        
        const isCompEnabled = State.functions.h.enabled;
        const isHovered = (State.hoverState.target === key || State.dragState.target === key);
        
        drawDynagraphPair(inputX, outX, y1, y2, scaleIn, scaleOut, color, true, false, labelTop, isCompEnabled ? null : labelBottom, isCompEnabled, color, 15, isHovered);
        
        // Composition
        if (isCompEnabled) {
            const outH = evalFunc('h', outX);
            const scaleH = State.options.syncResize ? State.view.scaleInput : State.view.scaleH;
            
            // Update live DOM for h
            const inHEl = document.getElementById(`in-val-h-${key}`);
            const outHEl = document.getElementById(`out-val-h-${key}`);
            if (inHEl) {
                inHEl.innerText = formatVal(outX);
                inHEl.style.display = 'block';
            }
            if (outHEl) {
                outHEl.innerText = formatVal(outH);
                outHEl.style.display = 'block';
            }
            
            let compColor = State.functions.h.color;
            if (key === 'g') {
                compColor = shadeColor(compColor, -40); // darker for g
            }
            
            const nameH = State.functions.h.name;
            const outHStr = isNaN(outH) ? "NaN" : outH.toFixed(2);
            
            const compLabel = `${nameH}(${name}(${inStr}))=${nameH}(${outStr})=${outHStr}`;
            
            const pxOutH = logicXToPx(outH, scaleH);
            let yOffset = 15;
            if (lastCompY !== null) {
                if (Math.abs(pxOutH - lastCompY.x) < 80) {
                    yOffset = 30; // push label further down to prevent overlap
                }
            }
            lastCompY = { x: pxOutH };
            
            // Connection logic
            const conn = State.options.compConnection;
            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(outX, outH, y2, y3, scaleOut, scaleH, compColor, true, true, null, compLabel, false, compColor, yOffset, false);
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(inputX, outH, y1, y3, scaleIn, scaleH, color, true, true, null, conn === '1_to_3' ? compLabel : null, false, compColor, yOffset, false);
            }
        }
    });

    scheduleSave();
    requestAnimationFrame(render);
}

function drawAxis(y, label, scale, isHovered = false) {
    const w = canvas.clientWidth;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.strokeStyle = isHovered ? '#1484e6' : '#cfcfcf';
    ctx.lineWidth = isHovered ? 4 : 2;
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

function drawDynagraphPair(logicIn, logicOut, y1, y2, scaleIn, scaleOut, color, isMain, isComp = false, labelTop = null, labelBottom = null, isIntermediate = false, labelColor = null, labelOffset = 15, isHovered = false) {
    const pxIn = logicXToPx(logicIn, scaleIn);
    
    // Draw Input point
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pxIn, y1, isMain ? (isHovered ? 10 : 6) : 3, 0, Math.PI * 2);
    ctx.fill();
    
    if (isMain) {
        ctx.fillStyle = labelColor || color;
        ctx.font = '12px "Space Mono"';
        ctx.textAlign = 'center';
        if (labelTop) {
            ctx.textBaseline = 'bottom';
            ctx.fillText(labelTop, pxIn, y1 - 10);
        }
    }
    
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
    if (isIntermediate) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pxOut, y2, isMain ? 6 : 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#fff'; // outline fill
        ctx.fill();
    } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pxOut, y2, isMain ? 6 : 3, 0, Math.PI * 2);
        ctx.fill();
    }
    
    if (isMain && labelBottom) {
        ctx.fillStyle = labelColor || color;
        ctx.textBaseline = 'top';
        ctx.fillText(labelBottom, pxOut, y2 + labelOffset);
    }
    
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
