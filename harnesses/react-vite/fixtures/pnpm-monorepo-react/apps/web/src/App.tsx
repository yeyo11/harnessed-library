import { useState } from 'react'

export default function App() {
  const [count, setCount] = useState(0)

  return (
    <main>
      <h1>Counter</h1>
      <button type="button" onClick={() => setCount((n) => n + 1)}>
        Count is {count}
      </button>
    </main>
  )
}
