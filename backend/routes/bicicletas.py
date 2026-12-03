from flask import Blueprint

from ..auth import require_session

bicicletas = Blueprint("bicicletas", __name__)
bicicletas.before_request(require_session)

# Agrega las operaciones con @bicicletas.get(""), @bicicletas.post(""), etc.
# Usa g.usuario["usuario_id"] y backend.db.postgres() para consultar PostgreSQL.
