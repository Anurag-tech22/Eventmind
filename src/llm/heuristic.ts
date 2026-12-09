import { defaultAssignments } from '@/agents/assignments';
import { addDays, fromMinutes, maxDate, toIsoDate } from '@/lib/dates';
import type { EventInput } from '@/schemas/event';
import type {
  Budget,
  BudgetItem,
  Category,
  Checklist,
  ChecklistTask,
  Schedule,
  ScheduleItem,
} from '@/schemas/plan';
import type { LlmProvider, LlmRequest } from './provider';

const DAYTIME =
  /conference|workshop|seminar|hackathon|meeting|meetup|training|webinar|summit|symposium/i;
const CELEBRATION = /wedding|reception|sangeet|engagement|haldi|mehendi/i;
const SOCIAL = /birthday|anniversary|party|gala|dinner|farewell|reunion/i;

export function draftSchedule(event: EventInput): Schedule {
  const isDaytime = DAYTIME.test(event.eventType);
  const isCelebration = CELEBRATION.test(event.eventType);
  const start = (isDaytime ? 10 : isCelebration ? 17 : 18) * 60;
  const arrival = event.guests >= 200 ? 45 : 30;
  const items: ScheduleItem[] = [
    {
      kind: 'setup',
      title: isCelebration
        ? 'Venue decor, stage setup and lighting check'
        : 'Venue setup and AV sound check',
      start: fromMinutes(start - 150),
      end: fromMinutes(start - 30),
    },
  ];
  let cursor = start;
  const add = (kind: ScheduleItem['kind'], title: string, minutes: number): void => {
    items.push({ kind, title, start: fromMinutes(cursor), end: fromMinutes(cursor + minutes) });
    cursor += minutes;
  };
  add(
    'arrival',
    isDaytime ? 'Guest check-in and badge pickup' : 'Guest arrival and welcome drinks',
    arrival,
  );
  add(
    'program',
    isCelebration
      ? `Welcome & ${event.eventType} ceremony`
      : `Welcome and opening of the ${event.eventType}`,
    isDaytime ? 30 : 45,
  );
  if (isDaytime) {
    add('program', 'Core sessions and working blocks', 90);
    add('meal', 'Lunch and networking break', 60);
    add('entertainment', 'Interactive demos, panel and activities', 60);
    add('program', 'Closing remarks and wrap-up', 30);
  } else {
    add('entertainment', 'Entertainment, music and performances', 60);
    add('meal', 'Dinner service and hospitality', 60);
    add('program', 'Key moments, toasts and closing remarks', 45);
  }
  items.push({
    kind: 'teardown',
    title: 'Teardown and venue handover',
    start: fromMinutes(cursor + 15),
    end: fromMinutes(cursor + 75),
  });
  return { items };
}

type WeightRow = readonly [Category, number, string];

const DAYTIME_WEIGHTS: readonly WeightRow[] = [
  ['venue', 0.25, 'Conference hall, AV and power'],
  ['catering', 0.31, 'Lunch, tea/coffee and refreshments'],
  ['decor', 0.04, 'Stage backdrop and directional signage'],
  ['entertainment', 0.05, 'Speaker honoraria and engagement'],
  ['logistics', 0.12, 'Projectors, Wi-Fi and registration kits'],
  ['staffing', 0.08, 'Coordinators, AV crew and support'],
  ['marketing', 0.07, 'Invites, badges and promotion'],
  ['contingency', 0.08, 'Reserve for surprises'],
];

const CELEBRATION_WEIGHTS: readonly WeightRow[] = [
  ['venue', 0.22, 'Banquet / lawn hire and permits'],
  ['catering', 0.36, 'Multi-course catering and beverages'],
  ['decor', 0.15, 'Floral, mandap/stage and lighting'],
  ['entertainment', 0.1, 'DJ, live artists and sound'],
  ['logistics', 0.05, 'Transport, valet and power backup'],
  ['staffing', 0.04, 'Hospitality crew and coordinators'],
  ['marketing', 0.01, 'Invitations and guest stationery'],
  ['contingency', 0.07, 'Reserve for surprises'],
];

const SOCIAL_WEIGHTS: readonly WeightRow[] = [
  ['venue', 0.2, 'Venue booking and seating'],
  ['catering', 0.37, 'Food, dessert and beverages'],
  ['decor', 0.12, 'Theme decor and lighting'],
  ['entertainment', 0.12, 'Music, host and games'],
  ['logistics', 0.05, 'Transport and equipment'],
  ['staffing', 0.04, 'Service staff and helpers'],
  ['marketing', 0.02, 'Digital invites and keepsakes'],
  ['contingency', 0.08, 'Reserve for surprises'],
];

const DEFAULT_WEIGHTS: readonly WeightRow[] = [
  ['venue', 0.22, 'Venue hire and permits'],
  ['catering', 0.35, 'Food and beverages'],
  ['decor', 0.1, 'Decor, signage and lighting'],
  ['entertainment', 0.1, 'Performers, speakers or music'],
  ['logistics', 0.07, 'Transport, equipment and power'],
  ['staffing', 0.05, 'Event staff and volunteers'],
  ['marketing', 0.03, 'Invitations and promotion'],
  ['contingency', 0.08, 'Reserve for surprises'],
];

function weightsFor(eventType: string): readonly WeightRow[] {
  if (DAYTIME.test(eventType)) return DAYTIME_WEIGHTS;
  if (CELEBRATION.test(eventType)) return CELEBRATION_WEIGHTS;
  if (SOCIAL.test(eventType)) return SOCIAL_WEIGHTS;
  return DEFAULT_WEIGHTS;
}

/** First drafts round each line independently, which can drift; revisions absorb the drift. */
export function draftBudget(event: EventInput, reconcile: boolean): Budget {
  const items: BudgetItem[] = weightsFor(event.eventType).map(([category, weight, note]) => ({
    category,
    amount: Math.round(event.budget * weight),
    note,
  }));
  if (reconcile) {
    const drift = event.budget - items.reduce((sum, item) => sum + item.amount, 0);
    const catering = items.find((item) => item.category === 'catering');
    if (catering !== undefined) catering.amount += drift;
  }
  return { total: event.budget, items };
}

type TaskTemplate = readonly [string, ChecklistTask['owner'], number, Category];

const BASE_TASKS: readonly TaskTemplate[] = [
  ['Confirm venue booking and sign contract', 'venue-contact', 30, 'venue'],
  ['Finalize guest list and send invitations', 'organizer', 21, 'marketing'],
  ['Book caterer and finalize menu', 'vendor-manager', 21, 'catering'],
  ['Book entertainment and speakers', 'vendor-manager', 21, 'entertainment'],
  ['Order decor and signage', 'vendor-manager', 14, 'decor'],
  ['Plan transport, parking and equipment', 'vendor-manager', 10, 'logistics'],
  ['Recruit and brief event staff', 'volunteer-lead', 7, 'staffing'],
  ['Reconcile budget and pay deposits', 'finance', 7, 'contingency'],
  ['Confirm final headcount with caterer', 'organizer', 3, 'catering'],
  ['Run full rehearsal and sound check', 'organizer', 1, 'logistics'],
];
const SEATING: TaskTemplate = ['Plan seating layout and signage', 'organizer', 7, 'venue'];
const SECURITY: TaskTemplate = [
  'Arrange security and crowd management',
  'venue-contact',
  14,
  'staffing',
];
const LARGE_EVENT_TASKS: readonly TaskTemplate[] = [
  ['Arrange first-aid cover and safety briefing', 'volunteer-lead', 5, 'staffing'],
  ['Set up registration and check-in desk', 'volunteer-lead', 3, 'staffing'],
  ['Plan waste handling and cleanup crew', 'volunteer-lead', 2, 'logistics'],
];

export function draftChecklist(event: EventInput, now: Date): Checklist {
  const today = toIsoDate(now);
  const templates = [
    ...BASE_TASKS,
    ...(event.guests >= 100 ? [SEATING] : []),
    ...(event.guests >= 200 ? LARGE_EVENT_TASKS : []),
    ...(event.guests >= 300 ? [SECURITY] : []),
  ];
  return {
    tasks: templates.map(([title, owner, daysBefore, category]) => ({
      title,
      owner,
      category,
      dueDate: maxDate(addDays(event.date, -daysBefore), today),
    })),
  };
}

function respond(request: LlmRequest, now: Date): unknown {
  switch (request.kind) {
    case 'breakdown':
      return {
        tasks: defaultAssignments(request.event).map(({ kind, instructions }) => ({
          kind,
          instructions,
        })),
      };
    case 'critique':
      return { issues: [] };
    case 'draft':
      switch (request.task) {
        case 'schedule':
          return draftSchedule(request.event);
        case 'budget':
          return draftBudget(request.event, request.feedback.length > 0);
        case 'checklist':
          return draftChecklist(request.event, now);
      }
  }
}

/** Rule-based provider used when no GEMINI_API_KEY is configured. Needs no network. */
export function createHeuristicProvider(now: () => Date): LlmProvider {
  return {
    name: 'offline-planner',
    complete(request) {
      return Promise.resolve(JSON.stringify(respond(request, now())));
    },
  };
}
