function createEditor(commit, message) {
    const get = (id) => document.getElementById(id);
    const canvas = get('preview'),
        ctx = canvas.getContext('2d');
    const tools = document.querySelectorAll('[data-tool]');
    let invalid = false,
        source = null,
        url = null,
        revision = 0,
        loading = false,
        drag = null;
    let tool = 'arrow',
        operations = [],
        cursor = 0,
        view;
    function update() {
        const locked = busy || (loading && !source) || !!drag;
        get('undo').disabled = locked || !cursor;
        get('redo').disabled = locked || cursor === operations.length;
        get('send').disabled = !current || locked || invalid || loading;
        get('save').setAttribute(
            'aria-disabled',
            String(locked || loading || invalid),
        );
        for (const button of tools) {
            button.setAttribute(
                'aria-pressed',
                String(button.dataset.tool === tool),
            );
            button.disabled = locked;
        }
        get('editorHint').textContent = source
            ? canvas.width +
              ' × ' +
              canvas.height +
              ' px · ' +
              {
                  crop: 'Выделите область мышью. Отпустите, чтобы обрезать.',
                  box: 'Потяните от угла до угла. Shift — квадрат.',
                  arrow: 'Потяните от начала к острию стрелки.',
              }[tool] +
              ' Esc — отменить.'
            : '';
    }
    function clear() {
        revision++;
        source?.close();
        source = drag = null;
        if (url) URL.revokeObjectURL(url);
        invalid = false;
        url = null;
        operations = [];
        cursor = 0;
        loading = false;
        canvas.width = canvas.height = 1;
    }
    async function load(file, initial) {
        const ticket = ++revision;
        url = initial;
        loading = true;
        update();
        try {
            const bitmap = await createImageBitmap(file);
            if (ticket !== revision) {
                bitmap.close();
                return;
            }
            source = bitmap;
            paint();
        } catch {
            invalid = true;
            message('Не удалось открыть изображение.', true);
        } finally {
            if (ticket === revision) {
                loading = false;
                update();
            }
        }
    }
    function bounds({ x, y, endX, endY }) {
        return {
            x: Math.min(x, endX),
            y: Math.min(y, endY),
            w: Math.abs(x - endX),
            h: Math.abs(y - endY),
        };
    }
    function draw(op) {
        const { x, y, endX, endY, width, color } = op;
        ctx.save();
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        if (op.tool === 'arrow') {
            const dx = endX - x,
                dy = endY - y,
                d = Math.hypot(dx, dy);
            if (d) {
                const head = Math.min(d * 0.6, width * 4.5);
                ctx.translate(x, y);
                ctx.rotate(Math.atan2(dy, dx));
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(d - head * 0.7, 0);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(d, 0);
                ctx.lineTo(d - head, head * 0.48);
                ctx.lineTo(d - head * 0.8, 0);
                ctx.lineTo(d - head, -head * 0.48);
                ctx.fill();
            }
        } else if (op.tool === 'box') ctx.strokeRect(x, y, endX - x, endY - y);
        else {
            const b = bounds(op);
            ctx.beginPath();
            ctx.rect(view.x, view.y, view.w, view.h);
            ctx.rect(b.x, b.y, b.w, b.h);
            ctx.fillStyle = '#0b142a99';
            ctx.fill('evenodd');
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 5]);
            ctx.strokeRect(b.x, b.y, b.w, b.h);
        }
        ctx.restore();
    }
    function paint() {
        if (!source) return;
        view = { x: 0, y: 0, w: source.width, h: source.height };
        const active = operations.slice(0, cursor);
        for (const op of active) if (op.tool === 'crop') view = bounds(op);
        if (canvas.width !== view.w || canvas.height !== view.h) {
            canvas.width = view.w;
            canvas.height = view.h;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.translate(-view.x, -view.y);
        ctx.drawImage(source, 0, 0);
        for (const op of active) if (op.tool !== 'crop') draw(op);
        if (drag) draw(drag);
    }
    function exportPng() {
        paint();
        loading = true;
        update();
        const ticket = ++revision;
        canvas.toBlob((blob) => {
            if (ticket !== revision) return;
            loading = false;
            if (!blob || blob.size > 25 * 1024 * 1024) {
                invalid = true;
                get('send').disabled = true;
                get('save').removeAttribute('href');
                message(
                    'Не удалось сохранить PNG до 25 МБ. Обрежьте снимок или отмените правку.',
                    true,
                );
                update();
                return;
            }
            URL.revokeObjectURL(url);
            url = URL.createObjectURL(blob);
            invalid = false;
            commit(blob, url);
            message('');
            update();
        }, 'image/png');
    }
    function point(e) {
        const rect = canvas.getBoundingClientRect();
        return {
            x:
                view.x +
                Math.round(
                    Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / rect.width),
                    ) * view.w,
                ),
            y:
                view.y +
                Math.round(
                    Math.max(
                        0,
                        Math.min(1, (e.clientY - rect.top) / rect.height),
                    ) * view.h,
                ),
        };
    }
    function move(e) {
        if (!drag || drag.pointer !== e.pointerId) return;
        let { x, y } = point(e);
        if (e.shiftKey && drag.tool === 'box') {
            const side = Math.min(Math.abs(x - drag.x), Math.abs(y - drag.y));
            x = drag.x + Math.sign(x - drag.x) * side;
            y = drag.y + Math.sign(y - drag.y) * side;
        }
        drag.endX = x;
        drag.endY = y;
        paint();
    }
    canvas.onpointerdown = (e) => {
        if (!source || drag || busy || e.button !== 0) return;
        e.preventDefault();
        const { x, y } = point(e);
        canvas.setPointerCapture(e.pointerId);
        drag = {
            pointer: e.pointerId,
            x,
            y,
            endX: x,
            endY: y,
            tool,
            width: Number(get('weight').value),
            color: get('ink').value,
        };
        update();
    };
    canvas.onpointermove = move;
    function cancel() {
        drag = null;
        paint();
        update();
    }
    canvas.onpointercancel = canvas.onlostpointercapture = () => {
        if (drag) cancel();
    };
    canvas.onpointerup = (e) => {
        if (!drag || drag.pointer !== e.pointerId) return;
        move(e);
        const { w, h } = bounds(drag);
        if (tool === 'arrow' ? Math.hypot(w, h) < 4 : Math.min(w, h) < 3)
            return cancel();
        operations.splice(cursor, operations.length, drag);
        cursor++;
        drag = null;
        exportPng();
    };
    for (const button of tools)
        button.onclick = () => {
            tool = button.dataset.tool;
            update();
        };
    get('undo').onclick = () => {
        cursor--;
        exportPng();
    };
    get('redo').onclick = () => {
        cursor++;
        exportPng();
    };
    get('save').onclick = (e) => {
        if (loading || drag || busy || invalid) e.preventDefault();
    };
    document.addEventListener('keydown', (e) => {
        if (
            !source ||
            document.querySelector('dialog[open]') ||
            e.target.matches('input,select')
        )
            return;
        if (e.key === 'Escape' && drag) cancel();
        if (e.ctrlKey && e.code === 'KeyZ') {
            e.preventDefault();
            get(e.shiftKey ? 'redo' : 'undo').click();
        }
    });
    return { clear, load, update };
}
