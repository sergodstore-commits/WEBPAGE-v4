'use client';
import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { api } from '@/lib/client';
import { agendaCategories, agendaDayLabel, agendaLocal, agendaToday } from '@/lib/agenda';
import type { AgendaMonthlyReport } from '@/lib/agenda-report';
import s from './Agenda.module.css';
const percent = (value: number | null) => (value === null ? 'Sin registros' : `${value}%`);
export function AgendaReport({ revision }: { revision: number }) {
  const [month, setMonth] = useState(agendaToday().slice(0, 7)),
    [report, setReport] = useState<AgendaMonthlyReport | null>(null),
    [error, setError] = useState(''),
    [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
    setError('');
    api<AgendaMonthlyReport>('/admin/agenda/report?month=' + month, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setReport(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : 'No se pudo abrir el informe.');
      });
    return () => controller.abort();
  }, [month, revision, version]);
  function download() {
    if (!report) return;
    const lines = [
      `Mi agenda SERGOD · Informe ${report.month}`,
      `Registro desde: ${report.tracking_since}`,
      `Generado: ${agendaLocal(report.generated_at)} (Santiago)`,
      `Tareas marcadas: ${report.completed}/${report.total} (${percent(report.completion_rate)})`,
      `Sin marca al cierre del mes: ${report.unrecorded}`,
      `Actividad: ${report.exercise_minutes} minutos en ${report.exercise_days} días`,
      `Sueño medio registrado: ${report.sleep_hours_average ?? 'Sin datos'} h (${report.sleep_records} {report.sleep_records === 1 ? 'registro' : 'registros'})`,
      '',
      ...report.categories.map(
        (area) => `${agendaCategories[area.category].label}: ${area.completed}/${area.total}`,
      ),
      '',
      ...report.records.map(
        (row) =>
          `${row.scheduled_on} · ${row.title} · ${row.status === 'done' ? 'Completada' : row.status === 'cancelled' ? 'Retirada' : 'Sin marcar'}${row.completed_at ? ' · ' + agendaLocal(row.completed_at) : ''}${row.minutes !== null ? ' · ' + row.minutes + ' min' : ''}`,
      ),
      '',
      report.truncated
        ? 'El detalle descargado muestra los últimos 2000 registros. Los totales incluyen todos los registros del informe.'
        : 'Los porcentajes reflejan únicamente lo registrado en la agenda.',
    ];
    const url = URL.createObjectURL(
      new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `agenda-sergod-${report.month}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className={s.section}>
      <div className={s.sectionTitle}>
        <h2>Informe mensual</h2>
        <button className="admin-button secondary" disabled={!report} onClick={download}>
          <Download size={16} /> Descargar informe
        </button>
      </div>
      <div className={s.reportToolbar}>
        <label>
          Mes del informe{' '}
          <input
            aria-label="Mes del informe"
            type="month"
            max={agendaToday().slice(0, 7)}
            value={month}
            onChange={(event) => {
              if (event.target.value) setMonth(event.target.value);
            }}
          />
        </label>
        <button
          className={s.iconButton}
          aria-label="Actualizar informe"
          onClick={() => setVersion((value) => value + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <p role="status">Preparando tu informe…</p>
      ) : (
        <>
          <p className={s.muted}>
            Registro desde el{' '}
            {agendaDayLabel(report.tracking_since, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            . Los días futuros quedan fuera de los porcentajes. Los datos son los que tú registras.
          </p>
          <div className={s.reportMetrics}>
            <div className={s.summaryCard}>
              <span>Tareas marcadas</span>
              <strong>
                {report.completed}/{report.total}
              </strong>
              <small>
                {percent(report.completion_rate)} · {report.unrecorded} sin marca
              </small>
            </div>
            <div className={s.summaryCard}>
              <span>Actividad física</span>
              <strong>{report.exercise_minutes} min</strong>
              <small>
                {report.exercise_days} {report.exercise_days === 1 ? 'día' : 'días'} con actividad
                registrada
              </small>
            </div>
            <div className={s.summaryCard}>
              <span>Sueño medio registrado</span>
              <strong>
                {report.sleep_hours_average === null ? '—' : report.sleep_hours_average + ' h'}
              </strong>
              <small>{report.sleep_records} registros</small>
            </div>
          </div>
          <p>
            {report.previous_rate === null
              ? 'Todavía no hay un mes anterior registrado para comparar.'
              : `Mes anterior: ${percent(report.previous_rate)} de tareas marcadas. Mes seleccionado: ${percent(report.completion_rate)}.`}
          </p>
          <h3>Por área</h3>
          {report.categories
            .filter((area) => area.total > 0)
            .map((area) => (
              <div className={s.reportBar} key={area.category}>
                <span>{agendaCategories[area.category].label}</span>
                <progress
                  max={area.total}
                  value={area.completed}
                  aria-label={'Tareas completadas de ' + agendaCategories[area.category].label}
                />
                <span>
                  {area.completed}/{area.total}
                </span>
              </div>
            ))}
          <details className={s.history}>
            <summary>Hábitos y tareas del mes ({report.habits.length})</summary>
            {report.habits.map((habit) => (
              <div key={habit.task_id} className={s.row}>
                <div className={s.rowBody}>
                  <h3>{habit.title}</h3>
                  <p>
                    {agendaCategories[habit.category].label} · {habit.completed}/{habit.total}{' '}
                    marcadas
                  </p>
                </div>
              </div>
            ))}
          </details>
          <details className={s.history}>
            <summary>
              Historial del mes ({report.records.length}
              {report.truncated ? '+' : ''})
            </summary>
            {report.records.map((record) => (
              <div key={record.task_id + record.scheduled_on} className={s.row}>
                <div className={s.rowBody}>
                  <h3>{record.title}</h3>
                  <p>
                    {agendaDayLabel(record.scheduled_on)} ·{' '}
                    {record.status === 'done'
                      ? 'Completada'
                      : record.status === 'cancelled'
                        ? 'Retirada'
                        : 'Sin marcar'}
                    {record.completed_at
                      ? ' · Registrada ' + agendaLocal(record.completed_at).replace('T', ' ')
                      : ''}
                    {record.minutes !== null ? ' · ' + record.minutes + ' min' : ''}
                  </p>
                </div>
              </div>
            ))}
            {report.truncated && (
              <p>
                Se muestran los últimos 2000 registros. Los totales incluyen el informe completo.
              </p>
            )}
          </details>
          <p className={s.fieldHint}>
            El historial conserva las tareas retiradas y los meses anteriores. Elegir una sola
            mejora para el próximo mes facilita comparar tus avances.
          </p>
        </>
      )}
    </section>
  );
}
