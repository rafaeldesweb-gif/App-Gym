import { Camera, Check, ChevronLeft, ChevronRight, CircleAlert, CirclePlay, Flag, Image, MessageCircle, Mic, Paperclip, Pause, Play, Plus, Search, Send, Square, Trash2, Type, X } from 'lucide-react';
import { Fragment, type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Refresh, useAction } from './actions';
import { ApiError, api, formatDate, messageOf, write } from './api';
import type { DashboardData, MessageContact, MessageItem, Story, User } from './types';
import { Empty, Feedback, Loading, Panel, UserAvatar } from './ui';

export function Notices({ data, user, refresh }: { data: DashboardData; user: User; refresh: Refresh }) {
  return <Messages user={user} timezone={data.site.timezone} refresh={refresh} />;
}

const maxRecordingMs = 120_000;
const waveformHeights = [32,48,68,42,76,58,88,52,72,94,64,82,44,70,98,58,76,46,84,62,92,50,73,39,67,86,54,78,47,63,90,56];

function recordingTime(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
}

function messagesChanged(current: MessageItem[], next: MessageItem[]) {
  if (current.length !== next.length) return true;
  return current.some((message, index) => {
    const other = next[index];
    return !other || message.id !== other.id || message.delivered !== other.delivered || message.read !== other.read || message.text !== other.text || message.mediaUrl !== other.mediaUrl;
  });
}

function Messages({ user, timezone, refresh }: { user: User; timezone: string; refresh: Refresh }) {
  const { busy, error, run } = useAction();
  const [contacts, setContacts] = useState<MessageContact[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberSearchOpen, setMemberSearchOpen] = useState(false);
  const [conversation, setConversation] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordingPaused, setRecordingPaused] = useState(false);
  const [recordingElapsed, setRecordingElapsed] = useState(0);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [localError, setLocalError] = useState('');
  const [expandedImage, setExpandedImage] = useState<{ src: string; alt: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageDialog = useRef<HTMLDialogElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recordingStopResolve = useRef<((file: File | null) => void) | null>(null);
  const recordingStartedAt = useRef(0);
  const recordingPausedAt = useRef(0);

  const loadContacts = useCallback(async () => {
    const result = await api<{ contacts: MessageContact[] }>('/messages/contacts');
    setContacts(result.contacts);
    setSelectedId(current => current && result.contacts.some(contact => contact.id === current) ? current : result.contacts[0]?.id ?? '');
  }, []);

  const loadConversation = useCallback(async (contactId: string, silent = false) => {
    if (!contactId) { setConversation([]); return; }
    if (!silent) setLoadingConversation(true);
    try {
      const result = await api<{ messages: MessageItem[] }>(`/messages?with=${encodeURIComponent(contactId)}`);
      setConversation(current => messagesChanged(current, result.messages) ? result.messages : current);
      if (!silent) {
        await loadContacts();
        await refresh();
      }
    } finally { if (!silent) setLoadingConversation(false); }
  }, [loadContacts, refresh]);

  useEffect(() => {
    void loadContacts().catch(issue => setLocalError(messageOf(issue))).finally(() => setLoadingContacts(false));
  }, [loadContacts]);

  useEffect(() => {
    if (selectedRecipients.length) { setConversation([]); return; }
    void loadConversation(selectedId).catch(issue => setLocalError(messageOf(issue)));
  }, [loadConversation, selectedId, selectedRecipients.length]);

  /* El sondeo de la conversación baja de 2 s a 6 s y se detiene mientras la
     pestaña está oculta; al volver a la vista se consulta de inmediato. */
  useEffect(() => {
    if (!selectedId || selectedRecipients.length) return undefined;
    const poll = () => void loadConversation(selectedId, true).catch(issue => setLocalError(messageOf(issue)));
    let timer = window.setInterval(poll, 6000);
    const sync = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      poll();
      timer = window.setInterval(poll, 6000);
    };
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [loadConversation, selectedId, selectedRecipients.length]);

  useEffect(() => {
    const dialog = imageDialog.current;
    if (expandedImage && dialog && !dialog.open) dialog.showModal();
    if (!expandedImage && dialog?.open) dialog.close();
  }, [expandedImage]);

  useEffect(() => () => {
    recorder.current?.stop();
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = window.setInterval(() => {
      if (recordingPaused) return;
      const elapsed = Math.min(maxRecordingMs, Date.now() - recordingStartedAt.current);
      setRecordingElapsed(elapsed);
      if (elapsed >= maxRecordingMs && recorder.current?.state === 'recording') recorder.current.stop();
    }, 100);
    return () => window.clearInterval(timer);
  }, [recording, recordingPaused]);

  const selected = contacts.find(contact => contact.id === selectedId);
  const isMember = user.role === 'Usuario';
  const staffContacts = contacts.filter(contact => contact.role !== 'Usuario');
  const userContacts = contacts.filter(contact => contact.role === 'Usuario');
  const normalizedMemberSearch = memberSearch.trim().toLocaleLowerCase('es');
  const filteredUserContacts = userContacts.filter(contact => !normalizedMemberSearch || contact.name.toLocaleLowerCase('es').includes(normalizedMemberSearch));
  const selectedRecipientContacts = contacts.filter(contact => selectedRecipients.includes(contact.id));
  const broadcast = user.role !== 'Usuario' && selectedRecipients.length > 0;

  function chooseContact(contact: MessageContact) {
    const canSelectForBroadcast=user.role!=='Usuario'&&user.role!=='Superadmin'&&contact.role==='Usuario';
    if (canSelectForBroadcast) {
      setSelectedRecipients(current=>current.includes(contact.id)?current.filter(id=>id!==contact.id):[...current,contact.id]);
    } else {
      setSelectedRecipients([]);
      setSelectedId(contact.id);
    }
    setMemberSearch('');
    setMemberSearchOpen(false);
  }

  function chooseAllContacts() {
    setSelectedRecipients(contacts.map(contact => contact.id));
    setMemberSearch('');
    setMemberSearchOpen(false);
  }

  function contactButton(contact: MessageContact) {
    const recipientSelected=broadcast&&selectedRecipients.includes(contact.id);
    const selectedForConversation=!broadcast&&contact.id===selectedId;
    return <button key={contact.id} type="button" className={`messages-contact${recipientSelected||selectedForConversation ? ' messages-contact--selected' : ''}${recipientSelected ? ' messages-contact--recipient' : ''}`} aria-pressed={recipientSelected||selectedForConversation} onClick={() => {
      chooseContact(contact);
    }}><UserAvatar name={contact.name} url={contact.avatarUrl} /><span><strong>{contact.name}</strong>{contact.role!=='Usuario'&&<small>{contact.role}</small>}</span>{contact.unread > 0 && <b className="messages-unread" aria-label={`${contact.unread} mensajes sin leer`}>{contact.unread}</b>}{recipientSelected&&<X size={14} aria-hidden="true" />}</button>;
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('audio/')) {
      setLocalError('Selecciona una imagen o un audio.');
      return;
    }
    setLocalError('');
    setAttachment(file);
  }

  function stopRecordingAndGetFile() {
    const current = recorder.current;
    if (!current) return Promise.resolve(attachment);
    return new Promise<File | null>(resolve => {
      recordingStopResolve.current = resolve;
      if (current.state === 'inactive') {
        recordingStopResolve.current = null;
        resolve(attachment);
      } else current.stop();
    });
  }

  async function toggleRecording() {
    if (recorder.current) { await stopRecordingAndGetFile(); return; }
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('La grabación de audio no está disponible en este dispositivo.');
      const source = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ['audio/ogg;codecs=opus','audio/ogg','audio/webm;codecs=opus','audio/webm'].find(type => MediaRecorder.isTypeSupported(type)) ?? '';
      const current = new MediaRecorder(source, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      current.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      current.onstop = () => {
        const type = (current.mimeType || mimeType || 'audio/ogg').split(';')[0];
        const extension = type === 'audio/ogg' ? 'ogg' : 'webm';
        const file = new File([new Blob(chunks, { type })], `grabacion-${Date.now()}.${extension}`, { type });
        setAttachment(file);
        source.getTracks().forEach(track => track.stop());
        stream.current = null;
        recorder.current = null;
        setRecording(false);
        setRecordingPaused(false);
        recordingPausedAt.current = 0;
        recordingStopResolve.current?.(file);
        recordingStopResolve.current = null;
      };
      current.start();
      stream.current = source;
      recorder.current = current;
      recordingStartedAt.current = Date.now();
      recordingPausedAt.current = 0;
      setRecordingElapsed(0);
      setRecordingPaused(false);
      setRecording(true);
      setLocalError('');
    } catch (issue) { setLocalError(messageOf(issue)); }
  }

  function toggleRecordingPause() {
    const current = recorder.current;
    if (!current) return;
    if (current.state === 'recording') {
      current.pause();
      recordingPausedAt.current = Date.now();
      setRecordingPaused(true);
    } else if (current.state === 'paused') {
      current.resume();
      recordingStartedAt.current += Date.now() - recordingPausedAt.current;
      recordingPausedAt.current = 0;
      setRecordingPaused(false);
    }
  }

  function cancelRecording() {
    const current = recorder.current;
    if (current) {
      current.onstop = null;
      if (current.state !== 'inactive') current.stop();
    }
    stream.current?.getTracks().forEach(track => track.stop());
    recorder.current = null;
    stream.current = null;
    recordingStopResolve.current?.(null);
    recordingStopResolve.current = null;
    recordingPausedAt.current = 0;
    setRecording(false);
    setRecordingPaused(false);
    setRecordingElapsed(0);
    setAttachment(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = recorder.current ? await stopRecordingAndGetFile() : attachment;
    const recipientIds=broadcast?selectedRecipients:selectedId?[selectedId]:[];
    if (!recipientIds.length || (!file && !draft.trim())) return;
    const textValue = draft.trim();
    const ok = await run('send', async () => {
      if (file) {
        const body = new FormData();
        if (broadcast) body.set('recipientIds', JSON.stringify(recipientIds)); else body.set('recipientId', recipientIds[0]);
        body.set('caption', textValue);
        body.set('media', file);
        await api('/messages/media', { method: 'POST', body });
      } else await write('/messages', broadcast ? { recipientIds, text: textValue } : { recipientId: recipientIds[0], text: textValue });
      setDraft('');
      setAttachment(null);
      setSelectedRecipients([]);
      if (fileInput.current) fileInput.current.value = '';
      await loadConversation(selectedId);
      await loadContacts();
    }, '');
    if (!ok) return;
  }

  function renderConversationMessage(item: MessageItem, index: number) {
    const day=formatDate(item.at, timezone);
    const previousDay=index>0?formatDate(conversation[index-1].at,timezone):'';
    const showDay=day!==previousDay;
    return <Fragment key={item.id}>{showDay && <div className="message-day-separator" role="separator"><span>{day}</span></div>}<article className={`message-bubble message-bubble--${item.kind}${item.senderId === user.id ? ' message-bubble--mine' : ''}`}><div className="message-bubble-author">{item.senderId === user.id ? 'Tú' : item.senderName}</div>{item.kind === 'image' && item.mediaUrl && <button className="message-image-button" type="button" aria-label="Ampliar imagen" onClick={() => setExpandedImage({src:item.mediaUrl!,alt:item.text || `Imagen enviada por ${item.senderName}`})}><img src={item.mediaUrl} alt={item.text || `Imagen enviada por ${item.senderName}`} /></button>}{item.kind === 'audio' && item.mediaUrl && <audio controls preload="metadata" src={item.mediaUrl} />}{item.text && <p>{item.text}</p>}<div className="message-bubble-meta"><time dateTime={item.at}>{formatDate(item.at, timezone, true)}</time>{item.senderId === user.id && <span className={`message-status${item.read ? ' message-status--read' : ''}`} aria-label={item.read ? 'Mensaje leído' : item.delivered ? 'Mensaje recibido' : 'Mensaje enviado'} title={item.read ? 'Leído' : item.delivered ? 'Recibido' : 'Enviado'}><Check size={14} aria-hidden="true" />{item.delivered && <Check size={14} aria-hidden="true" />}</span>}</div></article></Fragment>;
  }

  const memberSearchControl = <div className="messages-member-search"><Search size={14} aria-hidden="true" /><input type="search" aria-label="Buscar socios" aria-controls="messages-member-search-results" aria-expanded={memberSearchOpen} aria-autocomplete="list" placeholder="Buscar socio" value={memberSearch} onChange={event => { setMemberSearch(event.currentTarget.value); setMemberSearchOpen(true); }} onFocus={() => setMemberSearchOpen(true)} onBlur={() => window.setTimeout(() => setMemberSearchOpen(false), 120)} />{memberSearchOpen && (filteredUserContacts.length > 0 || user.role==='Superadmin' && !normalizedMemberSearch) && <div id="messages-member-search-results" className="messages-member-search-menu" role="listbox" aria-label="Socios encontrados">{user.role==='Superadmin' && !normalizedMemberSearch && <button type="button" role="option" aria-selected={selectedRecipients.length===contacts.length} onMouseDown={event => event.preventDefault()} onClick={chooseAllContacts}><span className="messages-member-search-option-label">Todos los contactos de la sede</span></button>}{filteredUserContacts.map(contact => <button key={contact.id} type="button" role="option" aria-selected={selectedRecipients.includes(contact.id)} onMouseDown={event => event.preventDefault()} onClick={() => chooseContact(contact)}><UserAvatar name={contact.name} url={contact.avatarUrl} /><span><strong>{contact.name}</strong><small>Usuario</small></span></button>)}</div>}</div>;

  return <><Panel className="messages-panel" title="Mensajes" action={<><MessageCircle size={22} aria-hidden="true" />{!isMember && memberSearchControl}</>}>
    <p className="muted messages-help">Envía texto, imágenes o audios a los contactos autorizados de tu sede. Las conversaciones se conservan y no se pueden borrar.</p>
    <Feedback text={localError} error /><Feedback text={error} error />
    {loadingContacts ? <Loading label="Cargando contactos…" /> : !contacts.length ? <Empty>No hay contactos autorizados para iniciar una conversación.</Empty> : <div className="messages-layout">
      <aside className="messages-contacts" aria-label="Contactos de mensajes">
        <div className="messages-contacts-heading"><h3>Contactos</h3></div>
        <div className={`messages-contact-list${isMember ? ' messages-contact-list--member' : ''}`}><div className="messages-contact-group messages-contact-group--staff"><h4>Roles de la sede</h4>{staffContacts.map(contactButton)}</div>{!isMember && filteredUserContacts.length > 0 && <div className="messages-contact-group messages-contact-group--users"><h4>Usuarios</h4>{filteredUserContacts.map(contactButton)}</div>}</div>
      </aside>
      <section className="messages-conversation" aria-label={broadcast ? `Nuevo mensaje para ${selectedRecipients.length} destinatarios` : selected ? `Conversación con ${selected.name}` : 'Conversación'}>
        {(selected||broadcast) ? <>{broadcast && <div className="messages-selected-recipients" aria-label="Destinatarios seleccionados"><strong>Para:</strong><div className="messages-recipient-chips">{selectedRecipientContacts.map(contact=><button key={contact.id} type="button" className="messages-recipient-chip" aria-label={`Quitar a ${contact.name}`} onClick={() => setSelectedRecipients(current=>current.filter(id=>id!==contact.id))}><UserAvatar name={contact.name} url={contact.avatarUrl} /><span>{contact.name}</span><X size={14} aria-hidden="true" /></button>)}</div></div>}{broadcast ? <header className="messages-conversation-heading messages-broadcast-heading"><MessageCircle size={22} aria-hidden="true" /><div><h3>Nuevo mensaje</h3><span>{selectedRecipients.length} destinatarios seleccionados</span></div></header> : <header className="messages-conversation-heading"><UserAvatar name={selected!.name} url={selected!.avatarUrl} /><div><h3>{selected!.name}</h3><span>{selected!.role}</span></div></header>}
          <div className="messages-thread" aria-live="polite">{broadcast ? <p className="messages-broadcast-info">El mismo mensaje se enviará a todos los destinatarios seleccionados.</p> : loadingConversation ? <Loading label="Cargando conversación…" /> : conversation.length ? conversation.map(renderConversationMessage) : <Empty>Aún no hay mensajes. Inicia la conversación.</Empty>}</div>
      <form className="messages-composer" onSubmit={submit}><label className="sr-only" htmlFor="message-text">Mensaje</label><textarea id="message-text" value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} rows={2} placeholder={attachment ? 'Descripción opcional del archivo' : 'Escribe un mensaje…'} />{recording && <div className="audio-recording-progress" aria-label="Progreso de la grabación"><div className="audio-recording-main"><button className="audio-recording-action" type="button" aria-label="Cancelar grabación" onClick={cancelRecording}><Trash2 size={18} aria-hidden="true" /></button><span className="audio-recording-dot" aria-hidden="true" /><time>{recordingTime(recordingElapsed)}</time><div className={`audio-waveform${recordingPaused ? ' audio-waveform--paused' : ''}`} aria-hidden="true">{waveformHeights.map((height,index)=><span key={index} style={{height:`${height}%`}} />)}</div><button className="audio-recording-action" type="button" aria-label={recordingPaused ? 'Reanudar grabación' : 'Pausar grabación'} onClick={toggleRecordingPause}>{recordingPaused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}</button><span className="audio-recording-speed" aria-label="Velocidad de grabación 1x">1x</span></div><div className="audio-recording-track" role="progressbar" aria-label="Tiempo grabado" aria-valuemin={0} aria-valuemax={maxRecordingMs / 1000} aria-valuenow={Math.floor(recordingElapsed / 1000)}><span style={{width:`${Math.min(100,recordingElapsed / maxRecordingMs * 100)}%`}} /></div></div>}<div className="messages-composer-actions"><input ref={fileInput} className="messages-file-input" type="file" accept="image/jpeg,image/png,image/webp,audio/webm,audio/ogg,audio/mpeg,audio/mp4,audio/wav" onChange={chooseFile} /><button className="button button--outline button--small messages-icon-button" type="button" aria-label="Adjuntar" title="Adjuntar" onClick={() => fileInput.current?.click()} disabled={!!busy || recording}><Paperclip size={16} aria-hidden="true" /><span className="sr-only">Adjuntar</span></button>{!attachment && <button className={`button button--outline button--small messages-icon-button${recording ? ' message-recording' : ''}`} type="button" aria-label={recording ? 'Detener grabación' : 'Grabar audio'} title={recording ? 'Detener grabación' : 'Grabar audio'} onClick={() => void toggleRecording()} disabled={!!busy}>{recording ? <><Square size={16} aria-hidden="true" /><span className="sr-only">Detener grabación</span></> : <><Mic size={16} aria-hidden="true" /><span className="sr-only">Grabar audio</span></>}</button>}{attachment && <span className="messages-attachment" title={attachment.name}>{attachment.name}</span>}<button className="button button--primary button--small" type="submit" disabled={!!busy || (!draft.trim() && !attachment && !recording)}><Send size={16} aria-hidden="true" />{busy ? 'Enviando…' : 'Enviar'}</button></div></form>
        </> : <Empty>Selecciona un contacto para ver la conversación.</Empty>}
      </section>
    </div>}
  </Panel><dialog ref={imageDialog} className="message-image-dialog" aria-label="Imagen ampliada" onClose={() => setExpandedImage(null)}>
    {expandedImage && <div className="message-image-dialog-content"><button className="icon-button message-image-dialog-close" type="button" aria-label="Cerrar imagen" onClick={() => imageDialog.current?.close()}><X size={22} aria-hidden="true" /></button><img className="message-image-dialog-image" src={expandedImage.src} alt={expandedImage.alt} /></div>}
  </dialog></>;
}

type StoryGroup = { id: string; author: string; stories: Story[] };

function segmentedRing(count: number) {
  if (count < 2) return 'var(--teal)';
  const step = 360 / count;
  const gap = Math.min(5, step / 3);
  const stops = Array.from({ length: count }, (_, index) => {
    const start = index * step;
    const end = (index + 1) * step;
    return `var(--teal) ${start}deg ${end - gap}deg, transparent ${end - gap}deg ${end}deg`;
  });
  return `conic-gradient(${stops.join(',')})`;
}

function groupStories(stories: Story[]) {
  const grouped = new Map<string, StoryGroup>();
  for (const story of stories) {
    const id = story.authorId ?? `${story.author}:${story.mine ? 'mine' : 'other'}`;
    const group = grouped.get(id) ?? { id, author: story.author, stories: [] };
    group.stories.push(story);
    grouped.set(id, group);
  }
  return [...grouped.values()]
    .map(group => ({ ...group, stories: group.stories.sort((a, b) => a.at.localeCompare(b.at)) }))
    .sort((a, b) => b.stories[b.stories.length - 1].at.localeCompare(a.stories[a.stories.length - 1].at));
}

function StoryPreview({ group, selected, onSelect }: { group: StoryGroup; selected: boolean; onSelect: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState(false);
  const story = group.stories[group.stories.length - 1];
  const image = !story.hidden && (story.kind === 'image' || story.kind.startsWith('image/'));
  const textStory = story.kind === 'text';

  useEffect(() => {
    if (!image) return;
    const element = button.current;
    if (!element) return;
    const controller = new AbortController();
    const load = () => {
      void api<{ url: string }>(`/stories/${story.id}/access`, { signal: controller.signal })
        .then(result => {
          if (!result.url.startsWith(`/api/v1/stories/${story.id}/media?grant=`)) throw new Error('Dirección de historia no válida');
          if (!controller.signal.aborted) setPreview(result.url);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPreviewError(true);
        });
    };
    if (!('IntersectionObserver' in window)) {
      load();
      return () => controller.abort();
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, { rootMargin: '100px' });
    observer.observe(element);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [image, story.id]);

  return <div className="story-orbit-item" role="listitem">
    <button ref={button} className="story-orbit" type="button" aria-label={`Ver ${group.stories.length} ${group.stories.length === 1 ? 'historia' : 'historias'} de ${group.author}`} aria-pressed={selected} onClick={onSelect}>
      <span className="story-orbit-ring" style={{ background: story.hidden ? '#899995' : segmentedRing(group.stories.length) }}>
        <span className={`story-orbit-visual${previewError ? ' story-orbit-visual--error' : ''}${textStory ? ' story-orbit-visual--text' : ''}`}>
          {preview ? <img src={preview} alt="" onError={() => { setPreview(''); setPreviewError(true); }} /> : previewError ? <CircleAlert size={27} aria-hidden="true" /> : story.hidden ? <CircleAlert size={27} aria-hidden="true" /> : image ? <Image size={27} aria-hidden="true" /> : textStory ? <Type size={27} aria-hidden="true" /> : <CirclePlay size={29} aria-hidden="true" />}
        </span>
      </span>
      <span className="story-orbit-name">{group.author}</span>
      {previewError && <span className="sr-only">Vista previa no disponible</span>}
    </button>
  </div>;
}

function StoryViewer({ group, initialIndex, user, refresh, onClose }: { group: StoryGroup; initialIndex: number; user: User; refresh: Refresh; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initialIndex);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [report, setReport] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { busy, error, message, run } = useAction(refresh);
  const currentIndex = Math.min(index, group.stories.length - 1);
  const story = group.stories[currentIndex];
  const image = story?.kind === 'image' || story?.kind.startsWith('image/');
  const textStory = story?.kind === 'text';
  const own = story?.mine ?? story?.authorId === user.id;
  const moderator = user.role === 'Superadmin';

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);

  useEffect(() => {
    setMediaUrl('');
    setMediaError('');
    if (!story || story.hidden || textStory) return;
    const controller = new AbortController();
    void api<{ url: string }>(`/stories/${story.id}/access`, { signal: controller.signal })
      .then(result => {
        if (!result.url.startsWith(`/api/v1/stories/${story.id}/media?grant=`)) throw new Error('Dirección de historia no válida');
        if (!controller.signal.aborted) setMediaUrl(result.url);
      })
      .catch(issue => {
        if (!controller.signal.aborted) setMediaError(messageOf(issue));
      });
    return () => controller.abort();
  }, [story?.id, story?.hidden, textStory]);

  useEffect(() => {
    function move(event: KeyboardEvent) {
      if (event.key === 'ArrowRight') setIndex(current => Math.min(group.stories.length - 1, current + 1));
      if (event.key === 'ArrowLeft') setIndex(current => Math.max(0, current - 1));
    }
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, [group.stories.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason')).trim();
    if (story && await run('report', () => write(`/stories/${story.id}/report`, { reason }), 'Reporte enviado.')) setReport(false);
  }

  if (!story) return null;
  return <dialog ref={dialog} className="story-viewer" aria-labelledby="story-viewer-author" onClose={onClose}>
    <div className="story-viewer-top">
      <div className="story-progress" aria-label={`Historia ${currentIndex + 1} de ${group.stories.length}`}>
        {group.stories.map((item, segment) => <span key={item.id} className={`story-progress-segment${segment <= currentIndex ? ' story-progress-segment--seen' : ''}`} />)}
      </div>
      <div className="story-viewer-heading"><strong id="story-viewer-author">{group.author}</strong></div>
    </div>
    <div className="story-viewer-media">
      {currentIndex < group.stories.length - 1 && <button className="story-viewer-nav story-viewer-nav--next" type="button" aria-label="Siguiente historia" onClick={() => setIndex(currentIndex + 1)}><ChevronRight size={24} aria-hidden="true" /></button>}
      {story.hidden ? <p className="story-viewer-hidden">Esta historia está oculta.</p>
        : textStory ? <div className="story-viewer-text"><p>{story.caption}</p></div>
        : mediaError ? <Feedback text={mediaError} error />
          : mediaUrl ? image ? <img src={mediaUrl} alt={story.caption || `Fotografía de ${group.author}`} /> : <video src={mediaUrl} aria-label={story.caption || `Vídeo de ${group.author}`} controls playsInline preload="metadata" />
            : <Loading label="Cargando historia…" />}
    </div>
    {story.caption && !textStory && <p className="story-viewer-caption">{story.caption}</p>}
    <div className="story-viewer-actions">
      {own && (removing ? <button className="button button--danger story-viewer-action-icon" aria-label="Confirmar eliminación" title="Confirmar eliminación" disabled={!!busy} type="button" onClick={() => { if (story) void run('delete', () => write(`/stories/${story.id}`, undefined, 'DELETE')).then(removed => { if (removed) dialog.current?.close(); }); }}><Trash2 size={19} aria-hidden="true" /></button> : <button type="button" className="icon-button story-viewer-delete" aria-label="Eliminar historia" title="Eliminar historia" onClick={() => setRemoving(true)}><Trash2 size={19} aria-hidden="true" /></button>)}
      {!own && !story.hidden && <button type="button" className="link-button story-viewer-link" aria-expanded={report} onClick={() => setReport(!report)}><Flag size={16} aria-hidden="true" />Reportar</button>}
      {moderator && <button className="link-button story-viewer-link" type="button" disabled={!!busy} onClick={() => { if (story) void run('moderate', () => write(`/stories/${story.id}/moderate`, { hidden: !story.hidden }, 'PATCH'), story.hidden ? 'Historia restaurada.' : 'Historia ocultada.').then(updated => { if (updated) dialog.current?.close(); }); }}>{story.hidden ? 'Restaurar historia' : 'Ocultar historia'}</button>}
      <button className="icon-button story-viewer-close story-viewer-close--bottom" type="button" aria-label="Cerrar historia" title="Cerrar historia" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
    </div>
    {report && <form className="form story-viewer-report" onSubmit={submit}><label>Motivo del reporte<textarea name="reason" minLength={3} maxLength={400} required rows={2} /></label><button className="button button--lime" disabled={!!busy}>Enviar reporte</button></form>}
    <Feedback text={message} /><Feedback text={error} error />
  </dialog>;
}

export function HomeStories({ user, exampleImage }: { user: User | null; exampleImage?: string }) {
  const canView = !!user;
  const [data, setData] = useState<DashboardData>();
  const [error, setError] = useState('');
  const fetchDashboard = useCallback(async (signal?: AbortSignal) => {
    const result = await api<DashboardData>('/dashboard', { signal });
    setData(result);
    setError('');
  }, []);
  const handleError = useCallback((issue: unknown) => {
    setError(messageOf(issue));
    if (issue instanceof ApiError && issue.status === 401) window.dispatchEvent(new Event('app-gym-session-expired'));
  }, []);
  const refresh = useCallback(async () => { await fetchDashboard(); }, [fetchDashboard]);

  useEffect(() => {
    if (!canView) return;
    const controller = new AbortController();
    void fetchDashboard(controller.signal).catch(issue => {
      if (!controller.signal.aborted) handleError(issue);
    });
    return () => controller.abort();
  }, [canView, fetchDashboard, handleError, user?.id]);

  return <section className="landing-stories" aria-label="Historias de la sede">
    {!user ? <Panel title="Historias de la sede" className="landing-stories-access-card" interactiveHref="/acceso" interactiveLabel="Acceder para ver las historias"><div className="landing-stories-access-body"><div className="landing-story-copy"><p className="muted">Las historias se comparten con cuentas autorizadas de la sede.</p></div><div className="landing-story-example" aria-hidden="true"><span className="story-orbit-ring"><span className="story-orbit-visual">{exampleImage ? <img src={exampleImage} alt="" /> : <Camera size={27} />}</span></span><span className="story-orbit-name">Marcos Vega</span></div></div></Panel>
      : error ? <Panel title="Historias de la sede"><Feedback text={error} error /><button className="button button--outline" type="button" onClick={() => { void fetchDashboard().catch(handleError); }}>Volver a cargar</button></Panel>
        : data ? <Stories data={data} user={user} refresh={refresh} publishable={false} />
          : <Panel title="Historias de la sede"><Loading label="Cargando historias…" /></Panel>}
  </section>;
}

export function Stories({ data, user, refresh, publishable = true, bare = false }: { data: DashboardData; user: User; refresh: Refresh; publishable?: boolean; bare?: boolean }) {
  const { busy, message, error, run } = useAction(refresh);
  const [now, setNow] = useState(Date.now);
  const [viewer, setViewer] = useState<{ groupId: string; initialIndex: number } | null>(null);
  const carousel = useRef<HTMLDivElement>(null);
  const sourcePicker = useRef<HTMLDialogElement>(null);
  const textPicker = useRef<HTMLDialogElement>(null);
  const cameraPhotoPicker = useRef<HTMLInputElement>(null);
  const cameraVideoPicker = useRef<HTMLInputElement>(null);
  const galleryPicker = useRef<HTMLInputElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  useEffect(() => {
    const expiry = data.stories.reduce((minimum, story) => Math.min(minimum, Date.parse(story.expiresAt) > now ? Date.parse(story.expiresAt) : Infinity), Infinity);
    if (!Number.isFinite(expiry)) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.max(50, expiry - Date.now() + 50));
    return () => window.clearTimeout(id);
  }, [data.stories, now]);
  const updateScroll = useCallback(() => {
    const element = carousel.current;
    if (!element) return;
    setCanScrollLeft(element.scrollLeft > 1);
    setCanScrollRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
  }, []);
  useEffect(() => {
    const element = carousel.current;
    if (!element) return;
    updateScroll();
    element.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll);
    return () => {
      element.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, [data.stories, now, updateScroll]);

  async function publishFromPicker(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const body = new FormData();
    body.set('media', file);
    const published = await run('publish', () => api('/stories', { method: 'POST', body }), 'Historia publicada.');
    input.value = '';
    if (published) sourcePicker.current?.close();
  }

  async function publishText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get('text') ?? '').trim();
    const published = await run('publish-text', () => write('/stories/text', { text }), 'Historia de texto publicada.');
    if (published) {
      form.reset();
      textPicker.current?.close();
    }
  }

  const active = data.stories.filter(story => Date.parse(story.expiresAt) > now);
  const groups = groupStories(active);
  const selectedGroup = viewer ? groups.find(group => group.id === viewer.groupId) : undefined;
  const controls = groups.length > 0 && <div className="story-carousel-controls"><button className="story-carousel-control" type="button" aria-label="Historias anteriores" disabled={!canScrollLeft} onClick={() => scrollStories(-1)}><ChevronLeft size={20} aria-hidden="true" /></button><button className="story-carousel-control" type="button" aria-label="Más historias" disabled={!canScrollRight} onClick={() => scrollStories(1)}><ChevronRight size={20} aria-hidden="true" /></button></div>;
  const storyList = groups.length || bare ? <div className="story-carousel" role="list" aria-label="Historias recientes" ref={carousel}>
    {bare && <div className="story-orbit-item" role="listitem"><button className="story-orbit story-add" type="button" aria-label="Añadir historia" aria-haspopup="dialog" onClick={() => sourcePicker.current?.showModal()}><span className="story-orbit-ring story-add-ring"><span className="story-orbit-visual story-add-visual"><Plus size={27} aria-hidden="true" /></span></span><span className="story-orbit-name">Añadir historia</span></button></div>}
    {groups.map(group => <StoryPreview key={group.id} group={group} selected={group.id === viewer?.groupId} onSelect={() => setViewer({ groupId: group.id, initialIndex: 0 })} />)}
  </div> : <Empty>No hay historias activas. Cuando alguien de tu sede comparta una, aparecerá aquí.</Empty>;
  function scrollStories(direction: -1 | 1) {
    const element = carousel.current;
    if (!element) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    element.scrollBy({ left: direction * element.clientWidth * .75, behavior });
  }

  return <div className="page-stack">
    {publishable && <Panel title="Publicar una historia" action={<Camera size={22} aria-hidden="true" />}><button className="button button--primary story-open-picker" type="button" disabled={!!busy} onClick={() => sourcePicker.current?.showModal()}><Camera size={20} aria-hidden="true" />Añadir una historia</button></Panel>}
    {bare ? <section className="stories-bare" aria-label="Historias de la sede">
      {storyList}
    </section>
      : <Panel title="Historias de la sede" action={controls}>{storyList}</Panel>}
    <dialog ref={sourcePicker} className="story-source-dialog" aria-labelledby="story-source-title">
      <div className="story-source-content">
        <div className="story-source-heading"><h2 id="story-source-title">Añadir una historia</h2><button className="icon-button story-source-close" type="button" aria-label="Cerrar" onClick={() => sourcePicker.current?.close()}><X size={20} aria-hidden="true" /></button></div>
        <div className="story-source-options">
          <button className="button button--primary story-icon-action" type="button" aria-label="Hacer foto con la cámara" title="Hacer foto con la cámara" disabled={!!busy} onClick={() => cameraPhotoPicker.current?.click()}><Camera size={42} aria-hidden="true" /></button>
          <button className="button button--outline story-icon-action" type="button" aria-label="Grabar vídeo con la cámara" title="Grabar vídeo con la cámara" disabled={!!busy} onClick={() => cameraVideoPicker.current?.click()}><CirclePlay size={42} aria-hidden="true" /></button>
          <button className="button button--outline story-icon-action" type="button" aria-label="Elegir de galería" title="Elegir de galería" disabled={!!busy} onClick={() => galleryPicker.current?.click()}><Image size={42} aria-hidden="true" /></button>
          <button className="button button--outline story-icon-action" type="button" aria-label="Crear historia de texto" title="Crear historia de texto" disabled={!!busy} onClick={() => { sourcePicker.current?.close(); textPicker.current?.showModal(); }}><Type size={42} aria-hidden="true" /></button>
        </div>
        <input ref={cameraPhotoPicker} className="sr-only" type="file" name="cameraPhotoMedia" accept="image/*" capture="environment" onChange={event => void publishFromPicker(event)} />
        <input ref={cameraVideoPicker} className="sr-only" type="file" name="cameraVideoMedia" accept="video/*" capture="environment" onChange={event => void publishFromPicker(event)} />
        <input ref={galleryPicker} hidden type="file" name="galleryMedia" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,video/quicktime,video/webm" onChange={event => void publishFromPicker(event)} />
        <Feedback text={message} />
        <Feedback text={error} error />
      </div>
    </dialog>
    <dialog ref={textPicker} className="story-text-dialog" aria-labelledby="story-text-title">
      <form className="story-text-form" onSubmit={publishText}>
        <h2 id="story-text-title">Crear una historia de texto</h2>
        <label>Texto de la historia<textarea name="text" maxLength={240} minLength={1} rows={5} required placeholder="Escribe tu historia…" /></label>
        <small>Máximo 240 caracteres.</small>
        <Feedback text={message} />
        <Feedback text={error} error />
        <div className="story-text-actions"><button className="icon-button story-text-icon-action story-text-icon-action--cancel" type="button" aria-label="Cancelar" title="Cancelar" onClick={() => textPicker.current?.close()}><X size={20} aria-hidden="true" /></button><button className="button button--primary story-text-icon-action" type="submit" aria-label="Publicar historia" title={busy === 'publish-text' ? 'Publicando…' : 'Publicar historia'} disabled={!!busy}><Send size={20} aria-hidden="true" /></button></div>
      </form>
    </dialog>
    {selectedGroup && viewer && <StoryViewer key={selectedGroup.id} group={selectedGroup} initialIndex={viewer.initialIndex} user={user} refresh={refresh} onClose={() => setViewer(null)} />}
  </div>;
}
