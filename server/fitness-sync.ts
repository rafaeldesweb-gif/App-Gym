import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createClient} from '@supabase/supabase-js';
import {seedFitnessLibrary} from './fitness-seed.ts';
import {ensureFitnessMedia} from './fitness-media.ts';
import type {FitnessLibrary} from './fitness-types.ts';

const url=process.env.SUPABASE_URL;
const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!secret) throw new Error('SUPABASE_URL y SUPABASE_SECRET_KEY son obligatorios para renovar la biblioteca.');
const client=createClient(url,secret,secret.startsWith('sb_secret_')?{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},global:{headers:{Authorization:''}}}:{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}});
const dryRun=process.argv.includes('--dry-run');
const chunked=async(table:string,rows:Record<string,unknown>[],onConflict:string)=>{
  if(dryRun) return;
  for(let index=0;index<rows.length;index+=100) {
    const {error}=await client.from(table).upsert(rows.slice(index,index+100),{onConflict});
    if(error) throw new Error(`FITNESS_SYNC_${table.toUpperCase()}: ${error.message}${error.code ? ` [${error.code}]` : ''}`);
  }
};

async function uploadMedia(library:FitnessLibrary) {
  const sourcePaths=new Map(library.media.map(media=>[media.id,media.pathOrUrl.replace(/^\/media\//,'')]));
  const result={...library,media:library.media.map(media=>({...media,pathOrUrl:`fitness/${media.id}${media.pathOrUrl.endsWith('.gif')?'.gif':'.webp'}`}))};
  if(dryRun) return result;
  for(const media of result.media) {
    const source=sourcePaths.get(media.id)??'gym-training.webp';
    const bytes=await readFile(resolve('public','media',source));
    const {error}=await client.storage.from('gym-fitness').upload(media.pathOrUrl,bytes,{contentType:source.endsWith('.gif')?'image/gif':'image/webp',cacheControl:'31536000',upsert:true});
    if(error) throw new Error(`FITNESS_SYNC_MEDIA_${media.id}`);
  }
  return result;
}

async function sync() {
  await ensureFitnessMedia();
  const library=await uploadMedia(seedFitnessLibrary());
  await chunked('content_sources',library.sources.map(source=>({id:source.id,source_type:source.sourceType,title:source.title,organization:source.organization,url:source.url,license_code:source.licenseCode,accessed_at:source.accessedAt,notes:source.notes,evidence_scope:source.evidenceScope,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_muscle_groups',library.muscleGroups.map(group=>({id:group.id,slug:group.slug,name_es:group.nameEs,description_es:group.descriptionEs,display_order:group.displayOrder,is_active:group.isActive,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_media',library.media.map(media=>({id:media.id,kind:media.kind,path_or_url:media.pathOrUrl,alt_text_es:media.altTextEs,caption_es:media.captionEs,source_url:media.sourceUrl,creator_credit:media.creatorCredit,license_code:media.licenseCode,attribution_text:media.attributionText,reuse_allowed:media.reuseAllowed,status:media.status,checked_at:media.checkedAt,static_fallback_media_id:media.staticFallbackMediaId??null,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_exercises',library.exercises.map(exercise=>({id:exercise.id,slug:exercise.slug,name_es:exercise.nameEs,movement_pattern:exercise.movementPattern,primary_muscle_group:exercise.primaryMuscleGroup,secondary_muscle_groups:exercise.secondaryMuscleGroups,modality:exercise.modality,equipment:exercise.equipment,level_min:exercise.levelMin,level_max:exercise.levelMax,instructions_es:exercise.instructionsEs,breathing_es:exercise.breathingEs,common_errors_es:exercise.commonErrorsEs,safety_notes_es:exercise.safetyNotesEs,sets_default:exercise.setsDefault,reps_min:exercise.repsMin??null,reps_max:exercise.repsMax??null,duration_seconds:exercise.durationSeconds??null,rest_seconds:exercise.restSeconds,target_rpe_min:exercise.targetRpeMin,target_rpe_max:exercise.targetRpeMax,alternative_exercise_ids:exercise.alternativeExerciseIds,contraindication_flags:exercise.contraindicationFlags,energy_method:exercise.energyMethod,poster_media_id:exercise.posterMediaId,demo_media_id:exercise.demoMediaId,source_name:exercise.sourceName,source_id:exercise.sourceId,source_url:exercise.sourceUrl,license_code:exercise.licenseCode,creator_credit:exercise.creatorCredit,is_published:exercise.isPublished,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_nutrition_bundles',library.nutritionBundles.map(bundle=>({id:bundle.id,slug:bundle.slug,name_es:bundle.nameEs,goal:bundle.goal,level:bundle.level,training_context:bundle.trainingContext,calorie_basis:bundle.calorieBasis,calorie_adjustment_min:bundle.calorieAdjustmentMin,calorie_adjustment_max:bundle.calorieAdjustmentMax,protein_g_per_kg_min:bundle.proteinGPerKgMin,protein_g_per_kg_max:bundle.proteinGPerKgMax,carbs_g_per_kg_min:bundle.carbsGPerKgMin,carbs_g_per_kg_max:bundle.carbsGPerKgMax,fat_g_per_kg_min:bundle.fatGPerKgMin,fat_g_per_kg_max:bundle.fatGPerKgMax,meal_count:bundle.mealCount,hydration_note_es:bundle.hydrationNoteEs,pre_training_note_es:bundle.preTrainingNoteEs,post_training_note_es:bundle.postTrainingNoteEs,event_note_es:bundle.eventNoteEs,requires_professional_review:bundle.requiresProfessionalReview,version:bundle.version,status:bundle.status,source_ids:bundle.sourceIds,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_workout_templates',library.workoutTemplates.map(template=>({id:template.id,slug:template.slug,name_es:template.nameEs,description_es:template.descriptionEs,level:template.level,goal:template.goal,modality:template.modality,muscle_group:template.muscleGroup,days_per_week:template.daysPerWeek,session_minutes:template.sessionMinutes,warmup_minutes:template.warmupMinutes,cooldown_minutes:template.cooldownMinutes,estimated_kcal_min:template.estimatedKcalMin,estimated_kcal_max:template.estimatedKcalMax,calorie_reference_weight_kg:template.calorieReferenceWeightKg,calorie_method:template.calorieMethod,met_min:template.metMin,met_max:template.metMax,progression_rule:template.progressionRule,safety_note:template.safetyNote,requires_professional_review:template.requiresProfessionalReview,nutrition_bundle_id:template.nutritionBundleId,version:template.version,status:template.status,published_at:template.publishedAt,created_by:template.createdBy,updated_at:new Date().toISOString()})), 'id');
  await chunked('fitness_workout_items',library.workoutTemplates.flatMap(template=>template.items.map(item=>({id:item.id,workout_template_id:template.id,day_number:item.dayNumber,display_order:item.displayOrder,exercise_id:item.exerciseId,sets:item.sets,reps_min:item.repsMin??null,reps_max:item.repsMax??null,duration_seconds:item.durationSeconds??null,rest_seconds:item.restSeconds,target_rpe:item.targetRpe,tempo:item.tempo,load_guidance:item.loadGuidance,instructions_override_es:item.instructionsOverrideEs??null,alternative_exercise_id:item.alternativeExerciseId}))), 'id');
  await chunked('fitness_recipes',library.recipes.map(recipe=>({id:recipe.id,slug:recipe.slug,title_es:recipe.titleEs,description_es:recipe.descriptionEs,meal_type:recipe.mealType,servings:recipe.servings,prep_minutes:recipe.prepMinutes,cook_minutes:recipe.cookMinutes,kcal_per_serving:recipe.kcalPerServing,protein_g:recipe.proteinG,carbs_g:recipe.carbsG,fat_g:recipe.fatG,fiber_g:recipe.fiberG,nutrition_status:recipe.nutritionStatus,nutrition_source:recipe.nutritionSource,allergen_codes:recipe.allergenCodes,diet_tags:recipe.dietTags,hero_media_id:recipe.heroMediaId,step_media_ids:recipe.stepMediaIds,utensils_es:recipe.utensilsEs,substitutions_es:recipe.substitutionsEs,status:recipe.status,updated_at:new Date().toISOString()})), 'id');
  if(!dryRun) {
    const recipeIds=library.recipes.map(recipe=>recipe.id);
    const [{error:ingredientDeleteError},{error:stepDeleteError}]=await Promise.all([
      client.from('fitness_recipe_ingredients').delete().in('recipe_id',recipeIds),
      client.from('fitness_recipe_steps').delete().in('recipe_id',recipeIds),
    ]);
    if(ingredientDeleteError||stepDeleteError) throw new Error('FITNESS_SYNC_RECIPE_RESET');
  }
  await chunked('fitness_recipe_ingredients',library.recipes.flatMap(recipe=>recipe.ingredients.map((ingredient,index)=>({recipe_id:recipe.id,display_order:index+1,name:ingredient.name,quantity:ingredient.quantity,unit:ingredient.unit,grams:ingredient.grams,fdc_id:ingredient.fdcId??null,source_date:ingredient.sourceDate??null}))), 'recipe_id,display_order');
  await chunked('fitness_recipe_steps',library.recipes.flatMap(recipe=>recipe.steps.map(step=>({recipe_id:recipe.id,step_number:step.number,preparation_es:step.preparationEs,minutes:step.minutes,utensil:step.utensil,media_id:step.mediaId??null}))), 'recipe_id,step_number');
  await chunked('fitness_bundle_matrix',library.matrix.map(row=>({id:row.id,muscle_group_id:row.muscleGroupId,level:row.level,goal:row.goal,modality:row.modality,workout_template_id:row.workoutTemplateId,nutrition_bundle_id:row.nutritionBundleId,variant_code:row.variantCode,priority:row.priority,tags:row.tags,is_published:row.isPublished})), 'id');
  if(!dryRun) {
    const {error}=await client.from('fitness_catalog_state').upsert({id:'catalog',seed_version:library.seedVersion,refreshed_at:library.refreshedAt,payload:library,updated_at:new Date().toISOString()},{onConflict:'id'});
    if(error) throw new Error('FITNESS_SYNC_STATE');
  }
  console.log(`${dryRun?'Previsión':'Biblioteca renovada'}: ${library.muscleGroups.length} grupos, ${library.exercises.length} ejercicios, ${library.workoutTemplates.length} rutinas, ${library.recipes.length} recetas, ${library.matrix.length} variantes, ${library.media.length} medios.`);
}

void sync().catch(error=>{console.error(error instanceof Error?error.message:'No se pudo renovar la biblioteca.');process.exitCode=1;});
