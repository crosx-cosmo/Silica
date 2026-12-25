export type AdminTabId =
  | 'dashboard'
  | 'users'
  | 'conversations'
  | 'stories_calls'
  | 'reports'
  | 'system';

export type AdminThemeMode = 'dark' | 'light';

export const ADMIN_THEME_STORAGE_KEY = 'silica_admin_mode_v1';

export interface AdminTokens {
  isLight: boolean;
  backdrop: string;
  shell: string;
  sidebar: string;
  topbar: string;
  card: string;
  cardSoft: string;
  divider: string;
  rowHover: string;
  input: string;
  btnSecondary: string;
  btnPrimary: string;
  btnAccent: string;
  navActive: string;
  navIdle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textAccent: string;
  accentBgSoft: string;
  heroCard: string;
  hatchedBarBg: string;
  activeBarBg: string;
  barTrackBg: string;
}

/**
 * Pillio-inspired soft periwinkle/lavender bento token system.
 * Provides WCAG-compliant Light and Dark pairs with single-elevation hairline surfaces.
 */
export function getAdminTokens(isLight: boolean): AdminTokens {
  if (isLight) {
    return {
      isLight: true,
      backdrop: 'bg-[#17162B]/45 backdrop-blur-md',
      shell:
        'bg-[#F5F6FA] text-[#141522] border-[#E3E6F0] shadow-[0_28px_80px_rgba(20,21,46,0.22)]',
      sidebar: 'bg-[#FFFFFF] border-[#EAECF4]',
      topbar: 'bg-[#FFFFFF] border-[#EAECF4]',
      card: 'bg-[#FFFFFF] border-[#EAECF4] shadow-[0_1px_2px_rgba(20,21,46,0.03)]',
      cardSoft: 'bg-[#F6F7FB] border-[#ECEEF6]',
      divider: 'border-[#ECEEF5] divide-[#ECEEF5]',
      rowHover: 'hover:bg-[#F7F8FC]',
      input:
        'border-[#E4E7F2] bg-[#F5F6FA] text-[#141522] placeholder:text-[#7E84A0] focus:border-[#6E63EE] focus:bg-white focus:ring-2 focus:ring-[#6E63EE]/15',
      btnSecondary:
        'border-[#E3E6F0] bg-white text-[#232538] hover:bg-[#F5F6FA] hover:border-[#CFD4E6]',
      btnPrimary:
        'bg-[#14151E] text-white hover:bg-[#232534] shadow-[0_6px_16px_rgba(20,21,30,0.16)]',
      btnAccent:
        'bg-[#6E63EE] text-white hover:bg-[#5E52E0] shadow-[0_4px_12px_rgba(110,99,238,0.26)]',
      navActive:
        'bg-[#F4F3FF] text-[#141522] font-semibold ring-1 ring-[#E4E1FD]',
      navIdle: 'text-[#616680] hover:text-[#141522] hover:bg-[#F5F6FA]',
      textPrimary: 'text-[#141522]',
      textSecondary: 'text-[#5C607A]',
      textMuted: 'text-[#787E99]',
      textAccent: 'text-[#5E52E0]',
      accentBgSoft: 'bg-[#F1F0FF] text-[#5E52E0]',
      heroCard:
        'bg-gradient-to-br from-[#7B71F6] via-[#8F85F9] to-[#A79FFC] text-white shadow-[0_14px_32px_rgba(110,99,238,0.24)]',
      hatchedBarBg:
        'repeating-linear-gradient(-45deg, #ECEEF6 0px, #ECEEF6 4px, #F6F7FB 4px, #F6F7FB 8px)',
      activeBarBg:
        'linear-gradient(180deg, #A299FB 0%, #6E63EE 100%)',
      barTrackBg: 'bg-[#F2F3F8]',
    };
  }

  return {
    isLight: false,
    backdrop: 'bg-black/75 backdrop-blur-md',
    shell:
      'bg-[#0D0E18] text-[#F3F4FA] border-[#22243A] shadow-[0_32px_90px_rgba(0,0,0,0.72)]',
    sidebar: 'bg-[#121320] border-[#212338]',
    topbar: 'bg-[#121320] border-[#212338]',
    card: 'bg-[#161827] border-[#24263D] shadow-[0_2px_10px_rgba(0,0,0,0.18)]',
    cardSoft: 'bg-[#1C1E31] border-[#292C45]',
    divider: 'border-[#23253B] divide-[#23253B]',
    rowHover: 'hover:bg-[#1C1F32]',
    input:
      'border-[#292C45] bg-[#1A1C2E] text-[#F3F4FA] placeholder:text-[#8287A3] focus:border-[#8C82F9] focus:bg-[#1E2036] focus:ring-2 focus:ring-[#8C82F9]/20',
    btnSecondary:
      'border-[#2B2E47] bg-[#1A1C2E] text-[#E5E7F5] hover:bg-[#23263E] hover:border-[#3A3E5E]',
    btnPrimary:
      'bg-[#F3F4FA] text-[#141522] hover:bg-white shadow-[0_6px_18px_rgba(0,0,0,0.28)]',
    btnAccent:
      'bg-[#7C72F6] text-white hover:bg-[#6E63EE] shadow-[0_4px_14px_rgba(124,114,246,0.3)]',
    navActive:
      'bg-[#21233B] text-[#F5F6FC] font-semibold ring-1 ring-[#313457]',
    navIdle: 'text-[#9BA0BD] hover:text-[#F3F4FA] hover:bg-[#1B1D30]',
    textPrimary: 'text-[#F3F4FA]',
    textSecondary: 'text-[#A5AAC5]',
    textMuted: 'text-[#7F85A3]',
    textAccent: 'text-[#A39BFF]',
    accentBgSoft: 'bg-[#7C72F6]/18 text-[#B5AEFF]',
    heroCard:
      'bg-gradient-to-br from-[#5B50D6] via-[#6F63EE] to-[#8C82F9] text-white shadow-[0_14px_34px_rgba(91,80,214,0.32)]',
    hatchedBarBg:
      'repeating-linear-gradient(-45deg, #252840 0px, #252840 4px, #1D2035 4px, #1D2035 8px)',
    activeBarBg:
      'linear-gradient(180deg, #A9A1FF 0%, #6E63EE 100%)',
    barTrackBg: 'bg-[#1D1F32]',
  };
}
