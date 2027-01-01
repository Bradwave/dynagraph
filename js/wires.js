// The connections between the function boxes: a wire from an output to the next input, and a joint that opens and closes it.

const Wires = (() => {
    const $ = id => document.getElementById(id);
    const place = el => ({ left: el.offsetLeft, right: el.offsetLeft + el.offsetWidth, top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight, x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 });
    const order = () => State.options.compose === 'fg' ? ['g', 'f'] : ['f', 'g'];

    // Straight pieces with round corners
    function route(points, r = 7) {
        let d = `M${points[0]}`;
        for (let i = 1; i < points.length - 1; i++) {
            const [p, q, n] = [points[i - 1], points[i], points[i + 1]];
            const towards = to => {
                const far = Math.hypot(to[0] - q[0], to[1] - q[1]) || 1, k = Math.min(r, far / 2) / far;
                return [q[0] + (to[0] - q[0]) * k, q[1] + (to[1] - q[1]) * k];
            };
            d += `L${towards(p)}Q${q} ${towards(n)}`;
        }
        return d + `L${points.at(-1)}`;
    }

    function wire(id, d, color) {
        const group = $(id);
        group.style.setProperty('--wire', color);
        group.querySelectorAll('path:not(.tip)').forEach(path => path.getAttribute('d') !== d && path.setAttribute('d', d));
    }

    function joint(id, x, y) {
        $(id).style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
    }

    // The value of a box where it is shown, or a point near its edge
    const port = (id, box, side) => {
        const value = $(id);
        return value.offsetWidth ? { x: place(value).x, deep: 9 } : { x: side === 'out' ? box.right - 30 : box.left + 30, deep: 0 };
    };

    function draw() {
        const [first, second] = order();
        const a = place($(`box-${first}`)), b = place($(`box-${second}`)), h = place($('box-h'));
        const colors = [first, second].map(k => State.functions[k].color);

        // One into the other: out of the first, along the space between the two, into the second
        const from = port(`out-val-${first}`, a, 'out'), to = port(`in-val-${second}`, b, 'in');
        const between = (a.bottom + b.top) / 2, middle = a.x;
        const gradient = $('wire-colors');
        gradient.setAttribute('x1', from.x);
        gradient.setAttribute('x2', to.x);
        [...gradient.children].forEach((stop, i) => stop.setAttribute('stop-color', colors[i]));
        wire('wire-chain', route([[from.x, a.bottom - from.deep], [from.x, between], [to.x, between], [to.x, b.top + 9]]), 'url(#wire-colors)');
        const tip = document.querySelector('#wire-chain .tip');
        tip.setAttribute('d', `M${to.x - 3.5} ${b.top + 5}l3.5 4 3.5-4`);
        tip.style.stroke = colors[1];
        joint('join-chain', middle, between);
        joint('swap-chain', middle + 38, between);

        // Both into h: beside them, or below when the window is narrow
        const beside = h.left > a.right;
        const x = beside ? (a.right + h.left) / 2 : middle, y = beside ? h.y : (b.bottom + h.top) / 2;
        [[first, a, -2], [second, b, 2]].forEach(([k, box, off]) => { // two wires, side by side at the end
            const rail = box.right + 6 - off, end = y + off;
            wire(`wire-${k}`, beside ? route([[box.right, box.y], [x - 8, box.y], [x - 8, end], [h.left, end]], 12) : route([[box.right, box.y], [rail, box.y], [rail, end], [x, end]]), State.functions[k].color);
        });
        joint('join-h', x, y);
        $('join-h').classList.toggle('down', !beside);
    }

    // The boxes trade places in full view
    function reorder(change) {
        const boxes = ['f', 'g'].map(k => $(`box-${k}`)), before = boxes.map(box => box.offsetTop);
        change();
        const [first] = order();
        $('box-g').style.order = first === 'g' ? -1 : '';
        boxes.forEach((box, i) => {
            const by = before[i] - box.offsetTop;
            if (by && !Motion.still()) box.animate({ translate: [`0 ${by}px`, '0 0'] }, { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
        });
        draw();
    }

    function update() {
        const mode = State.options.compose, chained = mode === 'gf' || mode === 'fg', [first, second] = order();
        const name = k => State.functions[k].name || k;
        const say = (id, text, on) => {
            $(id).setAttribute('aria-label', text);
            if (on !== undefined) {
                $(id).setAttribute('aria-pressed', on);
                $(id).classList.toggle('on', on);
            }
        };
        say('join-chain', chained ? `Separate ${name(first)} and ${name(second)}` : `Feed ${name(first)} into ${name(second)}: ${name(second)}(${name(first)}(x))`, chained);
        say('swap-chain', `Swap them: ${name(first)}(${name(second)}(x))`);
        say('join-h', mode === 'h' ? `Take ${name('h')} away` : `Feed both into ${name('h')}: ${name('h')}(${name('f')}(x)), ${name('h')}(${name('g')}(x))`, mode === 'h');
        $('swap-chain').classList.toggle('away', !chained);
        $('swap-chain').inert = !chained;
        $('join-h').classList.toggle('away', chained);
        $('join-h').inert = chained;
        $('wires').parentElement.dataset.on = mode; // the style follows it
        draw();
    }

    function init() {
        const set = mode => reorder(() => setCompose(mode));
        $('join-chain').addEventListener('click', () => set(innerKey() ? 'off' : 'gf'));
        $('swap-chain').addEventListener('click', () => set(State.options.compose === 'gf' ? 'fg' : 'gf'));
        $('join-h').addEventListener('click', () => set(State.options.compose === 'h' ? 'off' : 'h'));
        reorder(() => {});
    }

    return { init, update, draw };
})();
