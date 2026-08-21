'use client'

import { useState } from 'react'

export interface SparklinePoint {
  date: string
  count: number
}

interface SparklineChartProps {
  data: SparklinePoint[]
  height?: number
  strokeColor?: string
  gradientFrom?: string
  gradientTo?: string
  valueLabel?: string
}

export function SparklineChart({
  data = [],
  height = 130,
  strokeColor = 'var(--color-brand)',
  gradientFrom = 'rgba(20, 92, 67, 0.22)',
  gradientTo = 'rgba(20, 92, 67, 0.0)',
  valueLabel = 'msgs',
}: SparklineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const width = 500
  const paddingTop = 15
  const paddingBottom = 20
  const effectiveHeight = height - paddingTop - paddingBottom

  const maxVal = Math.max(...data.map((d) => d.count), 5)
  const minVal = 0

  const getX = (index: number) => {
    if (data.length <= 1) return width / 2
    return (index / (data.length - 1)) * (width - 20) + 10
  }

  const getY = (count: number) => {
    const ratio = (count - minVal) / (maxVal - minVal)
    return height - paddingBottom - ratio * effectiveHeight
  }

  const points = data.map((d, i) => ({
    x: getX(i),
    y: getY(d.count),
    date: d.date,
    count: d.count,
  }))

  const pathD = points.reduce((acc, pt, i) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`
    return `${acc} L ${pt.x} ${pt.y}`
  }, '')

  const areaD = points.length > 0
    ? `${pathD} L ${points[points.length - 1].x} ${height - paddingBottom} L ${points[0].x} ${height - paddingBottom} Z`
    : ''

  const hoveredPoint = hoveredIdx !== null && points[hoveredIdx] ? points[hoveredIdx] : null

  return (
    <div className="relative w-full">
      {hoveredPoint && (
        <div
          className="pointer-events-none absolute -top-8 z-10 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-medium text-white shadow-md transition-all"
          style={{ left: `${(hoveredPoint.x / width) * 100}%` }}
        >
          <span className="font-semibold">{hoveredPoint.count} {valueLabel}</span>
          <span className="ml-1.5 opacity-70">
            {new Date(hoveredPoint.date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="sparkline-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={gradientFrom} />
            <stop offset="100%" stopColor={gradientTo} />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        <line
          x1="10"
          y1={height - paddingBottom}
          x2={width - 10}
          y2={height - paddingBottom}
          stroke="var(--color-line)"
          strokeDasharray="4 4"
        />
        <line
          x1="10"
          y1={paddingTop}
          x2={width - 10}
          y2={paddingTop}
          stroke="var(--color-line)"
          strokeDasharray="4 4"
        />

        {/* Gradient fill */}
        {areaD && (
          <path d={areaD} fill="url(#sparkline-gradient)" />
        )}

        {/* Main sparkline */}
        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Hover / Point touch targets */}
        {points.map((pt, i) => (
          <g key={pt.date}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoveredIdx === i ? 5 : 2}
              fill={hoveredIdx === i ? strokeColor : '#fff'}
              stroke={strokeColor}
              strokeWidth={hoveredIdx === i ? 2 : 1.5}
              className="transition-all duration-150"
            />
            <rect
              x={pt.x - width / data.length / 2}
              y={0}
              width={width / data.length}
              height={height}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(i)}
            />
          </g>
        ))}
      </svg>

      {/* Axis dates */}
      {data.length > 0 && (
        <div className="mt-1 flex justify-between px-2 text-[10px] text-subtle">
          <span>
            {new Date(data[0].date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
          <span>
            {new Date(data[Math.floor(data.length / 2)].date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
          <span>
            {new Date(data[data.length - 1].date).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })}
          </span>
        </div>
      )}
    </div>
  )
}
