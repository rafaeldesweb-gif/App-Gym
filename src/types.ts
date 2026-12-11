export const roles = ['Usuario', 'Entrenador', 'Administrativo', 'Superadmin'] as const;
export type Role = typeof roles[number];
export interface EditorialCustomCard { id:string; title:string; text:string; alt:string; photos:string[]; locked?:boolean }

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

export interface Story {
  id: string;
  at: string;
  author: string;
  authorId?: string;
  mine?: boolean;
  caption: string;
  expiresAt: string;
  mediaUrl: string;
  kind: string;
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

export interface Preferences {
  meals: boolean;
  email: boolean;
  push: boolean;
  progress: boolean;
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
  site: Site;
}
