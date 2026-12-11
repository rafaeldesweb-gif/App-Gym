export const fitnessLevels = ['Principiante', 'Moderado', 'Atleta', 'Élite'] as const;
export type FitnessLevel = typeof fitnessLevels[number];

export const fitnessGoals = [
  'bajar de peso',
  'mantener',
  'subir de peso',
  'ganar fuerza',
  'crear resistencia',
  'preparar un evento o disciplina',
  'mejorar movilidad',
  'lograr un objetivo concreto',
] as const;
export type FitnessGoal = typeof fitnessGoals[number];

export const fitnessModalities = ['fuerza', 'hipertrofia', 'potencia', 'resistencia', 'movilidad', 'circuito', 'carrera', 'ciclismo', 'deporte específico', 'recuperación activa'] as const;
export type FitnessModality = typeof fitnessModalities[number];

export type FitnessSource = {
  id: string;
  sourceType: 'evidence' | 'nutrition' | 'exercise' | 'met' | 'editorial';
  title: string;
  organization: string;
  url: string;
  licenseCode: string;
  accessedAt: string;
  notes: string;
  evidenceScope: string;
};

export type FitnessMedia = {
  id: string;
  kind: 'image' | 'gif' | 'video' | 'poster' | 'step_image';
  pathOrUrl: string;
  altTextEs: string;
  captionEs: string;
  sourceUrl: string;
  creatorCredit: string;
  licenseCode: string;
  attributionText: string;
  reuseAllowed: boolean;
  status: 'published' | 'pending_license_review' | 'archived';
  checkedAt: string;
  staticFallbackMediaId?: string;
};

export type FitnessMuscleGroup = { id: string; slug: string; nameEs: string; descriptionEs: string; displayOrder: number; isActive: boolean };

export type FitnessExercise = {
  id: string;
  slug: string;
  nameEs: string;
  movementPattern: string;
  primaryMuscleGroup: string;
  secondaryMuscleGroups: string[];
  modality: 'pesas' | 'máquina' | 'banda' | 'peso corporal' | 'cardio' | 'movilidad' | 'deporte';
  equipment: string[];
  levelMin: FitnessLevel;
  levelMax: FitnessLevel;
  instructionsEs: string;
  breathingEs: string;
  commonErrorsEs: string[];
  safetyNotesEs: string;
  setsDefault: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSeconds?: number;
  restSeconds: number;
  targetRpeMin: number;
  targetRpeMax: number;
  alternativeExerciseIds: string[];
  contraindicationFlags: string[];
  energyMethod: string;
  posterMediaId: string;
  demoMediaId: string;
  sourceName: string;
  sourceId: string;
  sourceUrl: string;
  licenseCode: string;
  creatorCredit: string;
  isPublished: boolean;
};

export type FitnessWorkoutItem = {
  id: string;
  dayNumber: number;
  displayOrder: number;
  exerciseId: string;
  sets: number;
  repsMin?: number;
  repsMax?: number;
  durationSeconds?: number;
  restSeconds: number;
  targetRpe: number;
  tempo: string;
  loadGuidance: string;
  instructionsOverrideEs?: string;
  alternativeExerciseId: string;
};

export type FitnessWorkoutTemplate = {
  id: string;
  slug: string;
  nameEs: string;
  descriptionEs: string;
  level: FitnessLevel;
  goal: FitnessGoal;
  modality: FitnessModality;
  muscleGroup: string;
  daysPerWeek: number;
  sessionMinutes: number;
  warmupMinutes: number;
  cooldownMinutes: number;
  estimatedKcalMin: number;
  estimatedKcalMax: number;
  calorieReferenceWeightKg: number;
  calorieMethod: string;
  metMin: number;
  metMax: number;
  progressionRule: string;
  safetyNote: string;
  requiresProfessionalReview: boolean;
  nutritionBundleId: string;
  version: number;
  status: 'published' | 'draft' | 'archived';
  publishedAt: string;
  createdBy: string;
  items: FitnessWorkoutItem[];
};

export type FitnessNutritionBundle = {
  id: string;
  slug: string;
  nameEs: string;
  goal: FitnessGoal;
  level: FitnessLevel;
  trainingContext: string;
  calorieBasis: string;
  calorieAdjustmentMin: number;
  calorieAdjustmentMax: number;
  proteinGPerKgMin: number;
  proteinGPerKgMax: number;
  carbsGPerKgMin: number;
  carbsGPerKgMax: number;
  fatGPerKgMin: number;
  fatGPerKgMax: number;
  mealCount: number;
  hydrationNoteEs: string;
  preTrainingNoteEs: string;
  postTrainingNoteEs: string;
  eventNoteEs: string;
  requiresProfessionalReview: boolean;
  version: number;
  status: 'published' | 'draft' | 'archived';
  sourceIds: string[];
};

export type FitnessRecipeIngredient = { name: string; quantity: number; unit: string; grams: number; fdcId?: number; sourceDate?: string };
export type FitnessRecipeStep = { number: number; preparationEs: string; minutes: number; utensil: string; mediaId?: string };
export type FitnessRecipe = {
  id: string;
  slug: string;
  titleEs: string;
  descriptionEs: string;
  mealType: 'desayuno' | 'almuerzo' | 'comida' | 'cena' | 'tentempié';
  servings: number;
  prepMinutes: number;
  cookMinutes: number;
  kcalPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  nutritionStatus: 'published' | 'review';
  nutritionSource: string;
  allergenCodes: string[];
  dietTags: string[];
  heroMediaId: string;
  stepMediaIds: string[];
  utensilsEs: string[];
  substitutionsEs: string[];
  ingredients: FitnessRecipeIngredient[];
  steps: FitnessRecipeStep[];
  status: 'published' | 'draft' | 'archived';
  photoStatus?: 'pending' | 'ready';
  sourceUrl?: string;
  sourceName?: string;
  sourceLicense?: string;
  attribution?: string;
};
export type FitnessBeverage = {
  id: string;
  bundleId: string;
  bundleNameEs: string;
  nameEs: string;
  descriptionEs: string;
  purposeEs: string;
  timingEs: string;
  servings: number;
  kcalPerServing: number;
  carbsG: number;
  proteinG: number;
  sodiumMg: number;
  ingredientsEs: string[];
  preparationEs: string;
  characteristicsEs: string[];
  warningEs: string;
  sourceUrl: string;
  sourceName: string;
  status: 'published' | 'draft' | 'archived';
};

export type FitnessMatrixRow = {
  id: string;
  muscleGroupId: string;
  level: FitnessLevel;
  goal: FitnessGoal;
  modality: FitnessModality;
  workoutTemplateId: string;
  nutritionBundleId: string;
  variantCode: string;
  priority: number;
  tags: string[];
  isPublished: boolean;
};

export type FitnessLibrary = {
  seedVersion: string;
  refreshedAt: string;
  muscleGroups: FitnessMuscleGroup[];
  exercises: FitnessExercise[];
  workoutTemplates: FitnessWorkoutTemplate[];
  nutritionBundles: FitnessNutritionBundle[];
  recipes: FitnessRecipe[];
  beverages: FitnessBeverage[];
  matrix: FitnessMatrixRow[];
  media: FitnessMedia[];
  sources: FitnessSource[];
};

export type FitnessAssignment = {
  id: string;
  siteId: string;
  memberId: string;
  trainerId: string;
  appointmentId?: string;
  bundleId: string;
  workoutVersionSnapshot: string;
  nutritionVersionSnapshot: string;
  startsOn: string;
  endsOn?: string;
  status: 'assigned' | 'in_progress' | 'completed' | 'cancelled';
  assignedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  note?: string;
};

export type FitnessState = { library: FitnessLibrary; assignments: FitnessAssignment[] };
