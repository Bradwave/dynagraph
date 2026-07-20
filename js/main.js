// dynagraph main.js

const State = {
    functions: {
        f: { enabled: true, expr: 'x + 1', color: '#1484e6', compiled: null, name: 'f', trace: false, sampling: false },
        g: { enabled: true, expr: 'x^2 / 2', color: '#e64a19', compiled: null, name: 'g', trace: false, sampling: false },
        h: { enabled: false, expr: 'sin(x)', color: '#80e535', compiled: null, name: 'h' } // composition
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
        dist12: 150,
        dist23: 150,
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
        x: 0,
        y: 0,
        target: null,
        axisTarget: null,
        spacingTarget: null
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
            f: { enabled: State.functions.f.enabled, expr: State.functions.f.expr, color: State.functions.f.color, name: State.functions.f.name, trace: State.functions.f.trace, sampling: State.functions.f.sampling },
            g: { enabled: State.functions.g.enabled, expr: State.functions.g.expr, color: State.functions.g.color, name: State.functions.g.name, trace: State.functions.g.trace, sampling: State.functions.g.sampling },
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
            if (k !== 'h') visIcon.style.color = State.functions[k].color;
            else visIcon.style.color = '';
            if (State.functions[k].enabled) {
                box.classList.remove('hidden');
                visIcon.textContent = 'visibility';
            } else {
                box.classList.add('hidden');
                visIcon.textContent = 'visibility_off';
            }
        }
        
        if (k !== 'h') {
            const traceBtn = document.getElementById(`trace-${k}`);
            if(traceBtn) traceBtn.classList.toggle('active', State.functions[k].trace);
            const sampBtn = document.getElementById(`samp-${k}`);
            if(sampBtn) sampBtn.classList.toggle('active', State.functions[k].sampling);
        }
    });
    
    const syncBtn = document.getElementById('btn-sync');
    if(syncBtn) {
        if(State.linkInputs) syncBtn.classList.add('active');
        else syncBtn.classList.remove('active');
    }

    document.getElementById('composition-options').style.display = State.functions.h.enabled ? 'flex' : 'none';
    document.getElementById('comp-connection-type').value = State.options.compConnection;
    document.getElementById('sampling-density').value = State.options.samplingDensity;
    document.getElementById('density-display').innerText = State.options.samplingDensity;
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
                    });
                    palettePopup.appendChild(dot);
                });
                
                document.addEventListener('click', (e) => {
                    if (!palettePopup.contains(e.target) && !visBtn.contains(e.target)) {
                        palettePopup.classList.add('hidden');
                    }
                });
            }
            
            let pressTimer;
            let isLongPress = false;
            
            const startPress = (e) => {
                if(e.button !== undefined && e.button !== 0) return;
                isLongPress = false;
                if (palettePopup) {
                    pressTimer = setTimeout(() => {
                        isLongPress = true;
                        palettePopup.classList.remove('hidden');
                    }, 400);
                }
            };
            const cancelPress = () => { clearTimeout(pressTimer); };
            
            visBtn.addEventListener('mousedown', startPress);
            visBtn.addEventListener('touchstart', startPress, {passive: true});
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
    if(btnSync) {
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
    document.getElementById('comp-connection-type').addEventListener('change', (e) => {
        State.options.compConnection = e.target.value;
    });
    
    document.getElementById('sampling-density').addEventListener('input', (e) => {
        State.options.samplingDensity = parseInt(e.target.value);
        document.getElementById('density-display').innerText = e.target.value;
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
    canvas.addEventListener('touchmove', handleTouchMove, {passive: false});
    canvas.addEventListener('touchend', handleTouchUp);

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
    
    if (e.shiftKey) {
        State.dragState.active = true;
        State.dragState.startX = x;
        State.dragState.startY = y;
        State.dragState.isShift = true;
        
        const edgeArea = 50;
        if (x < edgeArea || x > rect.width - edgeArea) {
            State.dragState.axisTarget = 'spacing';
            if (numAxes === 3) {
                if (Math.abs(y - y2) < 40 || y < y1 - 20 || y > y3 + 20) {
                    State.dragState.spacingTarget = 'all';
                } else if (y < y2) {
                    State.dragState.spacingTarget = 'top';
                } else {
                    State.dragState.spacingTarget = 'bottom';
                }
            } else {
                State.dragState.spacingTarget = 'all';
            }
            State.dragState.startSpacing12 = State.options.dist12;
            State.dragState.startSpacing23 = State.options.dist23;
            return;
        }
        
        if (Math.abs(y - y2) < hitArea) {
            State.dragState.axisTarget = 'output';
            State.dragState.startScale = State.view.scaleF;
        } else if (numAxes === 3 && Math.abs(y - y3) < hitArea) {
            State.dragState.axisTarget = 'comp';
            State.dragState.startScale = State.view.scaleH;
        } else if (Math.abs(y - y1) < hitArea) {
            State.dragState.axisTarget = 'input';
            State.dragState.startScale = State.view.scaleInput;
        } else if (y > y1 - hitArea && y < (numAxes === 3 ? y3 + hitArea : y2 + hitArea)) {
            State.dragState.axisTarget = 'all';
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
        State.hoverState.x = x;
        State.hoverState.y = y;
        // Handle hovering logic
        const centerY = canvas.clientHeight / 2;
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
        
        if (e.shiftKey) {
            const edgeArea = 50;
            if (x < edgeArea || x > rect.width - edgeArea) {
                newHoverAxis = 'spacing';
                if (numAxes === 3) {
                    if (Math.abs(y - y2) < 40 || y < y1 - 20 || y > y3 + 20) {
                        State.hoverState.spacingTarget = 'all';
                    } else if (y < y2) {
                        State.hoverState.spacingTarget = 'top';
                    } else {
                        State.hoverState.spacingTarget = 'bottom';
                    }
                } else {
                    State.hoverState.spacingTarget = 'all';
                }
            } else if (Math.abs(y - y2) < hitArea) {
                newHoverAxis = 'output';
            } else if (numAxes === 3 && Math.abs(y - y3) < hitArea) {
                newHoverAxis = 'comp';
            } else if (Math.abs(y - y1) < hitArea) {
                newHoverAxis = 'input';
            } else if (y > y1 && y < (numAxes === 3 ? y3 : y2)) {
                newHoverAxis = 'all';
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
        } else if (State.hoverState.axisTarget === 'spacing') {
            canvas.style.cursor = 'ns-resize';
        } else if (State.hoverState.axisTarget) {
            canvas.style.cursor = 'ew-resize';
        } else {
            canvas.style.cursor = 'default';
        }
        return;
    }

    // if dragging
    canvas.style.cursor = State.dragState.target ? 'grabbing' : (State.dragState.axisTarget === 'spacing' ? 'ns-resize' : (State.dragState.isShift ? 'ew-resize' : 'grabbing'));

    if (State.dragState.target) {
        // Move input dot
        const scale = State.view.scaleInput;
        const newLogicX = pxToLogicX(x, scale);
        
        State.inputs[State.dragState.target] = newLogicX;
        if (State.linkInputs) {
            State.inputs.f = newLogicX;
            State.inputs.g = newLogicX;
        }
        
        // Add trace point
        if (State.functions[State.dragState.target].trace) {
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
        if (State.dragState.axisTarget === 'spacing') {
            const dy = y - State.dragState.startY;
            let target = State.dragState.spacingTarget;
            let delta = 0;
            const centerY = canvas.clientHeight / 2;
            
            if (target === 'all') {
                delta = Math.abs(y - centerY) - Math.abs(State.dragState.startY - centerY);
            } else if (target === 'top') {
                delta = -dy; // dragging UP increases distance
            } else if (target === 'bottom') {
                delta = dy; // dragging DOWN increases distance
            }
            
            if (target === 'all') {
                State.options.dist12 = Math.max(20, Math.min(1000, State.dragState.startSpacing12 + delta));
                State.options.dist23 = Math.max(20, Math.min(1000, State.dragState.startSpacing23 + delta));
            } else if (target === 'top') {
                State.options.dist12 = Math.max(20, Math.min(1000, State.dragState.startSpacing12 + delta));
            } else if (target === 'bottom') {
                State.options.dist23 = Math.max(20, Math.min(1000, State.dragState.startSpacing23 + delta));
            }
        } else {
            const dx = x - State.dragState.startX;
            // Exponential zoom for smooth, virtually infinite zooming
            let newScale = State.dragState.startScale * Math.exp(dx * 0.005);
            if (newScale < 0.0001) newScale = 0.0001;
            if (newScale > 1000000) newScale = 1000000;
            
            if (State.dragState.axisTarget === 'all') {
                State.view.scaleInput = newScale;
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.scaleH = newScale;
            } else if (State.dragState.axisTarget === 'output') {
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

// Basic Touch Handlers (Mapping to pointer logic and multi-touch)
function handleTouchDown(e) {
    if (e.touches.length === 1) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
        e.button = 0;
        e.shiftKey = false;
        handlePointerDown(e);
    } else if (e.touches.length === 2) {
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
        
        const centerY = (y1 + y2) / 2;
        
        State.pinchState.active = true;
        State.pinchState.initialDist = initialDist;
        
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
            
            const canvasCenterY = canvas.clientHeight / 2;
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
            if (newScale < 0.0001) newScale = 0.0001;
            if (newScale > 1000000) newScale = 1000000;
            
            if (State.pinchState.axisTarget === 'all') {
                State.view.scaleInput = newScale;
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
                State.view.scaleH = newScale;
            } else if (State.pinchState.axisTarget === 'output') {
                State.view.scaleF = newScale;
                State.view.scaleG = newScale;
            } else if (State.pinchState.axisTarget === 'comp') {
                State.view.scaleH = newScale;
            } else {
                State.view.scaleInput = newScale;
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
}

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
        const h = State.dragState.active ? State.dragState.axisTarget : State.hoverState.axisTarget;
        if (!h || h === 'pan') return false;
        if (h === 'all') return true;
        return h === name;
    };
    
    // Draw Axes
    if (numAxes === 2) {
        drawAxis(y1, "IN", State.view.scaleInput, isAxisActive('input'));
        drawAxis(y2, "OUT", State.view.scaleF, isAxisActive('output'));
    } else {
        drawAxis(y1, "IN 1", State.view.scaleInput, isAxisActive('input'));
        drawAxis(y2, "OUT 1 / IN 2", State.view.scaleF, isAxisActive('output'));
        drawAxis(y3, "OUT 2", State.view.scaleH, isAxisActive('comp'));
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
        if (target === 'all') {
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
        ctx.lineWidth = 2;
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
        
        const inEl = document.getElementById(`in-val-${key}`);
        const outEl = document.getElementById(`out-val-${key}`);
        const color = State.functions[key].color;
        
        if (inEl) {
            inEl.innerText = formatVal(inputX);
            inEl.style.color = color;
        }
        if (outEl) {
            outEl.innerText = formatVal(outX);
            outEl.style.color = color;
        }
        
        if (!State.functions[key].enabled) return;
        
        const scaleIn = State.view.scaleInput;
        const scaleOut = State.view[key === 'f' ? 'scaleF' : 'scaleG'];
        const scaleH = State.view.scaleH;
        const compColor = shadeColor(color, 20); // Lighter shaded color for h
        
        // Sampling
        if (State.functions[key].sampling) {
            drawSamples(key, inputX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor);
        }
        
        // Traces
        if (State.functions[key].trace) {
            drawTraces(State.traces[key], y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, key);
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
                inHEl.style.color = compColor;
            }
            if (outHEl) {
                outHEl.innerText = formatVal(outH);
                outHEl.style.display = 'block';
                outHEl.style.color = compColor;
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
    ctx.strokeStyle = isHovered ? '#80e535' : '#cfcfcf';
    ctx.lineWidth = isHovered ? 3 : 2;
    ctx.stroke();
    
    // Ticks
    const startX = pxToLogicX(0, scale);
    const endX = pxToLogicX(w, scale);
    
    // Dynamic tick spacing for infinite zoom
    const targetTickCount = w / 80; // roughly one tick every 80 pixels
    const logicWidth = endX - startX;
    const rawStep = logicWidth / targetTickCount;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep || 1)));
    const normalized = rawStep / magnitude;
    let step;
    if (normalized < 1.5) step = 1 * magnitude;
    else if (normalized < 3.5) step = 2 * magnitude;
    else if (normalized < 7.5) step = 5 * magnitude;
    else step = 10 * magnitude;
    
    // Safety check to prevent infinite loops
    if (step <= 0 || !isFinite(step)) step = 1;
    
    const startTick = Math.floor(startX / step) * step;
    
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '10px "Space Mono"';
    ctx.fillStyle = '#888';
    
    ctx.lineWidth = 2;
    ctx.strokeStyle = isHovered ? '#80e535' : '#cfcfcf';
    
    for (let x = startTick; x <= endX; x += step) {
        const px = logicXToPx(x, scale);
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

function drawDynagraphPair(logicIn, logicOut, y1, y2, scaleIn, scaleOut, color, isMain, isComp = false, labelTop = null, labelBottom = null, isIntermediate = false, labelColor = null, labelOffset = 15, isHovered = false) {
    const pxIn = logicXToPx(logicIn, scaleIn);
    
    const isOut = isNaN(logicOut);
    const radius = isMain ? (isHovered ? 10 : 6) : 3;
    
    if (isOut) {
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
    
    // Draw Arrow/Line BEFORE output point so points can cover the line if needed
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = isMain ? 2 : 1;
    ctx.globalAlpha = isMain ? 1.0 : 0.4;
    if(isComp) {
        ctx.setLineDash([5, 5]);
    }
    
    if (isMain) {
        // Connect from center to center
        ctx.beginPath();
        ctx.moveTo(pxIn, y1);
        ctx.lineTo(pxOut, y2);
        ctx.stroke();
        
        // Draw arrow head at the border of the output circle
        const angle = Math.atan2(y2 - y1, pxOut - pxIn);
        const outRadius = isMain ? 6 : 3;
        const tipX = pxOut - outRadius * Math.cos(angle);
        const tipY = y2 - outRadius * Math.sin(angle);
        
        const headlen = 10;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - headlen * Math.cos(angle - Math.PI / 6), tipY - headlen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(tipX - headlen * Math.cos(angle + Math.PI / 6), tipY - headlen * Math.sin(angle + Math.PI / 6));
        ctx.lineTo(tipX, tipY);
        ctx.fill();
    } else {
        // For sampling/tracing, just a simple line
        ctx.beginPath();
        ctx.moveTo(pxIn, y1);
        ctx.lineTo(pxOut, y2);
        ctx.stroke();
    }
    
    ctx.setLineDash([]);
    ctx.globalAlpha = 1.0;
    
    // Draw Input point
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pxIn, y1, radius, 0, Math.PI * 2);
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
}

// Removed drawArrow since logic is inline

function drawSamples(key, currentX, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor) {
    const w = canvas.clientWidth;
    const logicLeft = pxToLogicX(0, scaleIn);
    const logicRight = pxToLogicX(w, scaleIn);
    
    const density = State.options.samplingDensity;
    const step = Math.max((logicRight - logicLeft) / density, 0.001);
    const isCompEnabled = State.functions.h.enabled;
    const conn = State.options.compConnection;
    
    for (let x = logicLeft; x <= logicRight; x += step) {
        if (Math.abs(x - currentX) < 0.001) continue;
        const y = evalFunc(key, x);
        drawDynagraphPair(x, y, y1, y2, scaleIn, scaleOut, color, false);
        
        if (isCompEnabled) {
            const outH = evalFunc('h', y);
            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(y, outH, y2, y3, scaleOut, scaleH, compColor, false);
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(x, outH, y1, y3, scaleIn, scaleH, color, false);
            }
        }
    }
}

function drawTraces(traceArray, y1, y2, y3, scaleIn, scaleOut, scaleH, color, compColor, key) {
    if(!traceArray) return;
    const isCompEnabled = State.functions.h.enabled;
    const conn = State.options.compConnection;
    
    traceArray.forEach(pt => {
        drawDynagraphPair(pt.in, pt.out, y1, y2, scaleIn, scaleOut, color, false);
        
        if (isCompEnabled) {
            const outH = evalFunc('h', pt.out);
            if (conn === '2_to_3' || conn === 'both') {
                drawDynagraphPair(pt.out, outH, y2, y3, scaleOut, scaleH, compColor, false);
            }
            if (conn === '1_to_3' || conn === 'both') {
                drawDynagraphPair(pt.in, outH, y1, y3, scaleIn, scaleH, color, false);
            }
        }
    });
}

window.onload = init;
