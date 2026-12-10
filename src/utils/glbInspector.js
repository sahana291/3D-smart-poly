import * as THREE from 'three';

function roundVec(v, digits = 4) {
  const factor = 10 ** digits;
  return [
    Math.round(v.x * factor) / factor,
    Math.round(v.y * factor) / factor,
    Math.round(v.z * factor) / factor,
  ];
}

function getWorldBoundingBox(object) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) {
    return null;
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  return {
    min: roundVec(box.min),
    max: roundVec(box.max),
    center: roundVec(center),
    size: roundVec(size),
  };
}

function getMaterialSummary(mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats
    .filter(Boolean)
    .map((m) => ({
      name: m.name || '(unnamed material)',
      transparent: Boolean(m.transparent),
      opacity: typeof m.opacity === 'number' ? Number(m.opacity.toFixed(2)) : 1,
    }));
}

/**
 * Traverses a loaded Three.js GLTF scene without modifying geometry or materials,
 * and compiles a complete object & bounding-box inventory for dev console inspection.
 */
export function inspectGlbScene(rootScene, modelPath) {
  rootScene.updateMatrixWorld(true);

  const nodes = [];
  const meshes = [];
  const parentChildEdges = [];

  const traverseWithDepth = (obj, depth = 0) => {
    const name = obj.name || `(${obj.type})`;
    const parentName = obj.parent ? obj.parent.name || `(${obj.parent.type})` : null;
    const boundingBox = getWorldBoundingBox(obj);

    const record = {
      uuid: obj.uuid,
      name,
      type: obj.type,
      depth,
      parentName,
      localPosition: roundVec(obj.position),
      localScale: roundVec(obj.scale),
      boundingBox,
    };

    nodes.push(record);
    if (parentName) {
      parentChildEdges.push({ parent: parentName, child: name, childType: obj.type });
    }

    if (obj.isMesh) {
      const vertexCount = obj.geometry?.attributes?.position?.count || 0;
      meshes.push({
        ...record,
        materials: getMaterialSummary(obj),
        vertexCount,
      });
    }

    obj.children.forEach((child) => traverseWithDepth(child, depth + 1));
  };

  traverseWithDepth(rootScene, 0);

  const topLevelNodes = rootScene.children.map((child) => ({
    name: child.name || `(${child.type})`,
    type: child.type,
    boundingBox: getWorldBoundingBox(child),
    meshCount: (() => {
      let count = 0;
      child.traverse((n) => {
        if (n.isMesh) count += 1;
      });
      return count;
    })(),
  }));

  return {
    modelPath,
    overallBoundingBox: getWorldBoundingBox(rootScene),
    summary: {
      totalNodes: nodes.length,
      totalMeshes: meshes.length,
      topLevelCount: topLevelNodes.length,
    },
    topLevelNodes,
    meshes,
    parentChildEdges,
  };
}

/**
 * Logs full GLB inventory only in the development console, never on the public UI.
 */
export function logInventoryToDevConsole(inventory) {
  if (!import.meta.env.DEV || !inventory) return;

  console.groupCollapsed(
    `[SMARTPOLY GLB Inspector] ${inventory.modelPath} — ${inventory.summary.totalNodes} nodes, ${inventory.summary.totalMeshes} meshes`
  );
  console.info('Overall Scene Bounding Box:', inventory.overallBoundingBox);
  console.table(
    inventory.topLevelNodes.map((n) => ({
      Name: n.name,
      Type: n.type,
      Meshes: n.meshCount,
      Center: n.boundingBox ? n.boundingBox.center.join(', ') : 'N/A',
      Size_m: n.boundingBox ? n.boundingBox.size.join(' x ') : 'N/A',
    }))
  );
  console.groupEnd();
}
