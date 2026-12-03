-- =====================================================
-- CICLISTAPP - ESQUEMA RELACIONAL CORREGIDO (POSTGRESQL)
-- =====================================================

-- =====================================================
-- tablas de usuarios - ciclistapp
-- =====================================================

-- 1. usuarios
create table usuario (
    usuario_id SERIAL primary key,
    correo varchar(255) not null unique,
    password_hash varchar(255) not null,
    nombre varchar(120) not null,
    alias varchar(60) not null unique,
    activo boolean not null default true,
    creado_en date not null default current_date
);

-- 2. roles
create table rol (
    rol_id SERIAL primary key,
    nombre varchar(50) not null unique,
    descripcion varchar(255)
);

insert into rol (nombre, descripcion)
values ('administrador', 'Acceso a funciones administrativas'),
       ('ciclista', 'Acceso a rutas y a su propia cuenta');

-- 3. roles asignados a los usuarios
create table usuario_rol (
    usuario_id int not null,
    rol_id int not null,
    asignado_por int,
    asignado_en timestamp not null default current_timestamp,

    primary key (usuario_id, rol_id),

    foreign key (usuario_id)
        references usuario(usuario_id)
        on delete cascade,

    foreign key (rol_id)
        references rol(rol_id)
        on delete restrict,

    foreign key (asignado_por)
        references usuario(usuario_id)
        on delete set null
);

-- 4. sesiones de los usuarios
create table sesion_usuario (
    sesion_id serial primary key,
    usuario_id int not null,
    refresh_token_hash varchar(255) not null unique,
    direccion_ip varchar(45),
    dispositivo text,
    creado_en timestamp not null default current_timestamp,
    expira_en timestamp not null,
    revocada_en timestamp,

    foreign key (usuario_id)
        references usuario(usuario_id)
        on delete cascade,

    check (expira_en > creado_en),

    check (
        revocada_en is null
        or revocada_en >= creado_en
    )
);

-- 5. configuración de seguridad
create table configuracion_seguridad (
    configuracion_id serial primary key,
    usuario_id int not null unique,
    verificacion_dos_pasos boolean not null default false,
    recibir_alertas_acceso boolean not null default true,
    actualizado_en timestamp not null default current_timestamp,

    foreign key (usuario_id)
        references usuario(usuario_id)
        on delete cascade
);

-- =====================================================
-- tablas administrativas - ciclistapp
-- =====================================================
-- los usuarios de estas tablas deben tener un rol administrativo
-- asignado mediante la tabla usuario_rol

-- 11. acciones del administrador
create table acciones_administrador(
    accion_id serial primary key,
    realizado_por int not null,
    entidad_afectada varchar(100), -- ej: usuario, ciclovia, tramo, ruta, incidencia
    entidad_id varchar(64),        -- Soporta ID entero de SQL o ObjectId de MongoDB
    realizado_en timestamp default current_timestamp,

    foreign key (realizado_por)
        references usuario(usuario_id)
        on delete restrict
);

-- 12. configuracion de sistema
create table configuracion_sistema(
    config_id serial primary key,
    clave varchar(100) not null unique,
    valor text not null,
    actualizado_por int,
    actualizado_en timestamp default current_timestamp,

    foreign key (actualizado_por)
        references usuario(usuario_id)
        on delete set null
);

-- 13. reportes del administrador
create table reportes_admin(
    reporte_id serial primary key,
    creado_por int not null,
    titulo varchar(150) not null,
    contenido text,
    creado_en timestamp default current_timestamp,

    foreign key (creado_por)
        references usuario(usuario_id)
        on delete restrict
);

-- Se valida al registrar o reasignar el autor, sin invalidar el historial
-- cuando se retire un rol después. Un autor opcional puede seguir siendo NULL.
create function verificar_autor_administrativo()
returns trigger
language plpgsql
as $$
declare
    autor_id int := (to_jsonb(new) ->> tg_argv[0])::int;
begin
    if autor_id is null then
        return new;
    end if;

    perform 1
    from usuario_rol ur
    join rol r on r.rol_id = ur.rol_id
    where ur.usuario_id = autor_id and r.nombre = 'administrador'
    for share of ur, r;

    if not found then
        raise exception 'El usuario % requiere el rol administrador en %', autor_id, tg_table_name
            using errcode = '23514';
    end if;

    return new;
end;
$$;

create trigger trg_autor_acciones_admin
before insert or update of realizado_por on acciones_administrador
for each row execute function verificar_autor_administrativo('realizado_por');

create trigger trg_autor_configuracion_sistema
before insert or update of actualizado_por on configuracion_sistema
for each row execute function verificar_autor_administrativo('actualizado_por');

create trigger trg_autor_reportes_admin
before insert or update of creado_por on reportes_admin
for each row execute function verificar_autor_administrativo('creado_por');

-- ============================================================
-- 14. PLANES DE SUSCRIPCIÓN
-- ============================================================

CREATE TABLE plan_suscripcion (
    plan_id SERIAL NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    descripcion TEXT,
    precio_mensual DECIMAL(10,2) NOT NULL,
    duracion_dias INT NOT NULL DEFAULT 30,
    rutas_personalizadas BOOLEAN NOT NULL DEFAULT FALSE,
    historial_avanzado BOOLEAN NOT NULL DEFAULT FALSE,
    soporte_prioritario BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT pk_plan_suscripcion
        PRIMARY KEY (plan_id),

    CONSTRAINT uq_plan_suscripcion_nombre
        UNIQUE (nombre),

    CONSTRAINT chk_plan_precio
        CHECK (precio_mensual >= 0),

    CONSTRAINT chk_plan_duracion
        CHECK (duracion_dias > 0)
);

-- ============================================================
-- 15. SUSCRIPCIONES DE USUARIOS
-- ============================================================

CREATE TABLE suscripcion (
    suscripcion_id SERIAL NOT NULL,
    usuario_id INT NOT NULL,
    plan_id INT NOT NULL,

    fecha_inicio DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_fin DATE NOT NULL,

    estado VARCHAR(20) NOT NULL DEFAULT 'activa',
    renovacion_automatica BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT pk_suscripcion
        PRIMARY KEY (suscripcion_id),

    CONSTRAINT uq_suscripcion_id_usuario
        UNIQUE (suscripcion_id, usuario_id),

    CONSTRAINT fk_suscripcion_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuario(usuario_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,

    CONSTRAINT fk_suscripcion_plan
        FOREIGN KEY (plan_id)
        REFERENCES plan_suscripcion(plan_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT chk_suscripcion_estado
        CHECK (
            estado IN (
                'activa',
                'cancelada',
                'vencida',
                'pendiente'
            )
        ),

    CONSTRAINT chk_suscripcion_fechas
        CHECK (fecha_fin >= fecha_inicio)
);

-- ============================================================
-- 16. MÉTODOS DE PAGO
-- ============================================================

CREATE TABLE metodo_pago (
    metodo_pago_id SERIAL NOT NULL,
    usuario_id INT NOT NULL,

    tipo VARCHAR(30) NOT NULL,
    proveedor VARCHAR(50),

    ultimos_cuatro VARCHAR(4),
    token_pago VARCHAR(255),

    predeterminado BOOLEAN NOT NULL DEFAULT FALSE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,

    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_metodo_pago
        PRIMARY KEY (metodo_pago_id),

    CONSTRAINT uq_metodo_pago_id_usuario
        UNIQUE (metodo_pago_id, usuario_id),

    CONSTRAINT fk_metodo_pago_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuario(usuario_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,

    CONSTRAINT uq_metodo_pago_token
        UNIQUE (token_pago),

    CONSTRAINT chk_metodo_pago_tipo
        CHECK (
            tipo IN (
                'tarjeta',
                'paypal',
                'mercado_pago',
                'transferencia'
            )
        ),

    CONSTRAINT chk_metodo_pago_ultimos_cuatro
        CHECK (
            ultimos_cuatro IS NULL
            OR ultimos_cuatro ~ '^[0-9]{4}$'
        )
);

-- ============================================================
-- 17. PAGOS
-- ============================================================

CREATE TABLE pago (
    pago_id SERIAL NOT NULL,

    suscripcion_id INT NOT NULL,
    metodo_pago_id INT,
    usuario_id INT NOT NULL,

    monto DECIMAL(10,2) NOT NULL,
    fecha_pago TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
    referencia VARCHAR(120),

    CONSTRAINT pk_pago
        PRIMARY KEY (pago_id),

    CONSTRAINT uq_pago_referencia
        UNIQUE (referencia),

    CONSTRAINT fk_pago_suscripcion
        FOREIGN KEY (suscripcion_id, usuario_id)
        REFERENCES suscripcion(suscripcion_id, usuario_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,

    CONSTRAINT fk_pago_metodo
        FOREIGN KEY (metodo_pago_id, usuario_id)
        REFERENCES metodo_pago(metodo_pago_id, usuario_id)
        ON DELETE SET NULL (metodo_pago_id),

    CONSTRAINT chk_pago_monto
        CHECK (monto >= 0),

    CONSTRAINT chk_pago_estado
        CHECK (
            estado IN (
                'pendiente',
                'pagado',
                'rechazado',
                'reembolsado'
            )
        )
);

-- Conserva la compatibilidad con INSERT que solo especifica la suscripción.
-- Las dos claves foráneas comprueban que suscripción y método sean del mismo usuario.
create function asignar_usuario_del_pago()
returns trigger
language plpgsql
as $$
begin
    select s.usuario_id into new.usuario_id
    from suscripcion s
    where s.suscripcion_id = new.suscripcion_id
    for key share;

    if not found then
        raise exception 'No existe la suscripción %', new.suscripcion_id
            using errcode = '23503';
    end if;

    return new;
end;
$$;

create trigger trg_usuario_del_pago
before insert or update of suscripcion_id on pago
for each row execute function asignar_usuario_del_pago();

-- ============================================================
-- 18. BICICLETAS DE USUARIOS
-- ============================================================

CREATE TABLE bicicleta (
    bicicleta_id SERIAL NOT NULL,
    usuario_id INT NOT NULL,

    nombre VARCHAR(100),
    tipo VARCHAR(40) NOT NULL,
    marca VARCHAR(80),
    modelo VARCHAR(80),
    rodada VARCHAR(20),

    activa BOOLEAN NOT NULL DEFAULT TRUE,
    creada_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_bicicleta
        PRIMARY KEY (bicicleta_id),

    CONSTRAINT fk_bicicleta_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuario(usuario_id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,

    CONSTRAINT chk_bicicleta_tipo
        CHECK (
            tipo IN (
                'urbana',
                'montaña',
                'ruta',
                'electrica',
                'plegable',
                'hibrida',
                'otra'
            )
        )
);
