export interface Person { id: string; email: string | null; joined: string; plan: string; asked: number; last_day: string | null; spent: number; blocked: boolean; owner: boolean }

export interface OwnerReport {
  people: number;
  joined_today: number;
  active_today: number;
  active_week: number;
  asked_today: number;
  ai_today: number;
  ai_month: number;
  blocked: number;
  reports: number;
  plans: { plan: string; price: number; people: number }[];
  list: Person[];
}

/** Millionths of a dollar to rupees, at the safe rate the plans were priced with. */
export const rupees = (spent: number) => (spent / 1e6) * 100;

/** What is left of a month: prices of the running plans, minus GST, the payment fee and the AI bill. */
export function moneyOf(r: OwnerReport) {
  const paid = r.plans.reduce((n, p) => n + p.price * p.people, 0);
  const taken = paid - paid / 1.18 + paid * 0.0236;
  const ai = rupees(r.ai_month);
  return { paid, taken, ai, left: paid - taken - ai };
}

/** Close to the 500 a day one person may ask: a script, or an account that is being shared. */
export const isHeavy = (p: Person) => p.asked >= 300;
