import {startServer} from './index.ts';

try {
  startServer();
} catch {
  console.error('No se pudo iniciar App-Gym');
  process.exitCode=1;
}
