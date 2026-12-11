import {mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import sharp from 'sharp';

const sources={
  sentadilla:['sentadilla-demo.webp','sentadilla'],
  remo:['remo-demo.webp','remo'],
  plancha:['plancha-demo.webp','plancha'],
} as const;

export async function ensureFitnessMedia() {
  const output=resolve('public','media','exercises');
  await mkdir(output,{recursive:true});
  for(const [name,[source,target]] of Object.entries(sources)) {
    const input=resolve('public','media',source);
    const file=resolve(output,`${target}.gif`);
    if(!existsSync(input)) throw new Error(`No se encuentra el medio fuente ${name}.`);
    await sharp(input,{animated:true}).gif({effort:5}).toFile(file);
  }
}

if(import.meta.main) {
  await ensureFitnessMedia();
  console.log('GIF explicativos Fitness regenerados.');
}
