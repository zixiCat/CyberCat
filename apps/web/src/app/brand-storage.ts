type BrandStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const readBrandPreference = (key: string, legacyKey: string, storage: BrandStorage = localStorage): string | null => {
  const current = storage.getItem(key);
  if (current !== null) return current;
  const legacy = storage.getItem(legacyKey);
  if (legacy !== null) {
    try {
      storage.setItem(key, legacy);
      storage.removeItem(legacyKey);
    } catch {
      // Keep the existing choice available when storage cannot be updated.
    }
  }
  return legacy;
};
