-- Gente inventada para ver el panel funcionando. Se borra con un botón desde /admin.
INSERT INTO grupos (nombre, integrantes, lugares, telefono, es_ejemplo) VALUES
  ('Familia Ejemplo',  'Carlos Ejemplo, Laura Ejemplo, Tomi Ejemplo', 4, '11 5555 0101', true),
  ('Juan y Sofi',      'Juan Prueba, Sofía Demo',                     2, '11 5555 0102', true),
  ('Tía Marta',        'Marta Inventada',                             1, '11 5555 0103', true),
  ('Los del torneo',   'Nico Mazo, Fede Carta, Gonza Dado',           3, '11 5555 0104', true),
  ('Prima Lucía',      'Lucía Ficticia',                              2, '11 5555 0105', true);

INSERT INTO respuestas (grupo_id, nombre, telefono, asiste, personas, mensaje, es_ejemplo)
SELECT id, 'Juan Prueba', '11 5555 0102', true,
  '[{"nombre":"Juan Prueba","tipo":"adulto","dni":"11111111","celular":"11 5555 0201","restriccion":"","preferencia":""},{"nombre":"Sofía Demo","tipo":"adulto","dni":"11111112","celular":"11 5555 0202","restriccion":"","preferencia":"Vegetariano"}]'::jsonb,
  '¡Ahí vamos a estar!', true FROM grupos WHERE nombre = 'Juan y Sofi';

INSERT INTO pagos (grupo_id, monto, valor_tarjeta)
SELECT id, 240000, 120000 FROM grupos WHERE nombre = 'Juan y Sofi';

INSERT INTO respuestas (nombre, telefono, asiste, personas, mensaje, es_ejemplo) VALUES
  ('Laura Ejemplo', '1155550101', true,
   '[{"nombre":"Laura Ejemplo","tipo":"adulto","dni":"11111113","celular":"11 5555 0203","restriccion":"","preferencia":""},{"nombre":"Carlos Ejemplo","tipo":"adulto","dni":"11111114","celular":"11 5555 0204","restriccion":"Celiaquía (sin TACC)","preferencia":""},{"nombre":"Tomi Ejemplo","tipo":"menor","dni":"11111115","celular":"","restriccion":"","preferencia":""},{"nombre":"Beba Ejemplo","tipo":"bebe","dni":"11111116","celular":"","restriccion":"","preferencia":""}]',
   'Llevamos las ganas de bailar', true),
  ('Lucia Ficticia', '', false, '[]', 'Estoy de viaje, los quiero mucho', true);
