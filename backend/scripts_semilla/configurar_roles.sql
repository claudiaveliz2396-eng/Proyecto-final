-- Carga el catálogo en bases existentes y asigna el rol inicial a cuentas sin rol.
begin;

insert into public.rol (nombre, descripcion)
values ('administrador', 'Acceso a funciones administrativas'),
       ('ciclista', 'Acceso a rutas y a su propia cuenta')
on conflict (nombre) do nothing;

insert into public.usuario_rol (usuario_id, rol_id)
select u.usuario_id, r.rol_id
from public.usuario u
cross join public.rol r
where r.nombre = 'ciclista'
  and not exists (
      select 1
      from public.usuario_rol ur
      where ur.usuario_id = u.usuario_id
  )
on conflict (usuario_id, rol_id) do nothing;

commit;
