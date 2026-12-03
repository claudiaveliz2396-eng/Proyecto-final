from flask import Blueprint

from ..auth import require_session

rutas = Blueprint("rutas", __name__)
rutas.before_request(require_session)

# Agrega las operaciones con @rutas.get(""), @rutas.post(""), etc.
# Usa g.usuario["usuario_id"] para creada_por y backend.db.mongo().rutas.
