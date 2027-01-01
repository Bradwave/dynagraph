// The Cartesian graphs. Each one shows the same intervals as two axes of the dynagraph:
// the first graph the input and the output, the second one the output and the output of the output.

const Graphs = (() => {
    const AXES = {
        fg: { x: ['input', 'scaleInput', 'offsetIn'], y: ['output', 'scaleF', 'offsetOut'] },
        h: { x: ['output', 'scaleF', 'offsetOut'], y: ['comp', 'scaleH', 'offsetComp'] }
    };
    const FONT = '10px "Space Mono"', VALUE_FONT = 'bold 11px "Space Mono"';
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    const crisp = v => Math.round(v) + 0.5;

    // The graph being drawn: its context, its size, the scales and where its axes are
    let c, id, w, h, X, Y, x0, y0;

    function open(name) {
        const element = document.getElementById(`cartesian-canvas-${name}`);
        const { x, y } = AXES[name];
        id = name;
        c = element.getContext('2d');
        w = element.clientWidth;
        h = element.clientHeight;
        X = v => logicXToPx(v, State.view[x[1]], State.view[x[2]]) / stage.w * w;
        Y = v => h - logicXToPx(v, State.view[y[1]], State.view[y[2]]) / stage.w * h;
        x0 = clamp(X(0), w);
        y0 = clamp(Y(0), h);
        c.clearRect(0, 0, w, h);
        c.globalAlpha = 1;
        c.lineCap = c.lineJoin = 'round';
        return w > 0 && h > 0;
    }

    function outlined(text, x, y, color) {
        c.lineWidth = 4;
        c.strokeStyle = getThemeColor('bg');
        c.strokeText(text, x, y);
        c.fillStyle = color;
        c.fillText(text, x, y);
    }

    function drawAxes() {
        const { x, y } = AXES[id];
        const ticks = ([, scale, offset], size) => {
            const from = pxToLogicX(0, State.view[scale], State.view[offset]), to = pxToLogicX(stage.w, State.view[scale], State.view[offset]);
            const step = calculateStep(to - from, size * 2), list = [];
            for (let i = Math.ceil(from / step); i <= to / step; i++) if (i) list.push([i * step, tickText(i * step, step)]);
            return list;
        };
        const across = ticks(x, w), up = ticks(y, h);

        c.lineWidth = 1;
        c.strokeStyle = getThemeColor('grid-faint');
        c.beginPath();
        across.forEach(([v]) => { c.moveTo(crisp(X(v)), 0); c.lineTo(crisp(X(v)), h); });
        up.forEach(([v]) => { c.moveTo(0, crisp(Y(v))); c.lineTo(w, crisp(Y(v))); });
        c.stroke();

        c.strokeStyle = axisColor(x[0]);
        c.beginPath();
        c.moveTo(0, crisp(y0)); c.lineTo(w, crisp(y0));
        c.stroke();
        c.strokeStyle = axisColor(y[0]);
        c.beginPath();
        c.moveTo(crisp(x0), 0); c.lineTo(crisp(x0), h);
        c.stroke();

        // Numbers fade near the border instead of being cut
        c.font = FONT;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const inside = (v, size, half) => clamp((Math.min(v, size - v) - half) / 6, 1);
        across.forEach(([v, text]) => {
            c.globalAlpha = inside(X(v), w, c.measureText(text).width / 2 + 2);
            outlined(text, X(v), y0 > h - 18 ? y0 - 10 : y0 + 10, getThemeColor('muted'));
        });
        up.forEach(([v, text]) => {
            const half = c.measureText(text).width / 2;
            c.globalAlpha = inside(Y(v), h, 7);
            outlined(text, x0 < half * 2 + 10 ? x0 + half + 6 : x0 - half - 6, Y(v), getThemeColor('muted'));
        });
        c.globalAlpha = 1;
    }

    // What each axis measures
    function drawNames() {
        const { x, y } = AXES[id];
        const across = axisName(x[0]), up = axisName(y[0]);
        c.font = VALUE_FONT;
        const width = name => name.reduce((sum, part) => sum + c.measureText(part.text).width * part.alpha, 0);
        drawName(c, across, w - width(across) - 6, y0 > h - 38 ? y0 - 10 : y0 + 30, VALUE_FONT);
        drawName(c, up, Math.min(x0 + 7, w - width(up) - 6), 10, VALUE_FONT);
    }

    // Between two inputs there may be a jump, an asymptote or the edge of the domain. Halve the distance again and
    // again: if the outputs do not get closer, give back the last point before the break and the first one after it.
    function findBreak(fn, a, b) {
        const first = Math.abs(b.y - a.y);
        for (let i = 0; i < 24; i++) {
            const x = (a.x + b.x) / 2, m = { x, y: Y(fn(x)) };
            const left = isNaN(a.y) || isNaN(b.y) ? isNaN(m.y) === isNaN(a.y) : isNaN(m.y) ? false : Math.abs(m.y - a.y) < Math.abs(b.y - m.y);
            if (left) a = m;
            else b = m;
            if (isNaN(a.y) && isNaN(b.y)) return null;
        }
        return Math.abs(b.y - a.y) < first / 2 ? null : [a, b];
    }

    function drawCurve(fn, color, part) {
        const [, scale, offset] = AXES[id].x;
        const at = px => pxToLogicX(px / w * stage.w, State.view[scale], State.view[offset]);
        const line = p => !isNaN(p.y) && c.lineTo(X(p.x), Math.max(-h, Math.min(2 * h, p.y)));
        const move = p => !isNaN(p.y) && c.moveTo(X(p.x), Math.max(-h, Math.min(2 * h, p.y)));
        let last = null;
        c.beginPath();
        for (let px = 0; px <= w * part; px++) {
            const p = { x: at(px), y: Y(fn(at(px))) };
            if (!last) move(p);
            else {
                const edge = isNaN(p.y) !== isNaN(last.y) || Math.abs(p.y - last.y) > 6 ? findBreak(fn, last, p) : null;
                if (edge) { line(edge[0]); move(edge[1]); }
                line(p);
            }
            last = p;
        }
        c.globalAlpha = 0.6;
        c.strokeStyle = color;
        c.lineWidth = 1.5;
        c.stroke();
        c.globalAlpha = 1;
    }

    function mark(x, y, r) {
        c.beginPath();
        c.moveTo(x - r, y - r); c.lineTo(x + r, y + r);
        c.moveTo(x + r, y - r); c.lineTo(x - r, y + r);
        c.stroke();
    }

    // From the input up to the graph, and from there to the output
    function drawPairs(pairs, color, alpha, radius) {
        c.strokeStyle = c.fillStyle = color;
        c.lineWidth = 1;
        pairs.forEach(([input, output], i) => {
            const a = alpha(i), px = X(input), py = Y(output);
            c.globalAlpha = a;
            if (isNaN(py)) return mark(px, y0, 1.5);
            c.beginPath();
            c.arc(px, py, radius, 0, Math.PI * 2);
            c.fill();
            c.globalAlpha = a * 0.3;
            c.beginPath();
            c.moveTo(px, y0); c.lineTo(px, py); c.lineTo(x0, py);
            c.stroke();
        });
        c.globalAlpha = 1;
    }

    // The input on one axis, its point on the graph, its output on the other axis
    function drawPoint(key, input, output, color, alpha) {
        const px = X(input), py = Y(output), first = id === 'fg';
        const side = first && Motion.get('linked') === 1 && startsAt('f') && startsAt('g') ? (key === 'g' ? 'left' : 'right') : null;
        c.globalAlpha = alpha;
        c.strokeStyle = c.fillStyle = color;
        if (isNaN(py)) {
            c.lineWidth = 2;
            mark(px, y0, 3.5);
            c.globalAlpha = 1;
            return;
        }
        c.lineWidth = 1.25;
        c.beginPath();
        c.moveTo(px, y0); c.lineTo(px, py); c.lineTo(x0, py);
        c.stroke();
        const to = Math.sign(x0 - px);
        if (Math.abs(x0 - px) > 16) {
            c.beginPath();
            c.moveTo(x0 - to * 5, py); c.lineTo(x0 - to * 11, py - 3.2); c.lineTo(x0 - to * 11, py + 3.2);
            c.fill();
        }
        if (first) { // this one can be dragged
            const hover = Motion.get(`hover_${key}`);
            c.globalAlpha = alpha * (0.2 + 0.15 * hover);
            dot(px, y0, 8 + 2 * hover, side, c); c.fill();
            c.globalAlpha = alpha;
        }
        dot(px, y0, 3.5, side, c); c.fill();
        dot(x0, py, 3.5, null, c); c.fill();
        c.fillStyle = getThemeColor('bg');
        dot(px, py, 4, null, c); c.fill();
        c.lineWidth = 1.75;
        c.stroke();
        c.globalAlpha = 1;
    }

    function drawValues(points) {
        c.font = VALUE_FONT;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const { x, y } = AXES[id];
        const half = text => c.measureText(text).width / 2;
        points.forEach(p => {
            p.inText = formatVal(p.input, State.view[x[1]]);
            p.outText = formatVal(p.output, State.view[y[1]]);
            p.at = X(p.input);
            p.up = clamp(Y(p.output) - 8, h - 16) + 8;
        });
        const [a, b] = points, together = id === 'fg' ? Motion.get('linked') : 0;
        if (b) {
            const amount = Math.min(a.alpha, b.alpha);
            [a.at, b.at] = apart(`${id}_x`, a.at, b.at, half(a.inText) * 2, half(b.inText) * 2, amount * (1 - together));
            if (!isNaN(a.up + b.up)) [a.up, b.up] = apart(`${id}_y`, a.up, b.up, 8, 8, amount);
        }
        points.forEach(p => {
            c.globalAlpha = p.alpha * (b && p.key === 'g' ? 1 - together : 1);
            if (X(p.input) >= 0 && X(p.input) <= w) outlined(p.inText, p.at, y0 > h - 20 ? y0 - 16 : y0 + 17, b && together ? linkedColor() : p.color);
            if (isNaN(p.output) || Y(p.output) < 0 || Y(p.output) > h) return;
            c.globalAlpha = p.alpha;
            const side = X(p.input) > x0 ? -1 : 1, name = `${id}_side_${p.key}`;
            Motion.aim(name, side, { from: side });
            outlined(p.outText, x0 + Motion.get(name) * (half(p.outText) + 10), p.up, p.color);
        });
        c.globalAlpha = 1;
    }

    const densityRadius = () => Math.max(1, 3 - State.options.samplingDensity / 12);

    function drawGraph(name, keys, curves, outputOf, colorOf) {
        if (!open(name)) return;
        drawAxes();
        curves.forEach(([fn, color, part]) => part > 0 && drawCurve(fn, color, part));

        const { options } = State;
        const samples = sampleInputs(Math.max(1, Math.round(stage.w / w)));
        keys.forEach(key => {
            const shown = Motion.get(`samples_${key}`);
            if (shown > 0) drawPairs(samples.map(x => outputOf(key, x)).filter(([x]) => !isNaN(x)), colorOf(key), () => shown * options.sampleOpacity * 1.6, densityRadius());
            const trace = State.traces[name === 'h' ? `h_${key}` : key];
            if (State.functions[key].trace && trace) drawPairs(trace.map(t => [t.in, t.out]), colorOf(key), i => options.traceOpacity * 1.4 * (i + 1) / trace.length, 1.5);
        });

        drawNames();

        const points = keys.map(key => {
            const [input, output] = outputOf(key, State.inputs[key]);
            return { key, input, output, color: colorOf(key), alpha: Math.min(Motion.get(key), name === 'h' ? Motion.get('third') : 1) };
        }).filter(p => !isNaN(p.input));
        points.forEach(p => drawPoint(p.key, p.input, p.output, p.color, p.alpha));
        drawValues(points);
    }

    function draw() {
        const keys = ['g', 'f'].filter(k => Motion.get(k) > 0);
        drawGraph('fg', keys, keys.map(k => [x => evalFunc(k, x), State.functions[k].color, Motion.get(k)]),
            (k, x) => [x, evalFunc(k, x)], k => State.functions[k].color);

        const third = Motion.get('third');
        if (!third || !shownOuter) return;
        drawGraph('h', keys, [[x => evalFunc(shownOuter, x), State.functions[shownOuter].color, third]],
            (k, x) => { const y = evalFunc(k, x); return [y, evalFunc(shownOuter, y)]; }, secondColor);
    }

    return { draw };
})();
