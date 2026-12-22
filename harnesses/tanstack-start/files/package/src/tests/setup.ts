import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Testing Library only unmounts by itself when the runner has global hooks, and this config has none.
afterEach(cleanup)
