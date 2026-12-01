import { THEMES } from '@/components/quest/ThemeCatalog';
import { getPetTheme } from '@/components/quest/PetCatalog';

// Resolves the colours the app should paint for a profile, using the same
// precedence the Layout applies: an equipped standalone theme wins, then the
// equipped pet's own theme, then the default palette (null).
// customThemes / customPets are CustomTheme / CustomPet records, passed when the
// caller already has them loaded so no extra read is needed.
export function equippedThemeColors(profile, { customThemes = [], customPets = [] } = {}) {
  if (!profile) return null;

  const themeId = String(profile.equippedThemeId || '');
  if (themeId) {
    if (themeId.startsWith('custom_')) {
      const dbId = themeId.replace('custom_', '');
      const ct = customThemes.find((t) => String(t.id) === dbId);
      if (ct) {
        return {
          primary: ct.primaryColor,
          secondary: ct.secondaryColor,
          accent: ct.accentColor,
          bg: ct.bgColor,
        };
      }
    } else {
      const builtIn = THEMES.find((t) => t.id === themeId);
      if (builtIn?.colors) return builtIn.colors;
    }
  }

  const petId = String(profile.equippedPetId || '');
  if (petId) {
    if (petId.startsWith('custom_')) {
      const dbId = petId.replace('custom_', '');
      const cp = customPets.find((p) => String(p.id) === dbId);
      if (cp?.theme) return cp.theme;
    } else {
      return getPetTheme(petId);
    }
  }

  return null;
}

// Hands the freshly equipped look to the Layout immediately. Without this the
// Layout re-reads the profile, which can come back before the equip is readable
// and leaves the old colours on screen until the page is reloaded.
export function broadcastThemeChange(profile, sources) {
  broadcastThemeColors(equippedThemeColors(profile, sources));
}

export function broadcastThemeColors(colors) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('themeUpdated', { detail: { colors: colors || null } }));
}