// The tutorial's practice assignment belongs to the one student running the
// tour. It is scoped to that profile and must never appear in any quest list,
// for students or admins.

export const TUTORIAL_SUBJECT = 'tutorial';
export const TUTORIAL_TITLE = '📚 Practice Assignment (Tutorial)';

export function isTutorialAssignment(assignment) {
  if (!assignment) return false;
  if (assignment.subject === TUTORIAL_SUBJECT) return true;
  return typeof assignment.title === 'string' && assignment.title.includes('Practice Assignment (Tutorial)');
}