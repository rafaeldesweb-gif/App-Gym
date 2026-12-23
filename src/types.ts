export const roles = ['Usuario', 'Entrenador', 'Administrativo', 'Superadmin'] as const;
export type Role = typeof roles[number];
export interface EditorialCustomCard { id:string; title:string; text:string; alt:string; photos:string[]; label?:string; section?:'calorias'|'recetas'|'bebidas'|'energeticos'|'complementos'; priceEur?:number; locked?:boolean }

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  siteId: string;
  siteName: string;
  mfaRequired?: boolean;
  avatarUrl?: string;
}

export interface Site {
  id: string;
  name: string;
  address: string;
  timezone: string;
  currency: string;
  openingHours: string | string[] | Record<string, string>;
  storyHours: number;
  theme: ThemeId;
  contact?: {phone?: string; email?: string; responsible?: string; bankAccountNumber?: string};
  editorial?: {logo?:string;logoAlt?:string;access?:string;accessAlt?:string;hero?:string;heroAlt?:string;heroTitle?:string;heroText?:string;training?:string;trainingAlt?:string;trainingTitle?:string;trainingText?:string;personalTraining?:string;personalTrainingAlt?:string;personalTrainingTitle?:string;personalTrainingText?:string;weekPlan?:string;weekPlanAlt?:string;weekPlanTitle?:string;weekPlanText?:string;space?:string;spaceSecondary?:string;spaceTertiary?:string;spaceAlt?:string;spaceTitle?:string;spaceText?:string;coaching?:string;coachingSecondary?:string;coachingTertiary?:string;coachingAlt?:string;coachingTitle?:string;coachingText?:string;pricing?:string;pricingSecondary?:string;pricingTertiary?:string;pricingAlt?:string;pricingTitle?:string;pricingText?:string;video?:string;videoAlt?:string;videoTitle?:string;videoText?:string;captions?:string;transcript?:string;customCards?:EditorialCustomCard[]};
}

export interface Trainer {
  id: string;
  name: string;
  specialty: string;
  avatarUrl?: string;
}

export interface Plan {
  id: string;
  name: string;
  amount: number;
  currency: string;
  interval: string;
}

export interface PublicData {
  demo: boolean;
  site: Site;
  trainers: Trainer[];
  plans: Plan[];
}

export interface Slot {
  id: string;
  trainerId: string;
  start: string;
  end: string;
  occupied?: { start: string; end: string; status: Booking['status'] }[];
  blocked?: { start: string; end: string }[];
}

export interface Booking extends Slot {
  memberId: string;
  trainerName: string;
  trainerAvatarUrl?: string;
  memberName: string;
  memberAvatarUrl?: string;
  status: 'pending_trainer' | 'pending_member' | 'confirmed' | 'cancelled';
}

export interface AgendaRange { start: string; end: string }
export interface SuperadminAgenda {
  date: string;
  site: Pick<Site, 'id' | 'name' | 'timezone' | 'openingHours'>;
  sites: { id: string; name: string; timezone: string }[];
  opening: AgendaRange[];
  trainers: { id: string; name: string; specialty: string; avatarUrl?: string; siteId: string; siteName: string; ranges: AgendaRange[] }[];
  administrators: { id: string; name: string; avatarUrl?: string; siteId: string; siteName: string; ranges: AgendaRange[] }[];
  bookings: { id: string; memberId: string; trainerId: string; memberName: string; memberAvatarUrl?: string; trainerName: string; trainerAvatarUrl?: string; start: string; end: string; status: Booking['status'] }[];
  timeline: { start: string; end: string; status: 'available' | 'reserved' | 'closed'; bookingId?: string; label?: string }[];
}

export interface RoutineItem {
  id: string;
  name: string;
  sets: number;
  reps: number | string;
  rest: number;
  instructions: string;
  alternative: string;
  startImage?: string;
  endImage?: string;
  demoImage?: string;
  fitnessMediaId?: string;
  duration?: number;
  effort?: number;
}

export interface Routine {
  id: string;
  title: string;
  level: string;
  objective: string;
  days: number;
  items: RoutineItem[];
  fitnessBundleId?: string;
}

export interface AdminRoutine extends Routine {
  at: string;
  memberName: string;
  trainerName: string;
  siteName: string;
  sessions: TrainingSession[];
}

export interface TrainingSet {
  itemId: string;
  itemName?: string;
  reps: number;
  load: number;
  duration: number;
}

export interface TrainingSession {
  id: string;
  routineId: string;
  at: string;
  note?: string;
  routineTitle?: string;
  sets: TrainingSet[];
}

export interface Progress {
  id: string;
  at: string;
  weight: number | null;
  waist: number | null;
  height: number | null;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  servings: number;
  prep: number;
  cook: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  image: string;
  allergens: string[] | string | null;
  ingredients: { name: string; amount: number; unit: string; fdcId?:number }[];
  steps: string[];
  stepsMedia?: string[];
  utensils?: string[];
  substitutions?: string[];
  routineIds?: string[];
  nutritionSource?: string;
  saved: boolean;
  rating: number | null;
}

export interface Meal {
  id: string;
  day: string | number;
  label: string;
  time: string;
  recipeId: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  bookingId?: string;
}

export interface MessageContact {
  id: string;
  name: string;
  role: Role;
  avatarUrl?: string;
  unread: number;
}

export interface MessageItem {
  id: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  senderAvatarUrl?: string;
  kind: 'text' | 'image' | 'audio';
  text: string;
  at: string;
  delivered: boolean;
  read: boolean;
  mediaUrl?: string;
  contentType?: string;
}

export interface Story {
  id: string;
  at: string;
  author: string;
  authorId?: string;
  mine?: boolean;
  caption: string;
  expiresAt: string;
  mediaUrl?: string;
  kind: 'image' | 'video' | 'text';
  hidden?: boolean;
}

export interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  at: string;
  receipt?: string;
}

export interface Invoice {
  id: string;
  amount: number;
  paid: number;
  currency: string;
  status: string;
  at: string;
  receipt?: string;
}

export interface Membership {
  status: string;
  planId: string;
  renewal?: string | null;
}

export type ThemeId = 'void-purple' | 'gym-green' | 'azul-neon' | 'ambar-fuego';

export interface Preferences {
  meals: boolean;
  email: boolean;
  push: boolean;
  progress: boolean;
  theme: ThemeId;
}

export interface DashboardData {
  bookings: Booking[];
  routine: Routine | null;
  recipes: Recipe[];
  routines?: AdminRoutine[];
  meals: Meal[];
  notices: Notice[];
  stories: Story[];
  membership: Membership | null;
  payments: Payment[];
  invoices?: Invoice[];
  users?: {id:string;name:string;avatarUrl?:string;role:Role;enabled:boolean}[];
  audit?: {id:string;action:string;at:string}[];
  progress: Progress[];
  sessions: TrainingSession[];
  messagesUnread: number;
  trainers: Trainer[];
  plans: Plan[];
  members: { id: string; name: string; avatarUrl?: string; role?: Role }[];
  metrics: { members: number; bookings: number; income: number; pending: number };
  analysis?: {
    labels: string[];
    members: number[];
    paidMembers: number[];
    unpaidMembers: number[];
    bookings: number[];
    income: number[];
    appEntries: number[];
    appExits: number[];
  };
  fitnessAssignments?: FitnessAssignmentSummary[];
  site: Site;
}

export interface FitnessAssignmentSummary {
  id: string;
  siteId: string;
  memberId: string;
  trainerId: string;
  appointmentId?: string;
  bundleId: string;
  startsOn: string;
  endsOn?: string;
  status: 'assigned' | 'in_progress' | 'completed' | 'cancelled';
  assignedAt: string;
  note?: string;
}

export interface FitnessLibraryRow {
  id: string;
  muscleGroupId: string;
  muscleGroupName: string;
  level: string;
  goal: string;
  modality: string;
  variantCode: string;
  priority: number;
  durationMin: number;
  kcalMin: number;
  kcalMax: number;
  equipment: string[];
  requiresProfessionalReview: boolean;
}

export interface FitnessLibraryResponse {
  source: 'supabase' | 'local-fallback';
  items: FitnessLibraryRow[];
  matrix: FitnessLibraryRow[];
  catalogs: { muscleGroups: { id: string; slug: string; nameEs: string }[]; levels: string[]; goals: string[]; modalities: string[]; equipment: string[] };
  sources: { id: string; title: string; organization: string; url: string; licenseCode: string; evidenceScope: string }[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  counts: { groups: number; exercises: number; workoutTemplates: number; nutritionBundles: number; recipes: number; media: number; variants: number };
  media?: { id: string; altTextEs: string; captionEs: string; pathOrUrl: string }[];
}

export interface FitnessNutritionLibraryResponse {
  source: 'supabase' | 'local-fallback';
  categories: { id: 'calorias' | 'recetas' | 'bebidas' | 'energeticos' | 'complementos'; label: string; description: string; count: number }[];
  bundles: { id: string; nameEs: string; goal: string; level: string; trainingContext: string; calorieBasis: string; calorieAdjustmentMin: number; calorieAdjustmentMax: number; proteinGPerKgMin: number; proteinGPerKgMax: number; carbsGPerKgMin: number; carbsGPerKgMax: number; fatGPerKgMin: number; fatGPerKgMax: number; mealCount: number; hydrationNoteEs: string; preTrainingNoteEs: string; postTrainingNoteEs: string; eventNoteEs: string; requiresProfessionalReview: boolean }[];
  recipes: { id: string; titleEs: string; descriptionEs: string; mealType: string; servings: number; prepMinutes: number; cookMinutes: number; kcalPerServing: number; proteinG: number; carbsG: number; fatG: number; allergenCodes: string[]; substitutionsEs: string[]; heroMediaId: string; photoStatus?: 'pending' | 'ready'; sourceUrl?: string; attribution?: string; ingredients: { name: string; quantity: number; unit: string }[]; steps: { number: number; preparationEs: string; minutes: number; utensil: string }[] }[];
  beverages: { id: string; bundleId: string; bundleNameEs: string; nameEs: string; descriptionEs: string; purposeEs: string; timingEs: string; servings: number; kcalPerServing: number; carbsG: number; proteinG: number; sodiumMg: number; ingredientsEs: string[]; preparationEs: string; characteristicsEs: string[]; warningEs: string; sourceUrl: string; sourceName: string }[];
  notice?: string;
}

export interface FitnessBundleDetail {
  id: string;
  variantCode: string;
  muscleGroup: { id: string; nameEs: string };
  level: string;
  goal: string;
  modality: string;
  workout: { template: { nameEs: string; descriptionEs: string; level: string; goal: string; daysPerWeek: number; sessionMinutes: number; warmupMinutes: number; cooldownMinutes: number; estimatedKcalMin: number; estimatedKcalMax: number; calorieReferenceWeightKg: number; calorieMethod: string; progressionRule: string; safetyNote: string; requiresProfessionalReview: boolean; items: unknown[] }; items: { sets: number; repsMin?: number; repsMax?: number; durationSeconds?: number; restSeconds: number; targetRpe: number; exercise?: { nameEs: string; instructionsEs: string; breathingEs: string; commonErrorsEs: string[]; posterMediaId: string; demoMediaId: string }; alternative?: { nameEs: string } }[] };
  nutrition: { nameEs: string; calorieBasis: string; proteinGPerKgMin: number; proteinGPerKgMax: number; carbsGPerKgMin: number; carbsGPerKgMax: number; fatGPerKgMin: number; fatGPerKgMax: number; hydrationNoteEs: string; preTrainingNoteEs: string; postTrainingNoteEs: string; eventNoteEs: string; requiresProfessionalReview: boolean };
  recipes: { id: string; titleEs: string; descriptionEs: string; mealType: string; servings: number; prepMinutes: number; cookMinutes: number; kcalPerServing: number; proteinG: number; carbsG: number; fatG: number; allergenCodes: string[]; heroMediaId: string; substitutionsEs: string[]; ingredients: { name: string; quantity: number; unit: string }[]; steps: { number: number; preparationEs: string; minutes: number; utensil: string }[] }[];
  media: { id: string; altTextEs: string; captionEs: string }[];
  sources: { id: string; title: string; organization: string; url: string; licenseCode: string; evidenceScope: string }[];
  warnings: string[];
  trackingRules: string[];
  source: 'supabase' | 'local-fallback';
}
