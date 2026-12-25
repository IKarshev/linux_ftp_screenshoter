<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="csrf-token" content="{{ csrf_token() }}">
<title>Контур · Захват экрана</title>
<link rel="stylesheet" href="/studio.css">
</head>
<body>
<main>
<header>
<div class="brand"><svg viewBox="0 0 32 32"><path d="M4 12V5h8m8 0h8v7M4 20v7h8m8 0h8v-7"/><circle cx="16" cy="16" r="5"/></svg>Контур</div>
<div class="row">
@if(config('nativephp-internal.running'))
<button id="tray"><svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>В трей</button>
@endif
<button id="edit"><svg viewBox="0 0 24 24"><path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>Настройки</button>
</div>
</header>
<section class="panel">
<div class="profile row"><span>Профиль</span><select id="picker" aria-label="Активный профиль"></select><button id="add" title="Добавить профиль" aria-label="Добавить профиль">+</button><span id="destination"></span></div>
<div id="empty">
<button id="capture" class="tile">
<svg viewBox="0 0 32 32"><path d="M3 12V6h8l2-3h6l2 3h8v20H3Z"/><circle cx="16" cy="16" r="6"/></svg>
<strong>Сделать снимок</strong><span>PNG · Экран, окно или область</span></button>
<button id="record" class="tile">
<svg viewBox="0 0 32 32"><rect x="2" y="7" width="20" height="18" rx="4"/><path d="m22 13 8-5v16l-8-5Z"/><circle fill="currentColor" stroke="none" cx="12" cy="16" r="4"/></svg>
<strong>Записать видео</strong><span>MP4 · 1080p · Без звука · До 30 мин</span></button>
<p>Вставьте снимок из буфера <kbd>Ctrl</kbd> + <kbd>V</kbd> или перетащите PNG сюда</p>
</div>
<div id="live" hidden><div id="clock"></div><p id="hint"></p><button id="stop">Остановить запись</button></div>
<div id="tools" class="row" hidden role="toolbar" aria-label="Редактор снимка">
<button data-tool="crop">Обрезать</button><button data-tool="box">Рамка</button><button data-tool="arrow">Стрелка</button>
<input id="ink" type="color" value="#ed334e" aria-label="Цвет" title="Цвет линий">
<select id="weight" aria-label="Толщина линий"><option value="3">3 px</option><option value="6" selected>6 px</option><option value="10">10 px</option></select>
<button id="undo" title="Ctrl+Z">Отменить</button><button id="redo" title="Ctrl+Shift+Z">Вернуть</button>
<small id="editorHint"></small></div>
<div id="media" hidden><canvas id="preview" hidden aria-label="Редактирование снимка"></canvas><video id="movie" controls playsinline hidden></video></div>
<div class="row" id="actions" hidden><button class="primary" id="send"></button><a id="save" download>Сохранить файл</a><button id="discard">Удалить черновик</button></div>
<div id="result" class="row" hidden><input id="link" readonly aria-label="Ссылка"><button id="copy" class="primary">Скопировать</button></div>
<div id="status" role="alert"></div>
</section>
<section class="history">
<div class="row"><h2>История загрузок</h2><span id="count"></span><input id="search" type="search" placeholder="Поиск по профилю или ссылке" aria-label="Поиск"><select id="filter" aria-label="Формат"><option value="">Все файлы</option><option value="png">Снимки</option><option value="mp4">Видео</option></select></div>
<div id="list"></div>
</section>
</main>
  <dialog id="settings">
    <form id="form" autocomplete="off">
      <h2>Настройки</h2>
      <fieldset id="hotkeys" hidden>
        <legend>Глобальные горячие клавиши</legend>
        <div>Снимок <kbd id="shotKey">—</kbd></div>
        <div>Начать / остановить запись <kbd id="videoKey">—</kbd></div>
        <small id="keyStatus" role="status"></small>
        <button id="configureKeys" type="button">Изменить в GNOME</button>
      </fieldset>
      <h3>FTP</h3>
      <label>Профиль<select id="choose"></select></label>
      <input type="hidden" name="id" />
      <label>Название<input name="name" required maxlength="80" /></label>
      <div class="row">
        <label style="flex: 3">Хост<input name="host" required /></label
        ><label>Порт<input name="port" type="number" required min="1" max="65535" value="21" /></label>
      </div>
      <label>Пользователь<input name="username" required /></label>
      <label>Пароль<input name="password" type="password" autocomplete="new-password" /></label>
      <label
        >Публичный домен<input name="domain" type="url" required placeholder="https://example.ru"
      /></label>
      <p>
        <small>Пароль хранится локально в зашифрованном виде. FTP передаёт данные без шифрования.</small>
      </p>
      <div id="error" role="alert" style="color: #b12739"></div>
      <div class="row">
        <button class="primary">Сохранить и выбрать</button><button type="button" id="cancel">Отмена</button
        ><button type="button" id="remove">Удалить</button>
      </div>
    </form>
  </dialog>
<dialog id="historyPreview" aria-labelledby="historyTitle">
  <div class="row"><h2 id="historyTitle">Просмотр снимка</h2><button id="closePreview" autofocus aria-label="Закрыть просмотр">×</button></div>
  <p id="previewInfo"></p>
  <p id="previewState" role="status"></p>
  <div id="historyFrame"></div>
</dialog>
<script>window.initialProfiles = {{ Illuminate\Support\Js::from($profiles) }};</script>
<script src="/editor.js"></script>
<script src="/studio.js"></script>
</body></html>