'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { Field } from './AgendaForms';
import s from './Agenda.module.css';
type Result = { isFinal: boolean; [index: number]: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function AgendaVoiceText({
  value,
  onChange,
  onActiveChange,
  label = 'Nueva nota',
  name = 'entry',
}: {
  value: string;
  onChange: (value: string) => void;
  onActiveChange: (value: boolean) => void;
  label?: string;
  name?: string;
}) {
  const [supported, setSupported] = useState(false),
    [active, setActive] = useState(false),
    [message, setMessage] = useState('');
  const recognition = useRef<Recognition | null>(null),
    textRef = useRef(value),
    changeRef = useRef(onChange),
    activeRef = useRef(onActiveChange),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  textRef.current = value;
  changeRef.current = onChange;
  activeRef.current = onActiveChange;
  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  function setListening(next: boolean) {
    setActive(next);
    activeRef.current(next);
  }
  useEffect(() => {
    const speech = window as SpeechWindow;
    setSupported(Boolean(speech.SpeechRecognition || speech.webkitSpeechRecognition));
    const hidden = () => {
      if (document.hidden) recognition.current?.abort();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      clearTimer();
      const current = recognition.current;
      recognition.current = null;
      if (current) {
        current.onend = null;
        current.onerror = null;
        current.onresult = null;
        current.abort();
      }
    };
  }, []);
  function stop() {
    const current = recognition.current;
    if (!current) return;
    clearTimer();
    setMessage('Terminando el dictado…');
    try {
      current.stop();
    } catch {
      current.abort();
    }
    timer.current = setTimeout(() => {
      if (recognition.current === current) {
        current.abort();
        recognition.current = null;
        setListening(false);
        setMessage('El dictado terminó. Revisa el texto antes de guardar.');
      }
    }, 5000);
  }
  function start() {
    const speech = window as SpeechWindow,
      Constructor = speech.SpeechRecognition || speech.webkitSpeechRecognition;
    if (!Constructor) return;
    let current: Recognition;
    try {
      current = new Constructor();
    } catch {
      setMessage('No se pudo iniciar. Puedes usar el micrófono del teclado de Android.');
      return;
    }
    const base = textRef.current.trimEnd();
    recognition.current = current;
    current.lang = 'es-CL';
    current.continuous = false;
    current.interimResults = true;
    current.maxAlternatives = 1;
    current.onresult = (event) => {
      if (recognition.current !== current) return;
      const words = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      const next = base + (base && words ? '\n' : '') + words;
      textRef.current = next;
      changeRef.current(next);
      if (next.length > 2000) {
        setMessage(
          'El texto superó 2.000 caracteres. Se conserva para que lo acortes antes de guardar.',
        );
        current.abort();
      }
    };
    current.onerror = (event) => {
      if (recognition.current !== current) return;
      const messages: Record<string, string> = {
        'not-allowed':
          'El micrófono no tiene permiso. Habilítalo para SERGOD en Chrome o usa el micrófono del teclado de Android.',
        'service-not-allowed':
          'El servicio de voz no está disponible. Usa el micrófono del teclado de Android o escribe.',
        'audio-capture':
          'No se detectó un micrófono disponible. Revisa que otra app no lo esté usando.',
        network: 'El servicio de voz necesita conexión. El texto que ya apareció se conserva.',
        'no-speech': 'No se detectó voz. Puedes intentar otra vez; tu texto se conserva.',
      };
      if (event.error !== 'aborted')
        setMessage(
          messages[event.error] ||
            'El dictado se interrumpió. Tu texto se conserva para revisarlo.',
        );
      else
        setMessage((previous) =>
          previous === 'Escuchando…' || previous === 'Terminando el dictado…'
            ? 'Dictado detenido. Revisa el texto antes de guardarlo.'
            : previous,
        );
      clearTimer();
      recognition.current = null;
      current.abort();
      setListening(false);
    };
    current.onend = () => {
      if (recognition.current !== current) return;
      recognition.current = null;
      clearTimer();
      setListening(false);
      setMessage((previous) =>
        previous === 'Escuchando…' || previous === 'Terminando el dictado…'
          ? 'Revisa y corrige el texto antes de guardarlo.'
          : previous,
      );
    };
    setMessage('Escuchando…');
    setListening(true);
    try {
      current.start();
      timer.current = setTimeout(stop, 90000);
    } catch {
      recognition.current = null;
      setListening(false);
      setMessage('No se pudo iniciar el dictado. Usa el micrófono del teclado o escribe.');
    }
  }
  return (
    <>
      <div className={s.voiceToolbar}>
        {supported ? (
          <button
            type="button"
            className="admin-button secondary"
            aria-pressed={active}
            onClick={active ? stop : start}
          >
            {active ? <Square size={16} /> : <Mic size={16} />}{' '}
            {active ? 'Terminar dictado' : 'Dictar en español'}
          </button>
        ) : (
          <p className={s.fieldHint}>Puedes escribir o usar el micrófono del teclado de Android.</p>
        )}
        {message && (
          <p role="status" className={s.fieldHint}>
            {message}
          </p>
        )}
      </div>
      <Field label={label}>
        <textarea
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          readOnly={active}
          required
          maxLength={2000}
          rows={4}
          placeholder="Cuenta qué hiciste, a qué hora y qué cambió en tu día…"
        />
      </Field>
      <p className={s.fieldHint}>
        SERGOD guarda solo el texto al pulsar Guardar. El navegador puede usar su servicio de voz
        para transcribir. {value.length}/2.000 caracteres.
      </p>
    </>
  );
}
