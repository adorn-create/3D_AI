/**
 * TITAN AI Inspector
 * Analyses a TitanAssembly and produces explanations + what is still missing to bring it to life.
 */

import type { TitanAssembly, TitanComponent, ComponentRole } from './componentModel';
import { getComponentTree, summarizeAssembly } from './componentModel';

export interface MissingItem {
  category: string;
  item: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
  suggestedAction: string;
}

export interface InspectorReport {
  summary: string;
  componentExplanations: { name: string; role: ComponentRole; explanation: string; status: string }[];
  missing: MissingItem[];
  bringToLifeScore: number;
  recommendations: string[];
  timestamp: number;
}

const ROLE_EXPLANATIONS: Record<ComponentRole, string> = {
  structure: 'Provides the main structural integrity and mounting points for other systems.',
  moving: 'Transfers motion or force. Critical for any animated or simulated behaviour.',
  actuator: 'Produces force or torque (motors, hydraulic cylinders, pistons under pressure).',
  sensor: 'Measures a physical quantity. Required for closed-loop control and diagnostics.',
  fluid: 'Handles liquid or gas (lubrication, cooling, fuel, hydraulics).',
  electrical: 'Power distribution, ignition, control signals or electronics.',
  fastener: 'Joins parts. Often omitted in early prototypes but needed for real assemblies.',
  cosmetic: 'Appearance, labels, covers. Improves realism and readability.',
  constraint: 'Defines how parts are allowed to move relative to each other (joints, hinges, fixed mounts).',
  unknown: 'Role has not yet been classified.',
};

function explainComponent(c: TitanComponent): string {
  const base = ROLE_EXPLANATIONS[c.role] || ROLE_EXPLANATIONS.unknown;
  const props = Object.keys(c.properties).length
    ? ` Properties: ${Object.entries(c.properties).map(([k, v]) => `${k}=${v}`).join(', ')}.`
    : '';
  return `${c.description || c.name}. ${base}${props}`;
}

function analyseMissing(assembly: TitanAssembly): MissingItem[] {
  const missing: MissingItem[] = [];
  const all = Object.values(assembly.components);
  const has = (role: ComponentRole) => all.some(c => c.role === role);
  const isEngine = /engine|v8|x24|motor|piston/i.test(assembly.type + ' ' + (assembly.prompt || ''));

  if (isEngine) {
    if (!has('sensor')) {
      missing.push({
        category: 'Sensing',
        item: 'Temperature, oil-pressure and RPM sensors',
        reason: 'Without sensors the simulation cannot detect faults or close control loops.',
        priority: 'high',
        suggestedAction: 'Add virtual sensors linked to the diagnosis panel and testing console.',
      });
    }
    if (!has('fluid')) {
      missing.push({
        category: 'Fluids',
        item: 'Oil and coolant circuit models',
        reason: 'Lubrication and cooling are essential for realistic thermal and wear behaviour.',
        priority: 'high',
        suggestedAction: 'Model simple fluid volumes and flow rates that respond to RPM and load.',
      });
    }
    if (!has('electrical')) {
      missing.push({
        category: 'Electrical',
        item: 'Ignition / ECU / sensor wiring',
        reason: 'Misfire and knock scenarios need an electrical path to be meaningful.',
        priority: 'medium',
        suggestedAction: 'Add spark-plug and coil components that can be failed independently.',
      });
    }
    if (!has('constraint')) {
      missing.push({
        category: 'Constraints',
        item: 'Explicit joint and bearing constraints',
        reason: 'Physics engines need defined degrees of freedom to produce correct motion.',
        priority: 'high',
        suggestedAction: 'Define revolute joints for crank and piston pins when physics is enabled.',
      });
    }
  }

  if (!has('sensor') && all.length > 3) {
    missing.push({
      category: 'Observability',
      item: 'At least one status or position sensor',
      reason: 'The AI and testing console need measurable quantities to evaluate behaviour.',
      priority: 'medium',
      suggestedAction: 'Expose RPM, temperature or joint angle as a sensor component.',
    });
  }

  if (all.filter(c => c.role === 'moving').length > 0 && !has('constraint')) {
    missing.push({
      category: 'Physics readiness',
      item: 'Motion constraints / joints',
      reason: 'Moving parts without defined constraints will not behave correctly under a physics engine.',
      priority: 'high',
      suggestedAction: 'Annotate each moving part with its allowed degrees of freedom.',
    });
  }

  const cosmeticCount = all.filter(c => c.role === 'cosmetic').length;
  if (cosmeticCount === 0 && all.length > 5) {
    missing.push({
      category: 'Realism',
      item: 'Labels, covers or surface detail',
      reason: 'Visual completeness helps communication and debugging.',
      priority: 'low',
      suggestedAction: 'Add identification plates, covers or simple surface decals.',
    });
  }

  return missing;
}

export function inspectAssembly(assembly: TitanAssembly): InspectorReport {
  const tree = getComponentTree(assembly);
  const explanations = tree.map(c => ({
    name: c.name,
    role: c.role,
    explanation: explainComponent(c),
    status: c.status,
  }));

  const missing = analyseMissing(assembly);
  const high = missing.filter(m => m.priority === 'high').length;
  const medium = missing.filter(m => m.priority === 'medium').length;
  let score = 100 - high * 18 - medium * 8 - (missing.length - high - medium) * 3;
  score = Math.max(5, Math.min(100, score));

  const recommendations: string[] = [];
  if (high > 0) {
    recommendations.push('Address high-priority missing items first (sensors, constraints, fluids).');
  }
  recommendations.push('Use the Testing Console to inject faults and verify that the diagnosis panel reacts correctly.');
  recommendations.push('When ready for physics, map each "moving" component to a rigid body and each constraint to a joint.');

  if (assembly.type.toLowerCase().includes('engine')) {
    recommendations.push('Run RPM sweeps and observe piston/rod motion for visual correctness before enabling physics.');
  }

  return {
    summary: summarizeAssembly(assembly),
    componentExplanations: explanations,
    missing,
    bringToLifeScore: score,
    recommendations,
    timestamp: Date.now(),
  };
}

export function quickExplainFromNames(names: string[], assemblyName = 'Scene object'): InspectorReport {
  const fakeRoot = {
    id: 'root',
    name: assemblyName,
    role: 'structure' as ComponentRole,
    description: assemblyName,
    children: [] as string[],
    properties: {},
    status: 'ok' as const,
    tags: [],
  };
  const assembly: TitanAssembly = {
    id: 'quick',
    name: assemblyName,
    type: 'Unknown',
    rootId: 'root',
    components: { root: fakeRoot },
    createdAt: Date.now(),
  };
  names.forEach((n, i) => {
    const id = `part-${i}`;
    assembly.components[id] = {
      id,
      name: n,
      role: /piston|crank|rod|wheel|flywheel|cam/i.test(n) ? 'moving'
        : /sensor|plug|temp|pressure/i.test(n) ? 'sensor'
        : /oil|coolant|fuel|hose/i.test(n) ? 'fluid'
        : /spark|coil|wire|ecu/i.test(n) ? 'electrical'
        : 'structure',
      description: n,
      children: [],
      properties: {},
      status: 'ok',
      tags: [],
    };
    fakeRoot.children.push(id);
  });
  return inspectAssembly(assembly);
}
