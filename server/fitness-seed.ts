import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {fitnessGoals, fitnessLevels, fitnessModalities} from './fitness-types.ts';
import type {FitnessBeverage, FitnessGoal, FitnessLevel, FitnessLibrary, FitnessMedia, FitnessModality, FitnessNutritionBundle, FitnessRecipe, FitnessSource, FitnessState, FitnessWorkoutTemplate} from './fitness-types.ts';

type RawExercise = {slug:string;nameEs:string;movementPattern:string;primaryMuscleGroup:string;secondaryMuscleGroups:string[];modality:'pesas'|'máquina'|'banda'|'peso corporal'|'cardio'|'movilidad'|'deporte';equipment:string[];levelMin:FitnessLevel;levelMax:FitnessLevel;instructionsEs:string;breathingEs:string;commonErrorsEs:string[];safetyNotesEs:string;setsDefault:number;repsMin:number|null;repsMax:number|null;durationSeconds?:number;restSeconds:number;targetRpeMin:number;targetRpeMax:number;alternatives:string[];contraindicationFlags?:string[];energyMethod?:string;sourceName:string;sourceId:string;sourceUrl:string;licenseCode:string;creatorCredit:string};
type RawItem = [string,number,number,number,number,number];
type RawTemplate = {slug:string;nameEs:string;descriptionEs:string;level:FitnessLevel;goal:FitnessGoal;modality:FitnessModality;muscleGroup:string;daysPerWeek:number;sessionMinutes:number;warmupMinutes:number;cooldownMinutes:number;metMin:number;metMax:number;progressionRule:string;safetyNote:string;requiresProfessionalReview:boolean;nutritionBundleId:string;items:RawItem[]};
type RawBundle = {slug:string;nameEs:string;goal:FitnessGoal;trainingContext:string;calorieBasis:string;calorieAdjustmentMin:number;calorieAdjustmentMax:number;proteinGPerKgMin:number;proteinGPerKgMax:number;carbsGPerKgMin:number;carbsGPerKgMax:number;fatGPerKgMin:number;fatGPerKgMax:number;mealCount:number;hydrationNoteEs:string;preTrainingNoteEs:string;postTrainingNoteEs:string;eventNoteEs:string;requiresProfessionalReview:boolean;sourceIds:string[]};
type RawRecipe = [string,string,FitnessRecipe['mealType'],number,number,number,number,number,number,number,string[],...number[]];
type ImportedRecipe = FitnessRecipe & { sourceUrl?: string; sourceName?: string; sourceLicense?: string; attribution?: string; photoStatus?: 'pending' | 'ready' };
function loadRaw() {
  const candidates=[new URL('../data/fitness-library.json',import.meta.url),new URL('../../data/fitness-library.json',import.meta.url)];
  const file=candidates.find(candidate=>existsSync(fileURLToPath(candidate)));
  if(!file) throw new Error('No se encuentra data/fitness-library.json');
  return JSON.parse(readFileSync(file,'utf8')) as {
    seedVersion: string;
    accessedAt: string;
    sources: Omit<FitnessSource, 'accessedAt'>[];
    muscleGroups: {slug:string;nameEs:string;descriptionEs:string;displayOrder:number}[];
    exercises: RawExercise[];
    workoutTemplates: RawTemplate[];
    nutritionBundles: RawBundle[];
    recipes: RawRecipe[];
  };
}

function loadImportedRecipes(): FitnessRecipe[] | undefined {
  const candidates=[new URL('../data/fitness-recipes-375.json',import.meta.url),new URL('../../data/fitness-recipes-375.json',import.meta.url)];
  const file=candidates.find(candidate=>existsSync(fileURLToPath(candidate)));
  if(!file) return undefined;
  const recipes=JSON.parse(readFileSync(fileURLToPath(file),'utf8')) as ImportedRecipe[];
  if(recipes.length!==375) throw new Error(`El catálogo de recetas debe contener 375 fichas; contiene ${recipes.length}.`);
  return recipes;
}

const slug=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const idFor=(prefix:string,value:string)=>`${prefix}-${slug(value)}`;
const round=(value:number,decimals=0)=>Number(value.toFixed(decimals));

const foodNames:Record<number,string>={173757:'Garbanzos cocidos',168878:'Arroz blanco cocido',170108:'Pimiento rojo crudo'};
const beverageTemplates:Omit<FitnessBeverage,'bundleId'|'bundleNameEs'>[]=[
  {id:'beverage-agua-citrica-menta',nameEs:'Agua cítrica con menta',descriptionEs:'Agua aromatizada sin azúcar para facilitar la ingesta de líquidos durante el día.',purposeEs:'Hidratación cotidiana',timingEs:'Antes, durante o después de sesiones cortas',servings:1,kcalPerServing:6,carbsG:1.5,proteinG:0,sodiumMg:5,ingredientsEs:['500 ml de agua fría','30 g de limón en rodajas','5 g de hojas de menta','Hielo al gusto'],preparationEs:'Mezcla el agua con el limón y la menta, deja reposar 10 minutos y sirve con hielo.',characteristicsEs:['Sin cafeína','Sin azúcar añadido','Aporta sabor con pocas calorías'],warningEs:'No sustituye una estrategia individual de hidratación ni repone electrolitos de forma relevante.',sourceUrl:'https://fdc.nal.usda.gov/api-guide/',sourceName:'USDA FoodData Central',status:'published'},
  {id:'beverage-isotonica-naranja-miel',nameEs:'Bebida de naranja, miel y sal',descriptionEs:'Mezcla casera de agua, hidratos y una pequeña cantidad de sal para esfuerzos prolongados.',purposeEs:'Aporte de líquidos, hidratos y sodio',timingEs:'Durante sesiones largas o con mucho calor',servings:1,kcalPerServing:84,carbsG:21,proteinG:0.5,sodiumMg:200,ingredientsEs:['350 ml de agua','150 ml de zumo de naranja','15 g de miel','0,5 g de sal'],preparationEs:'Disuelve la miel y la sal en el agua, añade el zumo y enfría antes de llevar a la sesión.',characteristicsEs:['Aporta hidratos rápidos','Incluye sodio orientativo','Sin cafeína'],warningEs:'La necesidad de hidratos y sodio depende de duración, calor y sudoración; no es una receta universal.',sourceUrl:'https://acsm.org/9-facts-hydration-electrolytes/',sourceName:'American College of Sports Medicine y USDA FoodData Central',status:'published'},
  {id:'beverage-agua-coco-lima',nameEs:'Agua de coco con lima',descriptionEs:'Bebida ligera con agua de coco y lima para variar la hidratación después de entrenar.',purposeEs:'Hidratación con aporte moderado de hidratos',timingEs:'Después de sesiones moderadas o junto a una comida',servings:1,kcalPerServing:60,carbsG:14,proteinG:1, sodiumMg:45,ingredientsEs:['330 ml de agua de coco sin azúcar añadido','15 ml de zumo de lima','Hielo al gusto'],preparationEs:'Mezcla el agua de coco con la lima y sirve fría.',characteristicsEs:['Sin cafeína','Aporta potasio de forma natural','Sabor ácido y refrescante'],warningEs:'Revisa la etiqueta si eliges una versión envasada; el contenido de azúcar y minerales puede variar.',sourceUrl:'https://fdc.nal.usda.gov/food-search/?query=coconut%20water',sourceName:'USDA FoodData Central',status:'published'},
  {id:'beverage-batido-yogur-platano-avena',nameEs:'Batido de yogur, plátano y avena',descriptionEs:'Bebida densa con hidratos y proteína para acompañar la recuperación tras el entrenamiento.',purposeEs:'Recuperación y aporte de energía',timingEs:'Después de fuerza o sesiones exigentes',servings:1,kcalPerServing:244,carbsG:39,proteinG:13,sodiumMg:115,ingredientsEs:['200 g de yogur natural','100 g de plátano','20 g de copos de avena','100 ml de agua','5 g de cacao puro'],preparationEs:'Tritura todos los ingredientes hasta obtener una textura homogénea y consume al momento.',characteristicsEs:['Aporta proteína e hidratos','Sin azúcar añadido si el yogur es natural','Puede prepararse sin cafeína'],warningEs:'Contiene lácteos y avena; adapta la ración a tolerancia, objetivo y resto de la comida.',sourceUrl:'https://fdc.nal.usda.gov/api-guide/',sourceName:'USDA FoodData Central',status:'published'},
  {id:'beverage-infusion-fria-frutos-rojos',nameEs:'Infusión fría de frutos rojos',descriptionEs:'Infusión sin cafeína con fruta para una opción refrescante y baja en calorías.',purposeEs:'Hidratación baja en calorías',timingEs:'Durante el día o después de sesiones suaves',servings:1,kcalPerServing:32,carbsG:8,proteinG:0.4,sodiumMg:4,ingredientsEs:['450 ml de agua','1 bolsita de infusión de hibisco sin cafeína','80 g de frutos rojos','Hielo al gusto'],preparationEs:'Infusiona el hibisco, deja enfriar, añade los frutos rojos y sirve con hielo.',characteristicsEs:['Sin cafeína','Baja en calorías','Sin azúcar añadido'],warningEs:'La fruta aporta sabor, pero esta bebida no sustituye una comida ni una reposición completa de electrolitos.',sourceUrl:'https://fdc.nal.usda.gov/api-guide/',sourceName:'USDA FoodData Central',status:'published'},
];

export function beverageCatalogForBundles(bundles:Pick<FitnessNutritionBundle,'id'|'nameEs'>[]):FitnessBeverage[] {
  return bundles.flatMap(bundle=>beverageTemplates.map(beverage=>({...beverage,id:`${beverage.id}-${slug(bundle.id)}`,bundleId:bundle.id,bundleNameEs:bundle.nameEs,purposeEs:`${beverage.purposeEs} · Ficha: ${bundle.nameEs}`,characteristicsEs:[...beverage.characteristicsEs,`Seleccionada para ${bundle.nameEs}.`],warningEs:`${beverage.warningEs} Revisa la ficha «${bundle.nameEs}» y tu tolerancia individual.`}))).map((beverage,index)=>({...beverage,id:`${beverage.id}-${index+1}`}));
}

export function seedFitnessLibrary(): FitnessLibrary {
  const raw=loadRaw();
  const accessedAt=raw.accessedAt;
  const sources:FitnessSource[]=raw.sources.map(source=>({...source,accessedAt}));
  const muscleGroups=raw.muscleGroups.map((group,index)=>({id:idFor('muscle',group.slug),...group,isActive:true,displayOrder:group.displayOrder??index+1}));
  const groupId=(value:string)=>idFor('muscle',value);
  const media:FitnessMedia[]=[];
  const movementMedia=(exerciseSlug:string)=>exerciseSlug.includes('remo')||exerciseSlug.includes('press')||exerciseSlug.includes('curl')||exerciseSlug.includes('elevacion')?'exercises/remo.gif':exerciseSlug.includes('plancha')||exerciseSlug.includes('dead-bug')||exerciseSlug.includes('respiracion')||exerciseSlug.includes('movilidad')||exerciseSlug.includes('estiramiento')?'exercises/plancha.gif':'exercises/sentadilla.gif';
  const addMedia=(id:string,pathOrUrl:string,altTextEs:string,captionEs:string,sourceUrl:string,creatorCredit:string,licenseCode:string,kind:FitnessMedia['kind']='poster'):string=>{
    media.push({id,kind,pathOrUrl,altTextEs,captionEs,sourceUrl,creatorCredit,licenseCode,attributionText:licenseCode==='APP-GYM-OWN'?'Contenido propio de App-Gym.':`Atribución: ${creatorCredit}.`,reuseAllowed:true,status:'published',checkedAt:accessedAt});
    return id;
  };
  const exercises=raw.exercises.map(exercise=>{
    const id=idFor('exercise',exercise.slug);
    const posterMediaId=addMedia(`media-exercise-${slug(exercise.slug)}`,`/media/${movementMedia(exercise.slug)}`,`GIF explicativo de ${exercise.nameEs}`,`Secuencia animada de ${exercise.nameEs}: posición inicial, recorrido y posición final.`,'https://app-gym.local/editorial','Equipo editorial App-Gym','APP-GYM-OWN','gif');
    const alternatives=(exercise.alternatives??[]).map((value:string)=>idFor('exercise',value));
    return {...exercise,id,primaryMuscleGroup:groupId(exercise.primaryMuscleGroup),secondaryMuscleGroups:exercise.secondaryMuscleGroups.map(groupId),repsMin:exercise.durationSeconds?null:exercise.repsMin,repsMax:exercise.durationSeconds?null:exercise.repsMax,alternativeExerciseIds:alternatives,posterMediaId,demoMediaId:posterMediaId,contraindicationFlags:exercise.contraindicationFlags??['dolor','lesión','síntomas'],energyMethod:exercise.energyMethod??'La energía se estima por sesión con MET y duración; no se atribuye a un músculo aislado.',isPublished:true,sourceUrl:exercise.sourceUrl,sourceName:exercise.sourceName,sourceId:exercise.sourceId,creatorCredit:exercise.creatorCredit,licenseCode:exercise.licenseCode};
  });
  const exerciseBySlug=new Map(exercises.map(exercise=>[exercise.slug,exercise]));
  const nutritionBundles:FitnessNutritionBundle[]=raw.nutritionBundles.map(bundle=>({id:idFor('nutrition',bundle.slug),...bundle,level:'Moderado',version:1,status:'published',sourceIds:bundle.sourceIds}));
  addMedia('media-recipe-placeholder','/media/recipe-cover.webp','Foto pendiente de la receta','La fotografía original de App-Gym está pendiente de generación.','https://app-gym.local/editorial','Equipo editorial App-Gym','APP-GYM-OWN');
  const nutritionBySlug=new Map(nutritionBundles.map(bundle=>[bundle.slug,bundle]));
  const templates:FitnessWorkoutTemplate[]=raw.workoutTemplates.map(template=>{
    const items=template.items.map((item,itemIndex:number)=>{
      const exercise=exerciseBySlug.get(item[0]);
      if(!exercise) throw new Error(`Ejercicio de semilla inexistente: ${item[0]}`);
      const isTimed=Boolean(exercise.durationSeconds);
      return {id:`${idFor('workout-item',template.slug)}-${itemIndex+1}`,dayNumber:Math.floor(itemIndex/4)+1,displayOrder:itemIndex+1,exerciseId:exercise.id,sets:item[1],...(isTimed?{durationSeconds:exercise.durationSeconds}:{repsMin:item[2],repsMax:item[3]}),restSeconds:item[4],targetRpe:item[5],tempo:isTimed?'Ritmo sostenible':'2-1-2',loadGuidance:isTimed?'Mantén una intensidad que permita recuperar la respiración.':'Escoge una carga que deje una o dos repeticiones en reserva.',alternativeExerciseId:exercise.alternativeExerciseIds[0]??exercise.id};
    });
    const kcalMin=round(template.metMin*3.5*70/200*template.sessionMinutes);
    const kcalMax=round(template.metMax*3.5*70/200*template.sessionMinutes);
    const nutrition=nutritionBySlug.get(template.nutritionBundleId);
    return {id:idFor('workout',template.slug),slug:template.slug,nameEs:template.nameEs,descriptionEs:template.descriptionEs,level:template.level as FitnessLevel,goal:template.goal,modality:template.modality,muscleGroup:groupId(template.muscleGroup),daysPerWeek:template.daysPerWeek,sessionMinutes:template.sessionMinutes,warmupMinutes:template.warmupMinutes,cooldownMinutes:template.cooldownMinutes,estimatedKcalMin:kcalMin,estimatedKcalMax:kcalMax,calorieReferenceWeightKg:70,calorieMethod:'MET verificado × 3,5 × peso en kg / 200 × minutos; rango editorial con incertidumbre.',metMin:template.metMin,metMax:template.metMax,progressionRule:template.progressionRule,safetyNote:template.safetyNote,requiresProfessionalReview:template.requiresProfessionalReview,nutritionBundleId:nutrition?.id??idFor('nutrition',template.nutritionBundleId),version:1,status:'published',publishedAt:`${raw.accessedAt}T09:00:00.000Z`,createdBy:'content-seed',items};
  });
  const importedRecipes=loadImportedRecipes();
  const recipes:FitnessRecipe[]=importedRecipes??raw.recipes.map(recipe=>{
    const [recipeSlug,title,mealType,servings,prepMinutes,cookMinutes,kcalPerServing,proteinG,carbsG,fatG,allergens,...ingredientValues]=recipe;
    const ingredients=Array.from({length:ingredientValues.length/2},(_,ingredientIndex)=>{
      const grams=ingredientValues[ingredientIndex*2] as number;
      const fdcId=ingredientValues[ingredientIndex*2+1] as number;
      return {name:foodNames[fdcId]??'Ingrediente pendiente de revisión',quantity:grams,unit:'g',grams,fdcId,sourceDate:'2019-04-01'};
    });
    const heroMediaId=addMedia(`media-recipe-${slug(recipeSlug)}`,'/media/recipe-cover.webp',`Imagen del plato ${title}`,`Plato terminado: ${title}.`,'https://app-gym.local/editorial','Equipo editorial App-Gym','APP-GYM-OWN');
    const stepMediaId=addMedia(`media-recipe-step-${slug(recipeSlug)}`,'/media/recipe-prep.webp',`Preparación de ${title}`,`Paso de preparación: ${title}.`,'https://app-gym.local/editorial','Equipo editorial App-Gym','APP-GYM-OWN');
    return {id:idFor('recipe',recipeSlug),slug:recipeSlug,titleEs:title,descriptionEs:'Receta editorial de App-Gym con cantidades orientativas y sustituciones editables.',mealType,servings,prepMinutes,cookMinutes,kcalPerServing,proteinG,carbsG,fatG,fiberG:round((proteinG+carbsG)/4,1),nutritionStatus:'published',nutritionSource:'USDA FoodData Central · SR Legacy · comprobado 2019-04-01',allergenCodes:allergens,dietTags:['editorial','ración ajustable'],heroMediaId,stepMediaIds:[stepMediaId],utensilsEs:['Tabla','Cuchillo','Sartén'],substitutionsEs:['Si cambias un ingrediente, recalcula la ración y revisa alérgenos.','Los alérgenos desconocidos se muestran como pendientes de revisión.'],ingredients,steps:[{number:1,preparationEs:'Prepara y pesa los ingredientes según la ración seleccionada.',minutes:prepMinutes,utensil:'Tabla',mediaId:stepMediaId},{number:2,preparationEs:'Cocina o mezcla con control de tiempo y temperatura.',minutes:cookMinutes,utensil:'Sartén'},{number:3,preparationEs:'Reparte en las raciones y deja enfriar antes de guardar.',minutes:5,utensil:'Recipiente'}],status:'published',photoStatus:'pending'};
  });
  const templatesByLevel=new Map<FitnessLevel,FitnessWorkoutTemplate[]>();
  for(const level of fitnessLevels) templatesByLevel.set(level,templates.filter(template=>template.level===level));
  const matrix=muscleGroups.flatMap((group,groupIndex)=>fitnessLevels.flatMap(level=>fitnessGoals.flatMap((goal,goalIndex)=>Array.from({length:3},(_,variantIndex)=>{
    const available=templatesByLevel.get(level)??templates;
    const template=available[(groupIndex+goalIndex*2+variantIndex)%available.length];
    const nutritionGoal=goal==='bajar de peso'?'reduccion':goal==='subir de peso'?'aumento':goal==='ganar fuerza'?'fuerza':goal==='crear resistencia'?'resistencia':goal==='preparar un evento o disciplina'?'evento':'mantenimiento';
    const nutrition=nutritionBySlug.get(nutritionGoal)??nutritionBundles[0];
    return {id:`matrix-${group.slug}-${slug(level)}-${slug(goal)}-${variantIndex+1}`,muscleGroupId:group.id,level,goal,modality:fitnessModalities[(groupIndex+goalIndex+variantIndex)%fitnessModalities.length],workoutTemplateId:template.id,nutritionBundleId:nutrition.id,variantCode:`${group.slug.slice(0,3).toUpperCase()}-${level.slice(0,3).toUpperCase()}-${variantIndex+1}`,priority:variantIndex+1,tags:[group.slug,slug(goal),slug(template.modality)],isPublished:true};
  }))));
  return {seedVersion:raw.seedVersion,refreshedAt:`${accessedAt}T09:00:00.000Z`,muscleGroups,exercises,workoutTemplates:templates,nutritionBundles,recipes,beverages:beverageCatalogForBundles(nutritionBundles),matrix,media,sources};
}

export function seedFitnessState(): FitnessState { return {library:seedFitnessLibrary(),assignments:[]}; }
