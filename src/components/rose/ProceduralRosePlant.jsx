import * as THREE from 'three';

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function remap(v, start, end) {
  if (end <= start) return v >= end ? 1 : 0;
  return clamp01((v - start) / (end - start));
}

function createRoseLeafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.014, 0.008, 0.02, 0.026, 0.013, 0.044);
  shape.bezierCurveTo(0.007, 0.056, 0.002, 0.062, 0, 0.066);
  shape.bezierCurveTo(-0.002, 0.062, -0.007, 0.056, -0.013, 0.044);
  shape.bezierCurveTo(-0.02, 0.026, -0.014, 0.008, 0, 0);

  const geom = new THREE.ShapeGeometry(shape, 8);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    pos.setZ(i, -Math.pow(y / 0.066, 1.6) * 0.01 + Math.abs(x) * 0.14);
  }
  geom.computeVertexNormals();
  return geom;
}

function createRosePetalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.014, 0.004, 0.024, 0.022, 0.021, 0.036);
  shape.bezierCurveTo(0.014, 0.046, -0.014, 0.046, -0.021, 0.036);
  shape.bezierCurveTo(-0.024, 0.022, -0.014, 0.004, 0, 0);

  const geom = new THREE.ShapeGeometry(shape, 10);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const cup = x * x * 18 - Math.pow(y / 0.046, 2.2) * 0.008;
    pos.setZ(i, cup);
  }
  geom.computeVertexNormals();
  return geom;
}

function buildOpenRoseFlower(petalGeom, mats) {
  const flower = new THREE.Group();
  flower.name = 'RoseBloom_Open';

  const calyx = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.018, 7), mats.sepal);
  calyx.rotation.x = Math.PI;
  calyx.position.y = -0.007;
  flower.add(calyx);

  for (let s = 0; s < 5; s += 1) {
    const sepal = new THREE.Mesh(new THREE.ConeGeometry(0.0035, 0.018, 5), mats.sepal);
    const a = (s / 5) * Math.PI * 2;
    sepal.position.set(Math.cos(a) * 0.01, -0.002, Math.sin(a) * 0.01);
    sepal.rotation.z = -Math.cos(a) * 1.15;
    sepal.rotation.x = Math.sin(a) * 1.15;
    flower.add(sepal);
  }

  const rings = [
    { count: 5, radius: 0.005, tilt: 0.35, scale: 0.52, y: 0.004, mat: mats.petalInner },
    { count: 6, radius: 0.009, tilt: 0.65, scale: 0.72, y: 0.002, mat: mats.petalInner },
    { count: 7, radius: 0.013, tilt: 0.96, scale: 0.92, y: 0.0, mat: mats.petalOuter },
    { count: 8, radius: 0.016, tilt: 1.24, scale: 1.05, y: -0.002, mat: mats.petalOuter },
  ];

  const petals = [];
  rings.forEach((ring, rIdx) => {
    for (let i = 0; i < ring.count; i += 1) {
      const angle = (i / ring.count) * Math.PI * 2 + rIdx * 0.48;
      const holder = new THREE.Group();
      holder.rotation.y = angle;
      holder.position.y = ring.y;

      const petal = new THREE.Mesh(petalGeom, ring.mat);
      petal.position.set(0, 0, ring.radius);
      petal.rotation.x = ring.tilt;
      petal.scale.setScalar(ring.scale);
      petal.castShadow = true;
      holder.add(petal);
      flower.add(holder);

      petals.push({ mesh: petal, openTilt: ring.tilt, closedTilt: 0.18 });
    }
  });

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), mats.stamen);
  core.position.y = 0.011;
  flower.add(core);

  return { group: flower, petals };
}

function buildRoseBud(mats) {
  const bud = new THREE.Group();
  bud.name = 'RoseBud';

  const base = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 10), mats.petalInner);
  base.scale.set(0.85, 1.45, 0.85);
  base.position.y = 0.011;
  base.castShadow = true;
  bud.add(base);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0068, 0.016, 10), mats.petalOuter);
  tip.position.y = 0.022;
  tip.castShadow = true;
  bud.add(tip);

  for (let s = 0; s < 5; s += 1) {
    const sepal = new THREE.Mesh(new THREE.ConeGeometry(0.003, 0.016, 5), mats.sepal);
    const a = (s / 5) * Math.PI * 2;
    sepal.position.set(Math.cos(a) * 0.006, 0.007, Math.sin(a) * 0.006);
    sepal.rotation.z = -Math.cos(a) * 0.42;
    sepal.rotation.x = Math.sin(a) * 0.42;
    bud.add(sepal);
  }

  return bud;
}

function buildCompoundLeafBranch(leafGeom, mats) {
  const branch = new THREE.Group();
  const petiole = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0028, 0.048, 6), mats.stem);
  petiole.rotation.x = Math.PI / 2;
  petiole.position.z = 0.024;
  branch.add(petiole);

  const terminal = new THREE.Mesh(leafGeom, mats.leaf);
  terminal.rotation.x = Math.PI / 2 - 0.16;
  terminal.position.set(0, 0.002, 0.044);
  terminal.scale.setScalar(1.05);
  terminal.castShadow = true;
  branch.add(terminal);

  for (const side of [-1, 1]) {
    const sideLeaf = new THREE.Mesh(leafGeom, mats.leaf);
    sideLeaf.position.set(side * 0.004, 0.001, 0.025);
    sideLeaf.rotation.x = Math.PI / 2 - 0.12;
    sideLeaf.rotation.z = -side * 1.15;
    sideLeaf.scale.setScalar(0.82);
    sideLeaf.castShadow = true;
    branch.add(sideLeaf);
  }

  return branch;
}

/**
 * Applies real-life biological Rose development across `progress01` (0..1):
 * - 0.00–0.20 (Seedling): short green shoot + initial leaves; NO buds or blooms.
 * - 0.20–0.45 (Vegetative): stems elongate and compound foliage expands; NO blooms yet.
 * - 0.45–0.70 (Bud Formation): tight green-sepaled buds swell on cane tips.
 * - 0.70–0.90 (Flowering): buds unfold petal-by-petal into open multi-layered blooms.
 * - 0.90–1.00 (Harvest/Mature): full cane height, mature open blooms, and secondary buds.
 */
export function applyRealLifeRoseGrowth(roseData, progress01) {
  const p = clamp01(progress01);

  // Cane stature grows steadily from seedling shoot (0.22) to full mature height (1.0)
  const stemScaleY = 0.22 + 0.78 * Math.pow(p, 0.85);
  const stemScaleXZ = 0.42 + 0.58 * Math.pow(p, 0.8);

  roseData.growthNodes.forEach((item) => {
    item.cane.scale.set(stemScaleXZ, stemScaleY, stemScaleXZ);

    // Foliage unfurls progressively during Seedling -> Vegetative
    item.leaves.forEach((leafRec) => {
      const lScale = remap(p, leafRec.emergeAt, leafRec.fullAt);
      leafRec.node.visible = lScale > 0.02;
      leafRec.node.scale.setScalar(Math.max(0.001, lScale));
    });

    // Thorns appear as canes harden
    item.thorns.forEach((thornRec) => {
      const tScale = remap(p, thornRec.emergeAt, thornRec.emergeAt + 0.18);
      thornRec.node.visible = tScale > 0.02;
      thornRec.node.scale.setScalar(Math.max(0.001, tScale));
    });

    if (item.crown.type === 'bud') {
      const budScale = remap(p, 0.48, 0.82);
      item.crown.budNode.visible = budScale > 0.02;
      item.crown.budNode.scale.setScalar(Math.max(0.001, budScale));
    } else if (item.crown.type === 'flower') {
      // Pre-bloom tight bud appears during Bud Formation (0.45..0.72), then opens into flower
      const preBudGrow = remap(p, 0.44, 0.68);
      const bloomOpen = remap(p, 0.70, 0.96);

      const budVisibleWeight = preBudGrow * (1 - remap(p, 0.70, 0.80));
      item.crown.budNode.visible = budVisibleWeight > 0.02;
      item.crown.budNode.scale.setScalar(Math.max(0.001, budVisibleWeight));

      item.crown.bloomGroup.visible = bloomOpen > 0.02;
      const bloomSize = 0.35 + 0.65 * bloomOpen;
      item.crown.bloomGroup.scale.setScalar(Math.max(0.001, bloomSize * Math.min(1, bloomOpen * 2.5)));

      item.crown.petals.forEach((pet) => {
        pet.mesh.rotation.x = THREE.MathUtils.lerp(pet.closedTilt, pet.openTilt, bloomOpen);
      });
    }
  });
}

/**
 * Builds a procedural 3D Rose garden anchored at y = 0 inside the SMARTPOLY planter
 * with full biological stage controllability.
 */
export function buildProceduralRoseGarden() {
  const garden = new THREE.Group();
  garden.name = 'ProceduralRoseGarden';

  const mats = {
    stem: new THREE.MeshStandardMaterial({ color: '#2F6638', roughness: 0.72, metalness: 0.02 }),
    thorn: new THREE.MeshStandardMaterial({ color: '#7D5C38', roughness: 0.65 }),
    leaf: new THREE.MeshStandardMaterial({
      color: '#256B3A',
      roughness: 0.48,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    sepal: new THREE.MeshStandardMaterial({ color: '#397B44', roughness: 0.6 }),
    petalOuter: new THREE.MeshStandardMaterial({
      color: '#D92F62',
      roughness: 0.42,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    petalInner: new THREE.MeshStandardMaterial({
      color: '#A81C49',
      roughness: 0.38,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    stamen: new THREE.MeshStandardMaterial({ color: '#E6A23C', roughness: 0.5 }),
  };

  const leafGeom = createRoseLeafGeometry();
  const petalGeom = createRosePetalGeometry();
  const swayNodes = [];
  const growthNodes = [];

  const bushConfigs = [
    { pos: [0.02, 0.0, -0.22], rotY: 0.25, scale: 1.06 },
    { pos: [-0.15, 0.0, 0.31], rotY: -0.9, scale: 0.96 },
    { pos: [0.16, 0.0, 0.30], rotY: 1.15, scale: 0.94 },
  ];

  bushConfigs.forEach((cfg, bIdx) => {
    const bush = new THREE.Group();
    bush.name = `RosePlant_${bIdx + 1}`;
    bush.position.set(...cfg.pos);
    bush.rotation.y = cfg.rotY;
    bush.scale.setScalar(cfg.scale);

    const canes = [
      { leanX: 0.04, leanZ: -0.03, height: 0.27, type: 'flower', radius: 0.0052 },
      { leanX: -0.07, leanZ: 0.05, height: 0.23, type: 'flower', radius: 0.0046 },
      { leanX: 0.08, leanZ: 0.06, height: 0.21, type: 'bud', radius: 0.0042 },
      { leanX: -0.04, leanZ: -0.07, height: 0.19, type: 'bud', radius: 0.004 },
    ];

    canes.forEach((caneCfg, cIdx) => {
      const cane = new THREE.Group();
      cane.position.set(0, -0.015, 0);
      cane.rotation.z = -caneCfg.leanX * 2.1;
      cane.rotation.x = caneCfg.leanZ * 2.1;

      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(caneCfg.radius * 0.72, caneCfg.radius, caneCfg.height, 8),
        mats.stem
      );
      stem.position.y = caneCfg.height * 0.5;
      stem.castShadow = true;
      cane.add(stem);

      const thorns = [];
      for (let t = 0; t < 3; t += 1) {
        const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.0018, 0.0065, 5), mats.thorn);
        const ty = caneCfg.height * (0.28 + t * 0.22);
        const ta = t * 2.2 + cIdx;
        thorn.position.set(Math.cos(ta) * caneCfg.radius, ty, Math.sin(ta) * caneCfg.radius);
        thorn.rotation.z = -Math.cos(ta) * 1.1;
        thorn.rotation.x = Math.sin(ta) * 1.1;
        cane.add(thorn);
        thorns.push({ node: thorn, emergeAt: 0.22 + t * 0.08 });
      }

      const leaves = [];
      for (let l = 0; l < 3; l += 1) {
        const leafBranch = buildCompoundLeafBranch(leafGeom, mats);
        leafBranch.position.y = caneCfg.height * (0.32 + l * 0.22);
        leafBranch.rotation.y = cIdx * 1.3 + l * 2.15;
        leafBranch.rotation.x = -0.25;
        cane.add(leafBranch);
        leaves.push({
          node: leafBranch,
          emergeAt: l === 0 ? 0.0 : 0.16 + l * 0.12,
          fullAt: 0.25 + l * 0.16,
        });
      }

      let crown;
      if (caneCfg.type === 'flower') {
        const budNode = buildRoseBud(mats);
        budNode.position.y = caneCfg.height;
        budNode.rotation.x = 0.12;
        cane.add(budNode);

        const { group: bloomGroup, petals } = buildOpenRoseFlower(petalGeom, mats);
        bloomGroup.position.y = caneCfg.height;
        bloomGroup.rotation.x = 0.12;
        cane.add(bloomGroup);

        crown = { type: 'flower', budNode, bloomGroup, petals };
      } else {
        const budNode = buildRoseBud(mats);
        budNode.position.y = caneCfg.height;
        budNode.rotation.x = 0.12;
        cane.add(budNode);

        crown = { type: 'bud', budNode };
      }

      growthNodes.push({ cane, leaves, thorns, crown });
      swayNodes.push({
        node: cane,
        baseRotX: cane.rotation.x,
        baseRotZ: cane.rotation.z,
        phase: bIdx * 1.4 + cIdx * 0.85,
      });

      bush.add(cane);
    });

    garden.add(bush);
  });

  const roseData = { group: garden, swayNodes, growthNodes };
  applyRealLifeRoseGrowth(roseData, 1.0);
  return roseData;
}
