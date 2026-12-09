import type {Request} from 'express';
import {z} from 'zod';
import type {Role,State,User} from './model.ts';

export class ApiError extends Error {
  status:number;
  code:string;
  constructor(status:number,message:string,code='REQUEST_ERROR') {
    super(message);
    this.status=status;
    this.code=code;
  }
}
export const forbidden = () => new ApiError(403,'Tu cuenta no tiene permiso para esta acción','FORBIDDEN');
export const missing = () => new ApiError(404,'No encontramos ese recurso','NOT_FOUND');
export const conflict = (message:string) => new ApiError(409,message,'CONFLICT');
export const unavailable = (message:string) => new ApiError(503,message,'UNAVAILABLE');
export const id = z.uuid();
export const text = (max:number) => z.string().trim().min(1).max(max);
export const iso = z.iso.datetime({offset:true}).transform(value=>new Date(value).toISOString());
export const uuidParam = (request:Request,name='id') => id.parse(request.params[name]);
export const siteContact = z.strictObject({
  phone: z.string().trim().max(40).refine(value=>!value||/^[+0-9()\s.-]{7,40}$/.test(value),'Teléfono inválido'),
  email: z.union([z.literal(''),z.email().max(254)]).transform(value=>value.toLowerCase()),
  responsible: z.string().trim().max(120),
  bankAccountNumber: z.string().trim().max(40).transform(value=>value.replace(/\s+/g,'').toUpperCase())
    .refine(value=>!value||/^[A-Z0-9]{6,34}$/.test(value),'Número de cuenta inválido'),
});
export function scopedUser(state:State, id:string, allowed?:Role[]):User {
  const user=state.users.find(user=>user.id===id && user.enabled);
  if (!user || (allowed&&!allowed.includes(user.role))) throw forbidden();
  return user;
}
