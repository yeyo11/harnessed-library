import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

// Proves the toolchain works end to end: JSX, jsdom, jest-dom matchers and user-event. It does not
// import app code, so it keeps passing whatever the app becomes. Delete it once real tests exist.
function Toggle() {
  const [on, setOn] = useState(false)
  return (
    <button type="button" aria-pressed={on} onClick={() => setOn(!on)}>
      {on ? 'On' : 'Off'}
    </button>
  )
}

describe('test setup', () => {
  it('renders a component and answers a click', async () => {
    const user = userEvent.setup()
    render(<Toggle />)

    await user.click(screen.getByRole('button', { name: 'Off' }))

    expect(screen.getByRole('button', { name: 'On' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
