import { supabaseAdmin } from '../lib/supabase.js';
import { accessOf } from '../lib/staff.js';

// Reads the Authenticator Assurance Level out of the access token.
// aal1 = password only. aal2 = a second factor was also presented.
// The token's signature was already verified by supabaseAdmin.auth.getUser
// before this runs, so decoding the payload here is safe.
function tokenAal(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return payload.aal || 'aal1';
  } catch {
    return 'aal1';
  }
}

// Once an account has enrolled a second factor, every privileged request must
// carry an aal2 token. Without this the factor would be decorative: a stolen
// password alone would still reach these routes through the API, even though
// the browser asks for a code.
async function enforceSecondFactor(req, res) {
  const { data, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId: req.user.id });
  if (error) { // cannot tell whether a code is needed, so do not let a password alone through
    res.status(503).json({ error: 'The sign in service is not answering. Please try again in a moment.' });
    return false;
  }
  const verified = (data?.factors || []).filter((f) => f.status === 'verified');
  if (!verified.length) return true;

  if (tokenAal(req.accessToken || '') !== 'aal2') {
    res.status(403).json({ error: 'Two factor authentication required', code: 'mfa_required' });
    return false;
  }
  return true;
}

// Verifies the Supabase JWT sent from the frontend (Authorization: Bearer <token>)
// and attaches req.user. Frontend gets this token from supabase.auth.getSession().
export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not signed in' });

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Invalid or expired session' });

  req.user = data.user;
  req.accessToken = token;   // kept so the AAL claim can be read later
  next();
}

// Use after requireAuth, only lets Alpha's account through (for the Author Dashboard routes).
export async function requireAuthor(req, res, next) {
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('is_author')
    .eq('id', req.user.id)
    .single();

  if (!profile?.is_author) return res.status(403).json({ error: 'Author access only' });
  if (!(await enforceSecondFactor(req, res))) return;
  req.staff = true;
  next();
}

// Use after requireAuth: lets through whoever has one of the permissions (lib/staff.js), the Director included.
// Every successful change is noted in staff_activity with who made it.
export function can(...permissions) {
  return async (req, res, next) => {
    const access = await accessOf(req.user.id);
    if (!permissions.some((p) => access.permissions.includes(p))) return res.status(403).json({ error: 'Your account does not have access to this part of the dashboard' });
    if (!(await enforceSecondFactor(req, res))) return;
    req.staff = true;
    req.permissions = access.permissions;
    if (req.method !== 'GET') {
      const action = `${req.method} ${req.baseUrl}${req.path}`.slice(0, 200);
      res.on('finish', () => {
        if (res.statusCode >= 400) return;
        supabaseAdmin.from('staff_activity').insert({ user_id: req.user.id, email: req.user.email, action }).then(() => {}, () => {});
      });
    }
    next();
  };
}

// Use after requireAuth. How people sign in (routes/authSettings.js) is for the Director and the developer
// only, never for a role: whoever controls it could let themselves in as anyone.
export async function requireOwner(req, res, next) {
  const { profile } = await accessOf(req.user.id);
  if (!profile?.is_author && !profile?.is_developer) return res.status(403).json({ error: 'Only the Director and the developer can change how people sign in' });
  if (!(await enforceSecondFactor(req, res))) return;
  req.staff = true;
  next();
}
