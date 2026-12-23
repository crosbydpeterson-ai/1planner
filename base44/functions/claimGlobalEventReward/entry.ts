import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { requireProfile } from '../../shared/session.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const auth = await requireProfile(req, base44);
    if (!auth.ok) return auth.response;

    const { eventId, tierIndex } = await req.json().catch(() => ({}));

    if (!eventId || tierIndex === undefined) {
      return Response.json({ error: 'Missing parameters' }, { status: 400 });
    }
    // A student may only claim for their own profile.
    const userProfileId = auth.session.profileId;

    // Get event
    const events = await base44.asServiceRole.entities.GlobalEvent.filter({ id: eventId });
    if (events.length === 0) {
      return Response.json({ error: 'Event not found' }, { status: 404 });
    }
    const event = events[0];
    const tier = event.tiers?.[tierIndex];
    if (!tier) {
      return Response.json({ error: 'Tier not found' }, { status: 404 });
    }

    // Check tier is actually reached
    if ((event.currentGlobalXP || 0) < tier.xpThreshold) {
      return Response.json({ error: 'Tier not yet unlocked' }, { status: 400 });
    }

    // Check if already claimed
    const existingClaims = await base44.asServiceRole.entities.GlobalEventClaim.filter({
      eventId,
      userProfileId,
      tierIndex
    });
    if (existingClaims.length > 0) {
      return Response.json({ error: 'Already claimed' }, { status: 400 });
    }

    // Get user profile
    const profiles = await base44.asServiceRole.entities.UserProfile.filter({ id: userProfileId });
    if (profiles.length === 0) {
      return Response.json({ error: 'Profile not found' }, { status: 404 });
    }
    const profile = profiles[0];

    // Distribute reward
    const updateData = {};
    let rewardDescription = '';

    switch (tier.rewardType) {
      case 'xp': {
        const amount = parseInt(tier.rewardValue) || 0;
        updateData.xp = (profile.xp || 0) + amount;
        // Also track season XP
        const activeSeasons = await base44.asServiceRole.entities.Season.filter({ isActive: true });
        if (activeSeasons.length > 0) {
          const activeSeason = activeSeasons[0];
          const now = new Date();
          if (now >= new Date(activeSeason.startDate) && now <= new Date(activeSeason.endDate)) {
            if (profile.activeSeasonId !== activeSeason.id) {
              updateData.seasonXp = amount;
              updateData.activeSeasonId = activeSeason.id;
            } else {
              updateData.seasonXp = (profile.seasonXp || 0) + amount;
            }
          }
        }
        rewardDescription = `${amount} XP`;
        break;
      }
      case 'coins': {
        const amount = parseInt(tier.rewardValue) || 0;
        updateData.questCoins = (profile.questCoins || 0) + amount;
        rewardDescription = `${amount} Quest Coins`;
        break;
      }
      case 'pet': {
        // Built-in pets use string IDs like "starter_slime"; custom pets use DB ObjectIds
        // If the value looks like a DB ID (hex string), prefix with custom_
        const rawPetId = tier.rewardValue;
        const petId = /^[a-f0-9]{24}$/.test(rawPetId) ? `custom_${rawPetId}` : rawPetId;
        const pets = [...(profile.unlockedPets || [])];
        if (!pets.includes(petId)) pets.push(petId);
        updateData.unlockedPets = pets;
        rewardDescription = `Pet: ${tier.rewardName}`;
        break;
      }
      case 'theme': {
        const rawThemeId = tier.rewardValue;
        const themeId = /^[a-f0-9]{24}$/.test(rawThemeId) ? `custom_${rawThemeId}` : rawThemeId;
        const themes = [...(profile.unlockedThemes || [])];
        if (!themes.includes(themeId)) themes.push(themeId);
        updateData.unlockedThemes = themes;
        rewardDescription = `Theme: ${tier.rewardName}`;
        break;
      }
      case 'title': {
        const titles = [...(profile.unlockedTitles || [])];
        if (!titles.includes(tier.rewardValue)) titles.push(tier.rewardValue);
        updateData.unlockedTitles = titles;
        rewardDescription = `Title: ${tier.rewardValue}`;
        break;
      }
      case 'magic_egg': {
        // Create a magic egg for the user
        await base44.asServiceRole.entities.MagicEgg.create({
          userId: profile.userId,
          isUsed: false,
          source: 'global_event'
        });
        rewardDescription = 'Magic Egg';
        break;
      }
    }

    // Update profile if needed
    if (Object.keys(updateData).length > 0) {
      await base44.asServiceRole.entities.UserProfile.update(userProfileId, updateData);
    }

    // Record the claim
    await base44.asServiceRole.entities.GlobalEventClaim.create({
      eventId,
      userProfileId,
      tierIndex
    });

    return Response.json({
      success: true,
      rewardDescription,
      tierIndex
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});