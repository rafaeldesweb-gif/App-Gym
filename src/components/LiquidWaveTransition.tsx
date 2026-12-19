import {useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';

type Props={viewKey:string;children:ReactNode;durationMs?:number};

/**
 * Reproduce la onda diagonal cuando cambia la vista.
 * Solo se mantiene la capa entrante: conservar además la vista anterior
 * obligaba a mantener dos árboles DOM completos y a pintarlos a la vez durante
 * toda la transición. En móvil la animación ya era de 200 ms.
 */
export function LiquidWaveTransition({viewKey,children,durationMs=620}:Props) {
  const currentKeyRef=useRef(viewKey);
  const [transitionId,setTransitionId]=useState(0);
  const [running,setRunning]=useState(false);

  useLayoutEffect(()=>{
    if(currentKeyRef.current===viewKey) return;
    currentKeyRef.current=viewKey;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const compact=window.matchMedia('(max-width: 700px)').matches;
    const effectiveDuration=reduced?1:compact?200:durationMs;
    setRunning(true);
    setTransitionId(id=>id+1);
    const timer=window.setTimeout(()=>{
      setRunning(false);
    },effectiveDuration+40);
    return ()=>window.clearTimeout(timer);
  },[durationMs,viewKey]);

  const style={'--liquid-wave-duration':`${durationMs}ms`} as CSSProperties;
  return <div className={`liquid-wave-transition${running?' liquid-wave-transition--active':''}`} style={style}>
    <div key={`in-${transitionId}`} className="liquid-wave-layer liquid-wave-layer--incoming">{children}</div>
  </div>;
}
