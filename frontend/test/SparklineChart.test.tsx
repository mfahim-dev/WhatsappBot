import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SparklineChart } from '../components/analytics/SparklineChart'

describe('SparklineChart component', () => {
  const sampleData = [
    { date: '2026-08-01', count: 5 },
    { date: '2026-08-02', count: 12 },
    { date: '2026-08-03', count: 8 },
  ]

  it('renders SVG path and axis dates', () => {
    const { container } = render(<SparklineChart data={sampleData} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()

    const path = container.querySelector('path[stroke="var(--color-brand)"]')
    expect(path).toBeTruthy()
    expect(path?.getAttribute('d')).toContain('M')

    // Expect dates to be rendered
    expect(screen.getAllByText(/Aug/).length).toBeGreaterThan(0)
  })

  it('renders safely when data is empty', () => {
    const { container } = render(<SparklineChart data={[]} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
  })

  it('shows tooltip when hovering over a point', () => {
    const { container } = render(<SparklineChart data={sampleData} />)
    const rects = container.querySelectorAll('rect')
    expect(rects.length).toBe(3)

    // Hover over the second point (count: 12)
    fireEvent.mouseEnter(rects[1])
    expect(screen.getByText(/12 msgs/)).toBeTruthy()

    // Hover leave
    const svg = container.querySelector('svg')!
    fireEvent.mouseLeave(svg)
    expect(screen.queryByText(/12 msgs/)).toBeNull()
  })
})
