const DRAFT_KEY = 'share-your-map.author-draft.v1';

export function loadDraft(storage = safeLocalStorage()) {
  if (!storage) {
    return {};
  }

  try {
    return JSON.parse(storage.getItem(DRAFT_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveDraft(draft, storage = safeLocalStorage()) {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        title: draft.title || '',
        city: draft.city || '',
        preference: draft.preference || 'none',
        places: Array.isArray(draft.places) ? draft.places : [],
        routeCode: draft.routeCode || '',
        shareLink: draft.shareLink || ''
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function draftStorageAvailable(storage = safeLocalStorage()) {
  return Boolean(storage);
}

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
