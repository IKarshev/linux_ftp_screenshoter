import NativePHP from '#plugin';
import { app, BrowserWindow } from 'electron';
import path from 'path';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createSplash } from './splash.js';
// Inherit User's PATH in Process & ChildProcess
import fixPath from 'fix-path';
fixPath();

if (app.isPackaged) {
    const dir = app.getPath('userData');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const keyPath = path.join(dir, 'app.key');
    try {
        writeFileSync(keyPath, 'base64:' + randomBytes(32).toString('base64'), {flag: 'wx', mode: 0o600});
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
    process.env.APP_KEY = readFileSync(keyPath, 'utf8').trim();
    process.env.NODE_ENV = 'production';
}

const buildPath = app.isPackaged ? path.join(process.resourcesPath, 'build') : path.resolve(import.meta.dirname, import.meta.env.MAIN_VITE_NATIVEPHP_BUILD_PATH);
const defaultIcon = path.join(buildPath, 'icon.png');
const certificate = path.join(buildPath, 'cacert.pem');

const executable = process.platform === 'win32' ? 'php.exe' : 'php';
const phpBinary = path.join(buildPath, 'php', executable);
const appPath = path.join(buildPath, 'app');

let splashWindow;

app.whenReady().then(() => {
    try {
        splashWindow = createSplash(appPath, import.meta.dirname);
    } catch (error) {
        console.error('Error creating splash screen:', error);
    }

    NativePHP.bootstrap(app, defaultIcon, phpBinary, certificate, appPath);
});

app.on('browser-window-created', (event, window) => {
    if (splashWindow && window !== splashWindow) {
        window.webContents.on('did-navigate', (evt, url) => {
            if (url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost')) {
                if (splashWindow) {
                    splashWindow.close();
                    splashWindow = null;
                }
            }
        });
    }
});
