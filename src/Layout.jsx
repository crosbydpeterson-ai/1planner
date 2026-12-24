import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Home, ClipboardList, Trophy, Gem, Sparkles, Shield, ShoppingBag, CalendarHeart, MessageSquare, Gamepad2, Store, Bell, Music2, Stamp } from 'lucide-react';

import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import { getAppSettings, onProfileSwitch } from '@/lib/dataCache';
import ThemedBackground from '@/components/theme/ThemedBackground';
import ChatbotWidget from '@/components/chat/ChatbotWidget';
import { PETS, getPetTheme } from '@/components/quest/PetCatalog';
import { THEMES } from '@/components/quest/ThemeCatalog';
import { extractHex } from '@/components/theme/themeUtils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import BrandLogo from '@/components/branding/BrandLogo';
import MessageWidget from '@/components/messages/MessageWidget';
import useSessionTracker from '@/hooks/useSessionTracker';
import { useTeachers } from '@/hooks/useTeachers';
import TeacherReselectDialog from '@/components/teacher/TeacherReselectDialog';
import MusicPlayerBar from '@/components/music/MusicPlayerBar';
import QuickHelpLauncher from '@/components/helper/QuickHelpLauncher';
import CyrusAssistant, { CYRUS_PROFILE_ID } from '@/components/assistant/CyrusAssistant';
import { TutorialProvider } from '@/components/tutorial/TutorialContext';
import TutorialTour from '@/components/tutorial/TutorialTour';
import { teachersForGrade } from '@/lib/grades';

export default function Layout({ children, currentPageName }) {
        useSessionTracker();
        const navigate = useNavigate();
        const [themeColors, setThemeColors] = useState(null);
        const [isAdmin, setIsAdmin] = useState(false);
      const [roleLabel, setRoleLabel] = useState('Admin');
        const [showEmailDialog, setShowEmailDialog] = useState(false);
        const [contactEmail, setContactEmail] = useState('');
        const [savingEmail, setSavingEmail] = useState(false);
        const [profileIdState, setProfileIdState] = useState(null);
        const [featureLocks, setFeatureLocks] = useState(null);
        const [currentProfile, setCurrentProfile] = useState(null);
        const [reselectRequired, setReselectRequired] = useState(false);
        const [reselectOpen, setReselectOpen] = useState(false);
        const [tutorialActive, setTutorialActive] = useState(false);
        const { teachers } = useTeachers();
  
  useEffect(() => {
    loadProfileData();
    loadFeatureLocks();

    // Load active background image
    (async () => {
      try {
        const recs = await base44.entities.AppCustomization.filter({ type: 'background', is_active: true });
        const url = recs[0]?.image || recs[0]?.imageUrl || null;
        if (url) {
          window.__app_custom_bg_url = url;
        } else {
          delete window.__app_custom_bg_url;
        }
      } catch (e) {
        console.error('Failed to load custom background', e);
      }
    })();

    // Subscribe to background updates
    const unsub = base44.entities.AppCustomization.subscribe((evt) => {
      if (['create','update','delete'].includes(evt.type)) {
        (async () => {
          try {
            const recs = await base44.entities.AppCustomization.filter({ type: 'background', is_active: true });
            const url = recs[0]?.image || recs[0]?.imageUrl || null;
            if (url) {
              window.__app_custom_bg_url = url;
            } else {
              delete window.__app_custom_bg_url;
            }
          } catch (e) {
            console.error('Failed to refresh custom background', e);
          }
        })();
      }
    });

    // Listen for theme updates. Equip actions hand the new colours over with the
    // event, so the background changes immediately; anything else re-reads the profile.
    const handleThemeUpdate = (event) => {
      if (event?.detail && 'colors' in event.detail) {
        setThemeColors(event.detail.colors || null);
        return;
      }
      loadUserTheme();
    };
    window.addEventListener('themeUpdated', handleThemeUpdate);
    return () => {
      window.removeEventListener('themeUpdated', handleThemeUpdate);
      unsub?.();
    };
  }, []);

  // Derive theme colors from a fetched profile (shared by initial load + refresh)
  const deriveThemeFromProfile = async (p) => {
    // 1) If a standalone theme is equipped, prefer it over pet theme
    if (p.equippedThemeId) {
      if (String(p.equippedThemeId).startsWith('custom_')) {
        const tid = String(p.equippedThemeId).replace('custom_', '');
        const ct = await base44.entities.CustomTheme.filter({ id: tid });
        if (ct.length > 0) {
          setThemeColors({
            primary: ct[0].primaryColor,
            secondary: ct[0].secondaryColor,
            accent: ct[0].accentColor,
            bg: ct[0].bgColor,
          });
          return;
        }
      } else {
        const t = THEMES.find(t => t.id === p.equippedThemeId);
        if (t?.colors) {
          setThemeColors(t.colors);
          return;
        }
      }
    }

    // 2) Otherwise derive theme from equipped pet
    if (p.equippedPetId) {
      const petId = p.equippedPetId;
      if (String(petId).startsWith('custom_')) {
        const customPetId = String(petId).replace('custom_', '');
        const customPets = await base44.entities.CustomPet.filter({ id: customPetId });
        if (customPets.length > 0 && customPets[0].theme) {
          setThemeColors(customPets[0].theme);
          return;
        }
      }
      const petTheme = getPetTheme(petId);
      setThemeColors(petTheme);
      return;
    }

    // 3) Fallback: no theme
    setThemeColors(null);
  };

  // Single fetch for the profile, then run admin check + contact email + theme.
  // Consolidates what was 3 separate UserProfile.filter({id}) calls into 1.
  const loadProfileData = async () => {
    const profileId = localStorage.getItem('quest_profile_id');
    if (!profileId) return;
    setProfileIdState(profileId);

    try {
      const profiles = await base44.entities.UserProfile.filter({ id: profileId });
      if (profiles.length === 0) return;
      const profile = profiles[0];
      setCurrentProfile(profile);

      // Admin if rank is admin/super_admin or username is "Crosby" (case-insensitive)
      const nameIsCrosby = (typeof profile.username === 'string' && profile.username.toLowerCase() === 'crosby');
      if (profile.rank === 'super_admin' || nameIsCrosby) {
        setIsAdmin(true);
        setRoleLabel('Super Admin');
      } else if (profile.rank === 'admin') {
        setIsAdmin(true);
        setRoleLabel('Admin');
      }

      // Contact email
      const email = profile.contactEmail || '';
      setContactEmail(email);
      if (!email) setShowEmailDialog(true);

      // Theme
      await deriveThemeFromProfile(profile);
    } catch (e) {
      console.error('Error loading profile data:', e);
    }
  };

  // Re-fetch profile + re-derive theme on themeUpdated events (profile changed)
  const loadUserTheme = async () => {
    const profileId = localStorage.getItem('quest_profile_id');
    if (!profileId) return;
    try {
      const profiles = await base44.entities.UserProfile.filter({ id: profileId });
      if (profiles.length === 0) return;
      await deriveThemeFromProfile(profiles[0]);
    } catch (e) {
      console.error('Error loading theme:', e);
    }
  };

  const loadFeatureLocks = async () => {
    try {
      const settings = await getAppSettings();
      const locksSetting = settings.find(s => s.key === 'feature_locks');
      setFeatureLocks(locksSetting ? locksSetting.value : null);
      const reselectSetting = settings.find(s => s.key === 'teacher_reselect_required');
      setReselectRequired(!!reselectSetting?.value?.required);
    } catch (e) {
      console.error('Error loading feature locks:', e);
    }
  };

  // A student whose grade an admin changed may now hold teachers from the other
  // grade. They are asked to pick again — only when their grade has teachers to
  // choose from, so nobody gets stuck behind an empty list.
  const gradeTeachersMismatch = (() => {
    if (!currentProfile || isAdmin) return false;
    const math = teachersForGrade(teachers.math, currentProfile.grade);
    const reading = teachersForGrade(teachers.reading, currentProfile.grade);
    if (math.length === 0 || reading.length === 0) return false;
    return !math.some((t) => t.id === currentProfile.mathTeacher) ||
      !reading.some((t) => t.id === currentProfile.readingTeacher);
  })();

  useEffect(() => {
    if (!currentProfile || isAdmin) return;
    const yearReset = reselectRequired && (!currentProfile.mathTeacher || !currentProfile.readingTeacher);
    if (yearReset || gradeTeachersMismatch) {
      setReselectOpen(true);
    }
  }, [reselectRequired, currentProfile, isAdmin, gradeTeachersMismatch]);

  const isFeatureLockedForUser = (feature) => {
    if (isAdmin) return false;
    if (!featureLocks || !currentProfile) return false;
    const globalLocked = !!featureLocks.global?.[feature];
    const mathLock = !!(featureLocks.classes?.math?.[currentProfile.mathTeacher]?.[feature]);
    const readingLock = !!(featureLocks.classes?.reading?.[currentProfile.readingTeacher]?.[feature]);
    const userEntry = featureLocks.users?.[currentProfile.id]?.[feature];
    const userLocked = typeof userEntry === 'object' ? !!userEntry.locked : !!userEntry;
    return globalLocked || mathLock || readingLock || userLocked;
  };

  const saveContactEmail = async () => {
    if (!contactEmail?.trim()) return;
    const profileId = profileIdState || localStorage.getItem('quest_profile_id');
    if (!profileId) return;
    try {
      setSavingEmail(true);
      await base44.entities.UserProfile.update(profileId, { contactEmail: contactEmail.trim() });
      setSavingEmail(false);
      setShowEmailDialog(false);
    } catch (e) {
      setSavingEmail(false);
      console.error('Failed to save contact email:', e);
    }
  };

  // Don't show navigation on Home (login) page or Admin page
  const hideNav = currentPageName === 'Home' || currentPageName === 'Admin' || currentPageName === 'CommunityWall' || currentPageName === 'community' || currentPageName === 'GameBuilder';

  // The floating corner cluster (messages + Quick Help) and the space reserved
  // for it. Pages with their own top bars (Admin, Community Wall) keep their
  // own header, so nothing floats over them.
  const showCornerCluster = !hideNav || currentPageName === 'Home';

  
  const navItems = [
            { name: 'Dashboard', icon: Home, label: 'Home' },
            { name: 'Music', icon: Music2, label: 'Music', customPath: '/Music' },
            { name: 'Assignments', icon: ClipboardList, label: 'Quests' },
            { name: 'Games', icon: Gamepad2, label: 'Games', customPath: '/Games' },
            { name: 'Events', icon: CalendarHeart, label: 'Events' },
            { name: 'Leaderboard', icon: Trophy, label: 'Rank' },
            { name: 'Rewards', icon: Gem, label: 'Collection' },
            { name: 'Season', icon: Sparkles, label: '1Pass' },
            { name: 'SeasonBook', icon: Stamp, label: 'Season Book', customPath: '/SeasonBook' },
            { name: 'MarketplaceHub', icon: Store, label: 'Marketplace', customPath: '/MarketplaceHub' },
            { name: 'UpdatesHub', icon: Bell, label: 'Updates', customPath: '/UpdatesHub' },
          ];

  const visibleNavItems = navItems.filter((item) => {
    if (isAdmin) return true;
    if (item.name === 'Rewards') return !isFeatureLockedForUser('pets');
    if (item.name === 'Season') return !isFeatureLockedForUser('battlePass');
    if (item.name === 'Games') return !isFeatureLockedForUser('games');
    if (item.name === 'Music') return !isFeatureLockedForUser('music');
    if (item.name === 'Events') return !isFeatureLockedForUser('events');
    if (item.name === 'MarketplaceHub') return !isFeatureLockedForUser('market');
    if (item.name === 'UpdatesHub') return !isFeatureLockedForUser('community');
    return true;
  });

  return (
    <TutorialProvider
      profile={currentProfile}
      onProfileChange={setCurrentProfile}
      onActiveChange={setTutorialActive}>

    <div className="min-h-screen pb-20 relative">
      {(() => {
        const [customBgUrl, setCustomBgUrl] = [null, null];
        return null;
      })()}
      {/* Background */}
      {typeof window !== 'undefined' && window.__app_custom_bg_url ? (
        <div className="fixed inset-0 -z-10">
          <img src={window.__app_custom_bg_url} alt="Background" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-black/10" />
        </div>
      ) : (
        <ThemedBackground colors={themeColors} />
      )}
      <header className="fixed top-3 left-3 z-50">
        <BrandLogo size="md" />
      </header>
      {/* One floating cluster in the top-right corner: messages, then Quick Help.
          They sit side by side here rather than on top of each other. */}
      {showCornerCluster && (
        <div className="fixed top-3 right-3 z-[60] flex items-center gap-2">
          {!hideNav && currentProfile && <MessageWidget currentProfile={currentProfile} />}
          <QuickHelpLauncher />
        </div>
      )}
      {/* Page content starts below that corner cluster, so a page's own header
          buttons (sign out, settings) are never underneath it. */}
      <div className={showCornerCluster ? 'pt-14' : ''}>{children}</div>
      {!hideNav && currentPageName !== 'CommunityWall' && currentPageName !== 'community' && <ChatbotWidget />}
      {currentProfile?.id === CYRUS_PROFILE_ID && <CyrusAssistant />}
      {/* The player keeps its media mounted on every page so playback survives
          navigation; only the visible bar is hidden where there is no room. */}
      {currentProfile && <MusicPlayerBar profile={currentProfile} hideUI={hideNav} />}
      
      {!hideNav && (
        <nav className="bottom-nav-glass fixed bottom-0 left-0 right-0 safe-area-pb z-40">
          <div className="overflow-x-auto scrollbar-hide">
            <div className="flex items-center py-2 px-2 min-w-max mx-auto">
              {visibleNavItems.map((item) => {
                const isActive = currentPageName === item.name || (item.name === 'community' && currentPageName === 'CommunityWall') || (item.name === 'MarketplaceHub' && ['Shop','Marketplace','Kitchen'].includes(currentPageName)) || (item.name === 'UpdatesHub' && ['community','CommunityWall','Messages','Info'].includes(currentPageName));
                return (
                  <Link
                    key={item.name}
                    to={item.customPath || createPageUrl(item.name)}
                    className={cn(
                      "flex flex-col items-center py-1 px-3 rounded-xl transition-all flex-shrink-0",
                      isActive
                        ? "text-white bg-white/10"
                        : "text-white/60 hover:text-white/80"
                    )}
                  >
                    <item.icon className={cn("w-5 h-5", isActive && "scale-110")} />
                    <span className="text-sm mt-1 font-medium">{item.label}</span>
                  </Link>
                );
              })}
              {isAdmin && (
                <Link
                  to={createPageUrl('Admin')}
                  className={cn(
                    "flex flex-col items-center py-1 px-3 rounded-xl transition-all flex-shrink-0",
                    currentPageName === 'Admin'
                      ? "text-red-200 bg-red-500/10"
                      : "text-white/60 hover:text-white/80"
                  )}
                >
                  <Shield className={cn("w-5 h-5", currentPageName === 'Admin' && "scale-110")} />
                  <span className="text-sm mt-1 font-medium">{roleLabel}</span>
                </Link>
              )}
            </div>
          </div>
        </nav>
      )}

      {/* Held back while the tour runs, then shown once it is done or skipped */}
      <Dialog open={showEmailDialog && !tutorialActive} onOpenChange={setShowEmailDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add your contact email</DialogTitle>
            <DialogDescription>
              We’ll use this to send assignment updates and announcements.
              Emails come from 1planner@factvsfalse.com. After saving, please check your Gmail to see what Crosby said.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              type="email"
              placeholder="you@example.com"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="w-full"
            />
            <div className="text-xs text-slate-500">
              Tip: Open Gmail in a new tab —
              <a className="underline ml-1" href="https://mail.google.com" target="_blank" rel="noreferrer">mail.google.com</a>
            </div>
          </div>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setShowEmailDialog(false)}>Later</Button>
            <Button onClick={saveContactEmail} disabled={savingEmail || !contactEmail?.trim()}>
              {savingEmail ? 'Saving...' : 'Save email'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {reselectOpen && currentProfile && (
        <TeacherReselectDialog
          open={reselectOpen}
          profile={currentProfile}
          teachers={teachers}
          reason={reselectRequired && (!currentProfile.mathTeacher || !currentProfile.readingTeacher) ? 'year' : 'grade'}
          onComplete={(updated) => {
            setCurrentProfile(updated);
            setReselectOpen(false);
          }}
        />
      )}

      <style>{`
        .safe-area-pb {
          padding-bottom: max(env(safe-area-inset-bottom), 8px);
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
      `}</style>
      </div>

      {/* The tour lives in the shell, so it survives every page change. It never
          covers the sign-in screen. */}
      {currentPageName !== 'Home' && <TutorialTour />}
      </TutorialProvider>
      );
}