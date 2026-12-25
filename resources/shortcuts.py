"""Bind shortcuts for the lifetime of the desktop app using XDG Desktop Portal."""
import json
import secrets
import sys
from gi.repository import Gio, GLib

PORTAL = 'org.freedesktop.portal.Desktop'
ROOT = '/org/freedesktop/portal/desktop'
API = 'org.freedesktop.portal.GlobalShortcuts'
V = GLib.Variant
bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
sender = bus.get_unique_name()[1:].replace('.', '_')
loop = GLib.MainLoop()
session = None
actions = {'shot': ('Контур — сделать снимок', 'CTRL+SHIFT+s'),
           'video': ('Контур — начать или остановить запись', 'CTRL+SHIFT+r')}


def send(**values):
    print(json.dumps(values), flush=True)


def request(method, signature, callback, *args, **options):
    token = 'kontur' + secrets.token_hex(10)
    options['handle_token'] = V('s', token)

    def receive(connection, name, path, interface, signal, parameters):
        bus.signal_unsubscribe(subscription)
        code, data = parameters.unpack()
        if code:
            send(error='Сочетания не назначены. Откройте настройки горячих клавиш.')
        else:
            callback(data)

    subscription = bus.signal_subscribe(
        PORTAL, 'org.freedesktop.portal.Request', 'Response',
        f'{ROOT}/request/{sender}/{token}', None, Gio.DBusSignalFlags.NONE, receive)
    bus.call_sync(PORTAL, ROOT, API, method, V(signature, (*args, options)),
                  None, Gio.DBusCallFlags.NONE, 10000, None)


def display(data):
    keys = {key: values.get('trigger_description', '') for key, values in data['shortcuts']}
    send(keys={key: keys.get(key, '') for key in actions})


def bind():
    definitions = [(key, {'description': V('s', title), 'preferred_trigger': V('s', trigger)})
                   for key, (title, trigger) in actions.items()]
    request('BindShortcuts', '(oa(sa{sv})sa{sv})', display, session, definitions, '')


def listed(data):
    if {item[0] for item in data['shortcuts']} >= actions.keys():
        display(data)
    else:
        bind()


def created(data):
    global session
    session = data['session_handle']
    request('ListShortcuts', '(oa{sv})', listed, session)


def event(connection, name, path, interface, signal, parameters):
    values = parameters.unpack()
    if values[0] != session:
        return
    if signal == 'Activated' and values[1] in actions:
        send(action=values[1])
    elif signal == 'ShortcutsChanged':
        display({'shortcuts': values[1]})


def command(stream, condition):
    line = stream.readline()
    if not line:
        loop.quit()
        return False
    if line.strip() == 'configure' and session:
        try:
            bus.call_sync(PORTAL, ROOT, API, 'ConfigureShortcuts', V('(osa{sv})', (session, '', {})),
                          None, Gio.DBusCallFlags.NONE, 5000, None)
        except GLib.Error:
            bind()
    return True


if __name__ == '__main__':
    bus.call_sync(PORTAL, ROOT, 'org.freedesktop.host.portal.Registry', 'Register',
                  V('(sa{sv})', ('ru.kontur_lite.Screenshoter', {})),
                  None, Gio.DBusCallFlags.NONE, 5000, None)
    bus.signal_subscribe(PORTAL, API, None, ROOT, None, Gio.DBusSignalFlags.NONE, event)
    GLib.io_add_watch(sys.stdin, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP, command)
    request('CreateSession', '(a{sv})', created,
            session_handle_token=V('s', 'kontur' + secrets.token_hex(10)))
    loop.run()
