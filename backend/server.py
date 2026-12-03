import os

import psycopg

from .app import create_app
from .db import postgres


def main():
    app = create_app()
    try:
        with app.app_context():
            postgres().execute("select usuario_id, password_hash from public.usuario limit 0")
            postgres().execute("select refresh_token_hash, expira_en, revocada_en from public.sesion_usuario limit 0")
    except psycopg.Error:
        raise SystemExit("No se pudo iniciar. Revisa PostgreSQL y que el esquema de CiclistApp esté aplicado.") from None
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "3000")), debug=False)


if __name__ == "__main__":
    main()
