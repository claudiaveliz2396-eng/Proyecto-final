# Ciclistapp · seeders sincronizados (PostgreSQL + MongoDB)

Un solo programa (`src/seed.js`) siembra las dos bases y deja sus referencias cruzadas coherentes.

## Uso

```bash
npm install
cp .env.example .env        # ajusta DATABASE_URL, MONGO_URL, MONGO_DB
# Desde esta carpeta, aplica los DDL una vez por base nueva.
#   psql "$DATABASE_URL" -f ../../postgresql/DDLciclistapp.sql
#   mongosh "$MONGO_URL" --file ../../mongodb/DDLciclistappNORELACIONAL.js

npm run seed           # siembra y verifica
npm run seed:reset     # borra SOLO lo sembrado y vuelve a sembrar
npm run verify         # no escribe; solo comprueba la sincronía
```

El programa se niega a correr si faltan tablas o colecciones (insertar en una colección inexistente
la crearía **sin** el validador `$jsonSchema`). `--reset` está bloqueado con `NODE_ENV=production`.

## Cómo se mantienen sincronizadas

| Referencia | Cómo se resuelve |
|---|---|
| Mongo → PostgreSQL (`usuario_id`, `bicicleta_id`, `referencia_sql_id`) | PostgreSQL se siembra primero; sus IDs `SERIAL` se leen por clave natural (alias, nombre de bici, referencia de pago) y se escriben en los documentos. |
| PostgreSQL → Mongo (`acciones_administrador.entidad_id`) | Los `_id` de Mongo son **deterministas** (`sha1` de una clave lógica, `src/ids.js`). Los SQL de `seeds/postgres/post/` usan `{{id:clave}}` y reciben el mismo valor. |
| Mongo → Mongo (rutas→tramos, favoritas→rutas, notificaciones→incidencias…) | Mismo mecanismo de `_id` deterministas. |

Orden: `PostgreSQL core → MongoDB → PostgreSQL post → verificación`. Cada fase de PostgreSQL corre en
**una transacción**: si falla un archivo, no queda nada a medias. MongoDB usa `upsert` por `_id`, así que
repetir el seed no duplica nada.

La verificación final (`src/verify.js`) comprueba lo que ninguna FK ni validador puede garantizar:
todos los `usuario_id` existen, la bicicleta de un recorrido es del mismo usuario, `referencia_sql_id`
apunta al pago/suscripción correcto **del mismo usuario**, no hay referencias rotas entre colecciones,
y cada `entidad_id` administrativo existe. Termina con código 1 si algo no cuadra.

## Datos sembrados

- Usuarios `@seed.ciclistapp.test` (dominio `.test` reservado). **Contraseña de desarrollo de todos: `Ciclista#2026`.**
  Solo para desarrollo/QA: no los uses en producción.
- Cubren todos los estados de los `CHECK`: suscripciones activa/vencida/pendiente/cancelada, pagos
  pagado/rechazado/reembolsado, un método de pago eliminado (`metodo_pago_id` NULL), sesión revocada, etc.
- Mongo: 3 ciclovías (6 tramos), 4 rutas (una privada), 5 recorridos con puntos GPS sobre los tramos,
  5 incidencias con historial, 8 puntos de interés, 9 notificaciones, 4 rutas favoritas.
- Las distancias y ubicaciones de rutas/incidencias se **derivan** de las coordenadas de los tramos;
  nombres, colonias y coordenadas son ilustrativos.

## Pruebas

```bash
PG_SOCKET_DIR=/var/run/postgresql PG_PORT=5432 PG_USER=postgres npm test
```

Las pruebas leen los DDL de `database/postgresql` y `database/mongodb`. Puedes usar
`DDL_SQL` y `DDL_MONGO` para indicar otros archivos.

- `test/validate-mongo.js`: valida todos los documentos contra los `$jsonSchema`/`$expr` leídos del propio DDL.
- `test/psql-integration.js`: corre el flujo completo contra un PostgreSQL real (crea y borra su propia base
  `ciclistapp_seedtest`) con un MongoDB en memoria que aplica los validadores del DDL.

**Límite de las pruebas:** no hay un `mongod` real ni los drivers `pg`/`mongodb` en las pruebas; la capa que
usa esos drivers (`src/seed.js`) es delgada, pero conviene una primera corrida real (`npm run seed`) en tu entorno.

## Nota sobre `DDLciclistappNORELACIONAL.js`

La línea `const db = db.getSiblingDB("ciclistapp");` lanza `ReferenceError` en JavaScript puro
(el `const` oculta al `db` global). Si `mongosh` te da error al cargar el archivo, cámbiala por
`db = db.getSiblingDB("ciclistapp");`. Las pruebas la ignoran, así que no dependen de ese detalle.
