# Recipe Book Web App – Product Requirements

## Overview

Recipe Book is a web application that allows users to store and manage cooking recipes.

Users can add recipes, browse recipes, search recipes, and view detailed cooking instructions.

The application also includes a weekly meal planner to help users organize their meals throughout the week.

The application focuses on simplicity, clean UI, and ease of use.

---

## Core Features

1. View recipes (limited for non-authenticated users)
2. View full recipe details, including ingredients, steps, and cooking mode (all users)
3. Add recipe (requires authentication)
4. Edit recipe (requires authentication)
5. Delete recipe (requires authentication)
6. Search recipes by title and ingredients (limited for non-authenticated users)
7. Plan weekly meals (guests: current week only, saved in the browser; authenticated users: any week)

---

## Authentication

Authentication is optional but required for full access.

### Guest Users (Not Logged In)

Guest users can:

* View a limited number of recipes (e.g., first 10 recipes OR first page only)
* View complete recipe details (ingredients, steps, cooking mode)
* Search recipes (limited results)

Restrictions:

* Pagination beyond the first page is blocked
* Meal planner is limited to the current week; navigating to other weeks prompts login. The guest plan is saved in the browser (local storage), not in an account
* Full recipe details may be partially restricted (optional)
* Show prompt to log in for full access

---

### Authenticated Users

Authenticated users can:

* View all recipes (full pagination)
* View full recipe details
* Search all recipes
* Add recipes
* Edit recipes
* Delete recipes

---

## Recipe Data Model

Recipe

* id
* title
* description
* ingredients[]
* steps[]
* cookingTime
* image
* createdAt

---

## Pages

Home Page
Shows list of recipes (limited for guest users).

Recipe Details Page
Shows complete recipe information, including ingredients and steps, to all users. Cooking mode is available without login.

Add Recipe Page
Form to create recipe (requires login).

Edit Recipe Page
Form to update recipe (requires login).

Meal Planner Page
Weekly meal planning interface with 7-day grid (Mon-Sun) and 5 meal types per day (Breakfast, Lunch, Dinner, Snack 1, Snack 2). Users can add, remove, and organize recipes into meal slots. Supports multiple recipes per meal slot.

---

## UX Behavior

* When a guest user tries to:

  * paginate beyond limit
  * perform restricted actions

Show a modal:

"Sign in to unlock full access 🍳"

---

## Future Features

* Categories
* Favorites
* Cooking mode
* User accounts with private and public recipes
* Subscriptions for users