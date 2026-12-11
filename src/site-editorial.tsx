import { ImagePlus, Plus, Trash2, Upload } from 'lucide-react';
import { type ChangeEvent, useState } from 'react';
import { api } from './api';
import { type Refresh, useAction } from './actions';
import type { Site } from './types';
import { Feedback, StyledSelect } from './ui';

export const editorialImageFields = [
  { key: 'logo', label: 'Logo del gimnasio', description: 'Se muestra junto al nombre de App-Gym.' },
  { key: 'access', label: 'Imagen de acceso', description: 'Imagen lateral de la pantalla de acceso a la cuenta.' },
  { key: 'hero', label: 'Banner principal', description: 'Imagen o vídeo de portada de la página pública.' },
  { key: 'training', label: 'Sala de entrenamiento', description: 'Medio de la tarjeta y del espacio de entrenamiento.' },
  { key: 'personalTraining', label: 'Entrenamiento personal', description: 'Medio de la tarjeta de entrenamiento con entrenador.' },
  { key: 'weekPlan', label: 'Planifica tu semana', description: 'Medio de la tarjeta de agenda, rutinas y recetas.' },
  { key: 'space', label: 'Tu espacio para moverte', description: 'Medio del bloque principal del centro.' },
  { key: 'coaching', label: 'El equipo que te acompaña', description: 'Medio del bloque de entrenadores.' },
  { key: 'pricing', label: 'Cuotas del gimnasio', description: 'Medio del bloque de tarifas.' },
] as const;
const editorialStackFields = [
  { key: 'space', label: 'Tu espacio para moverte', description: 'Tres imágenes para el bloque principal del centro.', slots: ['space', 'spaceSecondary', 'spaceTertiary'] as const },
  { key: 'coaching', label: 'El equipo que te acompaña', description: 'Tres imágenes para el bloque de entrenadores.', slots: ['coaching', 'coachingSecondary', 'coachingTertiary'] as const },
  { key: 'pricing', label: 'Cuotas del gimnasio', description: 'Tres imágenes para el bloque de tarifas.', slots: ['pricing', 'pricingSecondary', 'pricingTertiary'] as const },
] as const;
const editorialVideoField = { key: 'video', label: 'Un vistazo al centro', description: 'Vídeo MP4 del recorrido visual por el gimnasio.' } as const;
const editorialContentFields = [
  { key: 'hero', titleKey: 'heroTitle', textKey: 'heroText' },
  { key: 'training', titleKey: 'trainingTitle', textKey: 'trainingText' },
  { key: 'personalTraining', titleKey: 'personalTrainingTitle', textKey: 'personalTrainingText' },
  { key: 'weekPlan', titleKey: 'weekPlanTitle', textKey: 'weekPlanText' },
] as const;
const stackContentFields = {
  space: { titleKey: 'spaceTitle', textKey: 'spaceText', altKey: 'spaceAlt', titleMax: 120, textMax: 500 },
  coaching: { titleKey: 'coachingTitle', textKey: 'coachingText', altKey: 'coachingAlt', titleMax: 120, textMax: 500 },
  pricing: { titleKey: 'pricingTitle', textKey: 'pricingText', altKey: 'pricingAlt', titleMax: 120, textMax: 300 },
} as const;
type EditorialImageField = typeof editorialImageFields[number]['key'];
type EditorialMediaField = EditorialImageField | typeof editorialStackFields[number]['slots'][number] | typeof editorialVideoField.key;
type AltField = `${EditorialImageField}Alt`;
const editorialFallback: Partial<Record<EditorialMediaField,string>> = {
  logo: '/media/gym-training.webp',
  access: '/media/gym-coaching.webp',
  hero: '/media/gym-hero.webp',
  training: '/media/gym-training.webp',
  personalTraining: '/media/gym-coaching.webp',
  weekPlan: '/media/gym-hero.webp',
  space: '/media/gym-training.webp',
  spaceSecondary: '/media/gym-coaching.webp',
  spaceTertiary: '/media/gym-hero.webp',
  coaching: '/media/gym-coaching.webp',
  coachingSecondary: '/media/gym-training.webp',
  coachingTertiary: '/media/gym-hero.webp',
  pricing: '/media/gym-training.webp',
  pricingSecondary: '/media/gym-coaching.webp',
  pricingTertiary: '/media/gym-hero.webp',
  video: '/media/gym-demo.mp4?type=video',
};
function altField(field: EditorialImageField): AltField { return `${field}Alt` as AltField; }
function isVideo(value: string) { return value.includes('type=video'); }
function Preview({ value, label }: { value?: string; label: string }) {
  if (!value) return <ImagePlus size={27} aria-hidden="true" />;
  return isVideo(value) ? <video src={value} muted loop playsInline controls aria-label={`Vista previa de ${label}`} /> : <img src={value} alt={`Vista previa de ${label}`} />;
}

export function EditorialMediaEditor({ site, refresh }: { site: Site; refresh: Refresh }) {
  const { busy, error, message, run } = useAction(refresh);
  async function upload(field: EditorialMediaField, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
    const body = new FormData(); body.append('media', file);
    await run(`editorial:${field}`, () => api<{ url: string }>(`/site/editorial/${field}`, { method: 'POST', body }), 'Medio editorial actualizado.');
  }
  function remove(field: EditorialMediaField) { void run(`editorial-remove:${field}`, () => api(`/site/editorial/${field}`, { method: 'DELETE' }), 'Medio editorial eliminado.'); }
  function action(field: EditorialMediaField, value?: string, accept = 'image/jpeg,image/png,image/webp,image/gif') {
    return <div className="editorial-media-actions"><label className="editorial-icon-action button button--outline button--small" title={value ? 'Reemplazar archivo' : 'Subir archivo'}><Upload size={17} aria-hidden="true" /><span className="sr-only">{value ? 'Reemplazar archivo' : 'Subir archivo'}</span><input className="sr-only" type="file" accept={accept} onChange={event => void upload(field, event)} /></label>{value && <button type="button" className="editorial-icon-action button button--outline button--small" title="Quitar archivo" aria-label="Quitar archivo" disabled={!!busy} onClick={() => remove(field)}><Trash2 size={17} aria-hidden="true" /></button>}{busy === `editorial:${field}` && <small className="muted">Subiendo…</small>}</div>;
  }
  return <div className="editorial-media-editor"><p className="muted">Organiza los medios de la portada con una ficha por contenido. Las imágenes admiten JPEG, PNG, WebP o GIF; el vídeo admite MP4 de hasta 15 MB y 30 segundos.</p><Feedback text={message} /><Feedback text={error} error /><div className="editorial-media-grid editorial-media-grid--single">{editorialImageFields.filter(({ key }) => !['space', 'coaching', 'pricing'].includes(key)).map(({ key, label, description }) => { const value = site.editorial?.[key]; const alt = site.editorial?.[altField(key)]; const content = editorialContentFields.find(item => item.key === key); return <article className={`editorial-media-card${key === 'logo' || key === 'access' ? ' editorial-media-card--compact' : ''}`} key={key}><div className="editorial-media-preview"><Preview value={value ?? editorialFallback[key]} label={label} /></div><div className="editorial-media-card-body"><h3>{label}</h3><p>{description}</p>{content && <><label>Título<input name={content.titleKey} defaultValue={site.editorial?.[content.titleKey] ?? ''} maxLength={content.key === 'hero' ? 120 : 100} placeholder={label} /></label><label>Texto<textarea name={content.textKey} defaultValue={site.editorial?.[content.textKey] ?? ''} rows={3} maxLength={content.key === 'hero' ? 500 : 300} placeholder="Describe esta sección pública." /></label></>}<label>Texto alternativo<input name={altField(key)} defaultValue={alt ?? ''} maxLength={240} placeholder={label} /></label>{action(key, value, key === 'hero' ? 'image/jpeg,image/png,image/webp,image/gif,video/mp4' : 'image/jpeg,image/png,image/webp,image/gif')}</div></article>; })}</div><div className="editorial-media-grid editorial-media-grid--stacks">{editorialStackFields.map(card => { const content = stackContentFields[card.key]; return <article className="editorial-media-card editorial-stack-card" key={card.key}><div className="editorial-media-card-heading"><div><h3>{card.label}</h3><p>{card.description}</p></div></div><div className="editorial-stack-content"><label>Título<input name={content.titleKey} defaultValue={site.editorial?.[content.titleKey] ?? ''} maxLength={content.titleMax} placeholder={card.label} /></label><label>Texto<textarea name={content.textKey} defaultValue={site.editorial?.[content.textKey] ?? ''} rows={3} maxLength={content.textMax} placeholder="Describe esta sección pública." /></label><label>Texto alternativo<input name={content.altKey} defaultValue={site.editorial?.[content.altKey] ?? ''} maxLength={240} placeholder={card.label} /></label></div><div className="editorial-stack-slots">{card.slots.map((field, index) => { const value = site.editorial?.[field]; return <div className="editorial-media-slot" key={field}><div className="editorial-media-preview"><Preview value={value ?? editorialFallback[field]} label={`${card.label}, imagen ${index + 1}`} /></div><div><strong>Imagen {index + 1}</strong>{action(field, value, 'image/jpeg,image/png,image/webp,image/gif')}</div></div>; })}</div></article>; })}</div><EditorialCustomCards site={site} refresh={refresh}/><div className="editorial-media-grid editorial-media-grid--single"><article className="editorial-media-card editorial-video-card"><div className="editorial-media-preview"><Preview value={site.editorial?.video ?? editorialFallback.video} label={editorialVideoField.label} /></div><div className="editorial-media-card-body"><h3>{editorialVideoField.label}</h3><p>{editorialVideoField.description}</p><label>Título<input name="videoTitle" defaultValue={site.editorial?.videoTitle ?? ''} maxLength={120} placeholder="Un vistazo al centro." /></label><label>Texto<textarea name="videoText" defaultValue={site.editorial?.videoText ?? ''} rows={3} maxLength={500} placeholder="Conoce los espacios de entrenamiento en vídeo." /></label><label>Texto alternativo<input name="videoAlt" defaultValue={site.editorial?.videoAlt ?? ''} maxLength={240} placeholder="Recorrido por el gimnasio" /></label><label>Descripción del vídeo<textarea name="transcript" defaultValue={site.editorial?.transcript ?? ''} rows={3} maxLength={1800} placeholder="Describe el recorrido del gimnasio." /></label>{action('video', site.editorial?.video, 'video/mp4')}</div></article></div></div>;
}

export function EditorialCustomCards({ site, refresh }: { site: Site; refresh: Refresh }) {
  const { busy, error, message, run } = useAction(refresh);
  const cards = site.editorial?.customCards ?? [];
  const [previewVersion] = useState(() => Date.now());
  async function createCard() { await run('editorial-card-create', () => api('/site/editorial-cards', { method: 'POST', body: JSON.stringify({ title: 'Nueva ficha', text: '', alt: '', photos: 1 }) }), 'Ficha creada.'); }
  function deleteCard(id: string) { void run(`editorial-card-delete:${id}`, () => api(`/site/editorial-cards/${id}`, { method: 'DELETE' }), 'Ficha eliminada.'); }
  function updateCard(card: typeof cards[number], field: 'title'|'text'|'alt', value: string) { void run(`editorial-card-update:${card.id}`, () => api(`/site/editorial-cards/${card.id}`, { method: 'PATCH', body: JSON.stringify({ title: field === 'title' ? value : card.title, text: field === 'text' ? value : card.text, alt: field === 'alt' ? value : card.alt }) }), 'Ficha guardada.'); }
  async function uploadCard(id: string, slot: number, event: ChangeEvent<HTMLInputElement>) { const file = event.target.files?.[0]; event.target.value = ''; if (!file) return; const body = new FormData(); body.append('media', file); await run(`editorial-card-media:${id}:${slot}`, () => api(`/site/editorial-cards/${id}/media/${slot}`, { method: 'POST', body }), 'Imagen de ficha actualizada.'); }
  function removeCardMedia(id: string, slot: number) { void run(`editorial-card-media-remove:${id}:${slot}`, () => api(`/site/editorial-cards/${id}/media/${slot}`, { method: 'DELETE' }), 'Imagen de ficha eliminada.'); }
  return <section className="editorial-custom-cards" aria-labelledby="custom-cards-title">
    <div className="editorial-custom-cards-heading"><div><h3 id="custom-cards-title">Fichas editoriales</h3><p className="muted">Las fichas base de 1 y 3 imágenes y el vídeo siempre están disponibles. Añade nuevas fichas antes del vídeo.</p></div><button type="button" className="editorial-add-card button button--lime" title="Añadir ficha" aria-label="Añadir ficha" onClick={() => void createCard()} disabled={!!busy}><Plus size={20} aria-hidden="true" /></button></div>
    <Feedback text={message} floating /><Feedback text={error} error floating />
    <div className="editorial-custom-card-grid">{cards.map(card => <article className={`editorial-media-card editorial-custom-card editorial-custom-card--${card.photos.length === 1 ? 'single' : 'stack'}`} key={card.id}>
      <div className="editorial-custom-card-media">{[0,1,2].slice(0, card.photos.length).map(slot => <div className="editorial-custom-slot" key={slot}><div className="editorial-media-preview">{card.photos[slot] ? <img src={`${card.photos[slot]}${card.photos[slot].includes('?') ? '&' : '?'}view=${previewVersion}`} alt={`Vista previa de ${card.title}, imagen ${slot + 1}`} /> : <ImagePlus size={22} aria-hidden="true" />}</div><div className="editorial-media-actions"><label className="editorial-icon-action button button--outline button--small" title="Subir imagen"><Upload size={15} aria-hidden="true" /><span className="sr-only">Subir imagen</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => void uploadCard(card.id, slot, event)} /></label>{card.photos[slot] && <button type="button" className="editorial-icon-action button button--outline button--small" title="Quitar imagen" aria-label="Quitar imagen" onClick={() => removeCardMedia(card.id, slot)}><Trash2 size={15} aria-hidden="true" /></button>}</div></div>)}</div>
      <div className="editorial-media-card-body"><div className="editorial-custom-card-title"><span className="sr-only">Ficha editorial</span><button type="button" className="editorial-delete-card button button--danger button--small" title="Eliminar ficha" aria-label="Eliminar ficha" onClick={() => deleteCard(card.id)} disabled={!!busy}><Trash2 size={16} aria-hidden="true" /></button></div><label>Título<input defaultValue={card.title} onBlur={event => updateCard(card, 'title', event.currentTarget.value)} maxLength={120} /></label><label>Texto<textarea defaultValue={card.text} onBlur={event => updateCard(card, 'text', event.currentTarget.value)} rows={3} maxLength={500} /></label><label>Texto alternativo<input defaultValue={card.alt} onBlur={event => updateCard(card, 'alt', event.currentTarget.value)} maxLength={240} /></label><label className="editorial-photo-count">Número de imágenes<StyledSelect defaultValue={card.photos.length} onChange={event => { const count = Number(event.target.value); if (count === card.photos.length) return; void run(`editorial-card-count:${card.id}`, () => api(`/site/editorial-cards/${card.id}`, { method: 'PATCH', body: JSON.stringify({ title: card.title, text: card.text, alt: card.alt, photos: count }) }), 'Número de imágenes actualizado.'); }}><option value="1">1 imagen</option><option value="2">2 imágenes</option><option value="3">3 imágenes</option></StyledSelect></label></div>
    </article>)}</div>
  </section>;
}
