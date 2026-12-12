import * as THREE from 'three';

type MovingPart = { piston: THREE.Mesh; rod: THREE.Mesh; direction: THREE.Vector3; z: number; phase: number; crankRadius: number; bankAngle: number };

const metal = (color: string, roughness = 0.55, metalness = 0.65) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const silver = metal('#aeb8c2', 0.32, 0.82);
const dark = metal('#303a45', 0.72, 0.55);
const alloy = metal('#687987', 0.42, 0.72);
const brass = metal('#c18b43', 0.35, 0.78);

function cylinderBetween(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const delta = new THREE.Vector3().subVectors(b, a);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
  mesh.scale.y = delta.length();
}

export function createEngineModel(prompt: string): THREE.Group {
  const isX24 = /x\s*24|24\s*[- ]?cylinder|24 cylinder/i.test(prompt);
  const banks = isX24 ? 4 : 2;
  const perBank = isX24 ? 6 : 4;
  const bankAngles = isX24 ? [45, 135, 225, 315] : [35, 145];
  const group = new THREE.Group();
  group.name = isX24 ? 'TITAN X24 Engine Assembly' : 'TITAN V8 Engine Assembly';
  group.userData.engineParts = [] as MovingPart[];
  group.userData.engineType = isX24 ? 'X24' : 'V8';

  const block = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.55, 7.4), dark);
  block.position.y = 0.25; block.name = 'Crankcase / engine block'; group.add(block);
  const sump = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 6.7), alloy);
  sump.position.set(0, -0.75, 0); sump.name = 'Oil sump'; group.add(sump);

  // Crankshaft: its axis runs along the engine's cylinder-bank length (Z).
  const crank = new THREE.Group(); crank.name = 'Animated crankshaft';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7.2, 20), silver);
  shaft.rotation.x = Math.PI / 2; crank.add(shaft);
  for (let i = 0; i < perBank; i++) {
    const z = -2.75 + i * (5.5 / Math.max(1, perBank - 1));
    const web = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 20), alloy);
    web.rotation.x = Math.PI / 2; web.position.z = z; crank.add(web);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.48, 14), brass);
    pin.rotation.x = Math.PI / 2; pin.position.set(0.36, 0, z); crank.add(pin);
  }
  group.add(crank); group.userData.crank = crank;

  const parts: MovingPart[] = [];
  for (let bank = 0; bank < banks; bank++) {
    const angle = bankAngles[bank] * Math.PI / 180;
    const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).normalize();
    const orient = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.52, 7.15), alloy);
    head.position.copy(dir.clone().multiplyScalar(2.48)); head.position.z = 0.05;
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    head.name = `Cylinder head bank ${bank + 1}`; group.add(head);

    for (let i = 0; i < perBank; i++) {
      const z = -2.7 + i * (5.4 / Math.max(1, perBank - 1));
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.43, 1.75, 24, 1, true), silver);
      barrel.position.copy(dir.clone().multiplyScalar(1.65)); barrel.position.z = z;
      barrel.quaternion.copy(orient); barrel.name = `Cylinder liner B${bank + 1} C${i + 1}`; group.add(barrel);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.42, 24), metal('#d8dce0', 0.25, 0.85));
      piston.quaternion.copy(orient); piston.position.copy(dir.clone().multiplyScalar(1.45)); piston.position.z = z;
      piston.name = `Animated piston B${bank + 1} C${i + 1}`; group.add(piston);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 1, 12), brass);
      rod.name = `Connecting rod B${bank + 1} C${i + 1}`; group.add(rod);
      const spark = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.38, 12), dark);
      spark.position.copy(dir.clone().multiplyScalar(2.83)); spark.position.z = z;
      spark.quaternion.copy(orient); spark.name = `Spark plug B${bank + 1} C${i + 1}`; group.add(spark);
      parts.push({ piston, rod, direction: dir.clone(), z, phase: (i * Math.PI) + bank * Math.PI / 2, crankRadius: 0.36, bankAngle: angle });
    }
  }

  // Intake plenum, throttle body, exhaust headers and accessory drive.
  const intake = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.5, 5.9), metal('#4d6877', 0.38, 0.75));
  intake.position.set(0, 2.0, 0); intake.name = 'Intake manifold'; group.add(intake);
  const throttle = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.55, 24), brass);
  throttle.position.set(0, 2.35, -3.0); throttle.name = 'Throttle body'; group.add(throttle);
  for (const side of [-1, 1]) {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5.8, 12), metal('#b36d45', 0.48, 0.7));
    exhaust.rotation.z = Math.PI / 2; exhaust.position.set(side * 2.15, -0.15, 0); exhaust.name = 'Exhaust header collector'; group.add(exhaust);
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6.9, 16), brass);
    cam.rotation.x = Math.PI / 2; cam.position.set(side * 0.62, 2.0, 0); cam.name = 'Overhead camshaft'; group.add(cam);
  }
  const flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.2, 40), silver);
  flywheel.rotation.x = Math.PI / 2; flywheel.position.z = 3.8; flywheel.name = 'Flywheel'; group.add(flywheel);
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 1.9), brass);
  label.position.set(1.28, 0.5, 0); label.name = 'Engine identification plate'; group.add(label);

  group.userData.engineParts = parts;
  group.userData.flywheel = flywheel;
  group.scale.setScalar(isX24 ? 0.78 : 0.9);
  group.position.y = 0.35;
  return group;
}

export function animateEngine(group: THREE.Group, elapsed: number, rpm: number) {
  const parts = group.userData.engineParts as MovingPart[] | undefined;
  const crank = group.userData.crank as THREE.Group | undefined;
  const flywheel = group.userData.flywheel as THREE.Mesh | undefined;
  if (!parts || !crank) return;
  const angle = elapsed * (rpm / 60) * Math.PI * 2;
  crank.rotation.z = angle;
  if (flywheel) flywheel.rotation.z = angle;
  for (const p of parts) {
    const theta = angle + p.phase;
    const stroke = 1.43 + Math.cos(theta) * 0.48;
    const pistonPos = p.direction.clone().multiplyScalar(stroke);
    pistonPos.z = p.z;
    p.piston.position.copy(pistonPos);
    const crankPin = new THREE.Vector3(Math.cos(theta) * p.crankRadius, Math.sin(theta) * p.crankRadius, p.z);
    cylinderBetween(p.rod, pistonPos.clone().add(p.direction.clone().multiplyScalar(-0.18)), crankPin);
  }
}

export type EngineFault = 'none' | 'overheat' | 'low-oil' | 'misfire' | 'knock' | 'coolant-leak';
export function engineDiagnosis(fault: EngineFault, rpm: number) {
  const reports: Record<EngineFault, { title: string; severity: string; symptom: string; causes: string[]; fixes: string[]; code: string }> = {
    none: { title: 'No injected fault detected', severity: 'Normal', symptom: 'The demo engine is running inside its illustrative operating envelope.', causes: ['This is a visual simulation; no real sensors are connected.'], fixes: ['Continue monitoring oil pressure, coolant temperature, vibration and exhaust data on a real test stand.'], code: 'SIM-OK' },
    overheat: { title: 'Engine overheating', severity: 'Critical', symptom: 'Simulated coolant temperature is above the safe operating range.', causes: ['Insufficient coolant flow', 'Radiator airflow restriction', 'Thermostat or water-pump failure', 'Excessive load or incorrect ignition timing'], fixes: ['Stop the engine and allow it to cool', 'Check coolant level and pressure-test for leaks', 'Inspect radiator, fan, thermostat and water pump', 'Verify timing and mixture under load'], code: 'SIM-P0217' },
    'low-oil': { title: 'Low oil pressure', severity: 'Critical', symptom: 'Simulated lubrication pressure has fallen below the safe threshold.', causes: ['Low oil level or incorrect viscosity', 'Worn oil pump or pressure-relief valve', 'Blocked pickup or filter', 'Excessive bearing clearance'], fixes: ['Shut down immediately; do not keep revving', 'Verify oil level and correct specification', 'Inspect filter, pickup and pump', 'Measure bearing clearances before returning to service'], code: 'SIM-P0524' },
    misfire: { title: 'Cylinder misfire', severity: 'Warning', symptom: 'Combustion is uneven and engine torque pulses are irregular.', causes: ['Worn spark plug or failed ignition coil', 'Injector restriction or fuel pressure issue', 'Vacuum leak', 'Low compression or valve-train fault'], fixes: ['Identify the affected cylinder with diagnostics', 'Inspect plug, coil and wiring', 'Check injector balance and fuel pressure', 'Perform compression and leak-down tests'], code: 'SIM-P030X' },
    knock: { title: 'Abnormal combustion / knock', severity: 'Warning', symptom: 'A simulated knock signal is present under load.', causes: ['Fuel octane below specification', 'Excessive ignition advance', 'High intake or coolant temperature', 'Carbon deposits or excessive compression'], fixes: ['Reduce load and use the specified fuel grade', 'Check knock sensors and ignition calibration', 'Verify cooling and intake-air temperatures', 'Inspect combustion chambers if the condition persists'], code: 'SIM-P0325' },
    'coolant-leak': { title: 'Coolant loss detected', severity: 'Warning', symptom: 'Simulated coolant level is dropping and temperature may rise.', causes: ['Hose, radiator or water-pump seal leak', 'Head-gasket failure', 'Loose clamp or damaged fitting'], fixes: ['Never open a hot pressurised cooling system', 'Pressure-test the cold system', 'Inspect hoses, radiator, pump and fittings', 'Check for combustion gases in coolant if no external leak is found'], code: 'SIM-P00B7' }
  };
  const report = reports[fault];
  return { ...report, rpm, note: 'Illustrative TITAN fault scenario — not a live ECU reading or certified diagnostic.' };
}
