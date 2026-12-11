// Draft card persisted in localStorage. Holds ONLY card design data (no email, password, token or PII).
import { useEffect, useState } from 'react';
import { TEMPLATES, type ProgramInput, type TemplateId } from '../../shared/program';

export const DRAFT_KEY = 'huhperks.draft.v1';
export const MAX_LOGO_DATAURL = 350_000; // ~256 KB image as base64

export interface Draft {
  program: ProgramInput;
  logoDataUrl: string | null;
  /** Reused when saving so a retried save never creates a second shop. */
  saveKey: string | null;
  updatedAt: number;
}

export function freshDraft(t: TemplateId = 'barber'): Draft {
  return { program: { ...TEMPLATES[t].defaults }, logoDataUrl: null, saveKey: null, updatedAt: Date.now() };
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    if (!d?.program?.template || !(d.program.template in TEMPLATES)) return null;
    if (d.logoDataUrl && (d.logoDataUrl.length > MAX_LOGO_DATAURL || !/^data:image\/(png|jpeg|webp);base64,/.test(d.logoDataUrl))) d.logoDataUrl = null;
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(d: Draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, updatedAt: Date.now() }));
  } catch {
    /* storage full or disabled: the editor still works for this tab */
  }
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}

/** Autosaving draft hook (debounced). */
export function useDraft(): [Draft, (fn: (d: Draft) => Draft) => void, boolean] {
  const [draft, setDraft] = useState<Draft>(() => loadDraft() ?? freshDraft());
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setSaved(false);
    const t = setTimeout(() => {
      saveDraft(draft);
      setSaved(true);
    }, 250);
    return () => clearTimeout(t);
  }, [draft]);
  return [draft, (fn) => setDraft((d) => fn(d)), saved];
}
