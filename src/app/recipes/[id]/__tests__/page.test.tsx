import { Suspense } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import RecipeDetailsPage from '../page';
import { api } from '@/lib/api';

// Generic icon mock: the page uses icons not covered by the global lucide-react mock
jest.mock('lucide-react', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        const Icon = ({ className }: { className?: string }) =>
          React.createElement('svg', { 'data-testid': `${String(name)}-icon`, className });
        return Icon;
      },
    }
  );
});

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockUseAuth = jest.fn();
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@/components/AuthModal', () => {
  return function AuthModal({ isOpen, message }: { isOpen: boolean; message?: string }) {
    if (!isOpen) return null;
    return <div data-testid="auth-modal">{message}</div>;
  };
});

// Related-recipes strip fetches the list endpoint; not under test here
jest.mock('@/components/CollectionStrip', () => {
  return function CollectionStrip() {
    return <div data-testid="collection-strip" />;
  };
});

const STEPS = [
  'Roll out the pizza dough',
  'Spread tomato sauce evenly',
  'Add mozzarella cheese',
  'Bake at 475°F for 12-15 minutes',
  'Garnish with fresh basil',
];

async function renderPage(id = 'recipe-1') {
  const params = Promise.resolve({ id });
  await act(async () => {
    render(
      <Suspense fallback={<div>suspended</div>}>
        <RecipeDetailsPage params={params} />
      </Suspense>
    );
  });
  await screen.findByRole('heading', { name: 'Classic Margherita Pizza' });
}

describe('RecipeDetailsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  describe('guest user', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, logout: jest.fn() });
    });

    it('shows the complete recipe: description, cooking time, ingredients and steps', async () => {
      await renderPage();

      expect(screen.getByText(/The quintessential pizza/)).toBeInTheDocument();
      expect(screen.getByText('15 mins')).toBeInTheDocument();
      expect(screen.getByText(/Pizza dough/)).toBeInTheDocument();
      expect(screen.getByText(/Mozzarella/)).toBeInTheDocument();
      STEPS.forEach((step) => expect(screen.getByText(step)).toBeInTheDocument());
      expect(screen.getByRole('img', { name: 'Classic Margherita Pizza' })).toBeInTheDocument();
    });

    it('does not show the guest lock CTA or an auth modal', async () => {
      await renderPage();

      expect(screen.queryByText(/login to unlock/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/sign in to continue/i)).not.toBeInTheDocument();
      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('loads recipe details while auth state is still initializing', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: true, logout: jest.fn() });
      await renderPage();

      expect(screen.getByText(STEPS[0])).toBeInTheDocument();
    });

    it('can start cook mode and complete every step without a login prompt', async () => {
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Start cook mode' }));
      expect(screen.getByRole('button', { name: 'Exit cook mode' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText(`Steps (0/${STEPS.length} completed)`)).toBeInTheDocument();

      for (let i = 1; i <= STEPS.length; i++) {
        fireEvent.click(screen.getByRole('button', { name: `Step ${i}: not completed` }));
      }

      expect(screen.getByText(`Steps (${STEPS.length}/${STEPS.length} completed)`)).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');

      fireEvent.click(screen.getByRole('button', { name: 'Reset all steps' }));
      expect(screen.getByText(`Steps (0/${STEPS.length} completed)`)).toBeInTheDocument();

      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
    });

    it('shows edit and delete actions', async () => {
      await renderPage();

      expect(screen.getByRole('link', { name: 'Edit recipe' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete recipe' })).toBeInTheDocument();
    });

    it('prompts login instead of navigating when clicking edit', async () => {
      await renderPage();

      const editLink = screen.getByRole('link', { name: 'Edit recipe' });
      const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
      fireEvent(editLink, clickEvent);

      expect(clickEvent.defaultPrevented).toBe(true);
      expect(await screen.findByTestId('auth-modal')).toHaveTextContent(/sign in to edit this recipe/i);
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('prompts login instead of opening the delete confirmation', async () => {
      const deleteSpy = jest.spyOn(api, 'deleteRecipe');
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Delete recipe' }));

      expect(await screen.findByTestId('auth-modal')).toHaveTextContent(/sign in to delete this recipe/i);
      expect(screen.queryByText(/are you sure you want to delete/i)).not.toBeInTheDocument();
      expect(deleteSpy).not.toHaveBeenCalled();
      deleteSpy.mockRestore();
    });

    it('ignores edit/delete clicks while auth state is still initializing', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: true, logout: jest.fn() });
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Delete recipe' }));
      fireEvent.click(screen.getByRole('link', { name: 'Edit recipe' }));

      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
      expect(screen.queryByText(/are you sure you want to delete/i)).not.toBeInTheDocument();
    });

    it('still prompts login when favouriting', async () => {
      await renderPage();

      fireEvent.click(screen.getByLabelText('Save to Favourites'));
      expect(await screen.findByTestId('auth-modal')).toHaveTextContent(/sign in to save this recipe/i);
    });

    it('renders the not-found state for an unknown recipe', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const params = Promise.resolve({ id: 'nonexistent-id' });
      await act(async () => {
        render(
          <Suspense fallback={null}>
            <RecipeDetailsPage params={params} />
          </Suspense>
        );
      });

      expect(await screen.findByText('Recipe Not Found')).toBeInTheDocument();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('authenticated user', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, logout: jest.fn() });
    });

    it('shows full details, cook mode, and edit/delete actions', async () => {
      await renderPage();

      STEPS.forEach((step) => expect(screen.getByText(step)).toBeInTheDocument());
      expect(screen.getByRole('button', { name: 'Start cook mode' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Edit recipe' })).toHaveAttribute('href', '/recipes/recipe-1/edit');
      expect(screen.getByRole('button', { name: 'Delete recipe' })).toBeInTheDocument();
    });

    it('opens the delete confirmation without a login prompt', async () => {
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Delete recipe' }));

      expect(await screen.findByText(/are you sure you want to delete/i)).toBeInTheDocument();
      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
    });

    it('does not prompt login when favouriting', async () => {
      await renderPage();

      fireEvent.click(screen.getByLabelText('Save to Favourites'));
      await waitFor(() => expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument());
    });
  });
});
