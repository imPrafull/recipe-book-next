'use client';

import { useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { ChevronLeft, Pencil, Trash2, Loader2, ListChecks, ChefHat } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import AuthModal from '@/components/AuthModal';
import { useRecipe } from '@/hooks/use-recipe';
import { useCookMode } from '@/hooks/use-cook-mode';
import RecipeMetaBar from '@/components/RecipeMetaBar';
import IngredientChecklist from '@/components/IngredientChecklist';
import StepBlock from '@/components/StepBlock';
import CollectionStrip from '@/components/CollectionStrip';
import ActionButtons from '@/components/ActionButtons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

export default function RecipeDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const { id } = resolvedParams;
  
  const router = useRouter();
  // Viewing a recipe (details, ingredients, steps, cook mode) is public.
  // isAuthenticated only gates recipe actions (edit/delete here; favourite/meal plan in ActionButtons).
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  
  const { recipe, isLoading } = useRecipe(id, isAuthenticated);
  const cookMode = useCookMode(recipe?.steps);

  const [isDeleting, setIsDeleting] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [authModalMessage, setAuthModalMessage] = useState<string | null>(null);

  // Guests see the edit/delete actions, but get the login/signup prompt instead of performing them.
  // Returns true when the action may proceed.
  const requireAuth = (message: string) => {
    if (isAuthLoading) return false;
    if (!isAuthenticated) {
      setAuthModalMessage(message);
      return false;
    }
    return true;
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await api.deleteRecipe(id);
      router.push('/');
    } catch (error) {
      console.error('Failed to delete recipe:', error);
      setIsDeleting(false);
      setIsDialogOpen(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-32">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!recipe) {
    return (
      <div className="text-center py-32">
        <h1 className="text-2xl font-bold mb-4">Recipe Not Found</h1>
        <Button asChild variant="link">
          <Link href="/">
            <ChevronLeft className="mr-2 h-4 w-4" />
            Back to Home
          </Link>
        </Button>
      </div>
    );
  }

  const imgUrl = recipe.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=1200&q=80';

  return (
    <div className="py-6 sm:py-8 pb-20 max-w-7xl mx-auto px-4 lg:px-8">
      {/* Back to Library - Shown ONLY on mobile/tablet, hidden on large screens (desktop) */}
      <div className="flex items-center gap-4 mb-6 lg:hidden">
        <Button asChild variant="ghost" className="text-muted-foreground hover:text-foreground -ml-2">
          <Link href="/">
            <ChevronLeft className="h-5 w-5 mr-1" />
            Back to Library
          </Link>
        </Button>
      </div>

      <div className="flex flex-col lg:flex-row gap-8 lg:gap-12 xl:gap-16">
        
        {/* Left Column: Recipe Image & Description */}
        <div className="w-full lg:w-5/12 xl:w-1/2">
          <div className="space-y-6">
            <div className="relative rounded-2xl overflow-hidden aspect-[16/10] sm:aspect-[16/9] lg:aspect-[4/3] shadow-lg ring-1 ring-border/50">
              <img 
                src={imgUrl} 
                alt={recipe.title} 
                className="absolute inset-0 w-full h-full object-cover"
              />
            </div>
            
            <div>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight mb-3 leading-tight text-foreground">
                {recipe.title}
              </h1>
              
              <RecipeMetaBar cookingTime={recipe.cookingTime} />
              
              {/* Compact Icon Action Bar with Tooltips */}
              <div className="flex items-center gap-3 my-5">
                <ActionButtons />
                
                {/* Cook Mode Toggle - Available to all users */}
                <div className="w-px h-6 bg-border mx-1"></div>

                <div className="relative group">
                  <Button 
                    variant={cookMode.isCookMode ? "default" : "outline"}
                    className={`w-10 h-10 rounded-full p-0 flex items-center justify-center transition-all ${
                      cookMode.isCookMode 
                        ? 'bg-primary hover:bg-primary/90 shadow-md' 
                        : 'hover:border-primary/50 hover:bg-primary/5'
                    }`}
                    onClick={cookMode.toggleCookMode}
                    aria-pressed={cookMode.isCookMode}
                    aria-label={cookMode.isCookMode ? "Exit cook mode" : "Start cook mode"}
                  >
                    <ChefHat className={`h-4.5 w-4.5 ${cookMode.isCookMode ? 'text-primary-foreground' : 'text-primary'}`} />
                  </Button>
                  <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs px-2.5 py-1 rounded-md shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 font-medium">
                    {cookMode.isCookMode ? 'Exit Cook Mode' : 'Start Cooking'}
                  </span>
                </div>
                
                <div className="w-px h-6 bg-border mx-1"></div>
                
                {/* Edit Button */}
                <div className="relative group">
                  <Button asChild variant="outline" className="w-10 h-10 rounded-full p-0 flex items-center justify-center hover:border-primary/50 hover:bg-primary/5 transition-all">
                    <Link
                      href={`/recipes/${recipe.id}/edit`}
                      aria-label="Edit recipe"
                      onClick={(e) => {
                        if (!requireAuth('Sign in to edit this recipe ✏️')) e.preventDefault();
                      }}
                    >
                      <Pencil className="h-4.5 w-4.5 text-primary" />
                    </Link>
                  </Button>
                  <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs px-2.5 py-1 rounded-md shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 font-medium">
                    Edit Recipe
                  </span>
                </div>

                {/* Delete Button */}
                <div className="relative group">
                  <Dialog
                    open={isDialogOpen}
                    onOpenChange={(open) => {
                      if (open && !requireAuth('Sign in to delete this recipe 🗑️')) return;
                      setIsDialogOpen(open);
                    }}
                  >
                    <DialogTrigger asChild>
                      <Button variant="outline" aria-label="Delete recipe" className="w-10 h-10 rounded-full p-0 flex items-center justify-center text-destructive hover:bg-destructive/10 hover:border-destructive/40 hover:text-destructive transition-all">
                        <Trash2 className="h-4.5 w-4.5" />
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-[425px]">
                      <DialogHeader>
                        <DialogTitle>Delete Recipe</DialogTitle>
                        <DialogDescription>
                          Are you sure you want to delete &quot;{recipe.title}&quot;? This action cannot be undone.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="ghost" onClick={() => setIsDialogOpen(false)} disabled={isDeleting}>
                          Cancel
                        </Button>
                        <Button variant="destructive" onClick={handleDelete} disabled={isDeleting}>
                          {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                          Delete Recipe
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                  <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-xs px-2.5 py-1 rounded-md shadow-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50 font-medium">
                    Delete Recipe
                  </span>
                </div>
              </div>
              
              {recipe.description && (
                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed italic border-l-4 border-primary/40 pl-4 my-5">
                  &quot;{recipe.description}&quot;
                </p>
              )}

              <div className="hidden lg:block">
                <CollectionStrip currentRecipeId={recipe.id} />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Ingredients & Instructions */}
        <div className="w-full lg:w-7/12 xl:w-1/2 space-y-8 lg:pt-0">
          <div className="space-y-12">
            <section>
              <h2 className="text-2xl md:text-3xl font-bold mb-6 flex items-center gap-3 tracking-tight">
                <ListChecks className="h-7 w-7 text-primary" />
                What you&apos;ll need
              </h2>
              <div className="bg-card p-5 md:p-6 rounded-2xl shadow-xs border border-border/60">
                <IngredientChecklist ingredients={recipe.ingredients || []} />
              </div>
            </section>
            
            <section>
              <h2 className="text-2xl md:text-3xl font-bold mb-6 flex items-center gap-3 tracking-tight">
                <ChefHat className="h-7 w-7 text-secondary" />
                How to make it
              </h2>
              <div className="bg-card p-5 md:p-6 rounded-2xl shadow-xs border border-border/60">
                <StepBlock 
                  steps={recipe.steps || []}
                  isCookMode={cookMode.isCookMode}
                  completedSteps={cookMode.completedSteps}
                  onToggleStep={cookMode.toggleStep}
                  onResetSteps={cookMode.resetAllSteps}
                  completedCount={cookMode.completedCount}
                  totalCount={cookMode.totalSteps}
                  progressPercent={cookMode.progressPercent}
                />
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* You might also like section - displayed at end on mobile/tablet */}
      <div className="lg:hidden mt-12">
        <CollectionStrip currentRecipeId={recipe.id} />
      </div>

      <AuthModal
        isOpen={authModalMessage !== null}
        onClose={() => setAuthModalMessage(null)}
        message={authModalMessage ?? undefined}
      />
    </div>
  );
}
