import { render, screen, fireEvent, act } from '@testing-library/react';
import MealPlannerPage from '../page';
import { mealPlansApi } from '@/lib/api/meal-plans';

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

const mockAuth = { isAuthenticated: false, isLoading: false, token: null as string | null };
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockAuth,
}));

jest.mock('@/lib/api/meal-plans', () => ({
  mealPlansApi: {
    getMealPlan: jest.fn().mockResolvedValue({ id: 'plan-1', slots: [] }),
    patchSlot: jest.fn().mockResolvedValue({ id: 'plan-1', slots: [] }),
    clearMealPlan: jest.fn().mockResolvedValue({ message: 'Deleted' }),
  },
}));

// Grid rendering and recipe picking are not under test here
jest.mock('@/components/MealPlannerGrid', () => {
  return function MealPlannerGrid() {
    return <div data-testid="meal-planner-grid" />;
  };
});

jest.mock('@/components/AuthModal', () => {
  return function AuthModal({ isOpen, onClose, message }: { isOpen: boolean; onClose: () => void; message?: string }) {
    if (!isOpen) return null;
    return (
      <div data-testid="auth-modal">
        <span>{message}</span>
        <button onClick={onClose}>Close prompt</button>
      </div>
    );
  };
});

// Week label inside the navigation pill (rendered next to the Prev/Next buttons)
const weekLabel = () => screen.getByRole('button', { name: 'Previous Week' }).nextElementSibling?.textContent;

async function renderPage() {
  await act(async () => {
    render(<MealPlannerPage />);
  });
}

describe('MealPlannerPage week access', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 8, 9, 12, 0, 0) }); // Wednesday Sept 9 2026
    jest.clearAllMocks();
    mockAuth.isAuthenticated = false;
    mockAuth.isLoading = false;
    mockAuth.token = null;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('guest user', () => {
    it('shows a login prompt and stays on the current week when clicking Next Week', async () => {
      await renderPage();
      expect(weekLabel()).toBe('Sep 7 – 13, 2026');

      fireEvent.click(screen.getByRole('button', { name: 'Next Week' }));

      expect(screen.getByTestId('auth-modal')).toHaveTextContent(/sign in to plan meals for upcoming weeks/i);
      expect(weekLabel()).toBe('Sep 7 – 13, 2026');
    });

    it('shows a login prompt and stays on the current week when clicking Previous Week', async () => {
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Previous Week' }));

      expect(screen.getByTestId('auth-modal')).toHaveTextContent(/sign in to view previous weeks' meal plans/i);
      expect(weekLabel()).toBe('Sep 7 – 13, 2026');
    });

    it('closes the login prompt when dismissed', async () => {
      await renderPage();

      fireEvent.click(screen.getByRole('button', { name: 'Next Week' }));
      fireEvent.click(screen.getByRole('button', { name: 'Close prompt' }));

      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
    });

    it('explains restricted navigation in the button tooltips', async () => {
      await renderPage();

      expect(screen.getByRole('button', { name: 'Next Week' })).toHaveAttribute('title', 'Sign in to plan future weeks');
      expect(screen.getByRole('button', { name: 'Previous Week' })).toHaveAttribute('title', 'Sign in to view previous weeks');
    });

    it('does not show the This Week button', async () => {
      await renderPage();

      expect(screen.queryByTitle('Jump to Current Week')).not.toBeInTheDocument();
    });

    it('says the plan is saved in this browser', async () => {
      await renderPage();

      expect(screen.getByText(/your meal plan is saved in this browser/i)).toBeInTheDocument();
      expect(screen.queryByText(/synced with your account/i)).not.toBeInTheDocument();
    });

    it('does not call the meal plan API', async () => {
      await renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Next Week' }));

      expect(mealPlansApi.getMealPlan).not.toHaveBeenCalled();
    });
  });

  describe('authenticated user', () => {
    beforeEach(() => {
      mockAuth.isAuthenticated = true;
      mockAuth.token = 'token';
    });

    it('navigates to future and older weeks without a login prompt', async () => {
      await renderPage();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Next Week' }));
      });
      expect(weekLabel()).toBe('Sep 14 – 20, 2026');

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Previous Week' }));
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Previous Week' }));
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Previous Week' }));
      });
      expect(weekLabel()).toBe('Aug 24 – 30, 2026');

      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Next Week' })).toHaveAttribute('title', 'Next Week');
      expect(screen.getByRole('button', { name: 'Previous Week' })).toHaveAttribute('title', 'Previous Week');
    });

    it('loads the plan from the API and shows the account footer', async () => {
      await renderPage();

      expect(mealPlansApi.getMealPlan).toHaveBeenCalledWith('2026-09-07');
      expect(screen.getByText(/synced with your account/i)).toBeInTheDocument();
      expect(screen.queryByText(/saved in this browser/i)).not.toBeInTheDocument();
    });
  });
});
