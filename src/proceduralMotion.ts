import * as THREE from 'three';

export type MotionPreset = 'none' | 'idle' | 'walk' | 'fly';

type MotionBase = {
  position: THREE.Vector3;
  rotation: THREE.Euler;
};

export function animateProceduralModel(root: THREE.Object3D, time: number, preset: MotionPreset) {
  root.traverse((object) => {
    const name = object.name.toLowerCase();
    const animatedPart = ['torso', 'body', 'arm', 'limb', 'leg', 'wing', 'tail', 'head']
      .some((part) => name.includes(part));
    if (!animatedPart) return;

    const base = (object.userData.motionBase as MotionBase | undefined) ?? {
      position: object.position.clone(),
      rotation: object.rotation.clone(),
    };
    object.userData.motionBase = base;
    object.position.copy(base.position);
    object.rotation.copy(base.rotation);

    if (preset === 'none') return;

    const phase = name.includes('left') ? 0 : Math.PI;
    const cycle = time * (preset === 'walk' ? 5 : preset === 'fly' ? 7 : 2);
    const swing = Math.sin(cycle + phase);

    if (name.includes('torso') || name.includes('body')) {
      object.position.y += preset === 'walk' ? Math.abs(Math.sin(cycle)) * 0.07 : Math.sin(cycle) * 0.025;
      object.rotation.z += preset === 'walk' ? Math.sin(cycle) * 0.035 : 0;
    } else if (name.includes('arm') || name.includes('limb') || name.includes('leg')) {
      object.rotation.z += preset === 'walk' ? swing * 0.42 : preset === 'idle' ? swing * 0.035 : 0;
    } else if (name.includes('wing')) {
      object.rotation.z += preset === 'fly' ? swing * 0.7 : preset === 'idle' ? swing * 0.08 : 0;
    } else if (name.includes('tail')) {
      object.rotation.y += Math.sin(cycle * 0.7 + phase) * (preset === 'walk' ? 0.28 : 0.12);
    } else if (name.includes('head')) {
      object.rotation.z += Math.sin(cycle * 0.5) * (preset === 'walk' ? 0.04 : 0.015);
    }
  });
}
