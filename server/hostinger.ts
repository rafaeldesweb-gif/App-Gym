import {loadConfig} from './config.ts';
import {createApp} from './index.ts';
import {createStore} from './store.ts';

void (async()=>{
  const config=loadConfig();
  const store=await createStore(config);
  const {app,work}=createApp(config,store);
  const server=app.listen(config.port,config.host,()=>console.log(`App-Gym · ${config.origin}`));
  let running=false;
  const timer=config.demo?setInterval(()=>{
    if(running) return;
    running=true;
    void work().catch(()=>console.error('No se pudo completar el ciclo de tareas')).finally(()=>{running=false;});
  },15_000):null;
  timer?.unref();
  for(const signal of ['SIGINT','SIGTERM']) {
    process.once(signal,()=>{
      if(timer) clearInterval(timer);
      server.close(()=>void store.close());
    });
  }
})().catch(error=>{
  const code=error&&typeof error==='object'&&'code' in error?String(error.code):undefined;
  const message=error instanceof Error
    ? error.message.replace(/mysql:\/\/\S+/gi,'mysql://[redacted]').replace(/sb_(?:secret|publishable)_\S+/gi,'[supabase-key-redacted]')
    : 'Error desconocido';
  console.error(JSON.stringify({type:'STARTUP_ERROR',code,message}));
  process.exitCode=1;
});
