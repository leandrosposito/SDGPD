export interface MilestoneProgressItem {
  completed: boolean
}

export function progressFromMilestones(
  milestones: readonly MilestoneProgressItem[],
  fallback: number
): number {
  if (milestones.length === 0) return fallback
  const done = milestones.filter(m => m.completed).length
  return Math.round((done / milestones.length) * 100)
}
