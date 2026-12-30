// What each team role may do. The Founder and Director (is_author) may do everything.
export const ROLES = {
  editor: ['essays', 'posts', 'books', 'audio', 'gallery', 'comments'],
  events: ['events', 'gallery'],
  communications: ['messages', 'newsletter', 'posts'],
};

export function permissionsFor(profile) {
  if (profile?.is_author) return [...new Set([...Object.values(ROLES).flat(), 'director'])];
  return Object.hasOwn(ROLES, profile?.staff_role ?? '') ? [...ROLES[profile.staff_role]] : [];
}
