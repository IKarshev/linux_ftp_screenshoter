import { app, ipcMain, IpcMainInvokeEvent } from 'electron';
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import state from './state.js';

let worker: ChildProcessWithoutNullStreams | undefined;
let status: { error?: string; keys?: Record<string, string> } = {};

function mainWindow(event: IpcMainInvokeEvent) {
    const window = state.windows.main;
    if (!window || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame ||
        new URL(event.senderFrame.url).origin !== 'http://127.0.0.1:' + state.phpPort) {
        throw new Error('Invalid shortcut sender');
    }
    return window;
}

function publish(data: object) {
    const main = state.windows.main;
    if (main && !main.isDestroyed()) main.webContents.send('kontur-shortcut', data);
}

function start() {
    if (worker) return;
    const root = app.isPackaged ? state.appPath : process.env.APP_PATH;
    const child = spawn('/usr/bin/python3', [join(root, 'resources', 'shortcuts.py')]);
    worker = child;
    const failed = () => {
        if (worker !== child) return;
        worker = undefined;
        status = { error: 'Горячие клавиши недоступны. Проверьте системный портал GNOME.' };
        publish(status);
    };
    child.once('error', failed);
    child.once('exit', failed);
    child.stdin.on('error', failed);
    child.stderr.on('data', data => console.error('Shortcuts:', data.toString()));
    createInterface({ input: child.stdout }).on('line', line => {
        const data = JSON.parse(line);
        if (!data.action) status = data;
        publish(data);
    });
}

ipcMain.handle('kontur-control', (event, command) => {
    const window = mainWindow(event);
    if (command === 'init') start();
    if (command === 'configure') {
        if (worker) worker.stdin.write('configure\n');
        else start();
    }
    if (command === 'show') {
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
    }
    if (command === 'hide') window.hide();
    return status;
});

app.on('before-quit', () => {
    worker?.kill();
    worker = undefined;
});
