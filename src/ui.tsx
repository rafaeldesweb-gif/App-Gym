import { Children, Fragment, isValidElement, memo, useEffect, useId, useRef, useState, type CSSProperties, type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Activity, ArrowLeft, ArrowRight, ArrowUp, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';

export function Brand({ href = '/', inverse = false, logo }: { href?: string; inverse?: boolean; logo?: string }) {
  return (
    <a className={`brand${inverse ? ' brand--inverse' : ''}`} href={href} aria-label="App-Gym, inicio">
      <span className={`brand-mark${logo ? ' brand-mark--image' : ''}`} aria-hidden="true">{logo ? <img src={logo} alt="" /> : <Activity size={21} strokeWidth={2.55} />}</span>
      <span>App<span className="brand-word-accent">-Gym</span></span>
    </a>
  );
}

export function UserAvatar({ name, url, className = '' }: { name: string; url?: string; className?: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return <span className={`avatar${url ? ' avatar--image' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">{url ? <img src={url} alt="" /> : initial}</span>;
}

export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return <p className="status-line" role="status"><LoaderCircle className="spinner" size={19} aria-hidden="true" />{label}</p>;
}

export function ScrollToTop({ scrollContainerRef }: { scrollContainerRef?: { current: HTMLElement | null } } = {}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let observedContainer: HTMLElement | null = null;
    const updateVisibility = () => {
      const scrollContainer = scrollContainerRef?.current ?? null;
      if (scrollContainer !== observedContainer) {
        observedContainer?.removeEventListener('scroll', updateVisibility);
        scrollContainer?.addEventListener('scroll', updateVisibility, { passive: true });
        observedContainer = scrollContainer;
      }
      const scrollPosition = scrollContainer
        ? scrollContainer.scrollTop
        : Math.max(window.scrollY, document.scrollingElement?.scrollTop ?? 0, document.body.scrollTop);
      const header = document.querySelector<HTMLElement>(scrollContainer ? '.dash-top' : '.public-header');
      const headerHeight = header ? Math.max(80, Math.ceil(header.getBoundingClientRect().height)) : 100;
      const next = scrollPosition > (scrollContainer ? 0 : headerHeight);
      setVisible(current => current === next ? current : next);
    };
    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateVisibility);
      observedContainer?.removeEventListener('scroll', updateVisibility);
    };
  }, [scrollContainerRef]);
  if (!visible) return null;
  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    scrollContainerRef?.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return <button className={`scroll-top-button${scrollContainerRef ? ' scroll-top-button--dashboard' : ''}`} type="button" onClick={scrollToTop} aria-label="Volver arriba" title="Volver arriba"><ArrowUp size={15} strokeWidth={2.25} aria-hidden="true" /></button>;
}

export function Feedback({ text, error = false, floating = false }: { text?: string; error?: boolean; floating?: boolean }) {
  if (!text) return null;
  const content = <p className={`feedback${error ? ' feedback--error' : ''}${floating ? ' feedback--floating' : ''}`} role={error ? 'alert' : 'status'}>{error && <CircleAlert size={18} aria-hidden="true" />}{text}</p>;
  return floating ? createPortal(content, document.body) : content;
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const generatedId = useId();
  const [visible, setVisible] = useState(false);
  const id = props.id ?? generatedId;
  return <span className="password-field">
    <input {...props} id={id} type={visible ? 'text' : 'password'} />
    <button className="password-toggle" type="button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-controls={id} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
      {visible ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}
    </button>
  </span>;
}

type StyledSelectProps = {
  children: ReactNode;
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  required?: boolean;
  disabled?: boolean;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
};

export function StyledSelect({ children, id, name, value, defaultValue, required, disabled, onChange }: StyledSelectProps) {
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-options`;
  const wrapper = useRef<HTMLDivElement>(null);
  const native = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const options = Children.toArray(children).flatMap(child => {
    if (!isValidElement(child) || child.type !== 'option') return [];
    const option = child as ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>;
    return [{ value: String(option.props.value ?? option.props.children ?? ''), label: option.props.children, disabled: Boolean(option.props.disabled) }];
  });
  const initialValue = String(defaultValue ?? options[0]?.value ?? '');
  const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>();
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex(option => option.value === String(value ?? initialValue))));
  const selectedValue = value === undefined ? uncontrolledValue : String(value);
  const selected = options.find(option => option.value === selectedValue) ?? options[0];

  useEffect(() => {
    if (!open) return undefined;
    function closeFromOutside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeFromOutside);
    return () => document.removeEventListener('pointerdown', closeFromOutside);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const option = menu.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`);
    option?.focus();
    return undefined;
  }, [activeIndex, open]);

  useEffect(() => {
    if (!open) return undefined;
    function positionMenu() {
      const bounds = trigger.current?.getBoundingClientRect();
      if (!bounds) return;
      const gap = 6;
      const estimatedHeight = Math.min(256, options.length * 52 + 12);
      const openAbove = window.innerHeight - bounds.bottom < estimatedHeight + gap && bounds.top > estimatedHeight + gap;
      setMenuStyle({
        position: 'fixed',
        zIndex: 1000,
        left: bounds.left,
        width: bounds.width,
        ...(openAbove ? { bottom: window.innerHeight - bounds.top + gap } : { top: bounds.bottom + gap }),
        maxHeight: `min(16rem, calc(100dvh - ${gap * 2}px))`,
      });
    }
    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [open, options.length]);

  function emitChange(nextValue: string) {
    setUncontrolledValue(nextValue);
    const element = native.current;
    if (!element) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(element, nextValue);
    element.dispatchEvent(new Event('change', { bubbles: true }));
    setOpen(false);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    emitChange(option.value);
  }

  function onNativeChange(event: ChangeEvent<HTMLSelectElement>) {
    setUncontrolledValue(event.target.value);
    onChange?.(event);
  }

  function onTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.findIndex(option => option.value === selectedValue)));
      setOpen(true);
    }
  }

  function onOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index + direction + options.length) % options.length);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(index);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  return <div className="styled-select" ref={wrapper}>
    <select
      ref={native}
      className="styled-select-native"
      id={id}
      name={name}
      value={value === undefined ? undefined : String(value)}
      defaultValue={value === undefined ? String(defaultValue ?? '') : undefined}
      required={required}
      disabled={disabled}
      tabIndex={-1}
      aria-hidden="true"
      onChange={onNativeChange}
    >{children}</select>
    <button
      ref={trigger}
      className="styled-select-trigger"
      type="button"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listboxId}
      disabled={disabled}
      onClick={() => setOpen(current => !current)}
      onKeyDown={onTriggerKeyDown}
    >
      <span>{selected?.label ?? 'Seleccionar una opción'}</span>
      <span className="styled-select-chevron" aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={menu} className="styled-select-menu" id={listboxId} role="listbox" aria-label={selected ? String(selected.label) : 'Opciones'} style={menuStyle}>
      {options.map((option, index) => <button
        className={`styled-select-option${option.value === selectedValue ? ' styled-select-option--selected' : ''}`}
        type="button"
        role="option"
        aria-selected={option.value === selectedValue}
        aria-disabled={option.disabled}
        data-option-index={index}
        tabIndex={activeIndex === index ? 0 : -1}
        key={`${option.value}-${index}`}
        disabled={option.disabled}
        onClick={() => choose(index)}
        onKeyDown={event => onOptionKeyDown(event, index)}
      >{option.label}</button>)}
    </div>, document.body)}
  </div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

type WaveTitleProps={as?:'h1'|'h2'|'h3';children:string;className?:string;id?:string;tabIndex?:number};

/** Los títulos de panel (h2/h3) se pintan como texto plano: un span por
 *  carácter solo hace falta en el h1 de cada sección, que es el único que
 *  anima letra a letra al cambiar de vista. */
export const WaveTitle=memo(function WaveTitle({as='h2',children,className='',id,tabIndex}:WaveTitleProps) {
  const Tag=as;
  const lines=children.split('\n');
  let characterIndex=0;
  const visual=as==='h1'?lines.map((line,lineIndex)=>{
    const tokens=line.split(/( +)/);
    const content=tokens.map((token,tokenIndex)=>{
      if(!token) return null;
      if(/^ +$/.test(token)) {
        characterIndex+=token.length;
        return <span className="wave-title-space" key={`space-${lineIndex}-${tokenIndex}`}>{token}</span>;
      }
      return <span className="wave-title-word" key={`word-${lineIndex}-${tokenIndex}`}>{Array.from(token).map(character=>{
        const index=characterIndex++;
        return <span className="wave-title-char" key={`${character}-${index}`} style={{'--wave-letter':index,'--wave-letter-delay':`${45+index*14}ms`} as CSSProperties}>{character}</span>;
      })}</span>;
    });
    if(lineIndex<lines.length-1) characterIndex+=1;
    return <Fragment key={`line-${lineIndex}`}>{content}{lineIndex<lines.length-1&&<br/>}</Fragment>;
  }):lines.map((line,lineIndex)=><Fragment key={`line-${lineIndex}`}>{line}{lineIndex<lines.length-1&&<br/>}</Fragment>);
  return <Tag id={id} tabIndex={tabIndex} className={`wave-title${className?` ${className}`:''}`} aria-label={children}><span className="wave-title-visual" aria-hidden="true">{visual}</span></Tag>;
});

const scrambleCharacters='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+';

export function ScrambleTitle({children,as='h1',className='',id}: { children: string; as?: 'h1'|'h2'|'h3'; className?: string; id?: string }) {
  const [display,setDisplay]=useState(children);
  const titleRef=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    setDisplay(children);
    const reduced=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced) return undefined;
    const characters=Array.from(children);
    let frame=0;
    let timer:number|undefined;
    const start=()=>{
      if(timer!==undefined) return;
      timer=window.setInterval(()=>{
        const progress=Math.min(characters.length,Math.floor(frame/2));
        setDisplay(characters.map((character,index)=>{
          if(character==='\n'||character===' ') return character;
          if(index<progress) return character;
          return scrambleCharacters[Math.floor(Math.random()*scrambleCharacters.length)];
        }).join(''));
        frame+=1;
        if(progress>=characters.length){
          if(timer!==undefined) window.clearInterval(timer);
          setDisplay(children);
        }
      },34);
    };
    const element=titleRef.current;
    if(!element||!('IntersectionObserver' in window)) {
      start();
      return ()=>{if(timer!==undefined) window.clearInterval(timer);};
    }
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting)) return;
      observer.disconnect();
      start();
    },{threshold:.2,rootMargin:'0px 0px -8% 0px'});
    observer.observe(element);
    return ()=>{observer.disconnect();if(timer!==undefined) window.clearInterval(timer);};
  },[children]);
  const Tag=as;
  const visual=display.split('\n').map((line,lineIndex,lines)=>{
    const tokens=line.split(/( +)/);
    return <Fragment key={`line-${lineIndex}`}>{tokens.map((token,tokenIndex)=>{
      if(!token) return null;
      if(/^ +$/.test(token)) return <span className="wave-title-space" key={`space-${lineIndex}-${tokenIndex}`}>{token}</span>;
      return <span className="wave-title-word" key={`word-${lineIndex}-${tokenIndex}`}>{Array.from(token).map((character,index)=><span className="wave-title-char" key={`char-${lineIndex}-${tokenIndex}-${index}`}>{character}</span>)}</span>;
    })}{lineIndex<lines.length-1&&<br/>}</Fragment>;
  });
  return <Tag ref={titleRef} id={id} className={`wave-title scramble-title${className?` ${className}`:''}`} aria-label={children}><span className="wave-title-visual scramble-title-visual" aria-hidden="true">{visual}</span></Tag>;
}

export function Panel({ title, children, action, className = '', interactiveHref, interactiveLabel }: { title: string; children: ReactNode; action?: ReactNode; className?: string; interactiveHref?: string; interactiveLabel?: string }) {
  const interactive=Boolean(interactiveHref);
  function navigate(event: ReactMouseEvent<HTMLElement>) {
    if(!interactiveHref) return;
    const target=event.target as HTMLElement;
    if(target.closest('a,button,input,select,textarea,summary')) return;
    window.location.href=interactiveHref;
  }
  function navigateFromKeyboard(event: ReactKeyboardEvent<HTMLElement>) {
    if(!interactiveHref||(event.key!=='Enter'&&event.key!==' ')) return;
    const target=event.target as HTMLElement;
    if(target.closest('a,button,input,select,textarea,summary')) return;
    event.preventDefault();
    window.location.href=interactiveHref;
  }
  return <section className={`panel${interactive?' panel--interactive':''}${className?` ${className}`:''}`} role={interactive?'link':undefined} tabIndex={interactive?0:undefined} onClick={interactive?navigate:undefined} onKeyDown={interactive?navigateFromKeyboard:undefined}><div className="panel-heading"><WaveTitle>{title}</WaveTitle>{action}</div>{children}{interactive&&interactiveLabel&&<span className="sr-only">{interactiveLabel}</span>}</section>;
}

export function TextLink({ href, children, back = false, pressFeedback = false }: { href: string; children: ReactNode; back?: boolean; pressFeedback?: boolean }) {
  const Icon = back ? ArrowLeft : ArrowRight;
  const [pending,setPending]=useState(false);
  function navigate(event:React.MouseEvent<HTMLAnchorElement>) {
    if(!pressFeedback) return;
    if(pending) { event.preventDefault(); return; }
    event.preventDefault();
    setPending(true);
    window.setTimeout(()=>{ window.location.href=href; },180);
  }
  return <a className={`text-link${pending?' text-link--pending':''}`} href={href} aria-busy={pending||undefined} onClick={navigate}>{back && <Icon size={16} aria-hidden="true" />}{children}{!back && <Icon size={16} aria-hidden="true" />}</a>;
}
