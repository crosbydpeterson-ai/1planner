/**
 * The onboarding tour. `page` is the route the step belongs to (null = stay
 * wherever the student is); `target` is the element to spotlight. A step whose
 * target never appears still shows, centered, so the tour never goes blank.
 */
export const BYTE_IMAGE =
  'https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/696e36c523c92e1a3cd5dbd6/e5d1726bd_image.png';

export const TUTORIAL_STEPS = [
  {
    id: 'welcome',
    title: 'Welcome to 1Planner',
    description:
      "Hey, I'm Byte! Let me show you around 1Planner in a few quick steps. Finish the tour and 100 Quest Coins land in your account.",
    target: null,
    position: 'center',
    page: null,
  },
  {
    id: 'xp',
    title: 'Your XP and level',
    description:
      'This card tracks your XP. Every quest you finish adds XP, and enough XP levels you up and unlocks new pets, themes and titles.',
    target: '[data-tutorial="xp-widget"]',
    position: 'bottom',
    page: 'Dashboard',
  },
  {
    id: 'pet',
    title: 'Your pet',
    description:
      'This is your pet. Whatever pet you equip changes your whole color theme across 1Planner, so pick one that fits your mood.',
    target: '[data-tutorial="pet-widget"]',
    position: 'bottom',
    page: 'Dashboard',
  },
  {
    id: 'widget-settings',
    title: 'Make Home yours',
    description:
      'Tap this gear to turn Home widgets on or off and drag them into whatever order you like.',
    target: '[data-tutorial="widget-settings"]',
    position: 'bottom',
    page: 'Dashboard',
  },
  {
    id: 'quests-widget',
    title: 'Your quests',
    description:
      'Your active assignments show up here, so you always know what is next without leaving Home.',
    target: '[data-tutorial="assignments-widget"]',
    position: 'top',
    page: 'Dashboard',
  },
  {
    id: 'quests-page',
    title: 'Every quest in one place',
    description:
      'Every assignment from your teachers lives on the Quests page. Finish them to earn XP and Quest Coins.',
    target: null,
    position: 'center',
    page: 'Assignments',
  },
  {
    id: 'daily-rewards',
    title: 'Your daily reward',
    description:
      'Come back every day and claim your daily reward. The longer your streak runs, the better the prizes get.',
    target: '[data-tutorial="daily-rewards"]',
    position: 'bottom',
    page: 'Dashboard',
  },
  {
    id: 'raffle',
    title: 'Raffles and prizes',
    description:
      'Raffles are prize draws. Everyone entered gets a chance at the prizes an admin sets up — XP, coins, pets, titles and more.',
    target: '[data-tutorial="raffle-banner"]',
    position: 'bottom',
    page: 'Dashboard',
  },
  {
    id: 'collection',
    title: 'Your collection',
    description:
      'The Collection holds every theme, pet and title you own. Equip any of them whenever you like.',
    target: null,
    position: 'center',
    page: 'Rewards',
  },
  {
    id: 'shop',
    title: 'The Shop',
    description:
      'This is where Quest Coins get spent — pets, themes, food and more. Your 100 coins will be waiting here.',
    target: null,
    position: 'center',
    page: 'Shop',
  },
  {
    id: 'finish',
    title: "You're all set",
    description:
      'That is the whole tour. Tap Done and your 100 Quest Coins go straight into your account — spend them in the Shop whenever you like.',
    target: null,
    position: 'center',
    page: null,
    final: true,
  },
];