// The Cartesian graphs. Each one shows the same intervals as two axes of the dynagraph (graphAxes in js/main.js).
// The first one has f and g. The second one has h, or g(f(x)) when one function feeds the other: then the first graph
// also shows how, because the output of f crosses to the line y = x and comes down as an input of g.

const Graphs = (() => {
    const FONT = '10px "Space Mono"', VALUE_FONT = 'bold 11px "Space Mono"';
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    const crisp = v => Math.round(v) + 0.5;

    // The graph being drawn: its context, its size, the scales and where its axes are
    let c, id, w, h, X, Y, x0, y0, axes;

    function open(name) {
        const element = document.getElementById(`cartesian-canvas-${name}`);
        axes = graphAxes(name === 'fg').map(axis => [axis, ...KEYS[axis]]);
        const [x, y] = axes;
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

    function drawAxes(values) {
        const [x, y] = axes;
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

        // Numbers fade near the border instead of being cut, and where a value takes their place
        c.font = FONT;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const inside = (v, size, half) => clamp((Math.min(v, size - v) - half) / 6, 1);
        const free = (v, at, room) => values.reduce((alpha, p) => Math.min(alpha, 1 - p.alpha * (1 - clamp((Math.abs(v - p[at]) - room) / 6, 1))), 1);
        across.forEach(([v, text]) => {
            c.globalAlpha = inside(X(v), w, c.measureText(text).width / 2 + 2) * free(X(v), 'at', 18);
            outlined(text, X(v), y0 > h - 18 ? y0 - 10 : y0 + 10, getThemeColor('muted'));
        });
        up.forEach(([v, text]) => {
            const half = c.measureText(text).width / 2;
            c.globalAlpha = inside(Y(v), h, 7) * free(Y(v), 'up', 9);
            outlined(text, x0 < half * 2 + 10 ? x0 + half + 6 : x0 - half - 6, Y(v), getThemeColor('muted'));
        });
        c.globalAlpha = 1;
    }

    function drawNames(across, up) {
        c.font = VALUE_FONT;
        drawName(c, across, w - nameWidth(c, across) - 6, y0 > h - 38 ? y0 - 10 : y0 + 30, VALUE_FONT);
        drawName(c, up, Math.min(x0 + 7, w - nameWidth(c, up) - 6), 10, VALUE_FONT);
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
        const [, scale, offset] = axes[0];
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

    // An output of the first function becomes an input of the second: across to the line y = x, then down
    function drawCarry(value, color, alpha) {
        const from = pxToLogicX(0, State.view[axes[0][1]], State.view[axes[0][2]]), to = pxToLogicX(stage.w, State.view[axes[0][1]], State.view[axes[0][2]]);
        c.globalAlpha = alpha * 0.55;
        c.strokeStyle = getThemeColor('muted');
        c.lineWidth = 1;
        c.setLineDash([1, 4]);
        c.beginPath();
        c.moveTo(X(from), Y(from)); c.lineTo(X(to), Y(to));
        c.stroke();
        if (!isNaN(value)) {
            c.globalAlpha = alpha;
            c.strokeStyle = c.fillStyle = color;
            c.lineWidth = 1.25;
            c.setLineDash([3, 4]);
            c.beginPath();
            c.moveTo(x0, Y(value)); c.lineTo(X(value), Y(value)); c.lineTo(X(value), y0);
            c.stroke();
            dot(X(value), Y(value), 2, null, c); c.fill();
        }
        c.setLineDash([]);
        c.globalAlpha = 1;
    }

    // The input on one axis, its point on the graph, its output on the other axis.
    // The input has the colour of where it comes from, and a handle when it can be dragged
    function drawPoint({ key, input, output, color, inColor, alpha, handle }) {
        const px = X(input), py = Y(output);
        const side = id === 'fg' && Motion.get('linked') === 1 && startsAt('f') && startsAt('g') ? (key === 'g' ? 'left' : 'right') : null;
        c.globalAlpha = alpha;
        c.strokeStyle = c.fillStyle = color;
        if (isNaN(py)) {
            c.lineWidth = 2;
            mark(px, y0, 3.5);
            c.globalAlpha = 1;
            return;
        }
        c.lineWidth = 1.25;
        c.strokeStyle = inColor;
        c.beginPath();
        c.moveTo(px, y0); c.lineTo(px, py);
        c.stroke();
        c.strokeStyle = color;
        c.beginPath();
        c.moveTo(px, py); c.lineTo(x0, py);
        c.stroke();
        const to = Math.sign(x0 - px);
        if (Math.abs(x0 - px) > 16) {
            c.beginPath();
            c.moveTo(x0 - to * 5, py); c.lineTo(x0 - to * 11, py - 3.2); c.lineTo(x0 - to * 11, py + 3.2);
            c.fill();
        }
        dot(x0, py, 3.5, null, c); c.fill();
        c.fillStyle = inColor;
        if (handle > 0) {
            const hover = Motion.get(`hover_${key}`);
            c.globalAlpha = alpha * handle * (0.2 + 0.15 * hover);
            dot(px, y0, 8 + 2 * hover, side, c); c.fill();
            c.globalAlpha = alpha;
        }
        dot(px, y0, 3.5, side, c); c.fill();
        c.fillStyle = getThemeColor('bg');
        dot(px, py, 4, null, c); c.fill();
        c.lineWidth = 1.75;
        c.stroke();
        c.globalAlpha = 1;
    }

    const half = text => c.measureText(text).width / 2;

    // Where the values go, before anything is drawn
    function placeValues(points) {
        c.font = VALUE_FONT;
        const [x, y] = axes;
        points.forEach(p => {
            p.inText = formatVal(p.input, State.view[x[1]]);
            p.outText = formatVal(p.says ?? p.output, State.view[y[1]]);
            p.at = X(p.input);
            p.up = clamp(Y(p.output) - 8, h - 16) + 8;
        });
        const [a, b] = points, together = id === 'fg' && b ? Motion.get('linked') * Math.min(a.handle, b.handle) : 0;
        if (b) {
            const amount = Math.min(a.alpha, b.alpha);
            [a.at, b.at] = apart(`${id}_x`, a.at, b.at, half(a.inText) * 2, half(b.inText) * 2, amount * (1 - together));
            if (!isNaN(a.up + b.up)) [a.up, b.up] = apart(`${id}_y`, a.up, b.up, 8, 8, amount);
        }
        points.forEach(p => {
            p.inAlpha = b && p.key === 'g' ? 1 - together : 1;
            p.inText = { text: p.inText, color: mixColors(linkedColor(), p.inColor, together) };
        });
        return points;
    }

    function drawValues(points) {
        c.font = VALUE_FONT;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        points.forEach(p => {
            c.globalAlpha = p.alpha * p.inAlpha;
            if (X(p.input) >= 0 && X(p.input) <= w) outlined(p.inText.text, p.at, y0 > h - 20 ? y0 - 16 : y0 + 17, p.inText.color);
            if (isNaN(p.output) || Y(p.output) < 0 || Y(p.output) > h) return;
            c.globalAlpha = p.alpha;
            const side = X(p.input) > x0 ? -1 : 1, name = `${id}_side_${p.key}`;
            Motion.aim(name, side, { from: side });
            outlined(p.outText, x0 + Motion.get(name) * (half(p.outText) + 10), p.up, p.color);
        });
        c.globalAlpha = 1;
    }

    const densityRadius = () => Math.max(1, 3 - State.options.samplingDensity / 12);

    const sampled = () => sampleInputs(Math.max(1, Math.round(stage.w / w)));
    const defined = pairs => pairs.filter(([input]) => !isNaN(input));
    const drawSamplePairs = (pairs, color, shown) => shown > 0 && drawPairs(defined(pairs), color, () => shown * State.options.sampleOpacity * 1.6, densityRadius());
    const drawTracePairs = (pairs, color) => drawPairs(defined(pairs), color, i => State.options.traceOpacity * 1.4 * (i + 1) / pairs.length, 1.5);

    // f and g, each with its own input. The one that comes second takes the output of the other
    function drawBoth() {
        if (!open('fg')) return;
        const points = ['g', 'f'].map(key => {
            const from = key === 'f' ? 'g' : 'f', second = Motion.get(`second_${key}`), own = State.inputs[key], { color } = State.functions[key];
            const fed = second ? evalFunc(from, State.inputs[from]) : NaN;
            const input = second ? own + (fed - own) * second : own;
            return {
                key, from, second, fed, input, output: evalFunc(key, input), color, handle: 1 - second,
                inColor: mixColors(State.functions[from].color, color, second), alpha: Math.min(1, Motion.get(key) + second)
            };
        }).filter(p => p.alpha > 0);
        const chained = Math.min(1, Motion.get('second_f') + Motion.get('second_g'));

        const placed = placeValues(points.filter(p => !isNaN(p.input)));
        drawAxes(placed);
        points.forEach(p => p.second && drawCarry(p.fed, State.functions[p.from].color, p.second));
        points.forEach(p => drawCurve(x => evalFunc(p.key, x), p.color, p.alpha));
        points.forEach(({ key, from, second, color }) => {
            if (Motion.get(`samples_${key}`)) drawSamplePairs(sampled().map(x => [x, evalFunc(key, x)]), color, Motion.get(`samples_${key}`));
            const fed = Motion.get(`samples_${from}`) * second;
            if (fed) drawSamplePairs(sampled().map(x => evalFunc(from, x)).map(x => [x, evalFunc(key, x)]), color, fed);
            const traces = second ? State.functions[from].trace && State.traces[`h_${from}`] : State.functions[key].trace && State.traces[key];
            if (traces) drawTracePairs(traces.map(t => [t.in, t.out]), color);
        });

        const fade = name => name.map(part => ({ ...part, alpha: part.alpha * chained }));
        drawNames(sideBySide([...axisName('input'), ...fade(axisName('output'))]), sideBySide([...axisName('output'), ...(chained ? fade(axisName('comp')) : [])]));
        placed.forEach(drawPoint);
        drawValues(placed);
    }

    // What the second graph shows: its points, and how to draw the rest

    // h and its two inputs, f(x) and g(x)
    function lastOf(third) {
        const chains = shownChains().reverse().map(key => chainOf(key)).filter(p => p.then);
        return {
            points: chains.map(p => ({ key: p.first, input: p.mid, output: p.end, color: p.compColor, inColor: p.color, alpha: Math.min(p.alpha, third) })),
            draw() {
                drawCurve(x => evalFunc('h', x), State.functions.h.color, third);
                chains.forEach(({ first: key, compColor }) => {
                    drawSamplePairs(sampled().map(x => chainOf(key, x)).map(p => [p.mid, p.end]), compColor, Motion.get(`samples_${key}`));
                    if (State.functions[key].trace) drawTracePairs(State.traces[`h_${key}`].map(t => [t.in, t.out]), compColor);
                });
            }
        };
    }

    // g(f(x)), from x to the end. When the order changes the curve itself becomes the other one
    function composed(key, third) {
        const p = chainOf(key);
        return {
            points: [{ key, input: p.x, output: p.atEnd, says: p.end, color: p.compColor, inColor: p.color, alpha: third, handle: 1 }],
            draw() {
                const colors = c.createLinearGradient(0, 0, w, 0);
                colors.addColorStop(0, p.color);
                colors.addColorStop(1, p.compColor);
                drawCurve(x => chainOf(key, x).atEnd, colors, third);
                drawSamplePairs(sampled().map(x => [x, chainOf(key, x).end]), p.compColor, Motion.get(`samples_${key}`));
                if (State.functions[key].trace) drawTracePairs(State.traces[key].map(t => [t.in, chainOf(key, t.in).end]), p.compColor);
            }
        };
    }

    function draw() {
        drawBoth();
        const third = Motion.get('third');
        if (!third || !open('h')) return;
        const shown = shownInner ? composed(shownInner, third) : lastOf(third);
        const points = placeValues(shown.points.filter(p => !isNaN(p.input)));
        drawAxes(points);
        shown.draw();
        drawNames(axisName(axes[0][0]), axisName('comp'));
        points.forEach(drawPoint);
        drawValues(points);
    }

    return { draw };
})();
