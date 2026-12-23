import type { BodyKind, BodyMetric } from './types'

export const BODY_LABEL: Record<BodyKind, string> = {
  bodyweight: 'Bodyweight', body_fat_pct: 'Body fat', neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', waist: 'Waist', hips: 'Hips',
  arm_l: 'Left arm', arm_r: 'Right arm', forearm_l: 'Left forearm', forearm_r: 'Right forearm', thigh_l: 'Left thigh', thigh_r: 'Right thigh', calf_l: 'Left calf', calf_r: 'Right calf',
}
export const BODY_KINDS = Object.keys(BODY_LABEL) as BodyKind[]
export const toCm = (m: Pick<BodyMetric, 'value' | 'unit'>) => (m.unit === 'in' ? m.value * 2.54 : m.value)
