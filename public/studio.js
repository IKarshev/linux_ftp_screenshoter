const profiles = window.initialProfiles;
const $ = (id) => document.getElementById(id);
const form = $('form'),
    dialog = $('settings');
let current = profiles.find((p) => p.active),
    image = null,
    recording = false,
    busy = false;
function message(text, failed = false) {
    const target = dialog.open ? $('error') : $('status');
    target.textContent = text;
    target.className = failed ? 'error' : '';
    target.style.marginTop = text ? '16px' : '0';
}
async function api(path, body, method = 'POST') {
    const response = await fetch(path, {
        method,
        body,
        headers: {
            'X-CSRF-TOKEN': document.querySelector('meta[name=csrf-token]')
                .content,
            Accept: 'application/json',
        },
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
            response.status === 413
                ? 'Файл больше 25 МБ.'
                : response.status === 419
                  ? 'Сессия истекла. Обновите окно.'
                  : response.status === 422 ||
                      response.status === 502 ||
                      response.status === 503 ||
                      response.status === 409
                    ? data.message
                    : 'Ошибка приложения. Проверьте настройки и повторите попытку.',
        );
    }
    return response;
}
async function run(task) {
    if (busy) return;
    busy = true;
    document
        .querySelectorAll('button,select')
        .forEach((el) => (el.disabled = true));
    message('');
    try {
        await task();
    } catch (e) {
        message(e.message, true);
    } finally {
        busy = false;
        document
            .querySelectorAll('button,select')
            .forEach((el) => (el.disabled = false));
        render();
    }
}
function render() {
    $('picker').replaceChildren(
        ...profiles.map((p) => new Option(p.name, p.id, false, p === current)),
    );
    $('picker').disabled = !current;
    if (!current) $('picker').add(new Option('Нет профилей', ''));
    $('send').hidden = !current;
    $('destination').textContent = current
        ? current.domain
        : 'Добавьте профиль FTP для загрузки.';
    $('send').textContent = 'Загрузить в «' + (current?.name || '') + '»';
    $('send').disabled = !current;
    $('actions').hidden = !image;
    $('media').hidden = !image;
    $('preview').hidden = !image || image.video;
    $('movie').hidden = !image || !image.video;
    $('tools').hidden = !image || image.video;
    editor.update();
    $('live').hidden = !recording;
    $('empty').hidden = !!image || recording;
}
function fill(p) {
    form.reset();
    $('choose').value = p?.id || '';
    for (const key of ['id', 'name', 'host', 'port', 'username', 'domain'])
        form.elements.namedItem(key).value =
            p?.[key] ?? (key === 'port' ? 21 : '');
    form.elements.password.required = !p;
    form.elements.password.placeholder = p
        ? 'Оставьте пустым, чтобы сохранить пароль'
        : 'Введите пароль';
    $('remove').hidden = !p;
    $('error').textContent = '';
}
function openSettings(p) {
    $('choose').replaceChildren(
        ...profiles.map((v) => new Option(v.name, v.id)),
        new Option('+ Новый профиль', ''),
    );
    fill(p);
    dialog.showModal();
}
$('choose').onchange = (e) =>
    fill(profiles.find((p) => p.id == e.target.value));
$('edit').onclick = () => openSettings(current);
$('add').onclick = () => openSettings();
$('cancel').onclick = () => dialog.close();
dialog.onclose = () => form.reset();
function confirmDestination() {
    return !image || confirm('Оставить файл для загрузки в другой профиль?');
}
function clearLink() {
    $('result').hidden = true;
    $('link').value = '';
}
$('picker').onchange = (e) => {
    const next = profiles.find((p) => p.id == e.target.value);
    if (!confirmDestination()) return render();
    run(async () => {
        await api('/profiles/' + next.id + '/activate');
        current = next;
        clearLink();
    });
};
form.onsubmit = (e) => {
    e.preventDefault();
    if (
        image &&
        !confirm('Использовать сохранённые настройки для текущего файла?')
    )
        return;
    const data = new FormData(form);
    run(async () => {
        await api('/profiles', data);
        await refreshProfiles();
    });
};
async function refreshProfiles() {
    const updated = await (await api('/profiles', undefined, 'GET')).json();
    profiles.splice(0, profiles.length, ...updated);
    current = profiles.find((p) => p.active);
    clearLink();
    dialog.close();
    render();
}
$('remove').onclick = () => {
    if (!confirm('Удалить профиль и сохранённые доступы?')) return;
    if (image && current?.id == $('choose').value && !confirmDestination())
        return;
    const id = $('choose').value;
    run(async () => {
        await api('/profiles/' + id, undefined, 'DELETE');
        await refreshProfiles();
    });
};
function show(file) {
    if (file?.size > 25 * 1024 * 1024 && !file.video)
        throw new Error('Снимок больше 25 МБ.');
    editor.clear();
    $('movie').pause();
    $('save').removeAttribute('href');
    $('movie').removeAttribute('src');
    $('movie').load();
    image = file;
    if (file) {
        const url = file.video
            ? '/record/video?t=' + Date.now()
            : URL.createObjectURL(file);
        if (file.video) $('movie').src = url;
        else editor.load(file, url);
        $('save').href = url;
        $('save').download =
            'Kontur-' +
            new Date().toISOString().slice(0, 19).replace(/:/g, '-') +
            (file.video ? '.mp4' : '.png');
        clearLink();
    }
    message('');
    render();
}
$('capture').onclick = () =>
    run(async () => {
        message('Выберите область в системном диалоге…');
        await window.kontur?.control('hide');
        try {
            const response = await api('/capture');
            show(response.status === 204 ? null : await response.blob());
        } finally {
            await window.kontur?.control('show');
        }
    });
function acceptFile(files) {
    if (busy || dialog.open || viewer.open || image || recording) return;
    const png = Array.from(files).find((f) => f.type === 'image/png');
    if (png) run(() => show(png));
    else message('Выберите изображение PNG.', true);
}
document.addEventListener('paste', (e) => {
    if (!e.target.matches('input')) acceptFile(e.clipboardData.files);
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
    e.preventDefault();
    acceptFile(e.dataTransfer.files);
});
$('discard').onclick = () =>
    run(async () => {
        if (image.video) {
            if (!confirm('Удалить локальную запись?')) return;
            await api('/record', undefined, 'DELETE');
        }
        show(null);
    });
async function copyLink() {
    try {
        await navigator.clipboard.writeText($('link').value);
        message('Ссылка скопирована.');
    } catch {
        $('link').select();
        message('Нажмите Ctrl+C, чтобы скопировать ссылку.');
    }
}
$('copy').onclick = copyLink;
$('send').onclick = () =>
    run(async () => {
        const data = new FormData();
        if (image.video) data.append('video', '1');
        else data.append('image', image, 'shot.png');
        $('movie').pause();
        message('Загрузка на FTP…');
        const { url, warning } = await (
            await api('/upload/' + current.id, data)
        ).json();
        const video = image.video;
        show(null);
        $('link').value = url;
        $('result').hidden = false;
        await copyLink();
        if (video) await api('/record', undefined, 'DELETE');
        await loadHistory();
        if (warning) message(warning, true);
    });
if ($('tray')) $('tray').onclick = () => run(() => api('/tray'));
let timer;
async function watch() {
    clearTimeout(timer);
    try {
        const data = await (await api('/record', undefined, 'GET')).json();
        const wasRecording = recording;
        recording = ['choosing', 'recording', 'finishing'].includes(data.state);
        if (wasRecording && !recording) await window.kontur?.control('show');
        if (recording) {
            const elapsed = Math.max(
                0,
                Math.floor(Date.now() / 1000 - data.started),
            );
            $('clock').textContent = data.started
                ? new Date(elapsed * 1000).toISOString().slice(14, 19)
                : '···';
            $('hint').textContent = {
                choosing: 'Выберите окно или экран в системном диалоге',
                recording: 'Идёт запись без звука · Можно свернуть в трей',
                finishing: 'Сохраняем MP4…',
            }[data.state];
            $('stop').textContent =
                data.state === 'choosing' ? 'Отменить' : 'Остановить запись';
            $('stop').hidden = data.state === 'finishing';
            timer = setTimeout(watch, 750);
        } else if (data.state === 'ready')
            show({ video: true, size: data.size });
        else if (data.state === 'error')
            message(
                'Запись прервана. Проверьте разрешение на захват, PipeWire и GStreamer.',
                true,
            );
        render();
    } catch (e) {
        message(e.message, true);
        if (recording) {
            await window.kontur?.control('show');
            timer = setTimeout(watch, 2500);
        }
    }
}
let backgroundStart = false;
$('record').onclick = () =>
    run(async () => {
        clearLink();
        const hide = backgroundStart;
        backgroundStart = false;
        await api('/record');
        recording = true;
        if (hide) await window.kontur?.control('hide');
        await watch();
    });
$('stop').onclick = () => run(() => api('/record/stop'));
let historyItems = [];
const viewer = $('historyPreview');
$('closePreview').onclick = closeViewer;
viewer.oncancel = (event) => {
    event.preventDefault();
    closeViewer();
};
function releaseVideo(video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
}
function closeViewer() {
    const player = viewer.querySelector('video');
    if (player) releaseVideo(player);
    $('historyFrame').replaceChildren();
    viewer.close();
}
const firstFrames = new IntersectionObserver((entries) => {
    for (const { target: thumb, isIntersecting } of entries) {
        if (!isIntersecting || !thumb.isConnected || !thumb.dataset.src)
            continue;
        firstFrames.unobserve(thumb);
        const video = document.createElement('video');
        video.muted = true;
        video.preload = 'auto';
        thumb.append(video);
        video.onloadeddata = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 136;
            canvas.height = 88;
            const scale = Math.max(
                canvas.width / video.videoWidth,
                canvas.height / video.videoHeight,
            );
            const w = video.videoWidth * scale,
                h = video.videoHeight * scale;
            canvas
                .getContext('2d')
                .drawImage(
                    video,
                    (canvas.width - w) / 2,
                    (canvas.height - h) / 2,
                    w,
                    h,
                );
            thumb.replaceChildren(canvas);
            thumb.classList.add('has-frame');
            releaseVideo(video);
        };
        video.onerror = () => thumb.replaceChildren('MP4');
        video.src = thumb.dataset.src;
    }
});
function previewVideo(item, description) {
    const player = document.createElement('video');
    const state = $('previewState');
    $('historyTitle').textContent = 'Просмотр видео';
    $('previewInfo').textContent = item.profile + ' · ' + description;
    state.textContent = 'Загрузка видео…';
    player.controls = true;
    player.playsInline = true;
    player.onloadeddata = () => {
        if (player.isConnected) state.textContent = '';
    };
    player.onerror = () => {
        if (player.isConnected)
            state.textContent =
                'Не удалось воспроизвести видео. Проверьте доступность файла на сервере.';
    };
    $('historyFrame').replaceChildren(player);
    viewer.showModal();
    player.src = item.url;
    player.play().catch((error) => {
        if (player.isConnected && error.name === 'NotAllowedError')
            state.textContent = 'Нажмите кнопку воспроизведения.';
    });
}
viewer.onclick = (event) => {
    const r = viewer.getBoundingClientRect();
    if (
        event.target === viewer &&
        (event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom)
    )
        closeViewer();
};
function previewShot(item, description) {
    $('historyTitle').textContent = 'Просмотр снимка';
    const picture = new Image();
    const frame = $('historyFrame');
    const state = $('previewState');
    $('previewInfo').textContent = item.profile + ' · ' + description;
    state.textContent = 'Загрузка снимка…';
    picture.alt = 'Снимок экрана';
    picture.referrerPolicy = 'no-referrer';
    picture.hidden = true;
    picture.onload = () => {
        if (!picture.isConnected) return;
        picture.hidden = false;
        state.textContent = '';
        $('previewInfo').textContent +=
            ' · ' +
            picture.naturalWidth +
            ' × ' +
            picture.naturalHeight +
            ' px';
    };
    picture.onerror = () => {
        if (picture.isConnected)
            state.textContent =
                'Не удалось загрузить снимок. Проверьте соединение и доступность файла на сервере.';
    };
    picture.onclick = () => picture.classList.toggle('original');
    picture.title = 'Нажмите для переключения масштаба';
    frame.replaceChildren(picture);
    viewer.showModal();
    picture.src = item.url;
}
function drawHistory() {
    const query = $('search').value.toLowerCase().trim(),
        filter = $('filter').value;
    const items = historyItems.filter(
        (i) =>
            (!filter || i.format === filter) &&
            (i.profile + ' ' + i.url).toLowerCase().includes(query),
    );
    $('count').textContent = items.length;
    firstFrames.disconnect();
    $('list').querySelectorAll('video').forEach(releaseVideo);
    $('list').replaceChildren();
    if (!items.length) {
        const p = document.createElement('p');
        p.textContent = historyItems.length
            ? 'Ничего не найдено. Измените запрос или фильтр.'
            : 'Здесь появятся ссылки на загруженные снимки и видео.';
        $('list').append(p);
    }
    for (const item of items) {
        const line = document.createElement('article');
        line.innerHTML =
            '<span></span><div><b></b><small></small></div><button>Копировать ссылку</button><button aria-label="Удалить из истории" title="Удалить из истории">×</button>';
        const [badge, desc, copy, remove] = line.children;
        badge.textContent = item.format.toUpperCase();
        badge.className = item.format;
        desc.firstChild.textContent =
            item.profile + ' · ' + new URL(item.url).hostname;
        desc.title = item.url;
        desc.lastChild.textContent =
            new Date(item.created * 1000).toLocaleString('ru-RU', {
                dateStyle: 'short',
                timeStyle: 'short',
            }) +
            ' · ' +
            (item.bytes / 1048576).toLocaleString('ru-RU', {
                maximumFractionDigits: 2,
            }) +
            ' МБ · ' +
            item.url.split('/').pop().slice(0, 10) +
            '…';
        if (item.format === 'png' || item.format === 'mp4') {
            const video = item.format === 'mp4';
            const title = video ? 'Смотреть видео' : 'Открыть снимок';
            const preview = video ? previewVideo : previewShot;
            const open = document.createElement('button');
            open.textContent = 'Просмотр';
            open.onclick = () => preview(item, desc.lastChild.textContent);
            const thumb = document.createElement('button');
            thumb.className = 'history-thumb';
            thumb.title = title;
            thumb.setAttribute('aria-label', title + ' · ' + item.profile);
            thumb.onclick = open.onclick;
            badge.replaceWith(thumb);
            if (video) {
                thumb.dataset.src = item.url;
                thumb.textContent = '▶';
                firstFrames.observe(thumb);
            } else {
                const img = new Image();
                img.alt = '';
                img.loading = 'lazy';
                img.decoding = 'async';
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => thumb.replaceChildren('PNG');
                thumb.append(img);
                img.src = item.url;
            }
            desc.onclick = open.onclick;
            desc.classList.add('previewable');
            desc.title = title;
            copy.before(open);
        }
        copy.onclick = async () => {
            try {
                await navigator.clipboard.writeText(item.url);
                copy.textContent = 'Скопировано';
                setTimeout(
                    () => (copy.textContent = 'Копировать ссылку'),
                    1600,
                );
            } catch {
                prompt('Скопируйте ссылку', item.url);
            }
        };
        remove.onclick = () =>
            run(async () => {
                if (
                    !confirm(
                        'Удалить ссылку из истории? Файл останется на сервере.',
                    )
                )
                    return;
                await api('/history/' + item.id, undefined, 'DELETE');
                historyItems = historyItems.filter((i) => i.id !== item.id);
                drawHistory();
            });
        $('list').append(line);
    }
}
async function loadHistory() {
    historyItems = await (await api('/history', undefined, 'GET')).json();
    drawHistory();
}
const editor = createEditor((file, url) => {
    image = file;
    $('save').href = url;
}, message);
$('search').oninput = drawHistory;
$('filter').onchange = drawHistory;
render();
run(async () => {
    await watch();
    await loadHistory();
});

if (window.kontur) {
    $('hotkeys').hidden = false;
    const displayKeys = ({ keys, error }) => {
        $('keyStatus').textContent =
            error ||
            (keys
                ? 'Сочетания работают и в трее.'
                : 'Подтвердите сочетания в системном диалоге.');
        for (const [action, button] of [
            ['shot', 'capture'],
            ['video', 'record'],
        ]) {
            const label = keys?.[action] || 'Не назначено';
            $(action + 'Key').textContent = label;
            $(button).querySelector('kbd')?.remove();
            if (keys?.[action]) {
                const badge = document.createElement('kbd');
                badge.textContent = label;
                $(button).append(badge);
            }
        }
    };
    window.kontur.listen(async (data) => {
        if (!data.action) return displayKeys(data);
        if (busy) return;
        if (recording && data.action === 'video') {
            $('stop').click();
            return;
        }
        if (dialog.open || viewer.open || image || recording) {
            await window.kontur.control('show');
            message(
                image
                    ? 'Сохраните или удалите текущий черновик.'
                    : recording
                      ? 'Сначала завершите запись.'
                      : 'Закройте настройки для захвата.',
            );
            return;
        }
        if (data.action === 'shot') $('capture').click();
        if (data.action === 'video') {
            backgroundStart = true;
            $('record').click();
        }
    });
    $('configureKeys').onclick = () =>
        window.kontur.control('configure').catch(() =>
            displayKeys({
                error: 'Не удалось открыть системные настройки.',
            }),
        );
    window.kontur
        .control('init')
        .then(displayKeys)
        .catch(() =>
            displayKeys({ error: 'Портал горячих клавиш недоступен.' }),
        );
}
