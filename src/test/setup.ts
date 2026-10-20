import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest runs without `globals: true`, so Testing Library cannot auto-register cleanup.
afterEach(() => {
    cleanup();
});
