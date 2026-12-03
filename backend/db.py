import psycopg
from flask import current_app, g
from psycopg.rows import dict_row
from pymongo import MongoClient


def postgres():
    """Una conexión para la petición, cerrada por Flask al terminar."""
    if "postgres" not in g:
        g.postgres = psycopg.connect(
            **current_app.config["PG_OPTIONS"],
            autocommit=True,
            row_factory=dict_row,
        )
    return g.postgres


def mongo():
    """Base de MongoDB que usan los módulos, con un cliente compartido."""
    return current_app.extensions["ciclistapp_mongo"][current_app.config["MONGO_DB"]]


def init_db(app):
    app.extensions["ciclistapp_mongo"] = MongoClient(
        app.config["MONGO_URI"], connect=False, serverSelectionTimeoutMS=3000
    )

    @app.teardown_appcontext
    def close_postgres(_error):
        connection = g.pop("postgres", None)
        if connection is not None:
            connection.close()
