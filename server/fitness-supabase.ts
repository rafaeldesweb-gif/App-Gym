import {createClient} from '@supabase/supabase-js';
import type {FitnessAssignment, FitnessLibrary} from './fitness-types.ts';

type RemoteAssignmentRow = {
  id:string; site_id:string; member_id:string; trainer_id:string; appointment_id?:string|null; bundle_id:string;
  workout_version_snapshot:Record<string,unknown>; nutrition_version_snapshot:Record<string,unknown>;
  starts_on:string; ends_on?:string|null; status:FitnessAssignment['status']; assigned_at:string;
  reviewed_by?:string|null; reviewed_at?:string|null; note?:string|null;
};

const options={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};

export type FitnessSupabaseStore = {
  enabled:true;
  readCatalog():Promise<FitnessLibrary|null>;
  listAssignments(siteId:string,memberId?:string,trainerId?:string):Promise<FitnessAssignment[]>;
  insertAssignment(item:FitnessAssignment):Promise<FitnessAssignment>;
  updateAssignment(id:string,siteId:string,status:FitnessAssignment['status'],reviewedBy?:string):Promise<FitnessAssignment>;
  signedMediaUrl(path:string,expiresIn:number):Promise<string>;
};

function mapAssignment(row:RemoteAssignmentRow):FitnessAssignment {
  return {id:row.id,siteId:row.site_id,memberId:row.member_id,trainerId:row.trainer_id,...(row.appointment_id?{appointmentId:row.appointment_id}:{}),bundleId:row.bundle_id,workoutVersionSnapshot:JSON.stringify(row.workout_version_snapshot),nutritionVersionSnapshot:JSON.stringify(row.nutrition_version_snapshot),startsOn:row.starts_on,...(row.ends_on?{endsOn:row.ends_on}:{}),status:row.status,assignedAt:row.assigned_at,...(row.reviewed_by?{reviewedBy:row.reviewed_by}:{}),...(row.reviewed_at?{reviewedAt:row.reviewed_at}:{}),...(row.note?{note:row.note}:{})};
}

function toRow(item:FitnessAssignment) {
  return {id:item.id,site_id:item.siteId,member_id:item.memberId,trainer_id:item.trainerId,appointment_id:item.appointmentId??null,bundle_id:item.bundleId,workout_version_snapshot:JSON.parse(item.workoutVersionSnapshot),nutrition_version_snapshot:JSON.parse(item.nutritionVersionSnapshot),starts_on:item.startsOn,ends_on:item.endsOn??null,status:item.status,assigned_at:item.assignedAt,reviewed_by:item.reviewedBy??null,reviewed_at:item.reviewedAt??null,note:item.note??null};
}

export function fitnessSupabaseStore(url:string|undefined,secret:string|undefined):FitnessSupabaseStore|undefined {
  if(!url||!secret) return undefined;
  const secretOptions=secret.startsWith('sb_secret_')?{...options,global:{headers:{Authorization:''}}}:options;
  const client=createClient(url,secret,secretOptions);
  return {
    enabled:true,
    async readCatalog() {
      const {data,error}=await client.from('fitness_catalog_state').select('payload').eq('id','catalog').maybeSingle();
      if(error) throw new Error('FITNESS_CATALOG_READ');
      return (data?.payload??null) as FitnessLibrary|null;
    },
    async listAssignments(siteId,memberId,trainerId) {
      let query=client.from('fitness_assignments').select('*').eq('site_id',siteId).order('starts_on',{ascending:false});
      if(memberId) query=query.eq('member_id',memberId);
      if(trainerId) query=query.eq('trainer_id',trainerId);
      const {data,error}=await query;
      if(error) throw new Error('FITNESS_ASSIGNMENT_READ');
      return (data??[]).map(row=>mapAssignment(row as RemoteAssignmentRow));
    },
    async insertAssignment(item) {
      const {data,error}=await client.from('fitness_assignments').insert(toRow(item)).select('*').single();
      if(error||!data) throw new Error('FITNESS_ASSIGNMENT_WRITE');
      return mapAssignment(data as RemoteAssignmentRow);
    },
    async updateAssignment(id,siteId,status,reviewedBy) {
      const update={status,...(reviewedBy?{reviewed_by:reviewedBy,reviewed_at:new Date().toISOString()}: {})};
      const {data,error}=await client.from('fitness_assignments').update(update).eq('id',id).eq('site_id',siteId).select('*').single();
      if(error||!data) throw new Error('FITNESS_ASSIGNMENT_UPDATE');
      return mapAssignment(data as RemoteAssignmentRow);
    },
    async signedMediaUrl(path,expiresIn) {
      const {data,error}=await client.storage.from('gym-fitness').createSignedUrl(path,expiresIn);
      if(error||!data?.signedUrl) throw new Error('FITNESS_MEDIA_READ');
      return data.signedUrl;
    },
  };
}
