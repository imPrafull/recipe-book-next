import { renderHook, act } from '@testing-library/react';
import { useMealPlanner, convertPlanToSlots, convertSlotsToPlan } from '../useMealPlanner';
import { mealPlansApi } from '@/lib/api/meal-plans';
import { GUEST_MEAL_PLAN_STORAGE_KEY } from '@/lib/guest-meal-plan-storage';
import type { BackendMealPlanSlot } from '@/lib/types';

// Mutable auth state; defaults to a guest whose auth state has finished loading
const mockAuth = { isAuthenticated: false, isLoading: false, token: null as string | null };
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('@/lib/api/meal-plans', () => ({
  mealPlansApi: {
    getMealPlan: jest.fn(),
    updateMealPlan: jest.fn(),
    patchSlot: jest.fn(),
    clearMealPlan: jest.fn(),
  },
}));

const api = mealPlansApi as jest.Mocked<typeof mealPlansApi>;

// In-memory stand-in for the meal plan backend, keyed by week start date
let mockBackend: Record<string, BackendMealPlanSlot[]> = {};

const CURRENT_WEEK_KEY = '2026-09-07';

const readStoredGuestPlan = () => {
  const raw = localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
};

const storeGuestPlan = (value: unknown) => {
  localStorage.setItem(GUEST_MEAL_PLAN_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value));
};

describe('useMealPlanner', () => {
  const baseDate = new Date(2026, 8, 7); // Monday Sept 7 2026

  // Freeze "today" inside the baseDate week so it is the current week.
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 8, 9, 12, 0, 0) }); // Wednesday Sept 9 2026
    mockAuth.isAuthenticated = false;
    mockAuth.isLoading = false;
    mockAuth.token = null;
    localStorage.clear();

    jest.clearAllMocks();
    mockBackend = {};
    api.getMealPlan.mockImplementation(async (week) => ({
      id: `plan-${week}`,
      userId: 'user-1',
      weekStartDate: week,
      slots: mockBackend[week] ?? [],
    }));
    api.patchSlot.mockImplementation(async (week, slot) => {
      const others = (mockBackend[week] ?? []).filter(
        (s) => !(s.day === slot.day && s.mealType === slot.mealType)
      );
      mockBackend[week] = slot.recipeId ? [...others, { ...slot }] : others;
      return { id: `plan-${week}`, userId: 'user-1', weekStartDate: week, slots: mockBackend[week] };
    });
    api.clearMealPlan.mockImplementation(async (week) => {
      delete mockBackend[week];
      return { message: 'Deleted' };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('initializes with current week date range', () => {
    const { result } = renderHook(() => useMealPlanner(baseDate));
    expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
    expect(result.current.hasAnyRecipes).toBe(false);
  });

  it('clears all recipes in current week via clearWeek', async () => {
    const { result } = renderHook(() => useMealPlanner(baseDate));

    await act(async () => {
      await result.current.addRecipeToSlot('monday', 'dinner', 'recipe-1');
    });

    expect(result.current.hasAnyRecipes).toBe(true);

    await act(async () => {
      await result.current.clearWeek();
    });

    expect(result.current.hasAnyRecipes).toBe(false);
    expect(result.current.getSlotRecipes('monday', 'dinner')).toEqual([]);
  });

  it('correctly converts plan to backend slots and vice versa', () => {
    const slots = convertPlanToSlots({
      'monday-dinner': ['recipe-123'],
    });

    expect(slots.length).toBe(35);
    const mondayDinner = slots.find((s) => s.day === 'monday' && s.mealType === 'dinner');
    expect(mondayDinner?.recipeId).toBe('recipe-123');

    const plan = convertSlotsToPlan([
      { id: '1', day: 'tuesday', mealType: 'lunch', recipeId: 'recipe-456' },
    ]);
    expect(plan['tuesday-lunch']).toEqual(['recipe-456']);
  });

  describe('guest: current week only', () => {
    it('cannot go to the previous or next week from the current week', () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      expect(result.current.canGoToPreviousWeek).toBe(false);
      expect(result.current.canGoToNextWeek).toBe(false);
      expect(result.current.isGuest).toBe(true);
      expect(result.current.restrictedWeekAttempt).toBeNull();
    });

    it('blocks navigating to the previous week and records a past attempt', () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      act(() => {
        result.current.goToPreviousWeek();
      });

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.isCurrentWeek).toBe(true);
      expect(result.current.restrictedWeekAttempt).toBe('past');
    });

    it('blocks navigating to the next week and records a future attempt', () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      act(() => {
        result.current.goToNextWeek();
      });

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.restrictedWeekAttempt).toBe('future');
    });

    it('clears the restricted attempt when dismissed', () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      act(() => {
        result.current.goToNextWeek();
      });
      expect(result.current.restrictedWeekAttempt).toBe('future');

      act(() => {
        result.current.dismissRestrictedWeekAttempt();
      });
      expect(result.current.restrictedWeekAttempt).toBeNull();
    });

    it('moves a guest starting on the previous week to the current week', () => {
      const { result } = renderHook(() => useMealPlanner(new Date(2026, 7, 31)));

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.restrictedWeekAttempt).toBe('past');
    });

    it('moves a guest starting on a future week to the current week', () => {
      const { result } = renderHook(() => useMealPlanner(new Date(2026, 8, 14)));

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.restrictedWeekAttempt).toBe('future');
    });

    it('ignores restricted navigation and does not clamp while auth is loading', () => {
      mockAuth.isLoading = true;
      const { result } = renderHook(() => useMealPlanner(new Date(2026, 8, 14)));

      // Not clamped: the user may turn out to be authenticated
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');
      expect(result.current.isGuest).toBe(false);

      act(() => {
        result.current.goToNextWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');
      expect(result.current.restrictedWeekAttempt).toBeNull();
    });

    it('clamps once auth finishes loading as a guest', () => {
      mockAuth.isLoading = true;
      const { result, rerender } = renderHook(() => useMealPlanner(new Date(2026, 8, 14)));
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');

      mockAuth.isLoading = false;
      rerender();

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.restrictedWeekAttempt).toBe('future');
    });

    it('treats Sunday as the last day of the current week (boundary)', () => {
      jest.setSystemTime(new Date(2026, 8, 13, 23, 59, 59)); // Sunday Sept 13, 23:59:59
      const { result } = renderHook(() => useMealPlanner());

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.isCurrentWeek).toBe(true);
      expect(result.current.canGoToPreviousWeek).toBe(false);
      expect(result.current.canGoToNextWeek).toBe(false);
    });

    it('moves to the new week on Monday and blocks the week that just ended (boundary)', () => {
      jest.setSystemTime(new Date(2026, 8, 13, 23, 59, 59)); // Sunday Sept 13
      const { result } = renderHook(() => useMealPlanner());
      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');

      jest.setSystemTime(new Date(2026, 8, 14, 0, 0, 1)); // Monday Sept 14

      // The Sept 14 week is now the current week, so a guest can move forward to it
      act(() => {
        result.current.goToNextWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');
      expect(result.current.isCurrentWeek).toBe(true);
      expect(result.current.restrictedWeekAttempt).toBeNull();

      // The week that just ended is now a previous week and is blocked
      act(() => {
        result.current.goToPreviousWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');
      expect(result.current.restrictedWeekAttempt).toBe('past');
    });
  });

  describe('guest: local storage persistence', () => {
    it('saves added recipes for the current week', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
      });
      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-2');
      });

      expect(readStoredGuestPlan()).toEqual({
        weekStartDate: CURRENT_WEEK_KEY,
        plan: { 'monday-breakfast': ['recipe-1', 'recipe-2'] },
      });
    });

    it('updates storage when a recipe is removed', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
        await result.current.addRecipeToSlot('tuesday', 'lunch', 'recipe-2');
      });
      await act(async () => {
        await result.current.removeRecipeFromSlot('monday', 'breakfast', 'recipe-1');
      });

      expect(readStoredGuestPlan().plan).toEqual({ 'tuesday-lunch': ['recipe-2'] });
    });

    it('updates storage when a slot is cleared', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      await act(async () => {
        await result.current.addRecipeToSlot('friday', 'snack1', 'recipe-3');
      });
      await act(async () => {
        await result.current.clearSlot('friday', 'snack1');
      });

      expect(readStoredGuestPlan().plan).toEqual({});
    });

    it('updates storage when the week is cleared', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'dinner', 'recipe-1');
      });
      await act(async () => {
        await result.current.clearWeek();
      });

      expect(readStoredGuestPlan()).toEqual({ weekStartDate: CURRENT_WEEK_KEY, plan: {} });
    });

    it('restores the saved plan when the guest returns', async () => {
      const first = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {
        await first.result.current.addRecipeToSlot('wednesday', 'dinner', 'recipe-4');
      });
      first.unmount();

      const { result } = renderHook(() => useMealPlanner());

      expect(result.current.getSlotRecipes('wednesday', 'dinner')).toEqual(['recipe-4']);
      expect(result.current.hasAnyRecipes).toBe(true);
    });

    it('does not restore a plan saved in an earlier week and removes it', () => {
      storeGuestPlan({ weekStartDate: '2026-08-31', plan: { 'monday-lunch': ['recipe-old'] } });

      const { result } = renderHook(() => useMealPlanner());

      expect(result.current.getSlotRecipes('monday', 'lunch')).toEqual([]);
      expect(result.current.hasAnyRecipes).toBe(false);
      expect(localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY)).toBeNull();
    });

    it('ignores malformed stored data', () => {
      storeGuestPlan('{not json');

      const { result } = renderHook(() => useMealPlanner());

      expect(result.current.hasAnyRecipes).toBe(false);
      expect(localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY)).toBeNull();
    });

    it('ignores stored data with an invalid shape', () => {
      storeGuestPlan({ weekStartDate: CURRENT_WEEK_KEY, plan: { 'monday-lunch': 'recipe-1' } });

      const { result } = renderHook(() => useMealPlanner());

      expect(result.current.hasAnyRecipes).toBe(false);
    });

    it('keeps the stored current-week plan when a guest starts on a restricted week', () => {
      storeGuestPlan({ weekStartDate: CURRENT_WEEK_KEY, plan: { 'monday-lunch': ['recipe-1'] } });

      const { result } = renderHook(() => useMealPlanner(new Date(2026, 8, 14)));

      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
      expect(result.current.getSlotRecipes('monday', 'lunch')).toEqual(['recipe-1']);
    });

    it('does not save while auth state is still loading', async () => {
      mockAuth.isLoading = true;
      const { result } = renderHook(() => useMealPlanner(baseDate));

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
      });

      expect(localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY)).toBeNull();
    });

    it('shows the guest plan, not account data, after logging out', async () => {
      storeGuestPlan({ weekStartDate: CURRENT_WEEK_KEY, plan: { 'monday-lunch': ['guest-recipe'] } });
      mockBackend[CURRENT_WEEK_KEY] = [{ day: 'tuesday', mealType: 'dinner', recipeId: 'account-recipe' }];
      mockAuth.isAuthenticated = true;

      const { result, rerender } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});
      expect(result.current.getSlotRecipes('tuesday', 'dinner')).toEqual(['account-recipe']);

      // Log out
      mockAuth.isAuthenticated = false;
      rerender();

      expect(result.current.getSlotRecipes('monday', 'lunch')).toEqual(['guest-recipe']);
      expect(result.current.getSlotRecipes('tuesday', 'dinner')).toEqual([]);
      expect(readStoredGuestPlan().plan).toEqual({ 'monday-lunch': ['guest-recipe'] });
    });
  });

  describe('guest: no meal plan API calls', () => {
    it('does not call the meal plan APIs on load, add, remove, or clear', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
      });
      await act(async () => {
        await result.current.removeRecipeFromSlot('monday', 'breakfast', 'recipe-1');
      });
      await act(async () => {
        await result.current.addRecipeToSlot('tuesday', 'lunch', 'recipe-2');
      });
      await act(async () => {
        await result.current.clearSlot('tuesday', 'lunch');
      });
      await act(async () => {
        await result.current.clearWeek();
      });
      act(() => {
        result.current.goToNextWeek();
        result.current.goToPreviousWeek();
      });

      expect(api.getMealPlan).not.toHaveBeenCalled();
      expect(api.patchSlot).not.toHaveBeenCalled();
      expect(api.updateMealPlan).not.toHaveBeenCalled();
      expect(api.clearMealPlan).not.toHaveBeenCalled();
    });
  });

  describe('authenticated user (unchanged behavior)', () => {
    beforeEach(() => {
      mockAuth.isAuthenticated = true;
      mockAuth.token = 'token';
    });

    it('fetches the current week plan from the API', async () => {
      mockBackend[CURRENT_WEEK_KEY] = [{ day: 'monday', mealType: 'lunch', recipeId: 'recipe-9' }];
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      expect(api.getMealPlan).toHaveBeenCalledWith(CURRENT_WEEK_KEY);
      expect(result.current.getSlotRecipes('monday', 'lunch')).toEqual(['recipe-9']);
      expect(result.current.isGuest).toBe(false);
    });

    it('saves changes through the API and not local storage', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
      });
      expect(api.patchSlot).toHaveBeenCalledWith(CURRENT_WEEK_KEY, {
        day: 'monday',
        mealType: 'breakfast',
        recipeId: 'recipe-1',
      });

      await act(async () => {
        await result.current.removeRecipeFromSlot('monday', 'breakfast', 'recipe-1');
      });
      expect(api.patchSlot).toHaveBeenLastCalledWith(CURRENT_WEEK_KEY, {
        day: 'monday',
        mealType: 'breakfast',
        recipeId: null,
      });

      await act(async () => {
        await result.current.clearWeek();
      });
      expect(api.clearMealPlan).toHaveBeenCalledWith(CURRENT_WEEK_KEY);

      expect(localStorage.getItem(GUEST_MEAL_PLAN_STORAGE_KEY)).toBeNull();
    });

    it('ignores a stored guest plan', async () => {
      storeGuestPlan({ weekStartDate: CURRENT_WEEK_KEY, plan: { 'monday-lunch': ['guest-recipe'] } });
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      expect(result.current.getSlotRecipes('monday', 'lunch')).toEqual([]);
      // Left untouched for when the user is a guest again
      expect(readStoredGuestPlan().plan).toEqual({ 'monday-lunch': ['guest-recipe'] });
    });

    it('navigates previous and next weeks', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      await act(async () => {
        result.current.goToNextWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 14 – 20, 2026');

      await act(async () => {
        result.current.goToPreviousWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 7 – 13, 2026');
    });

    it('isolates recipe additions per week', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      // Add recipe to current week (Sept 7)
      await act(async () => {
        await result.current.addRecipeToSlot('monday', 'breakfast', 'recipe-1');
      });
      expect(result.current.getSlotRecipes('monday', 'breakfast')).toEqual(['recipe-1']);
      expect(result.current.hasAnyRecipes).toBe(true);

      // Navigate to next week (Sept 14)
      await act(async () => {
        result.current.goToNextWeek();
      });
      expect(result.current.getSlotRecipes('monday', 'breakfast')).toEqual([]);
      expect(result.current.hasAnyRecipes).toBe(false);

      // Add recipe to next week
      await act(async () => {
        await result.current.addRecipeToSlot('tuesday', 'lunch', 'recipe-2');
      });
      expect(result.current.getSlotRecipes('tuesday', 'lunch')).toEqual(['recipe-2']);

      // Navigate back to initial week; Sept 7 recipes are still intact
      await act(async () => {
        result.current.goToPreviousWeek();
      });
      expect(result.current.getSlotRecipes('monday', 'breakfast')).toEqual(['recipe-1']);
      expect(result.current.getSlotRecipes('tuesday', 'lunch')).toEqual([]);
    });

    it('resets to current week using goToCurrentWeek', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      await act(async () => {
        result.current.goToNextWeek();
      });
      await act(async () => {
        result.current.goToNextWeek();
      });
      expect(result.current.formattedWeekRange).toBe('Sep 21 – 27, 2026');

      await act(async () => {
        result.current.goToCurrentWeek();
      });
      expect(result.current.isCurrentWeek).toBe(true);
    });

    it('can navigate to future and older past weeks without restriction', async () => {
      const { result } = renderHook(() => useMealPlanner(baseDate));
      await act(async () => {});

      expect(result.current.canGoToNextWeek).toBe(true);
      expect(result.current.canGoToPreviousWeek).toBe(true);

      for (let i = 0; i < 3; i++) {
        await act(async () => {
          result.current.goToNextWeek();
        });
      }
      expect(result.current.formattedWeekRange).toBe('Sep 28 – Oct 4, 2026');
      expect(result.current.weekStatus).toBe('future');

      await act(async () => {
        result.current.goToCurrentWeek();
      });
      for (let i = 0; i < 3; i++) {
        await act(async () => {
          result.current.goToPreviousWeek();
        });
      }
      expect(result.current.formattedWeekRange).toBe('Aug 17 – 23, 2026');
      expect(result.current.restrictedWeekAttempt).toBeNull();
    });

    it('keeps a future starting week', async () => {
      const { result } = renderHook(() => useMealPlanner(new Date(2026, 9, 5)));
      await act(async () => {});

      expect(result.current.formattedWeekRange).toBe('Oct 5 – 11, 2026');
      expect(result.current.restrictedWeekAttempt).toBeNull();
    });
  });
});
