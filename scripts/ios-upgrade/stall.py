"""Passes what is sent to port 443 here on to the real site, and stops after so many bytes have come back, as a phone that
loses its connection does. It only moves bytes, so the app still talks to the site itself.

  sudo python3 scripts/ios-upgrade/stall.py <address of the site> <bytes>
"""
import socket
import sys
import threading

address, most = sys.argv[1], int(sys.argv[2])
came = 0
lock = threading.Lock()


def up(phone, site):
    try:
        while data := phone.recv(65536):
            site.sendall(data)
    except OSError:
        pass


def down(site, phone):
    global came
    try:
        while data := site.recv(16384):
            with lock:
                came += len(data)
                if came > most:
                    print(f"stopped after {came - len(data)} bytes", flush=True)
                    threading.Event().wait()
            phone.sendall(data)
        phone.shutdown(socket.SHUT_WR)
    except OSError:
        pass


server = socket.create_server(("127.0.0.1", 443))
print("ready", flush=True)
while True:
    phone, _ = server.accept()
    site = socket.create_connection((address, 443))
    threading.Thread(target=up, args=(phone, site), daemon=True).start()
    threading.Thread(target=down, args=(site, phone), daemon=True).start()
