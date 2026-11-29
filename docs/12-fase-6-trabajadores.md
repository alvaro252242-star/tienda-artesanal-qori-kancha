# 12 · Fase 6 · Trabajadores con permisos individuales

## Qué quedó hecho

- **Equipo** (`/admin/equipo`): el dueño agrega a una persona por el correo con el que ya se registró en la tienda, le pone puesto, código y fecha de ingreso, y desactiva o reactiva su acceso. Al desactivarla pierde el panel de trabajo, pero sus permisos quedan guardados por si vuelve.
- **Matriz de permisos** (`/admin/equipo/[id]`): los 40 permisos están agrupados por módulo. "Ver productos, existencias y pedidos" viene incluido para todo el equipo. Los permisos sensibles (finanzas, equipo, configuración y reportes) van marcados y solo el dueño los da o los quita. Los módulos que aún no tienen herramienta (POS, producción, envíos, editor IA, contenido, reportes) dicen en qué fase llegan.
- **Panel de trabajo** (`/trabajo`): cada trabajador ve solo las herramientas que tiene habilitadas. Son las mismas pantallas del panel, y cada una vuelve a comprobar el permiso en el servidor. El menú superior también se filtra por permisos. Si un trabajador entra a `/admin`, se le lleva a `/trabajo`.
- El nuevo trabajador recibe un aviso: "Ya formas parte del equipo".

## Reglas que hace cumplir la base

Migración `20261129030000_trabajadores.sql`. Las reglas valen aunque alguien llame a la API directamente, sin pasar por la web.

| Regla | Cómo |
|---|---|
| Solo el dueño asigna o quita permisos sensibles | Trigger `employee_permissions_guard` y la función `staff_set_permissions` |
| Nadie que no sea el dueño cambia sus propios permisos ni su propia ficha | Triggers `employee_permissions_guard` y `employees_guard` |
| Nadie toca la ficha ni los permisos del dueño, ni puede desactivarlo | Los mismos triggers y `staff_set_active` |
| Un encargado con `users.manage` cambia solo lo no sensible; los sensibles que dio el dueño se conservan | `staff_set_permissions` |
| La escritura directa en `employee_permissions` es solo del dueño | Política RLS existente |
| Al desactivar se quita el rol de trabajador; al reactivar vuelve con sus permisos guardados | `staff_set_active` |

Funciones: `staff_directory()`, `staff_add(email, puesto)`, `staff_set_permissions(trabajador, permisos[])` y `staff_set_active(trabajador, activo)`. Todas exigen `users.manage`.

## Pruebas

`supabase/tests/rls_y_reglas.sql`, sección 11. En total pasan 139 de 139.

## Pendiente

- Invitar por correo a quien aún no tiene cuenta. Depende de Resend (Fase 10). Por ahora la persona se registra primero.
- Las herramientas de POS, producción e inventario avanzado llegan en la Fase 7.
