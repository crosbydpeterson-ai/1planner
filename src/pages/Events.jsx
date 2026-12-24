import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2 } from 'lucide-react';
import DarkGlassBackdrop from '@/components/theme/DarkGlassBackdrop';
import CommunityEventPanel from '@/components/events/CommunityEventPanel';
import EventManager from '@/components/events/EventManager';
import LockedOverlay from '@/components/common/LockedOverlay';
import { useFeatureLock } from '@/hooks/useFeatureLock';

export default function Events() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const lockState = useFeatureLock('events');

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    const profileId = localStorage.getItem('quest_profile_id');
    if (!profileId) { setLoading(false); return; }
    try {
      const profiles = await base44.entities.UserProfile.filter({ id: profileId });
      if (profiles.length > 0) setProfile(profiles[0]);
    } catch (e) {
      console.error('Error loading profile:', e);
    }
    setLoading(false);
  };

  if (loading || lockState.loading) {
    return (
      <div className="relative isolate min-h-screen">
        <DarkGlassBackdrop />
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
        </div>
      </div>
    );
  }

  if (lockState.isLocked) return <LockedOverlay featureLabel="Events" message={lockState.message} lockPageConfig={lockState.lockPageConfig} featureKey="events" />;

  return (
    <div className="relative isolate min-h-screen">
      <DarkGlassBackdrop />
      <div className="dashboard-glass w-full px-4 pb-28 lg:px-8 xl:px-12 2xl:px-16">
        <CommunityEventPanel profile={profile} />
        {!profile && (
          <p className="py-6 text-center text-sm text-slate-500">Log in to participate in events.</p>
        )}
        {profile && <EventManager profile={profile} />}
      </div>
    </div>
  );
}