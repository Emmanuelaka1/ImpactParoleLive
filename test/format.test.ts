import { describe, it, expect } from 'vitest'
import { formatDuration } from '@/lib/format'

describe('formatDuration', () => {
  it('formate les durées positives en MM:SS', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(65)).toBe('01:05')
    expect(formatDuration(600)).toBe('10:00')
  })
  it('formate le dépassement (négatif) en -MM:SS', () => {
    expect(formatDuration(-1)).toBe('-00:01')
    expect(formatDuration(-112)).toBe('-01:52')
    expect(formatDuration(-600)).toBe('-10:00')
  })
})
