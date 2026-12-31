-- Un "grupo" es una invitación: una persona, una pareja o una familia.
CREATE TABLE grupos (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre      text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 120),
  integrantes text NOT NULL DEFAULT '',
  lugares     integer NOT NULL DEFAULT 1 CHECK (lugares BETWEEN 1 AND 30),
  telefono    text NOT NULL DEFAULT '',
  notas       text NOT NULL DEFAULT '',
  es_ejemplo  boolean NOT NULL DEFAULT false,
  creado      timestamptz NOT NULL DEFAULT now()
);

-- Lo que llega del formulario, o lo que ustedes anotan a mano.
CREATE TABLE respuestas (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id   integer REFERENCES grupos(id) ON DELETE SET NULL,
  nombre     text NOT NULL,
  telefono   text NOT NULL DEFAULT '',
  asiste     boolean NOT NULL,
  -- [{ "nombre": "...", "tipo": "adulto|menor|bebe", "dni": "30123456", "celular": "...", "restriccion": "...", "preferencia": "..." }]
  personas   jsonb NOT NULL DEFAULT '[]',
  mensaje    text NOT NULL DEFAULT '',
  a_mano     boolean NOT NULL DEFAULT false,
  descartada boolean NOT NULL DEFAULT false,
  es_ejemplo boolean NOT NULL DEFAULT false,
  creado     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX respuestas_grupo ON respuestas(grupo_id);

-- Cada pago recuerda cuánto valía la tarjeta ese día. Así, si después sube
-- por IPC, quien ya pagó no vuelve a figurar como deudor.
CREATE TABLE pagos (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id     integer NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
  monto        integer NOT NULL CHECK (monto > 0),
  valor_tarjeta integer NOT NULL CHECK (valor_tarjeta > 0),
  fecha        date NOT NULL DEFAULT current_date
);
CREATE INDEX pagos_grupo ON pagos(grupo_id);

-- Aumentos por IPC sobre VALOR_TARJETA (src/lib/precio.ts). Rigen desde el primer día del mes indicado.
CREATE TABLE ipc (
  mes        date PRIMARY KEY CHECK (extract(day FROM mes) = 1),
  porcentaje numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN -50 AND 100)
);
