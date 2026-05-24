import type { Course } from './types';
import { roundHalfAwayFromZero } from './rounding';

export function computeCourseHandicapUnrounded(
  index: number,
  course: Pick<Course, 'slope' | 'rating' | 'par'>,
): number {
  return index * (course.slope / 113) + (course.rating - course.par);
}

export function computeCourseHandicap(
  index: number,
  course: Pick<Course, 'slope' | 'rating' | 'par'>,
): number {
  return roundHalfAwayFromZero(computeCourseHandicapUnrounded(index, course));
}
