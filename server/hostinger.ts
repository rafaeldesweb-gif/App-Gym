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
})().catch(()=>{
  console.error('No se pudo iniciar App-Gym');
  process.exitCode=1;
});
