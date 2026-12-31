import { supabaseAdmin } from './supabase.js';

// Everything a team member can be allowed to do. A role (table team_roles, migration 022) is a named list of
// these, a person can hold several roles, and what they allow adds up. The Founder and Director (is_author)
// may do everything, and only he manages the team. The names and explanations are what the dashboard shows.
export const PERMISSIONS = {
  essays: ['Articles', 'Write, schedule, publish and remove articles in The Misfit Voice'],
  posts: ['Programmes and press', 'Campaigns, reports, statements, press releases, podcasts and partnerships'],
  events: ['Events', 'Add and change events, and handle the registrations'],
  gallery: ['Gallery', 'Photos, videos and newspaper pages'],
  books: ['Books', 'Titles, descriptions, covers, book text and press coverage. Not prices'],
  prices: ['Prices and postage', 'Formats, prices, stock and postage rates'],
  audio: ['Audiobooks', 'Narrated chapters and their price'],
  orders: ['Orders', 'See orders with names and addresses, and mark them as sent'],
  figures: ['Sales figures', 'Revenue, best sellers and members, without customer addresses'],
  messages: ['Messages', 'Read and answer messages from the Contact page'],
  newsletter: ['Newsletter', 'See the list and send articles to it'],
  comments: ['Reader comments', 'Hide, show and remove comments'],
  social: ['Social media links', 'The social media links in the footer'],
  site: ['About page', 'The text and photo about the author'],
  visits: ['Visits', 'How many people visit, and which pages'],
  technical: ['Website health', 'System checks, the error log and content backups'],
};
const ALL = Object.keys(PERMISSIONS);

// What the account may do, from its profile and the roles that exist.
export function permissionsFor(profile, roles = []) {
  if (profile?.is_author) return [...ALL, 'director'];
  const held = new Set(roles.filter((r) => (profile?.staff_roles || []).includes(r.key)).flatMap((r) => r.permissions));
  if (profile?.is_developer) held.add('technical');
  return ALL.filter((p) => held.has(p));
}

// { profile, roles, permissions } of one account. extra: more profile columns.
export async function accessOf(userId, extra = '') {
  let { data: profile, error } = await supabaseAdmin.from('profiles').select(`id,is_author,is_developer,staff_roles${extra}`).eq('id', userId).single();
  // staff_roles arrives with migration 022. Until then only the Director and the developer get in.
  if (error) ({ data: profile, error } = await supabaseAdmin.from('profiles').select(`id,is_author,is_developer${extra}`).eq('id', userId).single());
  if (error || !profile) return { profile: null, roles: [], permissions: [] };
  let roles = [];
  if (profile.staff_roles?.length) ({ data: roles } = await supabaseAdmin.from('team_roles').select('key,name,permissions').in('key', profile.staff_roles));
  roles = roles || [];
  return { profile, roles: roles.map(({ key, name }) => ({ key, name })), permissions: permissionsFor(profile, roles) };
}
