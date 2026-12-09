import { Fragment, useEffect, useId, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { Activity, ArrowLeft, ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react';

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

export function Feedback({ text, error = false }: { text?: string; error?: boolean }) {
  if (!text) return null;
  return <p className={`feedback${error ? ' feedback--error' : ''}`} role={error ? 'alert' : 'status'}>{error && <CircleAlert size={18} aria-hidden="true" />}{text}</p>;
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

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

type WaveTitleProps={as?:'h1'|'h2'|'h3';children:string;className?:string;id?:string;tabIndex?:number};
export function WaveTitle({as='h2',children,className='',id,tabIndex}:WaveTitleProps) {
  const Tag=as;
  let characterIndex=0;
  const visual=children.split('\n').map((line,lineIndex,lines)=>{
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
  });
  return <Tag id={id} tabIndex={tabIndex} className={`wave-title${className?` ${className}`:''}`} aria-label={children}><span className="wave-title-visual" aria-hidden="true">{visual}</span></Tag>;
}

const scrambleCharacters='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+';

export function ScrambleTitle({children,as='h1',className='',id}: { children: string; as?: 'h1'|'h2'|'h3'; className?: string; id?: string }) {
  const [display,setDisplay]=useState(children);
  useEffect(()=>{
    setDisplay(children);
    const reduced=typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduced) return undefined;
    const characters=Array.from(children);
    let frame=0;
    const timer=window.setInterval(()=>{
      const progress=Math.min(characters.length,Math.floor(frame/2));
      setDisplay(characters.map((character,index)=>{
        if(character==='\n'||character===' ') return character;
        if(index<progress) return character;
        return scrambleCharacters[Math.floor(Math.random()*scrambleCharacters.length)];
      }).join(''));
      frame+=1;
      if(progress>=characters.length){
        window.clearInterval(timer);
        setDisplay(children);
      }
    },34);
    return ()=>window.clearInterval(timer);
  },[children]);
  const Tag=as;
  return <Tag id={id} className={`wave-title scramble-title${className?` ${className}`:''}`} aria-label={children}><span className="wave-title-visual scramble-title-visual" aria-hidden="true">{Array.from(display).map((character,index)=>character==='\n'?<br key={`break-${index}`}/>:<span className="wave-title-char" key={`char-${index}`}>{character===' '? '\u00a0':character}</span>)}</span></Tag>;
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

export function TextLink({ href, children, back = false }: { href: string; children: ReactNode; back?: boolean }) {
  const Icon = back ? ArrowLeft : ArrowRight;
  return <a className="text-link" href={href}>{back && <Icon size={16} aria-hidden="true" />}{children}{!back && <Icon size={16} aria-hidden="true" />}</a>;
}
