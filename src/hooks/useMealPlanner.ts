'use client';

import { useState, useCallback, useMemo, useEffect } from 'react';
import { DayOfWeek, MealType, WeekPlan, BackendMealPlanSlot, UpsertMealPlanSlot } from '@/lib/types';
import {
  getWeekStart,
  getWeekKey,
  getWeekStartDateString,
  addWeeks,
  formatWeekRange,
  getWeekStatus,
  getDatesOfWeek,
  getWeekOffset,
} from '@/lib/dateUtils';
import { mealPlansApi } from '@/lib/api/meal-plans';
import { useAuth } from '@/lib/auth-context';
import { loadGuestMealPlan, saveGuestMealPlan } from '@/lib/guest-meal-plan-storage';

const DAYS: DayOfWeek[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack1', 'snack2'];

// Guests may only access the current week (offset 0).
export const GUEST_MIN_WEEK_OFFSET = 0;
export const GUEST_MAX_WEEK_OFFSET = 0;

export type RestrictedWeekAttempt = 'past' | 'future';

function getSlotKey(day: DayOfWeek, mealType: MealType): string {
  return `${day}-${mealType}`;
}

/**
 * Converts a WeekPlan map to 35-slot backend array format.
 */
export function convertPlanToSlots(plan: WeekPlan): UpsertMealPlanSlot[] {
  const slots: UpsertMealPlanSlot[] = [];
  DAYS.forEach((day) => {
    MEAL_TYPES.forEach((mealType) => {
      const key = getSlotKey(day, mealType);
      const recipeIds = plan[key] || [];
      slots.push({
        day,
        mealType,
        recipeId: recipeIds.length > 0 ? recipeIds[0] : null,
      });
    });
  });
  return slots;
}

/**
 * Converts backend 35-slot array to local WeekPlan map.
 */
export function convertSlotsToPlan(slots: BackendMealPlanSlot[]): WeekPlan {
  const plan: WeekPlan = {};
  if (Array.isArray(slots)) {
    slots.forEach((slot) => {
      const key = getSlotKey(slot.day, slot.mealType);
      if (slot.recipeId) {
        const id = typeof slot.recipeId === 'object' && slot.recipeId !== null
          ? (slot.recipeId as any).id || (slot.recipeId as any)._id
          : String(slot.recipeId);
        plan[key] = [id];
      } else {
        plan[key] = [];
      }
    });
  }
  return plan;
}

/**
 * Custom hook for managing weekly meal plan state and week navigation.
 * Stores meal plans per week key (YYYY-MM-DD representing week start Monday).
 */
export function useMealPlanner(initialDate?: Date) {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [currentWeekStart, setCurrentWeekStart] = useState<Date>(() =>
    getWeekStart(initialDate || new Date())
  );
  // Set when a guest tries to reach a week outside the guest window; drives the login prompt.
  const [restrictedWeekAttempt, setRestrictedWeekAttempt] = useState<RestrictedWeekAttempt | null>(null);

  // Map of weekKey ("YYYY-MM-DD") -> WeekPlan
  const [plansByWeek, setPlansByWeek] = useState<Record<string, WeekPlan>>({});
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const currentWeekKey = useMemo(() => getWeekStartDateString(currentWeekStart), [currentWeekStart]);
  const formattedWeekRange = useMemo(() => formatWeekRange(currentWeekStart), [currentWeekStart]);
  const weekStatus = useMemo(() => getWeekStatus(currentWeekStart), [currentWeekStart]);
  const isCurrentWeek = weekStatus === 'current';
  const dayDates = useMemo(() => getDatesOfWeek(currentWeekStart), [currentWeekStart]);

  const currentWeekPlan = useMemo(() => plansByWeek[currentWeekKey] || {}, [plansByWeek, currentWeekKey]);

  // Guests' plan lives in localStorage (the API has no guest meal plans), and only
  // once auth has finished loading, so a logged-in user never sees or writes guest data.
  const isGuest = !isAuthLoading && !isAuthenticated;

  // Restore the guest plan. Replaces all in-memory plans so account data left over
  // after a logout is never shown as (or saved into) the guest plan.
  // Only restore for the actual current week: a restricted week is about to be clamped,
  // and loading it would discard the stored current-week plan as stale.
  useEffect(() => {
    if (!isGuest || getWeekOffset(currentWeekStart) !== 0) return;
    setPlansByWeek({ [currentWeekKey]: loadGuestMealPlan(currentWeekKey) ?? {} });
  }, [isGuest, currentWeekKey, currentWeekStart]);

  // Fetch week meal plan from backend on week change or login
  useEffect(() => {
    let isMounted = true;
    if (!isAuthenticated) return;

    async function loadWeekPlan() {
      setIsLoading(true);
      setError(null);
      try {
        const data = await mealPlansApi.getMealPlan(currentWeekKey);
        if (isMounted && data && Array.isArray(data.slots)) {
          const loadedPlan = convertSlotsToPlan(data.slots);
          setPlansByWeek((prev) => ({
            ...prev,
            [currentWeekKey]: loadedPlan,
          }));
        }
      } catch (err: any) {
        if (isMounted) {
          console.error('Failed to load meal plan:', err);
          setError(err?.message || 'Failed to load meal plan');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadWeekPlan();

    return () => {
      isMounted = false;
    };
  }, [currentWeekKey, isAuthenticated]);

  const isWeekAccessible = useCallback(
    (weekStart: Date) => {
      if (isAuthenticated) return true;
      const offset = getWeekOffset(weekStart);
      return offset >= GUEST_MIN_WEEK_OFFSET && offset <= GUEST_MAX_WEEK_OFFSET;
    },
    [isAuthenticated]
  );

  const canGoToPreviousWeek = isWeekAccessible(addWeeks(currentWeekStart, -1));
  const canGoToNextWeek = isWeekAccessible(addWeeks(currentWeekStart, 1));

  // Guests who end up on a restricted week (e.g. via initialDate) are moved back to the current week.
  // Waits for auth rehydration so authenticated users are never clamped while auth is loading.
  useEffect(() => {
    if (isAuthLoading) return;
    if (!isWeekAccessible(currentWeekStart)) {
      setRestrictedWeekAttempt(getWeekStatus(currentWeekStart) === 'future' ? 'future' : 'past');
      setCurrentWeekStart(getWeekStart(new Date()));
    }
  }, [isAuthLoading, isWeekAccessible, currentWeekStart]);

  const navigateToWeek = useCallback(
    (target: Date) => {
      if (!isWeekAccessible(target)) {
        // While auth is still loading, ignore the click instead of prompting a possibly logged-in user
        if (!isAuthLoading) {
          setRestrictedWeekAttempt(getWeekStatus(target) === 'future' ? 'future' : 'past');
        }
        return;
      }
      setCurrentWeekStart(target);
    },
    [isWeekAccessible, isAuthLoading]
  );

  const goToPreviousWeek = useCallback(() => {
    navigateToWeek(addWeeks(currentWeekStart, -1));
  }, [navigateToWeek, currentWeekStart]);

  const goToNextWeek = useCallback(() => {
    navigateToWeek(addWeeks(currentWeekStart, 1));
  }, [navigateToWeek, currentWeekStart]);

  const goToCurrentWeek = useCallback(() => {
    setCurrentWeekStart(getWeekStart(new Date()));
  }, []);

  const dismissRestrictedWeekAttempt = useCallback(() => {
    setRestrictedWeekAttempt(null);
  }, []);

  const patchSlotToBackend = useCallback(
    async (weekKey: string, day: DayOfWeek, mealType: MealType, recipeId: string | null) => {
      if (!isAuthenticated) return;
      setIsSaving(true);
      setError(null);
      try {
        const savedData = await mealPlansApi.patchSlot(weekKey, { day, mealType, recipeId });
        if (savedData && Array.isArray(savedData.slots)) {
          const updatedPlan = convertSlotsToPlan(savedData.slots);
          setPlansByWeek((prev) => ({
            ...prev,
            [weekKey]: updatedPlan,
          }));
        }
      } catch (err: any) {
        console.error('Failed to patch meal plan slot:', err);
        setError(err?.message || 'Failed to update meal slot');
      } finally {
        setIsSaving(false);
      }
    },
    [isAuthenticated]
  );

  const addRecipeToSlot = useCallback(
    async (day: DayOfWeek, mealType: MealType, recipeId: string) => {
      const activePlan = plansByWeek[currentWeekKey] || {};
      const key = getSlotKey(day, mealType);
      const currentRecipes = activePlan[key] || [];

      if (currentRecipes.includes(recipeId)) {
        return;
      }

      const updatedPlan: WeekPlan = {
        ...activePlan,
        [key]: [...currentRecipes, recipeId],
      };

      setPlansByWeek((prev) => ({
        ...prev,
        [currentWeekKey]: updatedPlan,
      }));

      if (isGuest) saveGuestMealPlan(currentWeekKey, updatedPlan);

      await patchSlotToBackend(currentWeekKey, day, mealType, recipeId);
    },
    [plansByWeek, currentWeekKey, patchSlotToBackend, isGuest]
  );

  const removeRecipeFromSlot = useCallback(
    async (day: DayOfWeek, mealType: MealType, recipeId: string) => {
      const activePlan = plansByWeek[currentWeekKey] || {};
      const key = getSlotKey(day, mealType);
      const currentRecipes = activePlan[key] || [];
      const updatedRecipes = currentRecipes.filter((id) => id !== recipeId);

      let updatedPlan: WeekPlan;
      if (updatedRecipes.length === 0) {
        const { [key]: _, ...rest } = activePlan;
        updatedPlan = rest;
      } else {
        updatedPlan = {
          ...activePlan,
          [key]: updatedRecipes,
        };
      }

      setPlansByWeek((prev) => ({
        ...prev,
        [currentWeekKey]: updatedPlan,
      }));

      if (isGuest) saveGuestMealPlan(currentWeekKey, updatedPlan);

      await patchSlotToBackend(currentWeekKey, day, mealType, updatedRecipes.length > 0 ? updatedRecipes[0] : null);
    },
    [plansByWeek, currentWeekKey, patchSlotToBackend, isGuest]
  );

  const getSlotRecipes = useCallback(
    (day: DayOfWeek, mealType: MealType): string[] => {
      const activePlan = plansByWeek[currentWeekKey] || {};
      const key = getSlotKey(day, mealType);
      return activePlan[key] || [];
    },
    [plansByWeek, currentWeekKey]
  );

  const clearSlot = useCallback(
    async (day: DayOfWeek, mealType: MealType) => {
      const activePlan = plansByWeek[currentWeekKey] || {};
      const key = getSlotKey(day, mealType);
      const { [key]: _, ...rest } = activePlan;

      setPlansByWeek((prev) => ({
        ...prev,
        [currentWeekKey]: rest,
      }));

      if (isGuest) saveGuestMealPlan(currentWeekKey, rest);

      await patchSlotToBackend(currentWeekKey, day, mealType, null);
    },
    [plansByWeek, currentWeekKey, patchSlotToBackend, isGuest]
  );

  const clearWeek = useCallback(async () => {
    setPlansByWeek((prev) => ({
      ...prev,
      [currentWeekKey]: {},
    }));

    if (isGuest) saveGuestMealPlan(currentWeekKey, {});

    if (isAuthenticated) {
      setIsSaving(true);
      setError(null);
      try {
        await mealPlansApi.clearMealPlan(currentWeekKey);
      } catch (err: any) {
        console.error('Failed to clear meal plan:', err);
        setError(err?.message || 'Failed to clear meal plan');
      } finally {
        setIsSaving(false);
      }
    }
  }, [currentWeekKey, isAuthenticated, isGuest]);

  const hasAnyRecipes = useMemo(() => {
    return Object.values(currentWeekPlan).some((recipes) => Array.isArray(recipes) && recipes.length > 0);
  }, [currentWeekPlan]);

  return {
    weekPlan: currentWeekPlan,
    currentWeekStart,
    currentWeekKey,
    formattedWeekRange,
    weekStatus,
    isCurrentWeek,
    dayDates,
    isLoading,
    isSaving,
    error,
    goToPreviousWeek,
    goToNextWeek,
    goToCurrentWeek,
    canGoToPreviousWeek,
    canGoToNextWeek,
    restrictedWeekAttempt,
    dismissRestrictedWeekAttempt,
    isGuest,
    addRecipeToSlot,
    removeRecipeFromSlot,
    getSlotRecipes,
    clearSlot,
    clearWeek,
    hasAnyRecipes,
  };
}
