import { theme, type ThemeConfig } from 'antd';

// User-selected primary. Keep this exact base in both themes.
export const brandPalette = {
  primary: '#737373',
  hover: '#666666',
  active: '#525252',
  onPrimary: '#ffffff',
  textLight: '#525252',
  textDark: '#d4d4d4',
  terminalAccent: '#d4d4d4',
} as const;

export const getBrandTokens = (mode: 'light' | 'dark'): NonNullable<ThemeConfig['token']> => {
  const dark = mode === 'dark';
  return {
    fontSize: 14,
    fontSizeLG: 16,
    controlHeight: 32,
    controlHeightLG: 40,
    controlHeightSM: 24,
    borderRadius: 8,
    borderRadiusLG: 12,
    borderRadiusSM: 6,
    borderRadiusXS: 4,
    colorPrimary: brandPalette.primary,
    colorPrimaryHover: brandPalette.hover,
    colorPrimaryActive: brandPalette.active,
    colorPrimaryText: dark ? brandPalette.textDark : brandPalette.textLight,
    colorPrimaryTextHover: dark ? '#f5f5f5' : '#404040',
    colorPrimaryTextActive: dark ? '#a3a3a3' : '#262626',
    colorPrimaryBg: dark ? '#242424' : '#f3f3f3',
    colorPrimaryBgHover: dark ? '#353535' : '#e5e5e5',
    colorPrimaryBorder: dark ? '#525252' : '#d4d4d4',
    colorPrimaryBorderHover: dark ? '#737373' : '#a3a3a3',
    controlOutline: dark ? 'rgba(163, 163, 163, 0.2)' : 'rgba(115, 115, 115, 0.16)',
    colorLink: dark ? brandPalette.textDark : brandPalette.textLight,
    colorLinkHover: dark ? '#f5f5f5' : '#404040',
    colorLinkActive: dark ? '#a3a3a3' : '#262626',
  };
};

export const getBrandTheme = (mode: 'light' | 'dark'): ThemeConfig => {
  const baseAlgorithm = mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm;
  const neutral = theme.getDesignToken({ algorithm: baseAlgorithm });
  const token = getBrandTokens(mode);
  const text = mode === 'dark' ? brandPalette.textDark : brandPalette.textLight;
  return {
    cssVar: {},
    // Preserve the exact user-selected primary through the dark algorithm.
    algorithm: (seed, map) => ({
      ...baseAlgorithm(seed, map),
      colorPrimary: brandPalette.primary,
      colorLink: text,
    }),
    token,
    components: {
      Button: {
        primaryColor: brandPalette.onPrimary,
        defaultBg: neutral.colorFillTertiary,
        defaultColor: neutral.colorText,
        defaultBorderColor: 'transparent',
        defaultHoverBg: neutral.colorFillSecondary,
        defaultHoverColor: neutral.colorText,
        defaultHoverBorderColor: 'transparent',
        defaultActiveBg: neutral.colorFill,
        defaultActiveColor: neutral.colorText,
        defaultActiveBorderColor: 'transparent',
        colorBorderDisabled: 'transparent',
        defaultShadow: 'none',
        primaryShadow: 'none',
        dangerShadow: 'none',
      },
      Segmented: {
        itemSelectedBg: neutral.colorBgContainer,
        itemSelectedColor: neutral.colorText,
        itemHoverBg: neutral.colorFillTertiary,
        itemHoverColor: neutral.colorText,
        boxShadowTertiary: 'none',
      },
      Anchor: { colorPrimary: text, linkPaddingBlock: 10 },
    },
  };
};
