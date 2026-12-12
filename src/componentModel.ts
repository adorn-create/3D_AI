/**
 * TITAN Component Model
 * Hierarchical, typed representation of every part in a generated or simulated object.
 * This is the shared language between the 3D scene, the physics layer, the AI inspector,
 * and the testing console.
 */

export type ComponentRole =
  | 'structure'
  | 'moving'
  | 'actuator'
  | 'sensor'
  | 'fluid'
  | 'electrical'
  | 'fastener'
  | 'cosmetic'
  | 'constraint'
  | 'unknown';

export type ComponentStatus = 'ok' | 'warning' | 'critical' | 'missing' | 'simulated';

export interface TitanComponent {
  id: string;
  name: string;
  role: ComponentRole;
  description: string;
  material?: string;
  parentId?: string;
  children: string[];
  objectName?: string;
  properties: Record<string, number | string | boolean>;
  status: ComponentStatus;
  tags: string[];
}

export interface TitanAssembly {
  id: string;
  name: string;
  type: string;
  rootId: string;
  components: Record<string, TitanComponent>;
  createdAt: number;
  prompt?: string;
}

export function createComponent(
  name: string,
  role: ComponentRole,
  description: string,
  opts: Partial<Omit<TitanComponent, 'id' | 'name' | 'role' | 'description' | 'children'>> = {}
): TitanComponent {
  return {
    id: crypto.randomUUID(),
    name,
    role,
    description,
    children: [],
    properties: {},
    status: 'ok',
    tags: [],
    ...opts,
  };
}

export function createAssembly(name: string, type: string, root: TitanComponent, prompt?: string): TitanAssembly {
  const components: Record<string, TitanComponent> = { [root.id]: root };
  return {
    id: crypto.randomUUID(),
    name,
    type,
    rootId: root.id,
    components,
    createdAt: Date.now(),
    prompt,
  };
}

export function addChild(assembly: TitanAssembly, parentId: string, child: TitanComponent): TitanAssembly {
  const parent = assembly.components[parentId];
  if (!parent) return assembly;
  const next = { ...assembly, components: { ...assembly.components } };
  next.components[child.id] = child;
  next.components[parentId] = {
    ...parent,
    children: [...parent.children, child.id],
  };
  return next;
}

export function getComponentTree(assembly: TitanAssembly, id?: string): TitanComponent[] {
  const start = id || assembly.rootId;
  const result: TitanComponent[] = [];
  const walk = (cid: string) => {
    const c = assembly.components[cid];
    if (!c) return;
    result.push(c);
    c.children.forEach(walk);
  };
  walk(start);
  return result;
}

export function findByRole(assembly: TitanAssembly, role: ComponentRole): TitanComponent[] {
  return Object.values(assembly.components).filter(c => c.role === role);
}

export function summarizeAssembly(assembly: TitanAssembly): string {
  const all = Object.values(assembly.components);
  const byRole = all.reduce((acc, c) => {
    acc[c.role] = (acc[c.role] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const roleSummary = Object.entries(byRole)
    .map(([r, n]) => `${n} ${r}`)
    .join(', ');
  return `${assembly.name} (${assembly.type}) — ${all.length} components: ${roleSummary}`;
}
