import React, { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { motion } from 'framer-motion';
import { fetchProfileWithRetry, withRetry, getAppSettings } from '@/lib/profileLoader';
import { checkIsAdmin } from '@/lib/profileAdmin';
import LoadErrorCard from '@/components/common/LoadErrorCard';
import DarkGlassBackdrop from '@/components/theme/DarkGlassBackdrop';
import { Gift, ArrowLeft, Star, Zap, Lock, Check, Sparkles, Award, Palette, Search } from 'lucide-react';
import LockedOverlay from '@/components/common/LockedOverlay';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PETS, RARITY_COLORS } from '@/components/quest/PetCatalog';
import { THEMES } from '@/components/quest/ThemeCatalog';
import { colorStyle } from '@/components/theme/themeUtils';
import PetAvatar from '@/components/quest/PetAvatar';
import GlassIcon from '@/components/ui/GlassIcon';
import MagicEggCreator from '@/components/rewards/MagicEggCreator';
import RaffleCard from '@/components/raffle/RaffleCard';
import DailyRewardsPanel from '@/components/rewards/DailyRewardsPanel';
import { toast } from 'sonner';
import { equipPet, equipTheme, equipTitle, isPetEquipped, isThemeEquipped, isTitleEquipped } from '@/lib/equipHelpers';
import { broadcastThemeChange } from '@/lib/themeSync';
import { useDailyRewardRefresh } from '@/hooks/useDailyRewardRefresh';

export default function Rewards() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [customPets, setCustomPets] = useState([]);
  const [customThemes, setCustomThemes] = useState([]);
  const [petCosmetics, setPetCosmetics] = useState([]);
  const [magicEggs, setMagicEggs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'daily' ? 'daily' : 'pets');
  const [locks, setLocks] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [boothSkins, setBoothSkins] = useState([]);
  const [dailyConfig, setDailyConfig] = useState(null);
  const [dailyProgress, setDailyProgress] = useState(null);
  const [petSearch, setPetSearch] = useState('');
  const [themeSearch, setThemeSearch] = useState('');

  useEffect(() => {
    loadData();
    base44.analytics.track({ eventName: 'rewards_viewed' });
  }, []);

  // Refresh daily reward eligibility when returning to foreground or after midnight
  const refreshDailyProgress = useCallback(async () => {
    if (!profile) return;
    try {
      const progList = await base44.entities.DailyRewardProgress.filter({ userProfileId: profile.id });
      if (progList.length > 0) {
        setDailyProgress(progList[0]);
      }
    } catch (e) {
      // silent
    }
  }, [profile]);
  useDailyRewardRefresh(refreshDailyProgress);

  const loadData = async () => {
    const profileId = localStorage.getItem('quest_profile_id');
    if (!profileId) {
      navigate(createPageUrl('Home'));
      return;
    }

    try {
      const profiles = await fetchProfileWithRetry(profileId);
      if (profiles.length === 0) {
        navigate(createPageUrl('Home'));
        return;
      }
      const me = profiles[0];
      setProfile(me);

      // Admin check from profile rank — no extra API call needed
      setIsAdmin(checkIsAdmin(me));

      // Load collections + settings in one parallel batch with retry.
      // MagicEgg is filtered server-side so we don't pull every user's eggs.
      const [dbCustomPets, dbCustomThemes, dbCosmetics, userEggs, dbBoothSkins, settings] = await withRetry(() =>
        Promise.all([
          base44.entities.CustomPet.list(),
          base44.entities.CustomTheme.list(),
          base44.entities.PetCosmetic.list(),
          base44.entities.MagicEgg.filter({ userId: me.userId, isUsed: { $ne: true } }),
          base44.entities.BoothSkin.list(),
          getAppSettings()
        ])
      );

      const fl = settings.find(s => s.key === 'feature_locks');
      setLocks(fl ? fl.value : null);
      const dr = settings.find(s => s.key === 'daily_rewards_config');
      setDailyConfig(dr ? dr.value : null);

      setCustomPets(dbCustomPets);
      setCustomThemes(dbCustomThemes);
      setPetCosmetics(dbCosmetics);
      setBoothSkins(dbBoothSkins);
      setMagicEggs(userEggs);

      // Load daily reward progress
      try {
        const progList = await base44.entities.DailyRewardProgress.filter({ userProfileId: me.id });
        if (progList.length > 0) setDailyProgress(progList[0]);
      } catch (_) {}
    } catch (e) {
      console.error('Error loading data:', e);
      setLoadError(true);
      return;
    }
    setLoading(false);
  };

  const handleEquipPet = async (petId, petData) => {
    if (!profile) return;
    const result = await equipPet(profile, petId);
    if (result.ok) {
      setProfile(result.profile);
      toast.success(`${petData?.emoji || '🎁'} ${petData?.name} equipped!`, {
        description: `${petData?.name}'s exclusive theme is now active!`
      });
      broadcastThemeChange(result.profile, { customThemes, customPets });
    } else if (result.error === 'no_longer_owned') {
      if (result.profile) setProfile(result.profile);
      toast.error('You have not unlocked this pet yet!');
    } else {
      toast.error('Failed to equip pet');
    }
  };

  const handleEquipTheme = async (themeId, themeName) => {
    if (!profile) return;
    const result = await equipTheme(profile, themeId);
    if (result.ok) {
      setProfile(result.profile);
      toast.success(`${themeName} theme equipped!`);
      broadcastThemeChange(result.profile, { customThemes, customPets });
    } else if (result.error === 'no_longer_owned') {
      if (result.profile) setProfile(result.profile);
      toast.error('You have not unlocked this theme yet!');
    } else {
      toast.error('Failed to equip theme');
    }
  };

  const handleEquipTitle = async (title) => {
    if (!profile) return;
    const result = await equipTitle(profile, title);
    if (result.ok) {
      setProfile(result.profile);
      toast.success(result.profile.equippedTitle ? `Title "${title}" equipped!` : 'Title removed');
    } else if (result.error === 'no_longer_owned') {
      if (result.profile) setProfile(result.profile);
      toast.error('You have not unlocked this title yet!');
    } else {
      toast.error('Failed to equip title');
    }
  };

  const handleToggleCosmetic = async (cosmeticId) => {
    if (!profile) return;

    const unlockedCosmetics = profile.unlockedCosmetics || [];
    if (!unlockedCosmetics.includes(cosmeticId)) {
      toast.error('You have not unlocked this cosmetic yet!');
      return;
    }

    try {
      const equippedCosmetics = profile.equippedCosmetics || [];
      const isEquipped = equippedCosmetics.includes(cosmeticId);
      
      const newEquipped = isEquipped 
        ? equippedCosmetics.filter(id => id !== cosmeticId)
        : [...equippedCosmetics, cosmeticId];
      
      await base44.entities.UserProfile.update(profile.id, {
        equippedCosmetics: newEquipped
      });
      setProfile({ ...profile, equippedCosmetics: newEquipped });
      toast.success(isEquipped ? 'Cosmetic removed' : 'Cosmetic equipped!');
    } catch (e) {
      console.error('Error toggling cosmetic:', e);
      toast.error('Failed to toggle cosmetic');
    }
  };

  const toggleBoothSkin = async (skinId) => {
    if (!profile) return;
    const current = profile.equippedBoothSkinId;
    const newId = current === skinId ? null : skinId;
    await base44.entities.UserProfile.update(profile.id, { equippedBoothSkinId: newId });
    setProfile({ ...profile, equippedBoothSkinId: newId });
    toast.success(newId ? 'Booth skin equipped!' : 'Booth skin removed');
  };

  if (loadError) {
    return <LoadErrorCard onRetry={() => { setLoadError(false); setLoading(true); loadData(); }} />;
  }

  if (loading) {
    return (
      <div className="relative isolate min-h-screen">
        <DarkGlassBackdrop />
        <div className="flex min-h-screen items-center justify-center">
          <div className="animate-spin w-8 h-8 border-4 border-indigo-400 border-t-transparent rounded-full" />
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const userLock = locks?.users?.[profile.id]?.pets;
  const isLocked = !isAdmin && ((typeof userLock === 'object' ? userLock.locked : !!userLock));
  const lockMsg = typeof userLock === 'object' ? (userLock.message || '') : '';
  if (isLocked) {
    return <LockedOverlay featureLabel="Collection" message={lockMsg || "An Admin or Mod has locked this feature. You can't currently use it."} />;
  }

  const userXp = profile.xp || 0;
  const unlockedPetIds = profile.unlockedPets || ['starter_slime'];
  const unlockedThemeIds = profile.unlockedThemes || ['default'];
  const unlockedCosmeticIds = profile.unlockedCosmetics || [];
  const unlockedTitles = profile.unlockedTitles || [];

  const handlePetCreated = (newPet, newPetId, newTheme, newThemeId) => {
    setCustomPets([...customPets, newPet]);
    if (newTheme) setCustomThemes([...customThemes, newTheme]);
    setMagicEggs(magicEggs.slice(1)); // Remove used egg
    setProfile({
      ...profile,
      unlockedPets: [...(profile.unlockedPets || []), newPetId],
      unlockedThemes: [...(profile.unlockedThemes || []), newThemeId],
      equippedPetId: newPetId
    });
  };

  // Combine built-in pets with custom pets
  const allPets = [
    ...PETS,
    ...customPets.map(cp => ({
      id: `custom_${cp.id}`,
      name: cp.name,
      rarity: cp.rarity,
      description: cp.description || '',
      emoji: cp.emoji || '🎁',
      imageUrl: cp.imageUrl,
      theme: cp.theme || { primary: '#6366f1', secondary: '#a855f7', accent: '#f59e0b', bg: '#f8fafc' }
    }))
  ];

  // Combine built-in themes with custom themes (normalize color fields)
  const allThemes = [
    ...THEMES.map(t => ({
      id: t.id,
      name: t.name,
      rarity: t.rarity,
      description: t.description || '',
      xpRequired: t.xpRequired,
      primary: t.colors?.primary,
      secondary: t.colors?.secondary,
      accent: t.colors?.accent,
      bg: t.colors?.bg
    })),
    ...customThemes.map(ct => ({
      id: `custom_${ct.id}`,
      name: ct.name,
      rarity: ct.rarity,
      description: ct.description || '',
      xpRequired: ct.xpRequired,
      primary: ct.primaryColor,
      secondary: ct.secondaryColor,
      accent: ct.accentColor,
      bg: ct.bgColor
    }))
  ];

  return (
    <div className="relative isolate min-h-screen">
      <DarkGlassBackdrop />
      <div className="dashboard-glass w-full px-4 lg:px-8 xl:px-12 2xl:px-16">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-4 mb-6"
        >
          <Link to={createPageUrl('Dashboard')} aria-label="Back to dashboard">
            <Button variant="ghost" size="icon" className="h-11 w-11 rounded-xl text-slate-900 hover:bg-white/70 hover:text-slate-700">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="flex items-center gap-3">
            <GlassIcon icon={Gift} color="purple" />
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Collection</h1>
              <p className="text-sm text-slate-600">Your pets, themes & cosmetics</p>
            </div>
          </div>
        </motion.div>

        {/* XP Banner */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-2xl border border-slate-200 bg-white/70 p-5 mb-6 shadow-xl shadow-black/20 backdrop-blur-xl"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-600">Your XP</p>
              <p className="text-3xl font-bold text-slate-900 flex items-center gap-2">
                <Zap className="w-6 h-6 text-amber-300" />
                {userXp.toLocaleString()}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm text-slate-600">Pets Collected</p>
              <p className="text-xl font-bold text-slate-900">{unlockedPetIds.length} / {allPets.length}</p>
            </div>
          </div>
        </motion.div>

        {/* Raffles */}
        <RaffleCard profile={profile} />

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={(v) => {
          setActiveTab(v);
          const np = new URLSearchParams(searchParams);
          if (v === 'daily') np.set('tab', 'daily'); else np.delete('tab');
          setSearchParams(np, { replace: true });
        }}>
          <TabsList className="h-auto rounded-2xl border border-slate-200 bg-white/70 p-1.5 mb-6 w-full grid grid-cols-4 gap-1 backdrop-blur-xl">
            <TabsTrigger value="daily" className="min-h-11 rounded-xl text-sm font-semibold text-slate-600 data-[state=active]:bg-white/25 data-[state=active]:text-slate-900 hover:bg-white/70">
              <Gift className="w-4 h-4 mr-1" />
              Daily
            </TabsTrigger>
            <TabsTrigger value="pets" className="min-h-11 rounded-xl text-sm font-semibold text-slate-600 data-[state=active]:bg-white/25 data-[state=active]:text-slate-900 hover:bg-white/70">
              <Star className="w-4 h-4 mr-1" />
              Pets
            </TabsTrigger>
            <TabsTrigger value="themes" className="min-h-11 rounded-xl text-sm font-semibold text-slate-600 data-[state=active]:bg-white/25 data-[state=active]:text-slate-900 hover:bg-white/70">
              <Palette className="w-4 h-4 mr-1" />
              Themes
            </TabsTrigger>
            <TabsTrigger value="cosmetics" className="min-h-11 rounded-xl text-sm font-semibold text-slate-600 data-[state=active]:bg-white/25 data-[state=active]:text-slate-900 hover:bg-white/70">
              <Sparkles className="w-4 h-4 mr-1" />
              Cosmetics
            </TabsTrigger>
          </TabsList>

          {/* Daily Tab */}
          <TabsContent value="daily">
            {dailyConfig ? (
              <DailyRewardsPanel
                profile={profile}
                progress={dailyProgress || { eligible: false, eligibleDate: null, currentIndex: 0, bonusWheelTokens: 0 }}
                config={dailyConfig}
                onProfileUpdate={setProfile}
                onProgressUpdate={setDailyProgress}
              />
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-6 text-center text-slate-600 backdrop-blur-xl">
                <Gift className="w-10 h-10 mx-auto mb-2 text-slate-400" />
                <p>Daily rewards are not configured.</p>
              </div>
            )}
          </TabsContent>

          {/* Pets Tab */}
          <TabsContent value="pets">
            {/* Magic Eggs */}
            {magicEggs.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6"
              >
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                  <h2 className="font-bold text-slate-900">Magic Eggs</h2>
                  <span className="text-sm bg-amber-400/20 text-amber-200 border border-amber-300/30 px-2.5 py-0.5 rounded-full">{magicEggs.length} available</span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {magicEggs.map((egg) => (
                    <MagicEggCreator 
                      key={egg.id} 
                      egg={egg} 
                      profile={profile}
                      onPetCreated={handlePetCreated}
                    />
                  ))}
                </div>
              </motion.div>
            )}

            {/* Info */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative rounded-2xl p-4 mb-6 overflow-hidden bg-white/70 backdrop-blur-xl border border-slate-200"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />
              <p className="text-sm text-slate-800 relative z-10">
                <Star className="w-4 h-4 inline mr-1 text-amber-500" />
                Complete assignments to earn <strong>25 XP</strong> and a <strong>random pet</strong>! 
                Each pet has its own <strong>exclusive theme</strong> that activates when equipped.
              </p>
            </motion.div>

            {/* Pet Search */}
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input value={petSearch} onChange={(e) => setPetSearch(e.target.value)} placeholder="Search pets..." className="w-full pl-9 pr-4 py-2.5 min-h-11 rounded-xl bg-white/70 backdrop-blur-sm border border-slate-200 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-white/40" />
            </div>

            {/* Pet Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[...allPets].filter(p => !petSearch || p.name?.toLowerCase().includes(petSearch.toLowerCase())).sort((a, b) => {
                const aUnlocked = unlockedPetIds.includes(a.id) ? 0 : 1;
                const bUnlocked = unlockedPetIds.includes(b.id) ? 0 : 1;
                return aUnlocked - bUnlocked;
              }).map((pet, index) => {
                const isUnlocked = unlockedPetIds.includes(pet.id);
                const isEquipped = isPetEquipped(profile, pet.id);
                const rarityStyle = RARITY_COLORS[pet.rarity] || RARITY_COLORS.common;
                const theme = pet.theme || { primary: '#6366f1', secondary: '#a855f7', accent: '#f59e0b' };
                
                return (
                  <motion.div
                    key={pet.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                    onClick={() => isUnlocked && handleEquipPet(pet.id, pet)}
                    className={`
                      relative rounded-2xl p-4 transition-all cursor-pointer overflow-hidden
                      ${isEquipped 
                        ? 'bg-amber-400/20 backdrop-blur-xl border border-amber-300/40 shadow-lg scale-[1.02]' 
                        : isUnlocked 
                          ? 'bg-white/70 backdrop-blur-xl border border-slate-200 hover:bg-white/70 hover:shadow-md' 
                          : 'bg-white/5 backdrop-blur-xl border border-slate-200 opacity-60 cursor-not-allowed'
                      }
                    `}
                  >
                    {isEquipped && (
                      <div className="absolute -top-2 -right-2 w-6 h-6 bg-amber-400 rounded-full flex items-center justify-center shadow-md z-10">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                    )}
                    
                    <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />
                    
                    {!isUnlocked && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-sm rounded-2xl z-20">
                        <Lock className="w-8 h-8 text-slate-600" />
                      </div>
                    )}
                    
                    <div className="relative z-10">
                      {pet.imageUrl ? (
                        <img src={pet.imageUrl} alt={pet.name} className="w-14 h-14 mx-auto mb-3 rounded-lg object-cover" />
                      ) : (
                        <div className="text-5xl text-center mb-3">{pet.emoji}</div>
                      )}
                    </div>
                    
                    <h3 className="font-bold text-slate-900 text-center text-sm mb-1 relative z-10">{pet.name}</h3>
                    
                    <div className={`text-sm text-center px-2 py-1 rounded-full ${rarityStyle.bg} ${rarityStyle.text} capitalize mb-2 relative z-10`}>
                      {pet.rarity}
                    </div>
                    
                    <div className="flex justify-center gap-1 mb-2 relative z-10">
                      <div 
                        className="w-5 h-5 rounded-full shadow-lg ring-1 ring-white/30" 
                        style={colorStyle(theme.primary || '#6366f1')} 
                      />
                      <div 
                        className="w-5 h-5 rounded-full shadow-lg ring-1 ring-white/30" 
                        style={colorStyle(theme.secondary || '#a855f7')} 
                      />
                      <div 
                        className="w-5 h-5 rounded-full shadow-lg ring-1 ring-white/30" 
                        style={colorStyle(theme.accent || '#f59e0b')} 
                      />
                    </div>
                    
                    <p className="text-sm text-slate-500 text-center line-clamp-2 relative z-10">{pet.description}</p>
                  </motion.div>
                );
              })}
            </div>
          </TabsContent>

          {/* Themes Tab */}
          <TabsContent value="themes">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative rounded-2xl p-4 mb-6 overflow-hidden bg-white/70 backdrop-blur-xl border border-slate-200"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />
              <p className="text-sm text-slate-800 relative z-10">
                <Palette className="w-4 h-4 inline mr-1 text-indigo-500" />
                Equip a <strong>standalone theme</strong> to customize your app colors — it takes over from your pet's theme.
              </p>
            </motion.div>

            {/* Theme Search */}
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input value={themeSearch} onChange={(e) => setThemeSearch(e.target.value)} placeholder="Search themes..." className="w-full pl-9 pr-4 py-2.5 min-h-11 rounded-xl bg-white/70 backdrop-blur-sm border border-slate-200 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-white/40" />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[...allThemes].filter(t => !themeSearch || t.name?.toLowerCase().includes(themeSearch.toLowerCase())).sort((a, b) => {
                const aUnlocked = unlockedThemeIds.includes(a.id) ? 0 : 1;
                const bUnlocked = unlockedThemeIds.includes(b.id) ? 0 : 1;
                return aUnlocked - bUnlocked;
              }).map((theme, index) => {
                const isUnlocked = unlockedThemeIds.includes(theme.id);
                const isEquipped = isThemeEquipped(profile, theme.id);
                const rarityStyle = RARITY_COLORS[theme.rarity] || RARITY_COLORS.common;
                
                return (
                  <motion.div
                    key={theme.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.05 }}
                    onClick={() => isUnlocked && handleEquipTheme(theme.id, theme.name)}
                    className={`
                      relative rounded-2xl p-4 transition-all cursor-pointer overflow-hidden
                      ${isEquipped 
                        ? 'bg-indigo-400/20 backdrop-blur-xl border border-indigo-300/40 shadow-lg scale-[1.02]' 
                        : isUnlocked 
                          ? 'bg-white/70 backdrop-blur-xl border border-slate-200 hover:bg-white/70 hover:shadow-md' 
                          : 'bg-white/5 backdrop-blur-xl border border-slate-200 opacity-60 cursor-not-allowed'
                      }
                    `}
                  >
                    {isEquipped && (
                      <div className="absolute -top-2 -right-2 w-6 h-6 bg-indigo-400 rounded-full flex items-center justify-center shadow-md z-10">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                    )}
                    
                    <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />
                    
                    {!isUnlocked && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-sm rounded-2xl z-20">
                        <Lock className="w-8 h-8 text-slate-600" />
                      </div>
                    )}
                    
                    {/* Theme colors preview */}
                    <div className="relative z-10 mb-3">
                      <div className="flex justify-center gap-1">
                        <div className="w-10 h-10 rounded-full shadow-lg ring-2 ring-white/30" style={colorStyle(theme.primary || '#6366f1')} />
                        <div className="w-10 h-10 rounded-full shadow-lg ring-2 ring-white/30" style={colorStyle(theme.secondary || '#a78bfa')} />
                      </div>
                      <div className="flex justify-center gap-1 mt-1">
                        <div className="w-6 h-6 rounded-full shadow-lg ring-1 ring-white/30" style={colorStyle(theme.accent || '#f59e0b')} />
                        <div className="w-6 h-6 rounded-full shadow-lg ring-1 ring-white/30 border border-slate-200" style={colorStyle(theme.bg || '#f8fafc')} />
                      </div>
                    </div>
                    
                    <h3 className="font-bold text-slate-900 text-center text-sm mb-1 relative z-10">{theme.name}</h3>
                    
                    <div className={`text-sm text-center px-2 py-1 rounded-full ${rarityStyle.bg} ${rarityStyle.text} capitalize mb-2 relative z-10`}>
                      {theme.rarity}
                    </div>
                    
                    {theme.description && (
                      <p className="text-sm text-slate-500 text-center line-clamp-2 relative z-10">{theme.description}</p>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </TabsContent>

          {/* Cosmetics & Titles Tab */}
           <TabsContent value="cosmetics">
             {/* Booth Skins */}
             <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
               <div className="flex items-center gap-2 mb-3">
                 <Sparkles className="w-5 h-5 text-purple-300" />
                 <h2 className="font-bold text-slate-900">Booth Skins</h2>
               </div>
               {!(profile.unlockedBoothSkins || []).length ? (
                 <div className="text-slate-500 text-sm">No booth skins unlocked yet.</div>
               ) : (
                 <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                   {(profile.unlockedBoothSkins || []).map((sid) => {
                     const skin = boothSkins.find(s => s.id === sid);
                     const isEquipped = profile.equippedBoothSkinId === sid;
                     if (!skin) return null;
                     return (
                       <div key={sid} onClick={() => toggleBoothSkin(sid)} className={`relative rounded-2xl p-2 cursor-pointer border ${isEquipped ? 'border-purple-300/60' : 'border-slate-200'} bg-white/70 backdrop-blur-xl`}>
                         <div className="aspect-[2/1] w-full rounded-lg overflow-hidden">
                           <img src={skin.imageUrl} alt={skin.name} className="w-full h-full object-cover" />
                         </div>
                         <div className="mt-2 text-sm text-slate-900 text-center font-medium">{skin.name}</div>
                         {isEquipped && <div className="absolute -top-2 -right-2 w-6 h-6 bg-purple-500 text-white rounded-full flex items-center justify-center"><Check className="w-4 h-4" /></div>}
                       </div>
                     );
                   })}
                 </div>
               )}
             </motion.div>
            {/* Titles Section */}
            {unlockedTitles.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6"
              >
                <div className="flex items-center gap-2 mb-3">
                  <Award className="w-5 h-5 text-purple-300" />
                  <h2 className="font-bold text-slate-900">Your Titles</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {unlockedTitles.map((title) => {
                    const isEquipped = isTitleEquipped(profile, title);
                    return (
                      <motion.button
                        key={title}
                        onClick={() => handleEquipTitle(title)}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className={`
                          px-4 py-2 rounded-xl font-semibold text-sm transition-all
                          ${isEquipped 
                            ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-lg' 
                            : 'bg-white/70 backdrop-blur-xl border border-slate-200 text-slate-900 hover:bg-white/70'
                          }
                        `}
                      >
                        {isEquipped && <Check className="w-4 h-4 inline mr-1" />}
                        {title}
                      </motion.button>
                    );
                  })}
                </div>
                {profile.equippedTitle && (
                  <p className="text-sm text-slate-500 mt-2">
                    Your title "{profile.equippedTitle}" is shown on the leaderboard!
                  </p>
                )}
              </motion.div>
            )}

            {/* Pet Cosmetics Section */}
            {unlockedCosmeticIds.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-6"
              >
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="w-5 h-5 text-pink-300" />
                  <h2 className="font-bold text-slate-900">Pet Cosmetics</h2>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {petCosmetics.filter(c => unlockedCosmeticIds.includes(c.id)).map((cosmetic, index) => {
                    const isEquipped = (profile.equippedCosmetics || []).includes(cosmetic.id);
                    const rarityStyle = RARITY_COLORS[cosmetic.rarity] || RARITY_COLORS.common;
                    
                    return (
                      <motion.div
                        key={cosmetic.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                        onClick={() => handleToggleCosmetic(cosmetic.id)}
                        className={`
                          relative rounded-2xl p-4 transition-all cursor-pointer overflow-hidden
                          ${isEquipped 
                            ? 'bg-pink-400/20 backdrop-blur-xl border border-pink-300/40 shadow-lg scale-[1.02]' 
                            : 'bg-white/70 backdrop-blur-xl border border-slate-200 hover:bg-white/70 hover:shadow-md'
                          }
                        `}
                      >
                        {isEquipped && (
                          <div className="absolute -top-2 -right-2 w-6 h-6 bg-pink-400 rounded-full flex items-center justify-center shadow-md z-10">
                            <Check className="w-4 h-4 text-white" />
                          </div>
                        )}
                        
                        <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent pointer-events-none" />
                        
                        <div className="relative z-10">
                          {cosmetic.imageUrl && (
                            <img src={cosmetic.imageUrl} alt={cosmetic.name} className="w-14 h-14 mx-auto mb-3 object-contain" />
                          )}
                        </div>
                        
                        <h3 className="font-bold text-slate-900 text-center text-sm mb-1 relative z-10">{cosmetic.name}</h3>
                        
                        <div className={`text-sm text-center px-2 py-1 rounded-full ${rarityStyle.bg} ${rarityStyle.text} capitalize mb-1 relative z-10`}>
                          {cosmetic.cosmeticType}
                        </div>
                        
                        {cosmetic.description && (
                          <p className="text-sm text-slate-500 text-center line-clamp-2 relative z-10">{cosmetic.description}</p>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {unlockedTitles.length === 0 && unlockedCosmeticIds.length === 0 && (
              <div className="text-center py-12 text-slate-500">
                <Sparkles className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No cosmetics or titles unlocked yet</p>
                <p className="text-sm">Check the shop for exclusive items!</p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
      
    </div>
  );
}