"""One private MP4 draft, recorded from a user-selected desktop portal stream."""
import fcntl
import json
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path

import gi
gi.require_version('Gst', '1.0')
from gi.repository import Gio, GLib, Gst

PORTAL = 'org.freedesktop.portal.Desktop'
ROOT = '/org/freedesktop/portal/desktop'
API = 'org.freedesktop.portal.ScreenCast'
V = GLib.Variant


def status(state, **fields):
    Path('next.json').write_text(json.dumps(dict(state=state, **fields)))
    os.replace('next.json', 'state.json')


def select_source():
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    sender = bus.get_unique_name()[1:].replace('.', '_')

    def request(method, signature, *args, **options):
        token = 'r' + secrets.token_hex(12)
        options['handle_token'] = V('s', token)
        result = []
        subscription = bus.signal_subscribe(
            PORTAL, 'org.freedesktop.portal.Request', 'Response',
            f'{ROOT}/request/{sender}/{token}', None, Gio.DBusSignalFlags.NONE,
            lambda *event: result.append(event[5].unpack()))
        try:
            bus.call_sync(PORTAL, ROOT, API, method, V(signature, (*args, options)),
                          None, Gio.DBusCallFlags.NONE, 10000, None)
            deadline = time.monotonic() + 120
            while not result:
                GLib.MainContext.default().iteration(False)
                if Path('stop').exists() or time.monotonic() > deadline:
                    raise InterruptedError
                time.sleep(.04)
            code, data = result[0]
            if code == 1:
                raise InterruptedError
            if code:
                raise RuntimeError(method)
            return data
        finally:
            bus.signal_unsubscribe(subscription)

    session = request('CreateSession', '(a{sv})',
                      session_handle_token=V('s', 's'+secrets.token_hex(12)))['session_handle']
    request('SelectSources', '(oa{sv})', session, types=V('u', 3),
            multiple=V('b', False), cursor_mode=V('u', 2))
    node = request('Start', '(osa{sv})', session, '')['streams'][0][0]
    response, fds = bus.call_with_unix_fd_list_sync(
        PORTAL, ROOT, API, 'OpenPipeWireRemote', V('(oa{sv})', (session, {})),
        None, Gio.DBusCallFlags.NONE, 10000, None, None)
    fd = fds.get(response.unpack()[0])
    return f'pipewiresrc fd={fd} path={node} do-timestamp=true always-copy=true', bus


def record(source, parent):
    Gst.init(None)
    pipeline = Gst.parse_launch(
        source + ' ! queue max-size-buffers=4 leaky=downstream ! videorate '
        '! video/x-raw,framerate=30/1 ! videoconvertscale '
        '! video/x-raw,format=I420,width=1920,height=1080,pixel-aspect-ratio=1/1 '
        '! x264enc speed-preset=veryfast tune=zerolatency bitrate=4500 key-int-max=60 '
        '! video/x-h264,stream-format=avc ! mp4mux ! filesink location=draft.part')
    bus = pipeline.get_bus()
    started = stopping = None
    deadline = time.monotonic() + 15
    try:
        pipeline.set_state(Gst.State.PLAYING)
        while True:
            msg = bus.timed_pop_filtered(150 * Gst.MSECOND,
                Gst.MessageType.ERROR | Gst.MessageType.EOS | Gst.MessageType.ASYNC_DONE)
            if msg and msg.type == Gst.MessageType.ERROR:
                raise RuntimeError(msg.parse_error()[0].message)
            if msg and msg.type == Gst.MessageType.EOS:
                break
            if not started and pipeline.get_state(0)[1] == Gst.State.PLAYING:
                started = time.time()
                status('recording', started=started)
            if not started and time.monotonic() > deadline:
                raise RuntimeError('No video frames')
            if stopping and time.monotonic() > stopping:
                raise RuntimeError('Finalization timeout')
            if not stopping and (Path('stop').exists() or not Path('/proc/'+parent).exists()
                                 or (started and time.time()-started >= 1800)):
                stopping = time.monotonic()+12
                status('finishing')
                pipeline.send_event(Gst.Event.new_eos())
    finally:
        pipeline.set_state(Gst.State.NULL)
    if Path('draft.part').stat().st_size < 512:
        raise RuntimeError('Empty stream')
    os.replace('draft.part', 'draft.mp4')
    status('ready', size=Path('draft.mp4').stat().st_size)


if __name__ == '__main__':
    os.umask(0o077)
    os.chdir(sys.argv[1])
    if len(sys.argv) == 2:
        lock = open('lock', 'a')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if Path('draft.mp4').exists():
            sys.exit(1)
        Path('stop').unlink(missing_ok=True)
        status('choosing')
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), os.getcwd(), str(os.getppid())],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True, pass_fds=(lock.fileno(),))
    else:
        try:
            source, connection = select_source()
            record(source, sys.argv[2])
        except InterruptedError:
            status('idle')
        except Exception as error:
            status('error', reason=type(error).__name__)
        finally:
            Path('draft.part').unlink(missing_ok=True)
