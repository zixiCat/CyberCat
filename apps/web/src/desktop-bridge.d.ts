interface Window {
  cybercat?: {
    quickAccess: {
      onOpen: (callback: () => void) => () => void;
      getShortcut: () => Promise<{ shortcut: string; available: boolean }>;
    };
  };
}
