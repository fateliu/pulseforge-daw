import type { Project } from './types';
import { buildNeon } from './demos/neon';
import { buildLofi } from './demos/lofi';
import { buildAcid } from './demos/acid';

export const DEMOS: readonly { id: string; label: string; sub: string; build: () => Project }[] = [
  { id: 'demo-neon', label: 'Neon Horizon', sub: 'SYNTHWAVE · 118', build: buildNeon },
  { id: 'demo-lofi', label: 'Midnight Lo-Fi', sub: 'CHILLHOP · 84', build: buildLofi },
  { id: 'demo-acid', label: 'Cybernetic Acid', sub: 'ACID · 132', build: buildAcid },
];

export function buildDemo(id?: string): Project {
  const found = DEMOS.find((demo) => demo.id === id) ?? DEMOS[0];
  return found.build();
}

/** Deep clone of a project; structural data only (no audio nodes). */
export function cloneProject(project: Project): Project {
  return structuredClone(project);
}
