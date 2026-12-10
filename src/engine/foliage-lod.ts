export type FoliageDetail = 'near' | 'far';
export type FoliageQuality = 'performance' | 'balanced' | 'ultra';

// Distances are measured from the camera to a vegetation batch center, in meters.
// A dead band prevents continuous detail changes near a threshold.
export const foliageThresholds = {
  performance: { enter: 7, leave: 9 },
  balanced: { enter: 11, leave: 14 },
  ultra: { enter: 16, leave: 20 },
} as const;

export function foliageDetail(distance: number, previous: FoliageDetail, quality: FoliageQuality): FoliageDetail {
  if (!Number.isFinite(distance) || distance < 0) throw Error('Invalid vegetation distance');
  const limits = foliageThresholds[quality];
  if (!limits) throw Error('Invalid vegetation quality');
  if (previous === 'near') return distance > limits.leave ? 'far' : 'near';
  return distance < limits.enter ? 'near' : 'far';
}
