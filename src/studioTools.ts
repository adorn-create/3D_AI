import * as THREE from 'three';

export function downloadText(filename: string, text: string, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function exportSTL(group: THREE.Object3D, filename = 'titan-model.stl') {
  let index = 0;
  let text = 'solid titan\n';
  group.updateMatrixWorld(true);
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < position.count; i += 3) {
      const vertices = [0, 1, 2].map((offset) => {
        const vertex = new THREE.Vector3().fromBufferAttribute(position, i + offset);
        return vertex.applyMatrix4(object.matrixWorld);
      });
      const crossNormal = vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0])).normalize();
      text += `  facet normal ${crossNormal.x} ${crossNormal.y} ${crossNormal.z}\n`;
      text += '    outer loop\n';
      for (const vertex of vertices) text += `      vertex ${vertex.x} ${vertex.y} ${vertex.z}\n`;
      text += '    endloop\n  endfacet\n';
      index++;
    }
    if (geometry !== object.geometry) geometry.dispose();
  });
  text += 'endsolid titan\n';
  downloadText(filename, text, 'model/stl');
  return index;
}

export function exportPLY(group: THREE.Object3D, filename = 'titan-model.ply') {
  const vertices: number[] = [];
  const triangles: number[][] = [];
  group.updateMatrixWorld(true);
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 3) {
      const start = vertices.length / 3;
      for (let offset = 0; offset < 3; offset++) {
        const vertex = new THREE.Vector3().fromBufferAttribute(position, i + offset).applyMatrix4(object.matrixWorld);
        vertices.push(vertex.x, vertex.y, vertex.z);
      }
      triangles.push([start, start + 1, start + 2]);
    }
    if (geometry !== object.geometry) geometry.dispose();
  });
  let text = `ply\nformat ascii 1.0\nelement vertex ${vertices.length / 3}\nproperty float x\nproperty float y\nproperty float z\nelement face ${triangles.length}\nproperty list uchar int vertex_indices\nend_header\n`;
  for (let i = 0; i < vertices.length; i += 3) text += `${vertices[i]} ${vertices[i + 1]} ${vertices[i + 2]}\n`;
  for (const face of triangles) text += `3 ${face[0]} ${face[1]} ${face[2]}\n`;
  downloadText(filename, text, 'application/ply');
}

export function repairSelectedMesh(group: THREE.Object3D) {
  let repaired = 0;
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.computeVertexNormals();
    object.geometry.computeBoundingBox();
    object.geometry.computeBoundingSphere();
    repaired++;
  });
  return repaired;
}

export function validateExport(group: THREE.Object3D) {
  let meshes = 0;
  let triangles = 0;
  let nonFinite = 0;
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    meshes++;
    const position = object.geometry.getAttribute('position');
    triangles += position ? position.count / 3 : 0;
    if (position) for (let i = 0; i < position.count; i++) if (!Number.isFinite(position.getX(i))) nonFinite++;
  });
  return { meshes, triangles: Math.floor(triangles), nonFinite };
}
