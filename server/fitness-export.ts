import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {seedFitnessLibrary} from './fitness-seed.ts';
import {exportFitnessCsv} from './fitness-library.ts';

const output=resolve('data','exports','fitness-library.csv');
await mkdir(resolve('data','exports'),{recursive:true});
await writeFile(output,exportFitnessCsv(seedFitnessLibrary()),'utf8');
console.log(`Exportación Fitness creada en ${output}`);
