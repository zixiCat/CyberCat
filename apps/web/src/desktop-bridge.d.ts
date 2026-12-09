interface DesktopBridge {
  settings?: { restart: () => Promise<boolean> };
  quickAccess: {
    onOpen: (callback: () => void) => () => void;
    getShortcut: () => Promise<{ shortcut: string; available: boolean }>;
  };
}

interface Window {
  cyberfishDesktop?: DesktopBridge;
  cybercat?: DesktopBridge;
}
