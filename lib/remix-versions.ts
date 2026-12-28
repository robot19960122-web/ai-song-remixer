import {outputName} from './creator-workflow';
import type {RemixSettings} from './remix-effects';

export const versionSlots = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export type Variant = typeof versionSlots[number];
export type RemixDraft = {settings: RemixSettings; name?: string};
export type RemixDrafts = Partial<Record<Variant, RemixDraft>>;

export function versionLabel(slot: Variant, draft?: RemixDraft) {
  return draft?.name || `Version ${slot.toUpperCase()}`;
}

export function exportVersionName(filename: string, slot: Variant, draft?: RemixDraft) {
  const safeName = draft?.name?.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').replace(/^[.\s]+|[.\s]+$/g, '');
  const base = draft ? outputName(filename, draft.settings.tempo, draft.settings) : filename;
  return `${base}-remix-${slot}${safeName ? `-${safeName}` : ''}`;
}
