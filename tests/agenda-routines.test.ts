import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaTaskRepeatLabel, nextAgendaTaskDay, renewAgendaTasks } from '../lib/agenda';
import { applyAgendaCommand, initialAgenda } from '../lib/server/agenda-engine';

test('Rutinas: días ISO, fines de semana, cambio de año y horario de verano', () => {
  assert.equal(nextAgendaTaskDay('2026-12-11', [1, 4]), '2026-12-14');
  assert.equal(nextAgendaTaskDay('2026-12-14', [1, 4]), '2026-12-14');
  assert.equal(nextAgendaTaskDay('2026-12-31', [1]), '2027-01-04');
  assert.equal(nextAgendaTaskDay('2026-09-05', [7]), '2026-09-06');
  assert.equal(agendaTaskRepeatLabel([4, 1]), 'Lun · Jue');
  assert.equal(agendaTaskRepeatLabel([1, 2, 3, 4, 5, 6, 7]), 'Todos los días');
});

test('Rutinas: completar vale para ese día; renovar no acumula copias ni altera dinero o reservas', () => {
  let data = initialAgenda();
  data = applyAgendaCommand(data, {
    type: 'task.save',
    value: {
      title: 'Revisar piscina',
      due_on: '2026-12-11',
      repeat_days: [1, 2, 3, 4, 5, 6, 7],
      notes: 'Medir antes de corregir.',
    },
  }).data;
  const id = data.tasks[0].id;
  data = applyAgendaCommand(data, { type: 'task.done', id, done: true }).data;
  assert.equal(renewAgendaTasks(data, '2026-12-11'), data);
  const next = renewAgendaTasks(data, '2026-12-12');
  assert.deepEqual(next.tasks[0], {
    ...data.tasks[0],
    due_on: '2026-12-12',
    done: false,
    completed_at: null,
    minutes: null,
  });
  assert.equal(next.tasks[0].id, id);
  const future = renewAgendaTasks(next, '2027-02-01');
  assert.equal(future.tasks.length, 1);
  assert.equal(future.tasks[0].due_on, '2027-02-01');
  for (const key of ['events', 'payments', 'wallet', 'templates'] as const)
    assert.equal(future[key], data[key]);
});

test('Rutinas: las tareas únicas vencidas permanecen pendientes y una semanal espera su día', () => {
  let data = initialAgenda();
  for (const value of [
    { title: 'Una vez', due_on: '2026-12-10' },
    { title: 'Stock', due_on: '2026-12-10', repeat_days: [1, 4] },
  ])
    data = applyAgendaCommand(data, { type: 'task.save', value }).data;
  const renewed = renewAgendaTasks(data, '2026-12-12');
  assert.equal(renewed.tasks[0], data.tasks[0]);
  assert.equal(renewed.tasks[1].due_on, '2026-12-14');
  assert.equal(renewAgendaTasks(renewed, '2026-12-13'), renewed);
});

test('Rutinas: validar fecha, días únicos, notas y recordatorios incompatibles', () => {
  const data = initialAgenda(),
    value = { title: 'Control', due_on: '2026-12-11', repeat_days: [1, 4] };
  assert.throws(() =>
    applyAgendaCommand(data, { type: 'task.save', value: { ...value, due_on: null } }),
  );
  for (const repeat_days of [[0], [8], [1, 1]])
    assert.throws(() =>
      applyAgendaCommand(data, { type: 'task.save', value: { ...value, repeat_days } }),
    );
  assert.throws(() =>
    applyAgendaCommand(data, { type: 'task.save', value: { ...value, notes: 'a'.repeat(3001) } }),
  );
  assert.throws(() =>
    applyAgendaCommand(data, {
      type: 'task.save',
      value: { ...value, remind_at: '2026-12-14T13:00:00Z' },
    }),
  );
});

test('Rutinas: editar conserva la repetición en clientes anteriores y permite desactivarla', () => {
  let data = applyAgendaCommand(initialAgenda(), {
    type: 'task.save',
    value: {
      title: 'Stock',
      due_on: '2026-12-11',
      repeat_days: [4, 1],
      notes: 'Contar reactivos.',
    },
  }).data;
  const id = data.tasks[0].id;
  assert.equal(data.tasks[0].due_on, '2026-12-14');
  data = applyAgendaCommand(data, {
    type: 'task.save',
    value: { id, title: 'Stock editado', due_on: '2026-12-14' },
  }).data;
  assert.deepEqual(data.tasks[0].repeat_days, [1, 4]);
  assert.equal(data.tasks[0].notes, 'Contar reactivos.');
  data = applyAgendaCommand(data, {
    type: 'task.save',
    value: { id, title: 'Stock editado', due_on: '2026-12-14', repeat_days: [] },
  }).data;
  assert.equal(renewAgendaTasks(data, '2026-12-20'), data);
});

test('Rutinas: mover a mañana respeta los días elegidos', () => {
  let data = applyAgendaCommand(initialAgenda(), {
    type: 'task.save',
    value: { title: 'Stock', due_on: '2026-12-10', repeat_days: [1, 4] },
  }).data;
  data = applyAgendaCommand(
    data,
    { type: 'task.tomorrow', id: data.tasks[0].id },
    '2026-12-11T15:00:00Z',
  ).data;
  assert.equal(data.tasks[0].due_on, '2026-12-14');
});
