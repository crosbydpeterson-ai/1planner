import { createClientFromRequest } from 'npm:@base44/sdk@0.8.21';
import { requireAdmin } from '../../shared/session.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Admin rank comes from the verified session, never from the request body.
    const auth = await requireAdmin(req, base44);
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => ({}));
    const { fromProfileId, toProfileId, itemType, itemId } = body || {};
    const allowed = ['pet','theme','title','cosmetic','boothskin'];
    if (!fromProfileId || !toProfileId || !itemType || !itemId || !allowed.includes(itemType)) {
      return Response.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const [fromArr] = await Promise.all([
      base44.asServiceRole.entities.UserProfile.filter({ id: fromProfileId })
    ]);
    const toArr = await base44.asServiceRole.entities.UserProfile.filter({ id: toProfileId });

    if (!fromArr?.[0] || !toArr?.[0]) return Response.json({ error: 'User not found' }, { status: 404 });
    const from = fromArr[0];
    const to = toArr[0];

    const updates = { from: {}, to: {} };
    const moveItem = (field) => {
      const fromList = Array.isArray(from[field]) ? from[field] : [];
      const toList = Array.isArray(to[field]) ? to[field] : [];
      if (!fromList.includes(itemId)) return { ok: false, reason: 'Source does not own item' };
      updates.from[field] = fromList.filter((x) => x !== itemId);
      updates.to[field] = toList.includes(itemId) ? toList : [...toList, itemId];
      return { ok: true };
    };

    let result;
    if (itemType === 'pet') result = moveItem('unlockedPets');
    else if (itemType === 'theme') result = moveItem('unlockedThemes');
    else if (itemType === 'title') result = moveItem('unlockedTitles');
    else if (itemType === 'cosmetic') result = moveItem('unlockedCosmetics');
    else if (itemType === 'boothskin') result = moveItem('unlockedBoothSkins');

    if (!result?.ok) return Response.json({ error: result?.reason || 'Failed' }, { status: 400 });

    // Clear equipped if needed
    if (itemType === 'pet' && from.equippedPetId === itemId) updates.from.equippedPetId = null;
    if (itemType === 'theme' && from.equippedThemeId === itemId) updates.from.equippedThemeId = null;
    if (itemType === 'title' && from.equippedTitle === itemId) updates.from.equippedTitle = '';
    if (itemType === 'boothskin' && from.equippedBoothSkinId === itemId) updates.from.equippedBoothSkinId = null;

    await Promise.all([
      base44.asServiceRole.entities.UserProfile.update(from.id, updates.from),
      base44.asServiceRole.entities.UserProfile.update(to.id, updates.to)
    ]);

    return Response.json({ success: true, moved: { itemType, itemId, from: from.id, to: to.id } });
  } catch (error) {
    return Response.json({ error: error.message || 'Server error' }, { status: 500 });
  }
});