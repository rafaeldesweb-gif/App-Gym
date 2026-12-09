import {loadConfig} from './config.ts';
import {createApp} from './index.ts';
import {createStore} from './store.ts';

void (async()=>{
  const config=loadConfig();
  const store=await createStore(config);
  try {
    const result=await createApp(config,store).work();
    console.log(JSON.stringify(result));
    if(result.failures) process.exitCode=1;
  } finally {
    await store.close();
  }
})().catch(()=>{
  console.error('No se pudo ejecutar el trabajador de App-Gym');
  process.exitCode=1;
});
