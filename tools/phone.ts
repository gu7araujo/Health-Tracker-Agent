// The phone's side of the tools, on in-memory data: shared by the terminal chat (fake-phone.ts) and the evals.
import { randomUUID } from "node:crypto";
import type { ToolCall, ToolOutcome } from "../src/contract.js";

// Shaped like get_days output.
export type Meal = { id: string; items: string[]; size: string; satisfaction: string };
export type Workout = { id: string; description: string; minutes: number; intensity: string };
export type Day = {
  date: string;
  status?: string; // computed by the real app; seeded by hand here, dropped once the day is edited
  status_explanation?: string;
  water_liters: number | null;
  mood: string | null;
  meals: Meal[];
  workouts: Workout[];
};

const isLogged = (d: Day) => Boolean(d.water_liters || d.mood || d.meals.length || d.workouts.length);

export class Phone {
  private days = new Map<string, Day>();

  constructor(seed: Day[] = []) {
    for (const d of structuredClone(seed)) this.days.set(d.date, d);
  }

  /** A copy of every day with something logged, oldest first. */
  snapshot() {
    return structuredClone([...this.days.values()].filter(isLogged).sort((a, b) => a.date.localeCompare(b.date)));
  }

  private edit(date: string) {
    let d = this.days.get(date);
    if (!d) this.days.set(date, (d = { date, water_liters: null, mood: null, meals: [], workouts: [] }));
    delete d.status;
    delete d.status_explanation;
    return d;
  }

  // Inputs are typed by each tool's schema (src/tools.ts); the evals check them against it.
  run(call: ToolCall) {
    const ok = (output: unknown): ToolOutcome => ({
      call_id: call.call_id,
      outcome: "ok",
      output: structuredClone(output),
    });
    const err = (message: string): ToolOutcome => ({ call_id: call.call_id, outcome: "error", message });
    switch (call.name) {
      case "get_days": {
        const { start_date, end_date = start_date } = call.input as { start_date: string; end_date?: string };
        return ok({ days: this.snapshot().filter((d) => d.date >= start_date && d.date <= end_date) });
      }
      case "log_water": {
        const { date, milliliters } = call.input as { date: string; milliliters: number };
        const before = this.days.get(date)?.water_liters ?? 0;
        const after = Math.round(Math.min(Math.max(before + milliliters / 1000, 0), 5) * 100) / 100;
        if (after === before) return err(`Nothing changed: ${date} is at ${after} L and the app keeps 0–5 L.`);
        this.edit(date).water_liters = after || null;
        return ok({ date, added_liters: Math.round((after - before) * 100) / 100, water_liters: after });
      }
      case "set_mood": {
        const { date, mood } = call.input as { date: string; mood: string };
        const d = this.edit(date);
        d.mood = mood === "none" ? null : mood;
        return ok({ date, mood: d.mood });
      }
      case "manage_meal":
      case "manage_workout": {
        const isMeal = call.name === "manage_meal";
        const idKey = isMeal ? "meal_id" : "workout_id";
        type Input = { action: string; date: string; meal_id?: string; workout_id?: string } & Record<string, unknown>;
        const { action, date, [idKey]: id, ...fields } = call.input as Input;
        const listOf = (d?: Day): { id: string }[] => (isMeal ? d?.meals : d?.workouts) ?? [];
        if (action === "create") {
          const defaults = isMeal ? { size: "small", satisfaction: "fifty" } : { minutes: 30, intensity: "medium" };
          const item = { id: randomUUID().toUpperCase(), ...defaults, ...fields };
          listOf(this.edit(date)).push(item);
          return ok(item);
        }
        const idx = listOf(this.days.get(date)).findIndex((x) => x.id === id);
        if (idx < 0) return err(`No item with id ${id} on ${date}. Call get_days for current ids.`);
        const list = listOf(this.edit(date));
        if (action === "delete") return ok({ deleted: list.splice(idx, 1)[0] });
        return ok(Object.assign(list[idx]!, fields));
      }
      default:
        return err(`Unknown tool ${call.name}`);
    }
  }
}
