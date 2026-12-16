import {useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';

type Props={viewKey:string;children:ReactNode;durationMs?:number};

/**
 * Conserva la vista anterior mientras la nueva entra con la onda diagonal.
 * En móvil solo mantiene viva la vista entrante para no pintar dos pantallas.
 * El cambio se dispara únicamente cuando cambia viewKey, no cuando se refrescan
 * los datos de una misma pantalla.
 */
export function LiquidWaveTransition({viewKey,children,durationMs=620}:Props) {
  const incomingRef=useRef(children);
  const currentRef=useRef(children);
  const currentKeyRef=useRef(viewKey);
  const [outgoing,setOutgoing]=useState<ReactNode>();
  const [transitionId,setTransitionId]=useState(0);
  const [running,setRunning]=useState(false);

  incomingRef.current=children;
  if(currentKeyRef.current===viewKey) currentRef.current=children;

  useLayoutEffect(()=>{
    if(currentKeyRef.current===viewKey) return;
    const previous=currentRef.current;
    currentRef.current=incomingRef.current;
    currentKeyRef.current=viewKey;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const compact=window.matchMedia('(max-width: 700px)').matches;
    const effectiveDuration=reduced?1:compact?200:durationMs;
    setOutgoing(compact?undefined:previous);
    setRunning(true);
    setTransitionId(id=>id+1);
    const timer=window.setTimeout(()=>{
      setOutgoing(undefined);
      setRunning(false);
    },effectiveDuration+40);
    return ()=>window.clearTimeout(timer);
  },[durationMs,viewKey]);

  const style={'--liquid-wave-duration':`${durationMs}ms`} as CSSProperties;
  return <div className={`liquid-wave-transition${running?' liquid-wave-transition--active':''}`} style={style}>
    <div key={`in-${transitionId}`} className="liquid-wave-layer liquid-wave-layer--incoming">{children}</div>
    {outgoing&&<div key={`out-${transitionId}`} className="liquid-wave-layer liquid-wave-layer--outgoing" aria-hidden="true">{outgoing}</div>}
  </div>;
}
