<h1><img src="./public/treeforge.svg" alt="" width="40" align="center" /> TreeForge</h1>

> An interactive visual lab for understanding trees, graph search, game trees, and constraint satisfaction — their invariants, and the algorithms that operate on them.

[![Live app](https://img.shields.io/badge/live-tree--forge.vercel.app-C4FF68?style=flat&labelColor=080909)](https://tree-forge.vercel.app)
[![Source](https://img.shields.io/badge/source-GitHub-171918?logo=github)](https://github.com/MohamedBakrr/treeforge)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

TreeForge pairs concise lessons with interactive workspaces. Learn a tree's rules, build real search trees, follow traversals one operation at a time, then trace graph-search and game-tree algorithms (DFS, BFS, uniform-cost search, Dijkstra, A*, minimax, alpha-beta) on built-in examples, and solve constraint satisfaction problems (backtracking, forward checking, AC-3, MAC) on colouring and N-Queens.

**Live application:** [tree-forge.vercel.app](https://tree-forge.vercel.app)  
**Source repository:** [github.com/MohamedBakrr/treeforge](https://github.com/MohamedBakrr/treeforge)

---

## Contents

- [What you can do](#what-you-can-do)
- [Learning paths](#learning-paths)
- [Interactive workspace](#interactive-workspace)
- [Routes](#routes)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Quality checks](#quality-checks)
- [Architecture](#architecture)
- [Tree model and algorithms](#tree-model-and-algorithms)
- [Accessibility and responsive behavior](#accessibility-and-responsive-behavior)
- [SEO and deployment](#seo-and-deployment)
- [Configuration](#configuration)
- [Contributing](#contributing)
- [License](#license)

## What you can do

- Study four tree structures: general trees, binary trees, binary search trees (BSTs), and AVL trees.
- Study seven graph and game-tree algorithms: DFS, BFS, uniform-cost search, Dijkstra, A*, minimax, and alpha-beta pruning, each with a lesson and a step-through workspace run.
- Solve CSPs in the CSP workspace: the book's arc-consistency and forward-checking colouring examples, the arc-consistent-but-unsatisfiable triangle, map colouring, 4- and 8-Queens, or build your own variables, domains, and ≠ constraints — with backtracking, forward checking, AC-3 preprocessing, MAC, MRV, and least-constraining-value ordering.
- Insert, edit, and delete values in the BST and AVL workspaces.
- Reset a workspace to an empty tree.
- Run BFS, DFS, inorder, preorder, postorder, or level-order traversal with animated progress, explanatory events, and the final value sequence.
- Build your own general tree freely on the canvas — click to place nodes, drag them, connect parent to child (forests allowed) — and search it by BFS, DFS, or a classic order.
- Select nodes to inspect relationships and, in the AVL workspace, height and balance factor.
- Reposition nodes visually without changing their logical parent/child relationships.
- Pan and zoom the canvas, including pinch-to-zoom on touch screens.
- Practice with examples, invariant explanations, walkthroughs, and complexity tables.

## Learning paths

| Structure | Core idea | Lesson |
| --- | --- | --- |
| General tree | A node may have any number of children. | [`/learn/general-tree`](https://tree-forge.vercel.app/learn/general-tree) |
| Binary tree | A node has at most two child positions; values are not necessarily ordered. | [`/learn/binary-tree`](https://tree-forge.vercel.app/learn/binary-tree) |
| Binary search tree | Every left-subtree value is smaller and every right-subtree value is larger than the node. | [`/learn/bst`](https://tree-forge.vercel.app/learn/bst) |
| AVL tree | A BST that rebalances to keep subtree heights within one. | [`/learn/avl`](https://tree-forge.vercel.app/learn/avl) |

The general-tree and binary-tree pages are learning chapters backed by engine classes. The interactive editing workspace is currently available for BST and AVL.

### Graph and game-tree chapters

| Algorithm | Core idea | Lesson |
| --- | --- | --- |
| Depth-first search | Dive down one branch with a LIFO stack, then backtrack. | [`/learn/graphs/dfs`](https://tree-forge.vercel.app/learn/graphs/dfs) |
| Breadth-first search | Flood the frontier level by level with a FIFO queue. | [`/learn/graphs/bfs`](https://tree-forge.vercel.app/learn/graphs/bfs) |
| Uniform-cost search | Grow the cheapest known route outward. | [`/learn/graphs/ucs`](https://tree-forge.vercel.app/learn/graphs/ucs) |
| Dijkstra's algorithm | Settle every reachable distance once. | [`/learn/graphs/dijkstra`](https://tree-forge.vercel.app/learn/graphs/dijkstra) |
| A* search | Rank the frontier by cost so far plus a heuristic estimate. | [`/learn/graphs/astar`](https://tree-forge.vercel.app/learn/graphs/astar) |
| Minimax | Evaluate a game tree assuming optimal play from both sides. | [`/learn/graphs/minimax`](https://tree-forge.vercel.app/learn/graphs/minimax) |
| Alpha-beta pruning | Skip branches that cannot change any decision above them. | [`/learn/graphs/alpha-beta`](https://tree-forge.vercel.app/learn/graphs/alpha-beta) |

Every chapter runs the same built-in example in the [graph workspace](https://tree-forge.vercel.app/workspace/graphs), with step-by-step playback of the frontier, path costs, and pruned branches.

### Constraint satisfaction chapter

| Chapter | Idea | Route |
| --- | --- | --- |
| Constraint satisfaction | Variables, domains, constraint graphs; AC-3 prunes unsupported values, backtracking + forward checking search what remains. | [`/learn/csp`](https://tree-forge.vercel.app/learn/csp) |

The chapter's worked example is the AI301 book's three-variable colouring simulation, and the [CSP workspace](https://tree-forge.vercel.app/workspace/csp) solves it — plus map colouring and N-Queens — step by step.

## Interactive workspace

Open the [BST workspace](https://tree-forge.vercel.app/workspace/bst), [AVL workspace](https://tree-forge.vercel.app/workspace/avl), [graph workspace](https://tree-forge.vercel.app/workspace/graphs), or [CSP workspace](https://tree-forge.vercel.app/workspace/csp).

### Edit the structure

- **Insert node:** enter a whole-number value. Duplicate values are rejected.
- **Select node:** click or focus a node to open its inspector and edit controls.
- **Update and reposition:** enter a different value. The old value is removed and the new one inserted through the tree engine, preserving ordering and AVL balancing.
- **Delete node:** remove the selected value; AVL deletion restores balance.
- **Reset tree:** clear all nodes and return to the empty state.

### Navigate the canvas

- Drag a node to refine its visual position. Its parent and branch side remain fixed; the edge follows it.
- Use arrow keys to nudge a focused node; hold **Shift** for a larger step.
- Drag the canvas background to pan.
- Use the zoom controls or a two-finger pinch gesture to zoom. Reset canvas view restores the default zoom and pan.

Visual node offsets are presentation state; they do not alter the search-tree structure.

### Your place is saved

Every workspace (BST, AVL, build-your-own tree, graphs, CSP) autosaves on this device: the model you built, whether you were in **Build your own** or on a named example, the algorithm, start/goal, traversal/search choices, the active tool, selection, panel state, and the camera pan/zoom. Refresh and you land exactly where you left off — a subtle **Saved** indicator confirms it. If the same workspace changes in another tab, the older tab refuses to overwrite the newer state and asks you to refresh instead.

### Keyboard shortcuts

`Ctrl/⌘+Z` undo · `Ctrl/⌘+Shift+Z` / `Ctrl+Y` redo · `Ctrl/⌘+C` / `Ctrl/⌘+V` copy/paste selected nodes (graph copies keep internal edges, weights and g/h, with names made unique; tree copies take whole subtrees) · `Ctrl/⌘+D` duplicate · `Ctrl/⌘+A` select all · `Delete`/`Backspace` delete selection · `F2` or double-click rename a node (graph names up to 12 characters, unique; tree values up to 24) · `V`/`H` select/pan tools · hold `Space` to pan · `Esc` clear selection · `?` opens the in-app shortcuts list. Shortcuts pause while typing in a field. Deleting or clearing shows a toast with an **Undo** action.

### Run a traversal

Choose a traversal order and select **Run selected traversal**. The workspace advances through explanatory events, highlights active and visited nodes, and shows the final sequence when complete. Pause or resume playback, or step through the trace manually.

| Order | Rule |
| --- | --- |
| Inorder | Left subtree → node → right subtree |
| Preorder | Node → left subtree → right subtree |
| Postorder | Left subtree → right subtree → node |
| Level order | Breadth-first, using a queue |

For a BST, inorder traversal yields values in ascending order. That property does not hold for a general binary tree.

## Routes

| Path | Purpose | Indexing |
| --- | --- | --- |
| `/` | Product introduction and discovery | Index |
| `/learn` | Learning hub | Index |
| `/learn/general-tree` | General-tree chapter | Index |
| `/learn/binary-tree` | Binary-tree chapter | Index |
| `/learn/bst` | BST chapter | Index |
| `/learn/avl` | AVL chapter | Index |
| `/workspace/bst` | Interactive BST editor | Index |
| `/workspace/avl` | Interactive AVL editor | Index |
| `/learn/graphs/dfs` | Depth-first search chapter | Index |
| `/learn/graphs/bfs` | Breadth-first search chapter | Index |
| `/learn/graphs/ucs` | Uniform-cost search chapter | Index |
| `/learn/graphs/dijkstra` | Dijkstra chapter | Index |
| `/learn/graphs/astar` | A* search chapter | Index |
| `/learn/graphs/minimax` | Minimax chapter | Index |
| `/learn/graphs/alpha-beta` | Alpha-beta pruning chapter | Index |
| `/workspace/graphs` | Interactive graph/game-tree workspace | Index |
| `/learn/csp` | Constraint satisfaction chapter | Index |
| `/workspace/csp` | Interactive CSP solver workspace | Index |

Unknown paths display a branded not-found page.

## Technology

- **Application:** React 19, TypeScript 7 (strict checking), Vite 8
- **Routing:** React Router
- **Styling:** Tailwind CSS v4 and shared CSS design tokens
- **Visualization and motion:** SVG, Framer Motion, Lucide
- **Tree engines:** standalone TypeScript classes with trace events
- **Graph/game-tree engines:** pure TypeScript modules under `src/graphs/` with deterministic tie-breaking and trace playback
- **Tests:** Vitest
- **Deployment target:** Vercel

## Run locally

### Prerequisites

- Node.js **20.19+** or **22.12+**
- npm (a version compatible with the installed Node.js)

### Install and start

```bash
git clone https://github.com/MohamedBakrr/treeforge.git
cd treeforge
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Vite prints the local development URL after startup. For a Unix-like shell, replace the PowerShell `Copy-Item` command with:

```bash
cp .env.example .env.local
```

You can also omit the local env-file step: the app defaults its canonical origin to the production URL.

## Quality checks

Run the complete validation sequence before submitting a change:

```bash
npm run check
```

The command runs each stage in order and stops if one fails:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

To run the tree-engine regression tests directly:

```bash
npx vitest run src/trees/engines.test.ts
```

Preview a production build locally:

```bash
npm run build
npm run preview
```

## Architecture

```text
src/
├── app/                 Application entry points, routes, SEO, shared app links
├── features/
│   ├── landing/pages/   Home page
│   ├── graphs/          Graph lessons, playback, workspace
│   ├── learning/pages/  Learning hub and tree chapters
│   └── workspace/pages/ BST/AVL workspace and traversal UI
├── graphs/              Graph/game-tree model, algorithms, examples, playback
├── styles/              Tailwind entry point and global design tokens
├── trees/
│   ├── core/             Shared node and tree types
│   ├── trace/            Algorithm trace event model
│   ├── bst/              BST engine
│   ├── avl/              AVL engine
│   ├── binary-tree/      Binary-tree engine
│   ├── general-tree/     General-tree engine
│   └── engines.test.ts   BST/AVL mutation regression tests
└── visualization/
    ├── layout/           Binary-tree node layout
    └── TreeCanvas.tsx    Interactive SVG canvas
```

The workspaces own their active engine and UI state locally; tree workspace state persists in local storage. Tree-engine traces are built from typed events such as `start`, `compare`, `insert`, `delete`, `rotate`, `visit`, and `end`.

## Tree model and algorithms

### Shared node relationships

Binary-tree nodes store a stable ID, numeric value, parent ID, and left/right child IDs. AVL nodes additionally store height and balance-factor metadata.

### Binary search tree

`BSTEngine` supports insertion, lookup, inorder traversal, deletion, clearing, and loading an existing node list. Insertion rejects duplicates. Deleting a node with two children replaces its value with its inorder successor before unlinking the successor. Parent and child links are repaired during deletion.

For a tree of height `h`:

| Operation | Cost |
| --- | --- |
| Search | `O(h)`; worst case `O(n)` |
| Insert | `O(h)`; worst case `O(n)` |
| Delete | `O(h)`; worst case `O(n)` |
| Full traversal | `O(n)` |

### AVL tree

`AVLEngine` inserts and deletes using BST ordering, updates subtree heights and balance factors, and applies single or double rotations when a node becomes unbalanced. With AVL height `O(log n)`, search, insert, and delete are `O(log n)`; a full traversal is `O(n)`.

### Binary and general trees

`BinaryTreeEngine` provides root and left/right child insertion, enforcing one child per side. `GeneralTreeEngine` supports insertion beneath a parent and preorder traversal. These engines underpin educational examples but are not currently exposed as editable workspace routes.

## Accessibility and responsive behavior

- Semantic headings, landmarks, labeled inputs, and accessible names are used throughout.
- Nodes are keyboard-focusable; **Enter** or **Space** selects a node, and arrow keys reposition it.
- Trace progress is announced through a live status region.
- The workspace supports small screens, touch zoom, visible focus styling, and the `prefers-reduced-motion` preference.
- Links that open GitHub use a new tab with `noopener noreferrer`.

## SEO and deployment

The app is deployed as a Vite single-page application on Vercel at [tree-forge.vercel.app](https://tree-forge.vercel.app). Vercel configuration supplies a route fallback for deep links and baseline response security headers.

SEO includes:

- Page-specific document titles and descriptions.
- Canonical URLs, Open Graph fields (including a build-generated 1200×630 `og:image` at `/og.png`), and large-image Twitter card metadata.
- `WebApplication` JSON-LD on the landing document.
- `public/robots.txt` and a sitemap of public learning routes.
- Self-canonical, indexable interactive workspace routes included in the sitemap.
- `public/llms.txt` with a concise, crawler-friendly product and route overview.

Deploy by importing the GitHub repository into Vercel or running the Vercel CLI. The production domain is `tree-forge.vercel.app`. The configured production defaults are:

| Setting | Value |
| --- | --- |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |

After connecting the repository, configure `tree-forge.vercel.app` as the production domain in Vercel and make sure it matches the canonical URLs in `index.html`, `public/robots.txt`, and `public/sitemap.xml`. Update these files if the domain changes.

## Configuration

`.env.example` documents the public site-origin variable:

```dotenv
VITE_SITE_URL=https://tree-forge.vercel.app
```

Set `VITE_SITE_URL` in `.env.local` for local testing or in the Vercel project environment to control canonical links generated for client-side routes. Variables with the `VITE_` prefix are included in client code; never put secrets in them.

## Contributing

1. Create a focused branch for your change.
2. Keep algorithm changes in the relevant engine and cover invariants with tests.
3. Preserve keyboard, touch, and reduced-motion behavior for UI changes.
4. Run `npm run check`.
5. Open a pull request with a concise description and screenshots for visual changes.

## License

This project is licensed under the MIT License. See [`LICENSE`](./LICENSE) for the full text.
