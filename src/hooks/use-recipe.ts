import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Recipe } from '@/components/RecipeCard';

/**
 * Fetches a single recipe. Recipe details (including ingredients and steps)
 * are public, so guests and authenticated users receive the same data.
 *
 * `isAuthenticated` is kept as a dependency so the recipe is refetched with
 * the new credentials when the user logs in or out.
 */
export function useRecipe(id: string, isAuthenticated: boolean) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { isLoading: authLoading } = useAuth();

  // Only wait for auth rehydration when there is a stored session to rehydrate.
  // Fetching with an expired token while AuthProvider is refreshing it would
  // trigger a second, competing refresh in the API client. Guests have no
  // stored token, so their request starts immediately.
  const hasStoredSession =
    typeof window !== 'undefined' && !!localStorage.getItem('accessToken');
  const waitForAuth = authLoading && hasStoredSession;

  useEffect(() => {
    if (!id) return;

    if (waitForAuth) return;

    let active = true;
    const fetchRecipe = async () => {
      setIsLoading(true);
      try {
        const result = await api.getRecipe(id);
        if (active) {
          setRecipe(result.recipe);
        }
      } catch (error) {
        console.error('Failed to fetch recipe:', error);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    fetchRecipe();
    return () => { active = false; };
  }, [id, isAuthenticated, waitForAuth]);

  return { recipe, isLoading };
}
