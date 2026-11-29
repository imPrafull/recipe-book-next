import type { WeekPlan } from './types';

/**
 * Guest meal plans are not supported by the API, so guests' current-week plan
 * is kept in localStorage. Only one week is stored (guests only have the current week).
 */
export const GUEST_MEAL_PLAN_STORAGE_KEY = 'guestMealPlan';

interface StoredGuestMealPlan {
  weekStartDate: string; // YYYY-MM-DD (Monday)
  plan: WeekPlan;
}

function isValidStoredPlan(value: unknown): value is StoredGuestMealPlan {
  if (!value || typeof value !== 'object') return false;
  const { weekStartDate, plan } = value as Record<string, unknown>;
  if (typeof weekStartDate !== 'string') return false;
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return false;
  return Object.values(plan).every(
    (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')
  );
}

function removeStoredPlan() {
  try {
    localStorage.removeItem(GUEST_MEAL_PLAN_STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode, blocked site data); nothing to clean up
  }
}

/**
 * Returns the stored guest plan for the given week, or null if there is none.
 * A stale (other week) or malformed entry is removed.
 */
export function loadGuestMealPlan(weekKey: string): WeekPlan | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isValidStoredPlan(parsed) || parsed.weekStartDate !== weekKey) {
      removeStoredPlan();
      return null;
    }
    return parsed.plan;
  } catch {
    removeStoredPlan();
    return null;
  }
}

/**
 * Saves the guest plan for the given week, replacing any previously stored week.
 */
export function saveGuestMealPlan(weekKey: string, plan: WeekPlan): void {
  if (typeof window === 'undefined') return;
  try {
    const value: StoredGuestMealPlan = { weekStartDate: weekKey, plan };
    localStorage.setItem(GUEST_MEAL_PLAN_STORAGE_KEY, JSON.stringify(value));
  } catch (error) {
    console.error('Failed to save guest meal plan:', error);
  }
}
