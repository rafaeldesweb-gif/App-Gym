import {loadConfig} from './config.ts';
import {createApp} from './app.ts';
import {createStore,deferredStore} from './store.ts';

export {createApp} from './app.ts';

export function startServer() {
  const config=loadConfig();
  const storeReady=createStore(config);
  const store=deferredStore(storeReady);
  const {app,work}=createApp(config,store);
  const server=app.listen(config.port,config.host,()=>console.log(`App-Gym · ${config.origin}`));
  let running=false;
  let timer:ReturnType<typeof setInterval>|null=null;
  const close=()=>{
    if(timer) clearInterval(timer);
    server.close(()=>void storeReady.then(ready=>ready.close()).catch(()=>undefined));
  };
  for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,close);
  void storeReady.then(()=>{
    if(config.demo) {
      timer=setInterval(()=>{
        if(running) return;
        running=true;
        void work().catch(()=>console.error('No se pudo completar el ciclo de tareas')).finally(()=>{running=false;});
      },15_000);
      timer.unref();
    }
  },error=>{
    const code=error&&typeof error==='object'&&'code' in error?String(error.code):undefined;
    const message=error instanceof Error
      ? error.message.replace(/mysql:\/\/\S+/gi,'mysql://[redacted]').replace(/sb_(?:secret|publishable)_\S+/gi,'[supabase-key-redacted]')
      : 'Error desconocido';
    console.error(JSON.stringify({type:'STARTUP_ERROR',code,message}));
    server.close(()=>{process.exitCode=1;});
  });
  return server;
}

try {
  startServer();
} catch {
  console.error('No se pudo iniciar App-Gym');
  process.exitCode=1;
}
