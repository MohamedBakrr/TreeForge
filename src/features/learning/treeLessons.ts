/**
 * Learn-section content for the four tree-structure chapters.
 *
 * Content only — no React. Every chapter follows the same learning flow the
 * page renders: the idea (`concept` + `rule`), a worked example (`nodes` /
 * `edges` diagram + `walkthrough`), a hands-on step in a real workspace
 * (`tryIt`), and a short summary (`takeaways` + `misconception`).
 *
 * Workspace links are plain routes: the workspaces read no query params, so
 * `tryIt.setup` names exactly what to pick or type once the page opens.
 */

export interface TreeDiagramNode {
    value: string;
    x: number;
    y: number;
    root?: boolean;
}

export interface TreeLessonTryIt {
    /** Route of the workspace this chapter practices in. */
    workspacePath: string;
    /** Button label naming what the learner will do there. */
    workspaceLabel: string;
    /** One line: what to select or prepare after opening the workspace. */
    setup: string;
    /** Ordered hands-on steps, rendered as an interactive checklist. */
    steps: string[];
}

export interface TreeLesson {
    id: string;
    title: string;
    subtitle: string;
    /** Hub one-liner and the principle tag shown beside it. */
    summary: string;
    principle: string;
    concept: string;
    rule: string;
    nodes: TreeDiagramNode[];
    edges: Array<[number, number, number, number]>;
    exampleNote: string;
    walkthrough: Array<{ step: string; title: string; detail: string }>;
    complexity: Array<{ operation: string; typical: string; worst: string }>;
    misconception: string;
    practice: string;
    /** Revealed on demand under the practice prompt. */
    practiceAnswer: string;
    tryIt: TreeLessonTryIt;
    takeaways: string[];
}

export const treeLessons: Record<string, TreeLesson> = {
    'general-tree': {
        id: 'general-tree',
        title: 'General tree',
        subtitle: 'A hierarchy built from parent-child relationships, with no fixed limit on the number of children.',
        summary: 'A node can connect to any number of children.',
        principle: 'Relationships first',
        concept: 'A general tree represents nested relationships. Every node can have zero or more children; the root has no parent, and each other node has exactly one parent.',
        rule: 'A node may have any number of children.',
        nodes: [
            { value: 'A', x: 340, y: 72, root: true },
            { value: 'B', x: 150, y: 208 },
            { value: 'C', x: 340, y: 208 },
            { value: 'D', x: 530, y: 208 },
            { value: 'E', x: 100, y: 344 },
            { value: 'F', x: 200, y: 344 },
        ],
        edges: [[340, 72, 150, 208], [340, 72, 340, 208], [340, 72, 530, 208], [150, 208, 100, 344], [150, 208, 200, 344]],
        exampleNote: 'A has three children; B has two. The number of children is not fixed.',
        walkthrough: [
            { step: '01', title: 'Choose the root', detail: 'Begin at A, the node with no parent.' },
            { step: '02', title: 'Follow child links', detail: 'A may lead to B, C, and D; B may lead to E and F.' },
            { step: '03', title: 'Visit each node once', detail: 'A traversal processes all n nodes in O(n) time.' },
        ],
        complexity: [
            { operation: 'Find a value', typical: 'O(n)', worst: 'O(n)' },
            { operation: 'Traverse the tree', typical: 'O(n)', worst: 'O(n)' },
            { operation: 'Space for n nodes', typical: 'O(n)', worst: 'O(n)' },
        ],
        misconception: 'A tree is not necessarily binary. A general tree node may have three, ten, or no children.',
        practice: 'Starting at A, write the preorder sequence if children are visited from left to right.',
        practiceAnswer: 'A, B, E, F, C, D — visit a node, then walk each child subtree left to right before moving to the next sibling.',
        tryIt: {
            workspacePath: '/workspace/custom',
            workspaceLabel: 'Open interactive workspace: build this tree in My own tree',
            setup: 'The custom workspace is a free-form general tree — any node can take any number of children, exactly this chapter’s rule.',
            steps: [
                'Clear the canvas (eraser button) if a saved tree is showing, then add A as the root.',
                'Select A and add B, C, and D as its children — three children is legal here.',
                'Select B and add E and F under it, matching the diagram above.',
                'In the Traversal section choose Preorder and press Run; compare with your paper answer.',
                'Add a fourth child to A and rerun: nothing breaks, because there is no child limit to break.',
            ],
        },
        takeaways: [
            'One root, every other node has exactly one parent, and children are unlimited.',
            'Shape is free-form, so finding a value can mean visiting every node: O(n).',
            'A traversal still visits each of the n nodes exactly once: O(n).',
        ],
    },
    'binary-tree': {
        id: 'binary-tree',
        title: 'Binary tree',
        subtitle: 'A tree where each node has at most two child positions: left and right.',
        summary: 'Each node has at most two child positions.',
        principle: 'Two branches maximum',
        concept: 'The binary-tree property constrains shape, not value order. A left child is not automatically smaller than its parent.',
        rule: 'Each node has zero, one, or two children.',
        nodes: [
            { value: '8', x: 340, y: 72, root: true },
            { value: '14', x: 190, y: 222 },
            { value: '3', x: 490, y: 222 },
            { value: '11', x: 115, y: 360 },
        ],
        edges: [[340, 72, 190, 222], [340, 72, 490, 222], [190, 222, 115, 360]],
        exampleNote: '14 is on the left of 8 and 3 is on the right. This is a valid binary tree, but not a search tree.',
        walkthrough: [
            { step: '01', title: 'Start at the root', detail: 'The root has two distinct child positions.' },
            { step: '02', title: 'Follow a chosen order', detail: 'Preorder, inorder, and postorder visit the same nodes in different sequences.' },
            { step: '03', title: 'Do not assume sorting', detail: 'Finding a value may require checking every node: O(n).' },
        ],
        complexity: [
            { operation: 'Find a value', typical: 'O(n)', worst: 'O(n)' },
            { operation: 'Traverse the tree', typical: 'O(n)', worst: 'O(n)' },
            { operation: 'Space for n nodes', typical: 'O(n)', worst: 'O(n)' },
        ],
        misconception: '“Binary” only means at most two children. The values are not ordered unless another rule, such as the BST invariant, is added.',
        practice: 'For the example tree, compare preorder (root, left, right) with inorder (left, root, right).',
        practiceAnswer: 'Preorder: 8, 14, 11, 3. Inorder: 11, 14, 8, 3. Same nodes, different order — and neither sequence is sorted, because a plain binary tree orders nothing.',
        tryIt: {
            workspacePath: '/workspace/custom',
            workspaceLabel: 'Open interactive workspace: build this binary tree in My own tree',
            setup: 'Build in My own tree, but enforce the binary rule yourself: the workspace allows any number of children, so never add a third child to a node. Add children left first, then right.',
            steps: [
                'Clear the canvas (eraser button) if needed, then add 8 as the root.',
                'Select 8 and add 14 first, then 3 — left child before right child.',
                'Select 14 and add 11 as its only child; notice a node may have just one.',
                'Run the Preorder traversal and check it reads 8, 14, 11, 3.',
                'Search for 3 and watch how many nodes get checked: with no ordering rule, search cannot skip a branch.',
            ],
        },
        takeaways: [
            '“Binary” limits shape only: at most two children, in distinct left and right positions.',
            'Values carry no order — 14 can sit left of 8 and 3 right of it.',
            'Without an ordering rule, finding a value is O(n); the next chapter adds that rule.',
        ],
    },
    bst: {
        id: 'bst',
        title: 'Binary search tree',
        subtitle: 'An ordering invariant turns each comparison into a choice of branch.',
        summary: 'An ordering rule makes search paths meaningful.',
        principle: 'Left < node < right',
        concept: 'For every node, all values in its left subtree are smaller and all values in its right subtree are larger. Searching follows one root-to-leaf path.',
        rule: 'Left subtree < node < right subtree.',
        nodes: [
            { value: '50', x: 340, y: 72, root: true },
            { value: '30', x: 190, y: 210 },
            { value: '70', x: 490, y: 210 },
            { value: '20', x: 115, y: 350 },
            { value: '40', x: 265, y: 350 },
            { value: '60', x: 415, y: 350 },
            { value: '80', x: 565, y: 350 },
        ],
        edges: [[340, 72, 190, 210], [340, 72, 490, 210], [190, 210, 115, 350], [190, 210, 265, 350], [490, 210, 415, 350], [490, 210, 565, 350]],
        exampleNote: 'Every value in the left branch is below 50; every value in the right branch is above 50.',
        walkthrough: [
            { step: '01', title: 'Compare at the root', detail: 'To find 60, compare it with 50.' },
            { step: '02', title: 'Choose one branch', detail: '60 is greater than 50, so continue right to 70.' },
            { step: '03', title: 'Repeat until found', detail: '60 is less than 70, so continue left. Each comparison discards the other branch.' },
        ],
        complexity: [
            { operation: 'Search / insert', typical: 'O(log n)', worst: 'O(n)' },
            { operation: 'Inorder traversal', typical: 'O(n)', worst: 'O(n)' },
            { operation: 'Space for n nodes', typical: 'O(n)', worst: 'O(n)' },
        ],
        misconception: 'A BST is not always balanced. Inserting sorted input can create a chain, making search O(n).',
        practice: 'Trace a search for 60. Record each compared value and the branch chosen.',
        practiceAnswer: '50 → go right (60 > 50), 70 → go left (60 < 70), 60 found. Three comparisons, and the whole left subtree of 50 was never touched.',
        tryIt: {
            workspacePath: '/workspace/bst',
            workspaceLabel: 'Open interactive workspace: insert and search in the BST workspace',
            setup: 'Start from an empty tree with the Reset button, then insert the diagram’s values in the order below so the shape matches this lesson.',
            steps: [
                'Reset the tree, then insert 50, 30, 70, 20, 40, 60, 80 one at a time and predict each landing spot before pressing Insert.',
                'Search for 60 and follow the highlighted path: 50, then 70, then 60.',
                'Predict where 55 lands (left of 60), then insert it and check.',
                'Run the Inorder traversal: the result must come out sorted, every time.',
                'Reset again and insert 10, 20, 30, 40, 50 in order — watch the tree degenerate into a chain.',
            ],
        },
        takeaways: [
            'Left subtree < node < right subtree, at every node, not just at the root.',
            'Each comparison discards a whole branch, so search follows one root-to-leaf path.',
            'Inorder traversal of a BST always yields sorted order.',
            'Sorted insertions build a chain and search degrades to O(n) — balancing fixes that next.',
        ],
    },
    avl: {
        id: 'avl',
        title: 'AVL tree',
        subtitle: 'A self-balancing binary search tree that maintains short search paths.',
        summary: 'A balanced search tree that keeps paths short.',
        principle: 'Balance after insert',
        concept: 'An AVL tree follows the BST ordering rule and keeps each node’s left and right subtree heights within one of each other. Rotations restore balance after insertion.',
        rule: 'BST ordering, and |balance factor| ≤ 1 at every node.',
        nodes: [
            { value: '30', x: 340, y: 72, root: true },
            { value: '20', x: 190, y: 210 },
            { value: '40', x: 490, y: 210 },
            { value: '10', x: 115, y: 350 },
            { value: '25', x: 265, y: 350 },
            { value: '35', x: 415, y: 350 },
            { value: '50', x: 565, y: 350 },
        ],
        edges: [[340, 72, 190, 210], [340, 72, 490, 210], [190, 210, 115, 350], [190, 210, 265, 350], [490, 210, 415, 350], [490, 210, 565, 350]],
        exampleNote: 'The search ordering is preserved while the tree’s height stays logarithmic.',
        walkthrough: [
            { step: '01', title: 'Insert as in a BST', detail: 'Place the new value according to left-smaller, right-larger ordering.' },
            { step: '02', title: 'Update heights', detail: 'Walk back toward the root and calculate each ancestor’s balance factor.' },
            { step: '03', title: 'Rotate if needed', detail: 'An LL, RR, LR, or RL imbalance is repaired with one or two rotations.' },
        ],
        complexity: [
            { operation: 'Search', typical: 'O(log n)', worst: 'O(log n)' },
            { operation: 'Insert', typical: 'O(log n)', worst: 'O(log n)' },
            { operation: 'Inorder traversal', typical: 'O(n)', worst: 'O(n)' },
        ],
        misconception: 'AVL balance is based on subtree heights, not on having identical numbers of nodes on each side.',
        practice: 'Insert 10, then 20, then 30 into an empty AVL tree. Identify the imbalance and the rotation that repairs it.',
        practiceAnswer: '10 → 20 → 30 forms a right-leaning chain (RR imbalance at 10). One left rotation at 10 lifts 20 to the root, with 10 on its left and 30 on its right.',
        tryIt: {
            workspacePath: '/workspace/avl',
            workspaceLabel: 'Open interactive workspace: trigger rotations in the AVL workspace',
            setup: 'Start from an empty tree with the Reset button so you can watch the first rotation happen.',
            steps: [
                'Reset the tree, then insert 10 and 20 — no rotation yet, the balance factor is still within one.',
                'Insert 30 and watch the left rotation lift 20 to the root, exactly as in the practice above.',
                'Insert 40, then predict before inserting 50: the imbalance moves to 30, and a rotation there keeps the height short.',
                'Keep inserting 60 and 70; the tree stays bushy where the BST chapter’s sorted inserts built a chain.',
                'Run the Inorder traversal and confirm the values are still sorted — rotations preserve BST ordering.',
            ],
        },
        takeaways: [
            'AVL = BST ordering plus |balance factor| ≤ 1 at every node, based on subtree heights.',
            'Insertions repair imbalance with LL, RR, LR, or RL rotations on the way back to the root.',
            'Height stays logarithmic, so search and insert are O(log n) even in the worst case.',
        ],
    },
};

export const treeLessonList: TreeLesson[] = Object.values(treeLessons);

/** Lookup by route param; unknown ids resolve to undefined for the page to redirect. */
export function getTreeLesson(id: string | undefined): TreeLesson | undefined {
    if (!id) return undefined;
    if (!Object.prototype.hasOwnProperty.call(treeLessons, id)) return undefined;
    return treeLessons[id];
}
