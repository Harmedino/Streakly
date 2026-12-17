import type { WorkspaceCover } from '../utils/covers';

export interface Account {
  id: string;
  name: string;
  type: 'bank' | 'cash' | 'savings' | 'wallet' | 'receivable';
  openingBalance: number;
  openingDate: string;
}
export interface FundingAllocation {
  incomeId: string;
  amount: number;
}
export interface FinancialTarget {
  id: string;
  month: string;
  kind: 'income' | 'expense' | 'savings';
  amount: number;
  source: string;
}
export interface IncomeSource {
  id: string;
  name: string;
  color: string;
  icon: string;
}
export interface Transaction {
  estimated?: boolean;
  sourceId?: string;
  sourceTransferToId?: string;
  betting?: 'win' | 'refund' | 'stake' | 'lost' | 'withdrawal';
  id: string;
  kind: 'income' | 'expense' | 'transfer';
  amount: number;
  date: string;
  source: string;
  category: string;
  description: string;
  accountId: string;
  toAccountId: string;
  funding?: FundingAllocation[];
  recurringId?: string;
  occurrence?: string;
}
export interface RecurringTransaction {
  id: string;
  kind: 'income' | 'expense';
  amount: number;
  startDate: string;
  source: string;
  category: string;
  description: string;
  accountId: string;
  active: boolean;
  posted: string[];
}
export interface Budget {
  id: string;
  month: string;
  category: string;
  amount: number;
}
export interface SavingsGoal {
  id: string;
  name: string;
  target: number;
  deadline: string;
}
export interface SavingsContribution {
  funding?: FundingAllocation[];
  id: string;
  goalId: string;
  accountId: string;
  amount: number;
  date: string;
  note: string;
}
export interface LearningVerification {
  kind: 'quiz' | 'demo';
  evidence: string;
  completed: boolean;
}
export interface LearningEntry {
  verification?: LearningVerification;
  format?: 'markdown' | 'html';
  goalId?: string;
  milestoneId?: string;
  tags?: string[];
  pinned?: boolean;
  favorite?: boolean;
  folder?: string;
  createdAt?: string;
  updatedAt?: string;
  id: string;
  topic: string;
  description: string;
  category: string;
  minutes: number;
  date: string;
  resources: string;
  notes: string;
  next: string;
  activityId: string;
}
export type JobStatus =
  'Wishlist' | 'Applied' | 'Assessment' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn';
export interface JobEvent {
  id: string;
  date: string;
  title: string;
  note: string;
  kind: 'status' | 'note';
  status?: JobStatus;
  at?: string;
}
export interface FollowUp {
  id: string;
  title: string;
  date: string;
  done: boolean;
  completedOn: string;
  completedAt?: string;
}
export interface JobApplication {
  arrangement?: 'remote' | 'hybrid' | 'on-site';
  employment?: string;
  platform?: string;
  description?: string;
  contact?: string;
  tags?: string[];
  id: string;
  company: string;
  position: string;
  date: string;
  link: string;
  status: JobStatus;
  notes: string;
  salary?: string;
  location?: string;
  interview?: string;
  interviewDate?: string;
  timeline?: JobEvent[];
  followUps?: FollowUp[];
}
export interface GoalMilestone {
  id: string;
  title: string;
  done: boolean;
  completedOn: string;
  completedAt?: string;
  deadline?: string;
  manualDone?: boolean;
  taskIds?: string[];
}
export type GoalPeriod =
  'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'long-term' | 'custom';
export type GoalTracking = 'simple' | 'milestones' | 'numeric';
export type GoalSource = 'manual' | 'applications' | 'learning' | 'savings' | 'streak';
export interface Goal {
  cover?: WorkspaceCover;
  id: string;
  title: string;
  description: string;
  category: string;
  startDate: string;
  deadline: string;
  priority: 'low' | 'medium' | 'high';
  progress: number;
  status: 'active' | 'completed' | 'paused';
  milestones: GoalMilestone[];
  activityId: string;
  savingsId: string;
  learningCategory: string;
  updatedOn: string;
  period?: GoalPeriod;
  tracking?: GoalTracking;
  target?: number;
  current?: number;
  unit?: string;
  source?: GoalSource;
  completedAt?: string;
}
export interface JournalEntry {
  title?: string;
  tags?: string[];
  favorite?: boolean;
  format?: 'html';
  voiceId?: string;
  cover?: WorkspaceCover;
  id: string;
  date: string;
  accomplished: string;
  learned: string;
  challenges: string;
  ideas: string;
  improve: string;
  tomorrow: string;
  mood: number | null;
  content?: string;
  createdAt?: string;
  updatedAt?: string;
}
export interface GoalEvent {
  id: string;
  goalId: string;
  date: string;
  from: number;
  to: number;
  at?: string;
  label?: string;
  milestoneId?: string;
  current?: number;
}
export interface LearningCredit {
  activityId: string;
  date: string;
  baseQuantity: number;
  baseNote: string;
}
export interface LifeData {
  productions?: Production[];
  savingsPlans?: { id: string; name: string; deadline: string }[];
  vocabulary?: VocabularyWord[];
  vocabularyPractice?: VocabularyPractice[];
  captures?: PersonalCapture[];
  incomeSources?: IncomeSource[];
  journeys?: LearningJourney[];
  knowledgeAttempts?: KnowledgeAttempt[];
  targets?: FinancialTarget[];
  accounts: Account[];
  transactions: Transaction[];
  recurring: RecurringTransaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  contributions: SavingsContribution[];
  learning: LearningEntry[];
  jobs: JobApplication[];
  goals: Goal[];
  journal: JournalEntry[];
  learningCredits: LearningCredit[];
  goalEvents: GoalEvent[];
  incomeCategories: string[];
  expenseCategories: string[];
}
export const INCOME_CATEGORIES = [
  'Salary',
  'Freelancing',
  'Side Hustle',
  'Content creation',
  'AI UGC',
  'Business',
  'Gifts',
  'Bonuses',
  'Other Income',
];
export const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Household',
  'Internet',
  'Content creation',
  'AI UGC',
  'Transportation',
  'Data and Airtime',
  'Rent',
  'Electricity',
  'Shopping',
  'Entertainment',
  'Subscriptions',
  'Education',
  'Family',
  'Health',
  'Savings Transfers',
  'Other',
];
export function emptyLife(): LifeData {
  return {
    targets: [],
    accounts: [],
    transactions: [],
    recurring: [],
    budgets: [],
    savingsGoals: [],
    contributions: [],
    learning: [],
    jobs: [],
    goals: [],
    journal: [],
    learningCredits: [],
    goalEvents: [],
    incomeCategories: [...INCOME_CATEGORIES],
    expenseCategories: [...EXPENSE_CATEGORIES],
  };
}

export interface LearningJourney {
  startDate?: string;
  cover?: WorkspaceCover;
  id: string;
  name: string;
  objective: string;
  resource: string;
  color: string;
  icon: string;
}

export interface KnowledgeResult {
  noteId: string;
  topic: string;
  correct: boolean;
}

export interface KnowledgeAttempt {
  id: string;
  category: string;
  date: string;
  results: KnowledgeResult[];
}

export type CaptureDestination = 'task' | 'note' | 'learning' | 'goal' | 'journal';

export interface PersonalCapture {
  id: string;
  text: string;
  date: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  archived: boolean;
  convertedTo?: CaptureDestination;
}

export type VocabularyMode =
  | 'flashcards'
  | 'meaning'
  | 'spelling'
  | 'listening'
  | 'speaking'
  | 'translation'
  | 'sentence'
  | 'revision';

export interface VocabularyWord {
  id: string;
  word: string;
  language: string;
  meaning: string;
  pronunciation?: string;
  transliteration?: string;
  example?: string;
  notes?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  journeyId?: string;
  createdOn: string;
}

export interface VocabularyPractice {
  id: string;
  wordId: string;
  date: string;
  mode: VocabularyMode;
  correct: boolean;
  seconds: number;
}

export const stages = [
  'Idea',
  'Research',
  'Script',
  'Generation',
  'Editing',
  'Scheduled',
  'Published',
] as const;
export interface Production {
  id: string;
  title: string;
  category: string;
  stage: (typeof stages)[number];
  project: boolean;
  research: string;
  script: string;
  characterPrompt: string;
  productPrompt: string;
  videoPrompt: string;
  editing: string;
  publishDate: string;
  platform: string;
  views: number;
  engagements: number;
  transactionIds: string[];
}
