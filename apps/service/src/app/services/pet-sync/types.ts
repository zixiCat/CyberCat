export interface PetClip {
  id: string;
  label: string;
  category: string;
  src: string;
  noMirror: boolean;
  duration?: number;
}

export interface SourceClip extends PetClip {
  sourcePath: string;
  gitBlobSha: string;
  bytes: number;
}

export interface PetCatalog {
  revision: string;
  sourceCommit: string | null;
  checkedAt: string | null;
  sourceUrl: string;
  clips: PetClip[];
}

export interface PetSyncState {
  phase: 'idle' | 'checking' | 'downloading' | 'complete' | 'error';
  completed: number;
  total: number;
  added: number;
  updated: number;
  message: string;
  catalogRevision: string | null;
}

export interface CachedCatalog extends PetCatalog {
  format: 1;
  sources: SourceClip[];
}

export interface GitBlob {
  path: string;
  sha: string;
  size: number;
  type: string;
  mode: string;
}

export interface PetSyncOptions {
  petCacheRoot: string;
  petBundledRoot: string;
  petFetch?: typeof fetch;
}

export const SOURCE_URL = 'https://github.com/PC2005-cloud/dsh-pet';
export const SOURCE_REPO = 'PC2005-cloud/dsh-pet';
export const WEBM_PREFIX = 'dsh-pet/assets/webm/';
export const SHA = /^[a-f0-9]{40}$/;
export const OBJECT_FILE = /^[a-f0-9]{40}\.webm$/;
