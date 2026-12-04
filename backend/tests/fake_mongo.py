"""MongoDB mínimo en memoria, solo para las pruebas (no necesita servidor).

Implementa las operaciones de MongoDB que usa el módulo de rutas.
"""
import copy
from types import SimpleNamespace

from bson import ObjectId
from pymongo import ReturnDocument


def coincide(doc, filtro):
    for clave, esperado in filtro.items():
        if clave == "$or":
            if not any(coincide(doc, opcion) for opcion in esperado):
                return False
        elif isinstance(esperado, dict) and "$in" in esperado:
            if doc.get(clave) not in esperado["$in"]:
                return False
        elif doc.get(clave) != esperado:
            return False
    return True


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    def sort(self, clave, direccion=1):
        self.docs.sort(key=lambda doc: (doc.get(clave) is None, doc.get(clave)), reverse=direccion < 0)
        return self

    def limit(self, cantidad):
        self.docs = self.docs[:cantidad]
        return self

    def __iter__(self):
        return iter(self.docs)


class Coleccion:
    def __init__(self):
        self.docs = []

    def insert_one(self, doc):
        doc.setdefault("_id", ObjectId())  # igual que PyMongo: agrega _id al documento recibido
        self.docs.append(copy.deepcopy(doc))
        return SimpleNamespace(inserted_id=doc["_id"])

    def find(self, filtro=None):
        return Cursor([copy.deepcopy(d) for d in self.docs if coincide(d, filtro or {})])

    def find_one(self, filtro=None):
        for doc in self.docs:
            if coincide(doc, filtro or {}):
                return copy.deepcopy(doc)
        return None

    def find_one_and_update(self, filtro, cambios, return_document=ReturnDocument.BEFORE):
        for doc in self.docs:
            if coincide(doc, filtro):
                antes = copy.deepcopy(doc)
                doc.update(copy.deepcopy(cambios["$set"]))
                return copy.deepcopy(doc) if return_document == ReturnDocument.AFTER else antes
        return None

    def update_one(self, filtro, cambios, *, upsert=False):
        if self.find_one(filtro) is None and upsert:
            self.insert_one({**filtro, **cambios["$setOnInsert"]})

    def update_many(self, filtro, cambios):
        modificados = 0
        for doc in self.docs:
            if coincide(doc, filtro):
                doc.update(copy.deepcopy(cambios["$set"]))
                modificados += 1
        return SimpleNamespace(matched_count=modificados, modified_count=modificados)

    def delete_many(self, filtro):
        antes = len(self.docs)
        self.docs = [d for d in self.docs if not coincide(d, filtro)]
        return SimpleNamespace(deleted_count=antes - len(self.docs))

    def delete_one(self, filtro):
        for i, doc in enumerate(self.docs):
            if coincide(doc, filtro):
                del self.docs[i]
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)


class FakeDb:
    """Como un objeto Database de PyMongo: cada atributo es una colección."""

    def __init__(self):
        self._colecciones = {}

    def __getattr__(self, nombre):
        if nombre.startswith("_"):
            raise AttributeError(nombre)
        return self._colecciones.setdefault(nombre, Coleccion())
