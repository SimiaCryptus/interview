/**
 * 3D Workbench Model — Cognotik Interview
 * A precision-machined studio interview console: angled slate questionnaire
 * lectern with illuminated choice bars & active selection indicator, paired
 * with a brass-yoke broadcast microphone, animated speech waveform bars, and
 * a sweeping brass response timer dial.
 */
export default function createModel(THREE, opts = {}) {
  const accent = opts.accent ?? 0x58a6ff;
  const group = new THREE.Group();
  group.name = 'InterviewModel';

  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x1a2030,
    metalness: 0.72,
    roughness: 0.32,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x111722,
    metalness: 0.35,
    roughness: 0.45,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca84e,
    metalness: 0.86,
    roughness: 0.22,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.82,
    roughness: 0.26,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.78,
    roughness: 0.2,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: 0xa371f7,
    emissive: 0xa371f7,
    emissiveIntensity: 0.65,
    roughness: 0.22,
  });
  const emeraldMat = new THREE.MeshStandardMaterial({
    color: 0x3fb950,
    emissive: 0x3fb950,
    emissiveIntensity: 0.85,
    roughness: 0.18,
  });

  // Machined console plinth base
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.78), gunmetalMat);
  base.position.set(0, 0.05, 0);
  group.add(base);

  // Brass corner studs
  const studGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.024, 12);
  for (const sx of [-0.52, 0.52]) {
    for (const sz of [-0.33, 0.33]) {
      const stud = new THREE.Mesh(studGeo, brassMat);
      stud.position.set(sx, 0.105, sz);
      group.add(stud);
    }
  }

  // Left-center angled questionnaire lectern
  const lectern = new THREE.Group();
  lectern.position.set(-0.2, 0.42, -0.02);
  lectern.rotation.x = -0.34;
  group.add(lectern);

  // Brass support strut behind lectern
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.06), brassMat);
  strut.position.set(-0.2, 0.24, -0.18);
  strut.rotation.x = 0.25;
  group.add(strut);

  // Slate tablet body + brass frame trim
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.64, 0.05), slateMat);
  lectern.add(tablet);

  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.028, 0.06), brassMat);
  frameTop.position.y = 0.32;
  lectern.add(frameTop);

  const frameBot = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.028, 0.06), brassMat);
  frameBot.position.y = -0.32;
  lectern.add(frameBot);

  // Prompt header bar
  const headerBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.02), accentMat);
  headerBar.position.set(0, 0.21, 0.032);
  lectern.add(headerBar);

  // Three interactive choice rows (radio indicator + text bar)
  const choiceRows = [];
  const rowYs = [0.07, -0.07, -0.21];
  for (let i = 0; i < rowYs.length; i++) {
    const y = rowYs[i];
    const rowGroup = new THREE.Group();
    rowGroup.position.set(0, y, 0.032);

    const radioMat = new THREE.MeshStandardMaterial({
      color: i === 0 ? 0x3fb950 : accent,
      emissive: i === 0 ? 0x3fb950 : accent,
      emissiveIntensity: i === 0 ? 0.9 : 0.35,
      roughness: 0.22,
    });
    const radio = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.022, 16), radioMat);
    radio.rotation.x = Math.PI / 2;
    radio.position.set(-0.18, 0, 0);
    rowGroup.add(radio);

    const barMat = new THREE.MeshStandardMaterial({
      color: i === 0 ? 0xe6edf3 : 0x64748b,
      emissive: i === 0 ? accent : 0x1e293b,
      emissiveIntensity: i === 0 ? 0.35 : 0.1,
      roughness: 0.35,
    });
    const barW = i === 0 ? 0.3 : i === 1 ? 0.24 : 0.27;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.042, 0.018), barMat);
    bar.position.set(-0.1 + barW * 0.5, 0, 0);
    rowGroup.add(bar);

    lectern.add(rowGroup);
    choiceRows.push({ radio, radioMat, barMat });
  }

  // Right-side studio condenser microphone on brass yoke
  const micGroup = new THREE.Group();
  micGroup.position.set(0.32, 0.1, -0.06);
  group.add(micGroup);

  const micFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 20), brassMat);
  micFoot.position.y = 0.02;
  micGroup.add(micFoot);

  const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 14), steelMat);
  micStem.position.y = 0.18;
  micGroup.add(micStem);

  // Brass U-yoke
  const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.024, 0.028), brassMat);
  yokeBase.position.y = 0.33;
  micGroup.add(yokeBase);
  for (const sx of [-0.088, 0.088]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.18, 0.028), brassMat);
    arm.position.set(sx, 0.42, 0);
    micGroup.add(arm);
  }

  // Microphone capsule
  const micHead = new THREE.Group();
  micHead.position.set(0, 0.48, 0);
  micGroup.add(micHead);

  const capsuleBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.064, 0.18, 20),
    gunmetalMat
  );
  micHead.add(capsuleBody);

  const capsuleDome = new THREE.Mesh(new THREE.SphereGeometry(0.068, 20, 12), steelMat);
  capsuleDome.position.y = 0.09;
  micHead.add(capsuleDome);

  // Glowing live-mic ring
  const micRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.011, 10, 24), emeraldMat);
  micRing.rotation.x = Math.PI / 2;
  micRing.position.y = 0.02;
  micHead.add(micRing);

  // 5 Animated vertical voice waveform bars in front of microphone
  const waveBars = [];
  const waveXs = [0.16, 0.24, 0.32, 0.4, 0.48];
  for (let i = 0; i < waveXs.length; i++) {
    const mat = i % 2 === 0 ? accentMat : violetMat;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.26, 0.036), mat);
    bar.position.set(waveXs[i], 0.23, 0.22);
    group.add(bar);
    waveBars.push(bar);
  }

  // Small brass response timer dial on front-left of plinth
  const timerGroup = new THREE.Group();
  timerGroup.position.set(-0.36, 0.12, 0.24);
  group.add(timerGroup);

  const dialBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.098, 0.04, 20), brassMat);
  timerGroup.add(dialBezel);

  const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.044, 20), slateMat);
  timerGroup.add(dialFace);

  const dialHandPivot = new THREE.Group();
  dialHandPivot.position.y = 0.026;
  const dialHand = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.06), emeraldMat);
  dialHand.position.z = -0.022;
  dialHandPivot.add(dialHand);
  timerGroup.add(dialHandPivot);

  return {
    group,
    animate(t, _dt, state = {}) {
      const speed = state.hovered || state.selected ? 2.1 : 0.9;

      // Subtle microphone head nod
      micHead.rotation.x = Math.sin(t * 1.1 * speed) * 0.12;

      // Pulsing speech waveform bars
      for (let i = 0; i < waveBars.length; i++) {
        const phase = t * 3.4 * speed + i * 0.85;
        const level = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(phase));
        waveBars[i].scale.y = level;
        waveBars[i].position.y = 0.1 + 0.13 * level;
      }

      // Sweep response timer hand
      dialHandPivot.rotation.y = -t * 1.1 * speed;

      // Cycle active illuminated choice row on the lectern
      const activeIdx = Math.floor((t * 0.45 * speed) % choiceRows.length);
      for (let i = 0; i < choiceRows.length; i++) {
        const isActive = i === activeIdx;
        choiceRows[i].radioMat.emissiveIntensity = isActive ? 0.95 : 0.25;
        choiceRows[i].barMat.emissiveIntensity = isActive ? 0.42 : 0.08;
        const s = isActive ? 1.15 : 1.0;
        choiceRows[i].radio.scale.set(s, 1, s);
      }
    },
  };
}
