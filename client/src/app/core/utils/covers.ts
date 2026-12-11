export const WORKSPACE_COVERS = [
  { value: 'overview', label: 'Daylight' },
  { value: 'learning', label: 'Open book' },
  { value: 'goals', label: 'Mountain trail' },
  { value: 'notes', label: 'Notebook' },
  { value: 'planner', label: 'Fresh calendar' },
  { value: 'streaks', label: 'Warm flame' },
  { value: 'finance', label: 'Financial growth' },
] as const;

export type WorkspaceCover = (typeof WORKSPACE_COVERS)[number]['value'];

export function coverImage(value?: WorkspaceCover) {
  return WORKSPACE_COVERS.some((cover) => cover.value === value)
    ? 'url("/illustrations/' + value + '.svg")'
    : null;
}
