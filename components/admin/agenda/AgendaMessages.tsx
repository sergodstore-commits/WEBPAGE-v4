'use client';
import { useRef, useEffect, useState } from 'react';
import { Copy, Download, Edit3, Plus, Share2, Trash2 } from 'lucide-react';
import { api } from '@/lib/client';
import type { AgendaTemplate, AgendaView } from '@/lib/agenda';
import { AgendaForm, Field, Modal, text, type SendAgenda } from './AgendaForms';
import s from './Agenda.module.css';
const photo = (id: string) => `/api/admin/agenda/photos/${id}`;
export function AgendaMessages({
  data,
  send,
  busy,
  notify,
}: {
  data: AgendaView;
  send: SendAgenda;
  busy: boolean;
  notify: (v: string) => void;
}) {
  const [selected, setSelected] = useState(''),
    [edit, setEditValue] = useState<AgendaTemplate | true | null>(null),
    [files, setFiles] = useState<File[]>([]),
    [sharing, setSharing] = useState(false);
  const editRevision = useRef(data.revision);
  function setEdit(next: AgendaTemplate | true | null) {
    if (next && !edit) editRevision.current = data.revision;
    setEditValue(next);
  }
  const item = data.templates.find((t) => t.id === selected) || data.templates[0];
  useEffect(() => {
    let active = true;
    setFiles([]);
    if (item?.photo_ids.length)
      void Promise.all(
        item.photo_ids.map(async (id, i) => {
          const r = await fetch(photo(id), { cache: 'no-store' });
          if (!r.ok) throw Error();
          return new File([await r.blob()], `foto-${i + 1}.webp`, { type: 'image/webp' });
        }),
      )
        .then((f) => {
          if (active) setFiles(f);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [item?.photo_ids.join(',')]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(item.text);
      notify('Texto copiado.');
    } catch {
      notify('No se pudo copiar. Puedes seleccionar el texto y copiarlo manualmente.');
    }
  }
  async function share() {
    setSharing(true);
    try {
      if (
        files.length === item.photo_ids.length &&
        files.length &&
        navigator.canShare?.({ files })
      ) {
        await navigator.share({ text: item.text, files });
      } else if (navigator.share) {
        await navigator.share({ text: item.text });
        if (item.photo_ids.length)
          notify(
            'Este dispositivo compartió el texto. Descarga las fotos para adjuntarlas por separado.',
          );
      } else notify('Usa «Copiar texto» y descarga las fotos para enviarlas desde tu aplicación.');
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        notify('No se pudo compartir. Usa copiar texto y descargar fotos.');
    } finally {
      setSharing(false);
    }
  }
  return (
    <>
      <div className={s.twoColumns}>
        <section className={s.section}>
          <div className={s.sectionTitle}>
            <h2>Mis mensajes</h2>
            <button className="admin-button" onClick={() => setEdit(true)}>
              <Plus size={16} />
              Nuevo
            </button>
          </div>
          <div className={s.templateList}>
            {data.templates.map((t) => (
              <button
                key={t.id}
                className={s.templateChoice}
                aria-pressed={item?.id === t.id}
                onClick={() => setSelected(t.id)}
              >
                <span>{t.title}</span>
                <small>{t.photo_ids.length} fotos</small>
              </button>
            ))}
          </div>
          <details className={s.history}>
            <summary>Almacenamiento de fotos</summary>
            <p>
              Solo fotos reales. Se comprimen a WebP, hasta 200 KB cada una; límite total de 20 MB.
            </p>
            <button
              className="admin-button secondary"
              onClick={async () => {
                try {
                  await api('/admin/agenda/photos/cleanup', { method: 'POST' });
                  notify('Limpieza completada: se retiran fotos sin usar de más de un día.');
                } catch (e) {
                  notify(e instanceof Error ? e.message : 'No se pudo limpiar.');
                }
              }}
            >
              Limpiar fotos sin usar
            </button>
          </details>
        </section>
        <section className={s.section}>
          {item ? (
            <>
              <div className={s.sectionTitle}>
                <h2>{item.title}</h2>
                <button
                  className={s.iconButton}
                  aria-label="Editar mensaje"
                  onClick={() => setEdit(item)}
                >
                  <Edit3 size={17} />
                </button>
              </div>
              <div className={s.messageText}>{item.text}</div>
              {item.photo_ids.length > 0 && (
                <div className={s.photos}>
                  {item.photo_ids.map((id, i) => (
                    <div key={id} className={s.photoItem}>
                      <img
                        src={photo(id)}
                        alt={`Foto real ${i + 1} de ${item.title}`}
                        loading="lazy"
                      />
                      <a href={photo(id) + '?download=1'} download>
                        <Download size={13} /> Descargar foto {i + 1}
                      </a>
                    </div>
                  ))}
                </div>
              )}
              <div className={s.paymentActions}>
                <button className="admin-button" onClick={() => void copy()}>
                  <Copy size={16} />
                  Copiar texto
                </button>
                <button
                  className="admin-button secondary"
                  disabled={sharing}
                  onClick={() => void share()}
                >
                  <Share2 size={16} />
                  Compartir
                </button>
              </div>
            </>
          ) : (
            <p className={s.empty}>Crea una plantilla para tener el texto y las fotos a mano.</p>
          )}
        </section>
      </div>
      {edit && (
        <TemplateEditor
          revision={editRevision.current}
          value={edit === true ? null : edit}
          send={send}
          busy={busy}
          close={() => setEdit(null)}
        />
      )}
    </>
  );
}
function TemplateEditor({
  revision,
  value,
  send,
  busy,
  close,
}: {
  revision: number;
  value: AgendaTemplate | null;
  send: SendAgenda;
  busy: boolean;
  close: () => void;
}) {
  const [photos, setPhotos] = useState(value?.photo_ids || []),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState('');
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    if (photos.length + files.length > 8) {
      setError('Máximo 8 fotos por mensaje.');
      return;
    }
    setUploading(true);
    setError('');
    const added: string[] = [];
    try {
      for (const file of Array.from(files)) {
        const f = new FormData();
        f.set('file', file);
        const result = await api<{ id: string }>('/admin/agenda/photos', {
          method: 'POST',
          body: f,
        });
        added.push(result.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la foto.');
    } finally {
      setPhotos((old) => [...old, ...added]);
      setUploading(false);
    }
  }
  return (
    <Modal
      title={value ? 'Editar mensaje' : 'Nuevo mensaje'}
      close={() => {
        if (!uploading) close();
      }}
    >
      <AgendaForm
        revision={revision}
        busy={busy || uploading}
        close={close}
        save={(f, expectedRevision) =>
          send(
            {
              type: 'template.save',
              value: {
                ...(value ? { id: value.id } : {}),
                title: text(f, 'title'),
                text: text(f, 'text'),
                photo_ids: photos,
              },
            },
            expectedRevision,
          )
        }
      >
        <Field label="Título del mensaje">
          <input name="title" required maxLength={160} defaultValue={value?.title} />
        </Field>
        <Field label="Texto del mensaje">
          <textarea
            name="text"
            required
            maxLength={12000}
            style={{ minHeight: 210 }}
            defaultValue={value?.text}
          />
        </Field>
        <Field label="Añadir fotos reales">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = '';
            }}
          />
        </Field>
        <p className={s.fieldHint}>
          {uploading
            ? 'Comprimiendo y guardando…'
            : 'Hasta 8 fotos, de 4 MB como máximo antes de comprimir. Las fotos no se publican en la tienda.'}
        </p>
        {error && (
          <p className={s.formError} role="alert">
            {error}
          </p>
        )}
        <div className={s.photos}>
          {photos.map((id, i) => (
            <div className={s.photoItem} key={id}>
              <img src={photo(id)} alt={`Foto adjunta ${i + 1}`} />
              <button
                type="button"
                aria-label={`Quitar foto ${i + 1}`}
                onClick={() => setPhotos((list) => list.filter((p) => p !== id))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <p className={s.fieldHint}>
          Al quitar una foto se retira de este mensaje. «Limpiar fotos sin usar» libera su espacio
          después de un día.
        </p>
        {value && (
          <button
            className="admin-button secondary"
            type="button"
            onClick={async () => {
              if (
                confirm('¿Eliminar este mensaje?') &&
                (await send({ type: 'template.delete', id: value.id }))
              )
                close();
            }}
          >
            <Trash2 size={16} />
            Eliminar mensaje
          </button>
        )}
      </AgendaForm>
    </Modal>
  );
}
