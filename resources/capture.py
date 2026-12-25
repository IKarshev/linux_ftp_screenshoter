"""Request a user-approved screenshot through the Linux desktop portal."""
import secrets
import sys
from pathlib import Path
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
portal = 'org.freedesktop.portal.Desktop'
token = 'shot' + secrets.token_hex(12)
sender = bus.get_unique_name()[1:].replace('.', '_')
request = f'/org/freedesktop/portal/desktop/request/{sender}/{token}'
loop = GLib.MainLoop()
status = 1


def receive(connection, sender, path, interface, signal, params):
    global status
    code, result = params.unpack()
    try:
        if code == 1:
            status = 2
        elif code == 0:
            image = Path(GLib.filename_from_uri(result['uri'])[0])
            sys.stdout.buffer.write(image.read_bytes())
            status = 0
    finally:
        loop.quit()


bus.signal_subscribe(portal, 'org.freedesktop.portal.Request', 'Response',
                     request, None, Gio.DBusSignalFlags.NONE, receive)
options = {'interactive': GLib.Variant('b', True),
           'handle_token': GLib.Variant('s', token)}
bus.call_sync(portal, '/org/freedesktop/portal/desktop',
              'org.freedesktop.portal.Screenshot', 'Screenshot',
              GLib.Variant('(sa{sv})', ('', options)), None,
              Gio.DBusCallFlags.NONE, 10000, None)
GLib.timeout_add_seconds(100, loop.quit)
loop.run()
sys.exit(status)
