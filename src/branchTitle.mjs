/**
 * Display title for a branch indicator chip:
 * 1. the branch's own (custom/preset) title when set,
 * 2. otherwise generated from the first meaningful words of its
 *    first message,
 * 3. otherwise a generic fallback.
 * Derived fresh on every render, so renames and first-message edits
 * are reflected immediately.
 */
export function branchDisplayTitle(branch, en = false) {
  const fallback = en ? 'New branch' : 'تفريعة جديدة';
  const t = (branch?.title || '').trim();
  if (t && t !== 'فرع جديد' && t !== 'New branch') return t;
  const first = branch?.messages?.[0];
  if (!first || !first.content) return fallback;
  const words = first.content
    .replace(/[#>*`[\]()\-]/g, ' ')
    .split(/\s+/)
    .map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(w => w.length >= 3);
  const picked = words.slice(0, 4).join(' ');
  return picked || fallback;
}

export default { branchDisplayTitle };
