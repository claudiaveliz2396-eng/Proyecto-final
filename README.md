# CiclistApp

Proyecto de bases de datos para ciclistas de Guadalajara. Flask sirve la interfaz web, PostgreSQL guarda las cuentas y suscripciones, y MongoDB almacena rutas, ciclovías e incidencias.

## Estructura

| Carpeta | Contenido |
| --- | --- |
| [backend](backend/) | Aplicación Flask, autenticación y endpoints |
| [frontend](frontend/) | Plantillas HTML, estilos y JavaScript |
| [database/postgresql](database/postgresql/) | Esquema relacional, vistas y prueba de triggers |
| [database/mongodb](database/mongodb/) | DDL de colecciones, validadores e índices |
| [database/seeders](database/seeders/) | Seeder sincronizado y versiones anteriores en `legacy` |
| [docs/diagramas](docs/diagramas/) | Diagrama entidad–relación |

## Arranque local

1. Para una base nueva, crea `ciclistapp` en PostgreSQL y ejecuta [DDLciclistapp.sql](database/postgresql/DDLciclistapp.sql) seguido de [views.sql](database/postgresql/views.sql). Si la base ya existe y le faltan los roles, aplica [configurar_roles.sql](database/postgresql/configurar_roles.sql).
2. Con MongoDB activo, ejecuta [DDLciclistappNORELACIONAL.js](database/mongodb/DDLciclistappNORELACIONAL.js) con `mongosh` para crear las colecciones en una base nueva.
3. Para cargar cuentas de prueba, planes y rutas, sigue las [instrucciones del seeder sincronizado](database/seeders/ciclistapp-seeders/README.md).
4. Copia [`.env.example`](.env.example) como `.env` y ajusta las conexiones. Desde la raíz del repositorio, con tu entorno de Python activado, ejecuta:

   ```console
   python -m pip install -r requirements.txt
   python -m backend.server
   ```

5. Abre [CiclistApp en el puerto 3000](http://127.0.0.1:3000).

En Windows, también puedes abrir [Abrir CiclistApp.cmd](Abrir%20CiclistApp.cmd) con doble clic. El acceso usa el entorno `.venv` del proyecto. Para prepararlo en una copia nueva, ejecuta estos comandos desde la raíz:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```
