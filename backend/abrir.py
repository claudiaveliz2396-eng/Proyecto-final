"""Arranca Flask y abre el navegador cuando la página de acceso responde."""

import os
import subprocess
import sys
import time
import webbrowser
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

from dotenv import load_dotenv


ROOT = Path(__file__).resolve().parents[1]
HTTP = build_opener(ProxyHandler({}))


def responde(url):
    try:
        with HTTP.open(url + "/login", timeout=0.5) as response:
            return response.status == 200 and b"| CiclistApp</title>" in response.read(8192)
    except (URLError, OSError):
        return False


def abrir_navegador(url):
    print(f"CiclistApp: {url}", flush=True)
    try:
        webbrowser.open(url)
    except (webbrowser.Error, OSError):
        pass  # La URL queda visible para abrirla a mano.


def main():
    load_dotenv(ROOT / ".env")
    try:
        port = int(os.getenv("PORT", "3000"))
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        print("El puerto PORT no es válido. Revisa el archivo .env.")
        return 1

    url = f"http://127.0.0.1:{port}"
    if responde(url):
        abrir_navegador(url)
        return 0

    print("Iniciando CiclistApp. Deja esta ventana abierta.", flush=True)
    servidor = subprocess.Popen([sys.executable, "-E", "-m", "backend.server"], cwd=ROOT)
    try:
        limite = time.monotonic() + 12
        while time.monotonic() < limite:
            if servidor.poll() is not None:
                print("No arrancó CiclistApp. Revisa el mensaje de arriba.")
                return 1
            if responde(url):
                abrir_navegador(url)
                return servidor.wait()
            time.sleep(0.2)
        print("CiclistApp no respondió. Revisa PostgreSQL y el puerto configurado en .env.")
        return 1
    except KeyboardInterrupt:
        return 0
    finally:
        if servidor.poll() is None:
            servidor.terminate()
            servidor.wait()


if __name__ == "__main__":
    raise SystemExit(main())
