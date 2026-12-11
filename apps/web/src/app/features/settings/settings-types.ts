export interface SettingsField {
  key: string;
  label: string;
  group: string;
  secret: boolean;
  value: string;
  configured: boolean;
  placeholder: string;
  description: string;
  options?: { label: string; value: string }[];
}

export interface SettingsDocument {
  filePath: string;
  revision: string;
  writeToken: string;
  restartRequired: boolean;
  fields: SettingsField[];
}

export const buildSettingsUpdates = (document: SettingsDocument, draft: Record<string, string>, cleared: string[]) =>
  Object.fromEntries(document.fields.flatMap((field) => {
    if (field.secret) {
      if (cleared.includes(field.key)) return [[field.key, '']];
      const replacement = draft[field.key]?.trim();
      return replacement ? [[field.key, replacement]] : [];
    }
    const value = draft[field.key]?.trim();
    return value !== undefined && value !== field.value ? [[field.key, value]] : [];
  }));
