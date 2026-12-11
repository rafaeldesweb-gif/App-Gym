import { Bell, Camera, Check, ChevronLeft, ChevronRight, CircleAlert, CirclePlay, Flag, Image, Plus, Trash2, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Refresh, useAction } from './actions';
import { ApiError, api, formatDate, messageOf, write } from './api';
import { BookingSummary, PendingBookingActions } from './bookings';
import type { DashboardData, Story, User } from './types';
import { Empty, Feedback, Loading, Panel } from './ui';

export function Notices({ data, user, refresh }: { data: DashboardData; user: User; refresh: Refresh }) {
  const { busy, error, message, run } = useAction(refresh);
  const hasUnread=data.notices.some(notice=>!notice.read);
  return <Panel title="Bandeja de avisos" action={<span className={`notice-card-icon${hasUnread?' notice-card-icon--appointment':''}`}><Bell size={22} aria-hidden="true" />{hasUnread&&<span className="sr-only">Aviso pendiente</span>}</span>}>
    <Feedback text={message} /><Feedback text={error} error />
    {data.notices.length ? <ul className="data-list notice-list">{data.notices.map(notice => {
      const booking=notice.bookingId?data.bookings.find(item=>item.id===notice.bookingId):undefined;
      const canRespond=user.role==='Entrenador'&&notice.title==='Nueva solicitud de cita'&&booking?.status==='pending_trainer';
      return <li key={notice.id}>
        <div className="list-main"><span className={`list-icon${notice.read ? '' : ' list-icon--unread'}`}><Bell size={18} aria-hidden="true" /></span><div><strong>{notice.title}</strong><span>{formatDate(notice.at, data.site.timezone, true)}</span><p>{notice.body}</p>{canRespond&&booking&&<BookingSummary booking={booking} zone={data.site.timezone} showMember />}</div></div>
        {canRespond&&booking&&<PendingBookingActions
          booking={booking}
          user={user}
          busy={!!busy}
          onConfirm={()=>void run(`confirm:${booking.id}`,()=>write(`/bookings/${booking.id}/confirmation`,undefined,'PATCH'),'Cita confirmada.')}
          onCancel={()=>void run(`reject:${booking.id}`,()=>write(`/bookings/${booking.id}`,undefined,'DELETE'),'Solicitud de cita rechazada.')}
        />}
        {notice.read ? <span className="pill pill--neutral">Leído</span> : <button className="button button--outline button--small" type="button" disabled={!!busy} onClick={() => void run(notice.id, () => write(`/notices/${notice.id}/read`), 'Aviso marcado como leído.')}><Check size={17} aria-hidden="true" />Marcar como leído</button>}
      </li>;
    })}</ul> : <Empty>Tu bandeja está vacía.</Empty>}
  </Panel>;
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
        <span className={`story-orbit-visual${previewError ? ' story-orbit-visual--error' : ''}`}>
          {preview ? <img src={preview} alt="" onError={() => { setPreview(''); setPreviewError(true); }} /> : previewError ? <CircleAlert size={27} aria-hidden="true" /> : story.hidden ? <CircleAlert size={27} aria-hidden="true" /> : image ? <Image size={27} aria-hidden="true" /> : <CirclePlay size={29} aria-hidden="true" />}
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
    if (!story || story.hidden) return;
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
  }, [story?.id, story?.hidden]);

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
      <div className="story-viewer-heading"><strong id="story-viewer-author">{group.author}</strong><button className="icon-button story-viewer-close" type="button" aria-label="Cerrar historia" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button></div>
    </div>
    <div className="story-viewer-media">
      {currentIndex > 0 && <button className="story-viewer-nav story-viewer-nav--previous" type="button" aria-label="Historia anterior" onClick={() => setIndex(currentIndex - 1)}><ChevronLeft size={24} aria-hidden="true" /></button>}
      {currentIndex < group.stories.length - 1 && <button className="story-viewer-nav story-viewer-nav--next" type="button" aria-label="Siguiente historia" onClick={() => setIndex(currentIndex + 1)}><ChevronRight size={24} aria-hidden="true" /></button>}
      {story.hidden ? <p className="story-viewer-hidden">Esta historia está oculta.</p>
        : mediaError ? <Feedback text={mediaError} error />
          : mediaUrl ? image ? <img src={mediaUrl} alt={story.caption || `Fotografía de ${group.author}`} /> : <video src={mediaUrl} aria-label={story.caption || `Vídeo de ${group.author}`} controls playsInline preload="metadata" />
            : <Loading label="Cargando historia…" />}
    </div>
    {story.caption && <p className="story-viewer-caption">{story.caption}</p>}
    <div className="story-viewer-actions">
      {own && (removing ? <><button className="button button--danger button--small" disabled={!!busy} type="button" onClick={() => { if (story) void run('delete', () => write(`/stories/${story.id}`, undefined, 'DELETE')).then(removed => { if (removed) dialog.current?.close(); }); }}>Confirmar eliminación</button><button className="link-button" type="button" onClick={() => setRemoving(false)}>Cancelar</button></> : <button type="button" className="link-button story-viewer-link" onClick={() => setRemoving(true)}><Trash2 size={16} aria-hidden="true" />Eliminar historia</button>)}
      {!own && !story.hidden && <button type="button" className="link-button story-viewer-link" aria-expanded={report} onClick={() => setReport(!report)}><Flag size={16} aria-hidden="true" />Reportar</button>}
      {moderator && <button className="link-button story-viewer-link" type="button" disabled={!!busy} onClick={() => { if (story) void run('moderate', () => write(`/stories/${story.id}/moderate`, { hidden: !story.hidden }, 'PATCH'), story.hidden ? 'Historia restaurada.' : 'Historia ocultada.').then(updated => { if (updated) dialog.current?.close(); }); }}>{story.hidden ? 'Restaurar historia' : 'Ocultar historia'}</button>}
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
  const cameraPicker = useRef<HTMLInputElement>(null);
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

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    if (await run('publish', () => api('/stories', { method: 'POST', body }), 'Historia publicada.')) form.reset();
  }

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
    {publishable && <Panel title="Publicar una historia" action={<Camera size={22} aria-hidden="true" />}><p className="muted">Comparte una imagen o un vídeo MP4 de hasta 10 segundos. Las cuentas autorizadas de tu sede podrán verlo durante {data.site.storyHours} horas.</p><form className="form" onSubmit={publish}><label>Imagen o vídeo MP4<input type="file" name="media" accept="image/jpeg,image/png,image/webp,video/mp4" required /></label><label>Descripción (opcional)<textarea name="caption" maxLength={240} rows={2} /></label><Feedback text={message} /><Feedback text={error} error /><button className="button button--primary" disabled={!!busy}>{busy ? 'Publicando…' : 'Publicar historia'}</button></form></Panel>}
    {bare ? <section className="stories-bare" aria-label="Historias de la sede">
      {storyList}
      <dialog ref={sourcePicker} className="story-source-dialog" aria-labelledby="story-source-title">
        <div className="story-source-content">
          <h2 id="story-source-title">Añadir una historia</h2>
          <p>Elige una imagen o un vídeo MP4 de hasta 10 segundos desde la cámara o la galería.</p>
          <div className="story-source-options">
            <button className="button button--primary" type="button" disabled={!!busy} onClick={() => cameraPicker.current?.click()}><Camera size={18} aria-hidden="true" />Usar cámara</button>
            <button className="button button--outline" type="button" disabled={!!busy} onClick={() => galleryPicker.current?.click()}><Image size={18} aria-hidden="true" />Elegir de galería</button>
          </div>
          <input ref={cameraPicker} hidden type="file" name="cameraMedia" accept="image/*,video/mp4" capture="environment" onChange={event => void publishFromPicker(event)} />
          <input ref={galleryPicker} hidden type="file" name="galleryMedia" accept="image/jpeg,image/png,image/webp,video/mp4" onChange={event => void publishFromPicker(event)} />
          <Feedback text={message} />
          <Feedback text={error} error />
          <button className="link-button" type="button" onClick={() => sourcePicker.current?.close()}>Cancelar</button>
        </div>
      </dialog>
    </section>
      : <Panel title="Historias de la sede" action={controls}>{storyList}</Panel>}
    {selectedGroup && viewer && <StoryViewer key={selectedGroup.id} group={selectedGroup} initialIndex={viewer.initialIndex} user={user} refresh={refresh} onClose={() => setViewer(null)} />}
  </div>;
}
