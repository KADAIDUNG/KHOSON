/* AAA 3D Digital Twin — Kho Vật Tư (Three.js r146) */
(function () {
  "use strict";

  const ZONE_META = {
    "Sơn": {
      color: 0xef805a,
      hex: "#ef805a",
      emissive: 0x8f2c10,
      label: "KHU SƠN",
      x: -11.5,
      codes: ["11000", "11001", "11020"]
    },
    "VLH": {
      color: 0x8cc87d,
      hex: "#8cc87d",
      emissive: 0x265920,
      label: "KHU VẬT LIỆU HÀN",
      x: 0,
      codes: ["11013", "11012", "11010"]
    },
    "Khí": {
      color: 0x5ec2df,
      hex: "#5ec2df",
      emissive: 0x114f66,
      label: "KHU KHÍ & NHIÊN LIỆU",
      x: 11.5,
      codes: ["11011", "23000"]
    }
  };

  const CODE_NAMES = {
    "11000": "Sơn",
    "11001": "Dung môi, hóa chất",
    "11020": "Hóa chất làm sạch",
    "11013": "Thuốc hàn",
    "11012": "Dây hàn",
    "11010": "Que hàn",
    "11011": "Khí công nghiệp",
    "23000": "Nhiên liệu"
  };

  const BAY_LAYOUT = [
    { code: "11000", zone: "Sơn", x: -11.5, z: -8.5 },
    { code: "11001", zone: "Sơn", x: -11.5, z: -1.5 },
    { code: "11020", zone: "Sơn", x: -11.5, z: 5.5 },
    { code: "11013", zone: "VLH", x: 0, z: -8.5 },
    { code: "11012", zone: "VLH", x: 0, z: -1.5 },
    { code: "11010", zone: "VLH", x: 0, z: 5.5 },
    { code: "11011", zone: "Khí", x: 11.5, z: -5.5 },
    { code: "23000", zone: "Khí", x: 11.5, z: 3.0 }
  ];

  const CAMERA_PRESETS = {
    overview: { pos: [24, 19, 27], target: [0, 2.2, 0.5] },
    son: { pos: [-21, 9.5, 11], target: [-11.5, 2.5, -1.5] },
    vlh: { pos: [-9, 10, 14], target: [0, 2.5, -1.5] },
    khi: { pos: [21, 9.5, 11], target: [11.5, 2.5, -1.2] },
    projects: { pos: [0, 12.5, 26], target: [0, 2.0, 11.5] }
  };

  const numFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

  let initialized = false;
  let visible = false;
  let rafId = 0;
  let clock = null;
  const isMobile = window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 820;

  let container, canvasWrap, tooltipEl, inspectorEl, inspectorBodyEl, inspectorTitleEl, inspectorZoneEl;
  let scene, camera, renderer;
  let bayObjects = new Map();
  let interactiveMeshes = [];
  let dynamicGroup = null;
  let flowGroup = null;
  let dustPoints = null;
  let overheadLights = [];
  let flowParticles = [];
  let beaconMeshes = [];

  let latestData = { stock: [], inbound: [], filtered: [], errors: 0 };
  let bayStats = new Map();
  let topProjects = [];

  let xrayMode = false;
  let autoTour = true;
  let selectedCode = "";
  let hoveredCode = "";

  // Smooth damped spherical camera controller
  const camState = {
    target: null,
    desiredTarget: null,
    spherical: { radius: 38, theta: 0.72, phi: 1.02 },
    desiredSpherical: { radius: 38, theta: 0.72, phi: 1.02 },
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    pointerDownX: 0,
    pointerDownY: 0
  };

  function getGroupCode(rawGroup) {
    const m = String(rawGroup || "").trim().match(/^(\d{5})/);
    return m ? m[1] : "";
  }

  function createEnvironmentMap(rendererInstance) {
    const pmrem = new THREE.PMREMGenerator(rendererInstance);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x091014);

    // Overhead bright industrial light strips for metallic reflections
    const stripGeo = new THREE.PlaneGeometry(18, 2.2);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff, side: THREE.DoubleSide });
    [-10, 0, 10].forEach((x) => {
      const m = new THREE.Mesh(stripGeo, stripMat);
      m.position.set(x, 12, 0);
      m.rotation.x = Math.PI / 2;
      envScene.add(m);
    });

    // Warm & cool accent bounce panels
    const warmPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7b4a, side: THREE.DoubleSide })
    );
    warmPanel.position.set(-18, 5, 0);
    warmPanel.rotation.y = Math.PI / 2;
    envScene.add(warmPanel);

    const coolPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshBasicMaterial({ color: 0x3ea8c9, side: THREE.DoubleSide })
    );
    coolPanel.position.set(18, 5, 0);
    coolPanel.rotation.y = -Math.PI / 2;
    envScene.add(coolPanel);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function createFloorTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");

    // Dark brushed industrial epoxy base
    ctx.fillStyle = "#11191d";
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle concrete noise
    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const v = 16 + Math.floor(Math.random() * 18);
      ctx.fillStyle = `rgba(${v + 4}, ${v + 12}, ${v + 14}, 0.25)`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Concrete slab grid seams
    ctx.strokeStyle = "rgba(130, 165, 175, 0.09)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 1024);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(1024, i);
      ctx.stroke();
    }

    // Safety yellow aisle lanes
    ctx.strokeStyle = "rgba(235, 178, 62, 0.42)";
    ctx.lineWidth = 5;
    ctx.setLineDash([22, 16]);
    [328, 696].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, 760);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Loading dock hazard stripe across front
    ctx.fillStyle = "rgba(235, 178, 62, 0.14)";
    ctx.fillRect(70, 770, 884, 16);
    ctx.strokeStyle = "rgba(235, 178, 62, 0.5)";
    ctx.lineWidth = 3;
    ctx.strokeRect(70, 770, 884, 16);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createSignSprite(title, subtitle, accentHex, highlight) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 176;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, 512, 176);

    // Glass card background
    ctx.fillStyle = highlight ? "rgba(24, 38, 42, 0.94)" : "rgba(12, 20, 24, 0.84)";
    roundRect(ctx, 10, 10, 492, 156, 16);
    ctx.fill();

    // Glowing border
    ctx.strokeStyle = highlight ? "#ffffff" : accentHex;
    ctx.lineWidth = highlight ? 5 : 3;
    roundRect(ctx, 10, 10, 492, 156, 16);
    ctx.stroke();

    // Accent bar
    ctx.fillStyle = accentHex;
    ctx.fillRect(28, 30, 10, 116);

    // Title
    ctx.fillStyle = "#f4f7f5";
    ctx.font = "700 34px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(title, 54, 78);

    // Subtitle
    ctx.fillStyle = accentHex;
    ctx.font = "600 27px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(subtitle, 54, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(5.4, 1.85, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  function createZoneFloorDecal(text, hex) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 128);
    ctx.strokeStyle = hex;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 12, 496, 104);
    ctx.fillStyle = hex;
    ctx.globalAlpha = 0.85;
    ctx.font = "800 40px 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 66);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 2.1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function buildWarehouseArchitecture() {
    // Main epoxy floor
    const floorMat = new THREE.MeshStandardMaterial({
      map: createFloorTexture(),
      roughness: 0.34,
      metalness: 0.38
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(46, 42), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Subtle outer dark horizon plane
    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: 0x070d10, roughness: 0.9, metalness: 0.1 })
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.04;
    scene.add(outerFloor);

    // Industrial steel frame columns & roof trusses
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x26343b,
      roughness: 0.42,
      metalness: 0.82
    });
    const colGeo = new THREE.BoxGeometry(0.55, 13, 0.55);
    const beamGeo = new THREE.BoxGeometry(38, 0.45, 0.45);

    [-18.5, 18.5].forEach((x) => {
      [-14, -4.5, 5, 14.5].forEach((z) => {
        const col = new THREE.Mesh(colGeo, steelMat);
        col.position.set(x, 6.5, z);
        col.castShadow = true;
        col.receiveShadow = true;
        scene.add(col);
      });
    });

    [-14, -4.5, 5, 14.5].forEach((z) => {
      const beam = new THREE.Mesh(beamGeo, steelMat);
      beam.position.set(0, 12.8, z);
      scene.add(beam);
    });

    // High-bay suspended LED light fixtures
    const fixtureMat = new THREE.MeshStandardMaterial({ color: 0x1b262c, metalness: 0.8, roughness: 0.3 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff });

    [-11.5, 0, 11.5].forEach((x) => {
      [-6, 3.5].forEach((z) => {
        const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.7), fixtureMat);
        body.position.set(x, 12.1, z);
        scene.add(body);

        const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.45), glowMat);
        strip.position.set(x, 11.98, z);
        strip.rotation.x = Math.PI / 2;
        scene.add(strip);
      });
    });

    // Zone floor decals & glowing boundary strips
    Object.values(ZONE_META).forEach((z) => {
      const decal = createZoneFloorDecal(z.label, z.hex);
      decal.position.set(z.x, 0.03, 10.1);
      scene.add(decal);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(8.8, 0.06, 0.14),
        new THREE.MeshBasicMaterial({ color: z.color })
      );
      strip.position.set(z.x, 0.03, -12.4);
      scene.add(strip);
    });

    // Ambient floating dust motes catching light
    const dustCount = isMobile ? 70 : 260;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 40;
      positions[i * 3 + 1] = 0.6 + Math.random() * 11;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 32;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xa8d8e6,
      size: 0.11,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);
  }

  function setupLighting() {
    const hemi = new THREE.HemisphereLight(0xaad2e6, 0x182124, 0.65);
    scene.add(hemi);

    // Hero directional light casting crisp soft shadows
    const dir = new THREE.DirectionalLight(0xfff4e6, isMobile ? 1.5 : 1.35);
    dir.position.set(16, 28, 18);
    if (!isMobile) {
      dir.castShadow = true;
      dir.shadow.mapSize.width = 2048;
      dir.shadow.mapSize.height = 2048;
      dir.shadow.camera.near = 4;
      dir.shadow.camera.far = 75;
      dir.shadow.camera.left = -24;
      dir.shadow.camera.right = 24;
      dir.shadow.camera.top = 24;
      dir.shadow.camera.bottom = -24;
      dir.shadow.bias = -0.0005;
    }
    scene.add(dir);

    // Zone accent point lights for AAA dramatic color grading
    const zoneLights = [
      { color: 0xff8654, x: -11.5, z: -2, intensity: 1.6 },
      { color: 0x8cd97c, x: 0, z: -2, intensity: 1.4 },
      { color: 0x54ccf0, x: 11.5, z: -2, intensity: 1.6 },
      { color: 0xf4c26b, x: 0, z: 14, intensity: 1.1 }
    ];
    overheadLights = zoneLights.map((cfg) => {
      const l = new THREE.PointLight(cfg.color, cfg.intensity, 28, 1.5);
      l.position.set(cfg.x, 9.5, cfg.z);
      scene.add(l);
      return l;
    });
  }

  function buildRackFrame(width, height, depth, accentColor, isXray) {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: isXray ? accentColor : 0x2c3b42,
      emissive: isXray ? accentColor : 0x000000,
      emissiveIntensity: isXray ? 0.35 : 0,
      roughness: 0.45,
      metalness: 0.78,
      transparent: isXray,
      opacity: isXray ? 0.45 : 1,
      wireframe: isXray
    });

    const postGeo = new THREE.BoxGeometry(0.18, height, 0.18);
    [-width / 2, width / 2].forEach((px) => {
      [-depth / 2, depth / 2].forEach((pz) => {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(px, height / 2, pz);
        post.castShadow = !isXray;
        group.add(post);
      });
    });

    // Shelf beams (3 tiers)
    const beamMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: isXray ? 0.65 : 0.18,
      roughness: 0.38,
      metalness: 0.65
    });
    [0.25, 2.25, 4.25].forEach((y) => {
      [-depth / 2, depth / 2].forEach((pz) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.13, 0.14), beamMat);
        b.position.set(0, y, pz);
        group.add(b);
      });
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.15, 0.06, depth - 0.15),
        new THREE.MeshStandardMaterial({
          color: 0x1b2428,
          roughness: 0.75,
          metalness: 0.3,
          transparent: isXray,
          opacity: isXray ? 0.25 : 1
        })
      );
      deck.position.set(0, y + 0.04, 0);
      deck.receiveShadow = !isXray;
      group.add(deck);
    });

    // Glowing base platform
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.8, 0.12, depth + 0.8),
      new THREE.MeshStandardMaterial({
        color: 0x162025,
        roughness: 0.5,
        metalness: 0.5
      })
    );
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    group.add(pad);

    return group;
  }

  function heatColor(ratio) {
    const c = new THREE.Color();
    if (ratio < 0.33) c.setHSL(0.55 - ratio * 0.4, 0.85, 0.52);
    else if (ratio < 0.66) c.setHSL(0.42 - (ratio - 0.33) * 0.9, 0.9, 0.54);
    else c.setHSL(0.12 - (ratio - 0.66) * 0.32, 0.95, 0.54);
    return c;
  }

  function populateBayCargo(bayGroup, layout, stat, maxTotal, isXray) {
    const zoneCfg = ZONE_META[layout.zone];
    const ratio = maxTotal > 0 ? Math.min(1, Math.max(0.08, stat.totalQty / maxTotal)) : 0.12;
    const itemColor = isXray ? heatColor(ratio) : new THREE.Color(zoneCfg.color);

    const cargoMat = new THREE.MeshStandardMaterial({
      color: itemColor,
      emissive: isXray ? itemColor : new THREE.Color(zoneCfg.emissive),
      emissiveIntensity: isXray ? 0.55 + ratio * 0.65 : 0.14,
      roughness: layout.zone === "VLH" ? 0.55 : 0.26,
      metalness: layout.zone === "VLH" ? 0.35 : 0.78,
      transparent: isXray,
      opacity: isXray ? 0.82 : 1
    });

    const metalTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd4dfe4,
      roughness: 0.22,
      metalness: 0.92
    });

    // Determine how many visual units to stack (between 2 and 18) based on live stock
    const fillCount = stat.skuCount === 0 ? 0 : Math.max(2, Math.min(isMobile ? 12 : 18, Math.round(2 + ratio * (isMobile ? 10 : 16))));
    const seg = isMobile ? 10 : 20;

    if (layout.zone === "Sơn") {
      // Metallic Paint Drums (thùng phuy)
      const drumGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.28, seg);
      const rimGeo = isMobile ? null : new THREE.TorusGeometry(0.42, 0.035, 8, seg);
      const cols = 6;
      for (let i = 0; i < fillCount; i++) {
        const tier = Math.floor(i / cols);
        const slot = i % cols;
        const cx = -2.45 + (slot % 3) * 2.45 + (slot >= 3 ? 0.85 : -0.45);
        const cz = slot >= 3 ? 0.78 : -0.78;
        const cy = 0.95 + tier * 2.0;

        const drum = new THREE.Mesh(drumGeo, cargoMat);
        drum.position.set(cx, cy, cz);
        drum.castShadow = !isXray && !isMobile;
        drum.receiveShadow = !isXray && !isMobile;
        bayGroup.add(drum);

        if (rimGeo) {
          const rim = new THREE.Mesh(rimGeo, metalTrimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(cx, cy + 0.62, cz);
          bayGroup.add(rim);
        }
      }
    } else if (layout.zone === "VLH") {
      // Industrial Welding Crates & Wire Spools
      const crateGeo = new THREE.BoxGeometry(1.18, 1.05, 1.18);
      const spoolGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, seg);
      const cols = 6;
      for (let i = 0; i < fillCount; i++) {
        const tier = Math.floor(i / cols);
        const slot = i % cols;
        const cx = -2.3 + (slot % 3) * 2.3;
        const cz = slot >= 3 ? 0.78 : -0.78;
        const cy = 0.86 + tier * 2.0;

        if (layout.code === "11012") {
          // Welding wire spools
          const spool = new THREE.Mesh(spoolGeo, cargoMat);
          spool.position.set(cx, cy, cz);
          spool.castShadow = !isXray && !isMobile;
          bayGroup.add(spool);
          const spool2 = new THREE.Mesh(spoolGeo, metalTrimMat);
          spool2.position.set(cx, cy + 0.34, cz);
          bayGroup.add(spool2);
        } else {
          const crate = new THREE.Mesh(crateGeo, cargoMat);
          crate.position.set(cx, cy, cz);
          crate.castShadow = !isXray && !isMobile;
          crate.receiveShadow = !isXray && !isMobile;
          bayGroup.add(crate);
        }
      }
    } else if (layout.code === "11011") {
      // High-pressure Gas Cylinders in steel safety bay
      const bodyGeo = new THREE.CylinderGeometry(0.26, 0.26, 1.75, seg);
      const domeGeo = new THREE.SphereGeometry(0.26, seg, isMobile ? 6 : 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const valveGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.22, 8);
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6b64c, metalness: 0.9, roughness: 0.25 });

      const count = Math.min(isMobile ? 12 : 20, fillCount + 2);
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / 5);
        const col = i % 5;
        const cx = -2.4 + col * 1.2;
        const cz = -1.25 + row * 0.85;
        const cy = 1.2;

        const cyl = new THREE.Mesh(bodyGeo, cargoMat);
        cyl.position.set(cx, cy, cz);
        cyl.castShadow = !isXray && !isMobile;
        bayGroup.add(cyl);

        const dome = new THREE.Mesh(domeGeo, cargoMat);
        dome.position.set(cx, cy + 0.87, cz);
        bayGroup.add(dome);

        const valve = new THREE.Mesh(valveGeo, brassMat);
        valve.position.set(cx, cy + 1.18, cz);
        bayGroup.add(valve);
      }
    } else {
      // 23000 - Horizontal Industrial Fuel Tanks on steel cradles
      const tankCount = Math.max(1, Math.min(3, Math.ceil(ratio * 3)));
      const tankGeo = new THREE.CylinderGeometry(0.95, 0.95, 5.2, isMobile ? 14 : 24);
      for (let i = 0; i < tankCount; i++) {
        const tank = new THREE.Mesh(tankGeo, cargoMat);
        tank.rotation.z = Math.PI / 2;
        tank.position.set(0, 1.45 + (i === 2 ? 2.1 : 0), i === 2 ? 0 : (i === 0 ? -0.95 : 0.95));
        tank.castShadow = !isXray && !isMobile;
        tank.receiveShadow = !isXray && !isMobile;
        bayGroup.add(tank);

        // Glowing fuel gauge ring
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.97, 0.05, 8, isMobile ? 14 : 24),
          new THREE.MeshBasicMaterial({ color: 0x7ef2ff })
        );
        ring.rotation.y = Math.PI / 2;
        ring.position.copy(tank.position);
        bayGroup.add(ring);
      }
    }
  }

  function rebuildDynamicScene() {
    if (!scene) return;

    if (dynamicGroup) scene.remove(dynamicGroup);
    if (flowGroup) scene.remove(flowGroup);
    dynamicGroup = new THREE.Group();
    flowGroup = new THREE.Group();
    bayObjects.clear();
    interactiveMeshes = [];
    flowParticles = [];
    beaconMeshes = [];

    // Compute max stock across bays for proportional visual scaling
    let maxTotal = 0;
    bayStats.forEach((s) => { if (s.totalQty > maxTotal) maxTotal = s.totalQty; });

    BAY_LAYOUT.forEach((layout) => {
      const stat = bayStats.get(layout.code) || {
        code: layout.code,
        name: CODE_NAMES[layout.code] || layout.code,
        zone: layout.zone,
        totalQty: 0,
        skuCount: 0,
        units: new Map(),
        items: []
      };
      const zoneCfg = ZONE_META[layout.zone];
      const bayGroup = new THREE.Group();
      bayGroup.position.set(layout.x, 0, layout.z);

      const width = 6.8;
      const depth = layout.code === "23000" ? 4.2 : 3.4;
      const height = layout.zone === "Khí" ? 4.4 : 6.1;

      if (layout.zone !== "Khí") {
        bayGroup.add(buildRackFrame(width, height, depth, zoneCfg.color, xrayMode));
      } else {
        // Safety platform & perimeter rail for Gas / Fuel
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.8, 0.22, depth + 0.8),
          new THREE.MeshStandardMaterial({ color: 0x16242b, roughness: 0.45, metalness: 0.6 })
        );
        pad.position.y = 0.11;
        pad.receiveShadow = true;
        bayGroup.add(pad);

        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.9, 0.08, depth + 0.9),
          new THREE.MeshBasicMaterial({ color: zoneCfg.color, wireframe: true })
        );
        rail.position.y = 0.25;
        bayGroup.add(rail);
      }

      populateBayCargo(bayGroup, layout, stat, maxTotal, xrayMode);

      // Selection / hover glowing floor halo
      const isSelected = selectedCode === layout.code;
      const haloMat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xffffff : zoneCfg.color,
        transparent: true,
        opacity: isSelected ? 0.55 : 0.18,
        side: THREE.DoubleSide
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(3.8, 4.15, 32), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.05;
      bayGroup.add(halo);

      // Pulsing status beacon on top corner
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 12),
        new THREE.MeshBasicMaterial({ color: stat.skuCount > 0 ? zoneCfg.color : 0xd64c42 })
      );
      beacon.position.set(width / 2, height + 0.25, depth / 2);
      bayGroup.add(beacon);
      beaconMeshes.push(beacon);

      // Floating holographic label
      const unitSummary = stat.units.size === 1
        ? `${numFmt.format([...stat.units.values()][0])} ${[...stat.units.keys()][0]}`
        : `${numFmt.format(stat.totalQty)} · ${stat.skuCount} mã`;
      const sprite = createSignSprite(
        `${layout.code} · ${CODE_NAMES[layout.code]}`,
        stat.skuCount > 0 ? unitSummary : "Chưa có tồn theo bộ lọc",
        zoneCfg.hex,
        isSelected
      );
      sprite.position.set(0, height + 1.55, 0);
      bayGroup.add(sprite);

      // Invisible hit-box for smooth raycasting
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.8, height + 1.2, depth + 0.8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitBox.position.y = (height + 1.2) / 2;
      hitBox.userData = { code: layout.code, zone: layout.zone };
      bayGroup.add(hitBox);
      interactiveMeshes.push(hitBox);

      dynamicGroup.add(bayGroup);
      bayObjects.set(layout.code, { group: bayGroup, halo, layout, stat });
    });

    // Build Outbound Project Loading Dock & Luminous Flow Arcs
    buildProjectFlowDock();

    scene.add(dynamicGroup);
    scene.add(flowGroup);
  }

  function buildProjectFlowDock() {
    const projects = topProjects.slice(0, 4);
    if (!projects.length) return;

    const spacing = 8.4;
    const startX = -((projects.length - 1) * spacing) / 2;
    const maxOut = Math.max(...projects.map((p) => p.qty), 1);

    projects.forEach((proj, idx) => {
      const px = startX + idx * spacing;
      const pz = 15.2;
      const ratio = Math.max(0.25, proj.qty / maxOut);

      // Glowing holographic project station pad
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 2.0, 0.28, 24),
        new THREE.MeshStandardMaterial({
          color: 0x1a2830,
          emissive: 0x164a5e,
          emissiveIntensity: 0.45,
          metalness: 0.8,
          roughness: 0.25
        })
      );
      pad.position.set(px, 0.14, pz);
      flowGroup.add(pad);

      // Holographic vertical data pillar
      const pillarH = 1.2 + ratio * 3.2;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.72, pillarH, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xf4a259,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide
        })
      );
      pillar.position.set(px, 0.28 + pillarH / 2, pz);
      flowGroup.add(pillar);

      const shortName = proj.name.length > 20 ? `${proj.name.slice(0, 19)}…` : proj.name;
      const label = createSignSprite(shortName, `Xuất: ${numFmt.format(proj.qty)}`, "#f4b860", false);
      label.scale.set(4.6, 1.55, 1);
      label.position.set(px, pillarH + 1.55, pz);
      flowGroup.add(label);

      // Curved luminous flow arc from main source zone to this project station
      const srcZone = ZONE_META[proj.topZone] || ZONE_META["Sơn"];
      const startVec = new THREE.Vector3(srcZone.x, 3.2, 5.5);
      const midVec = new THREE.Vector3((srcZone.x + px) / 2, 6.5 + idx * 0.7, 10.6);
      const endVec = new THREE.Vector3(px, 1.2, pz);
      const curve = new THREE.QuadraticBezierCurve3(startVec, midVec, endVec);

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 32, 0.055 + ratio * 0.05, 8, false),
        new THREE.MeshBasicMaterial({
          color: srcZone.color,
          transparent: true,
          opacity: 0.45
        })
      );
      flowGroup.add(tube);

      // Animated energy orbs flowing along the arc
      for (let k = 0; k < 3; k++) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        flowGroup.add(orb);
        flowParticles.push({
          mesh: orb,
          curve,
          t: k / 3,
          speed: 0.22 + ratio * 0.28
        });
      }
    });
  }

  function computeBayStats(data) {
    bayStats.clear();
    BAY_LAYOUT.forEach((b) => {
      bayStats.set(b.code, {
        code: b.code,
        name: CODE_NAMES[b.code] || b.code,
        zone: b.zone,
        totalQty: 0,
        skuCount: 0,
        units: new Map(),
        itemsMap: new Map(),
        items: []
      });
    });

    const stockRows = (data.filtered || []).filter((x) => x.type === "Tồn kho");
    for (const row of stockRows) {
      const code = getGroupCode(row.group);
      const stat = bayStats.get(code);
      if (!stat) continue;
      const unit = String(row.unit || "").trim() || "Không rõ";
      const displayUnit = /^t[aấ]n$/i.test(unit) ? "kg" : unit;
      const displayQty = /^t[aấ]n$/i.test(unit) ? row.qty * 1000 : row.qty;

      stat.totalQty += Math.abs(row.qty);
      stat.units.set(displayUnit, (stat.units.get(displayUnit) || 0) + displayQty);

      const matKey = `${row.material || "—"}||${displayUnit}`;
      const existing = stat.itemsMap.get(matKey) || {
        material: row.material || "—",
        description: row.description || "",
        qty: 0,
        unit: displayUnit
      };
      existing.qty += displayQty;
      stat.itemsMap.set(matKey, existing);
    }

    bayStats.forEach((stat) => {
      stat.items = [...stat.itemsMap.values()].sort((a, b) => b.qty - a.qty);
      stat.skuCount = stat.items.length;
    });

    // Compute top outbound projects from inbound sheet (negative qty, excluding transfers)
    const projMap = new Map();
    const inboundRows = (data.filtered || []).filter((x) => x.type === "Nhập kho" && x.qty < 0);
    for (const row of inboundRows) {
      const moveText = String(row.movement || "").toLowerCase();
      if (moveText.includes("chuyển tồn") || moveText.includes("chuyển batch")) continue;
      const proj = String(row.project || "").trim();
      if (!proj) continue;
      const entry = projMap.get(proj) || { name: proj, qty: 0, zones: {} };
      const q = Math.abs(row.qty);
      entry.qty += q;
      entry.zones[row.businessGroup] = (entry.zones[row.businessGroup] || 0) + q;
      projMap.set(proj, entry);
    }
    topProjects = [...projMap.values()]
      .map((p) => {
        const topZone = Object.entries(p.zones).sort((a, b) => b[1] - a[1])[0]?.[0] || "Sơn";
        return { name: p.name, qty: p.qty, topZone };
      })
      .sort((a, b) => b.qty - a.qty);
  }

  function flyTo(posArr, targetArr) {
    const target = new THREE.Vector3(targetArr[0], targetArr[1], targetArr[2]);
    const pos = new THREE.Vector3(posArr[0], posArr[1], posArr[2]);
    const offset = pos.clone().sub(target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    camState.desiredTarget.copy(target);
    camState.desiredSpherical.radius = sph.radius;
    camState.desiredSpherical.theta = sph.theta;
    camState.desiredSpherical.phi = sph.phi;
  }

  function updateInspector(code) {
    selectedCode = code || "";
    if (!inspectorEl) return;

    if (!selectedCode || !bayStats.has(selectedCode)) {
      inspectorEl.hidden = true;
      return;
    }

    const stat = bayStats.get(selectedCode);
    const zoneCfg = ZONE_META[stat.zone];
    inspectorZoneEl.textContent = `${zoneCfg.label} · MÃ ${stat.code}`;
    inspectorZoneEl.style.color = zoneCfg.hex;
    inspectorTitleEl.textContent = stat.name;

    const unitBadges = [...stat.units.entries()]
      .map(([u, q]) => `<span class="hud-chip"><strong>${numFmt.format(q)}</strong> ${u}</span>`)
      .join("") || `<span class="hud-chip">Không có tồn</span>`;

    const topRows = stat.items.slice(0, 8).map((item) => `
      <div class="hud-item-row">
        <div>
          <strong>${escapeHtml(item.material)}</strong>
          <small>${escapeHtml(item.description || "Không có mô tả")}</small>
        </div>
        <span>${numFmt.format(item.qty)} ${escapeHtml(item.unit)}</span>
      </div>
    `).join("") || `<p class="hud-empty">Không có vật tư nào khớp bộ lọc hiện tại.</p>`;

    inspectorBodyEl.innerHTML = `
      <div class="hud-chips">${unitBadges}</div>
      <div class="hud-section-label">TOP VẬT TƯ TỒN KHO (${stat.skuCount} mã)</div>
      <div class="hud-item-list">${topRows}</div>
      <a class="hud-jump-btn" href="#stock">Mở bảng chi tiết Tồn kho ↗</a>
    `;
    inspectorEl.hidden = false;
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function updateTelemetryBar() {
    const el = document.getElementById("hud3dTelemetry");
    if (!el) return;
    const totalSku = [...bayStats.values()].reduce((s, b) => s + b.skuCount, 0);
    const activeZones = ["Sơn", "VLH", "Khí"].filter((z) =>
      ZONE_META[z].codes.some((c) => (bayStats.get(c)?.skuCount || 0) > 0)
    ).length;
    el.innerHTML = `
      <span><b>${activeZones}/3</b> Phân khu hoạt động</span>
      <span><b>${totalSku}</b> Mã vật tư tồn</span>
      <span><b>${topProjects.length}</b> Dự án xuất kho</span>
      <span><b>${xrayMode ? "X-RAY HEATMAP" : "AAA PBR"}</b> Chế độ hiển thị</span>
    `;
  }

  function setupPointerInteraction() {
    const dom = renderer.domElement;
    dom.style.touchAction = "none";
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const activePointers = new Map();
    let lastPinchDist = 0;
    let lastPinchMidX = 0;
    let lastPinchMidY = 0;
    let hadMultiTouch = false;

    const getPinchMetrics = () => {
      const pts = [...activePointers.values()];
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      return {
        dist: Math.hypot(dx, dy),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2
      };
    };

    dom.addEventListener("pointerdown", (e) => {
      try { dom.setPointerCapture(e.pointerId); } catch {}
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      autoTour = false;
      syncTourButton();

      if (activePointers.size === 1) {
        hadMultiTouch = false;
        camState.dragging = e.pointerType === "touch" || e.button === 0;
        camState.panning = e.pointerType !== "touch" && (e.button === 2 || e.shiftKey);
        camState.lastX = e.clientX;
        camState.lastY = e.clientY;
        camState.pointerDownX = e.clientX;
        camState.pointerDownY = e.clientY;
      } else if (activePointers.size === 2) {
        hadMultiTouch = true;
        camState.dragging = false;
        camState.panning = false;
        const m = getPinchMetrics();
        lastPinchDist = m.dist;
        lastPinchMidX = m.midX;
        lastPinchMidY = m.midY;
      }
    });

    const endPointer = (e, allowTap) => {
      const wasSingle = activePointers.size === 1 && !hadMultiTouch;
      activePointers.delete(e.pointerId);

      if (allowTap && wasSingle && camState.dragging &&
          Math.hypot(e.clientX - camState.pointerDownX, e.clientY - camState.pointerDownY) < 10) {
        const rect = dom.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
          pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObjects(interactiveMeshes, false);
          if (hits.length) {
            const code = hits[0].object.userData.code;
            const obj = bayObjects.get(code);
            if (obj) {
              updateInspector(code);
              rebuildDynamicScene();
              const { x, z } = obj.layout;
              flyTo([x + (x < 0 ? -9 : 9), 8.2, z + 10.5], [x, 2.4, z]);
            }
          }
        }
      }

      if (activePointers.size === 1) {
        const remaining = [...activePointers.values()][0];
        camState.lastX = remaining.x;
        camState.lastY = remaining.y;
        camState.dragging = true;
        camState.panning = false;
      } else if (activePointers.size === 0) {
        camState.dragging = false;
        camState.panning = false;
        hadMultiTouch = false;
      }
    };

    dom.addEventListener("pointerup", (e) => endPointer(e, true));
    dom.addEventListener("pointercancel", (e) => endPointer(e, false));

    dom.addEventListener("pointermove", (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // 2-finger pinch zoom & pan on mobile
      if (activePointers.size === 2) {
        const m = getPinchMetrics();
        if (lastPinchDist > 0) {
          const deltaDist = lastPinchDist - m.dist;
          camState.desiredSpherical.radius = Math.max(11, Math.min(54, camState.desiredSpherical.radius + deltaDist * 0.08));
        }
        const panDx = m.midX - lastPinchMidX;
        const panDy = m.midY - lastPinchMidY;
        camState.desiredTarget.x = Math.max(-18, Math.min(18, camState.desiredTarget.x - panDx * 0.035));
        camState.desiredTarget.z = Math.max(-14, Math.min(18, camState.desiredTarget.z - panDy * 0.035));
        lastPinchDist = m.dist;
        lastPinchMidX = m.midX;
        lastPinchMidY = m.midY;
        if (tooltipEl) tooltipEl.hidden = true;
        return;
      }

      if (camState.dragging || camState.panning) {
        const dx = e.clientX - camState.lastX;
        const dy = e.clientY - camState.lastY;
        camState.lastX = e.clientX;
        camState.lastY = e.clientY;

        if (camState.panning) {
          camState.desiredTarget.x = Math.max(-18, Math.min(18, camState.desiredTarget.x - dx * 0.04));
          camState.desiredTarget.z = Math.max(-14, Math.min(18, camState.desiredTarget.z - dy * 0.04));
        } else {
          const sens = e.pointerType === "touch" ? 0.0085 : 0.0065;
          camState.desiredSpherical.theta -= dx * sens;
          camState.desiredSpherical.phi = Math.max(0.28, Math.min(1.42, camState.desiredSpherical.phi - dy * (sens * 0.9)));
        }
        if (tooltipEl) tooltipEl.hidden = true;
        return;
      }

      // Skip hover raycast on touch devices for smooth FPS
      if (e.pointerType === "touch" || isMobile) return;

      const rect = dom.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) {
        const code = hits[0].object.userData.code;
        hoveredCode = code;
        dom.style.cursor = "pointer";
        const stat = bayStats.get(code);
        if (stat && tooltipEl) {
          tooltipEl.innerHTML = `<strong>${stat.code} · ${stat.name}</strong><span>${stat.skuCount} mã tồn · Bấm để xem chi tiết</span>`;
          tooltipEl.style.left = `${e.clientX - rect.left + 14}px`;
          tooltipEl.style.top = `${e.clientY - rect.top - 12}px`;
          tooltipEl.hidden = false;
        }
      } else {
        hoveredCode = "";
        dom.style.cursor = "grab";
        if (tooltipEl) tooltipEl.hidden = true;
      }
    });

    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      autoTour = false;
      syncTourButton();
      camState.desiredSpherical.radius = Math.max(11, Math.min(54, camState.desiredSpherical.radius + e.deltaY * 0.025));
    }, { passive: false });

    dom.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function syncTourButton() {
    const btn = document.getElementById("btn3dAutoTour");
    if (btn) btn.classList.toggle("is-active", autoTour);
  }

  function bindToolbarEvents() {
    document.querySelectorAll("[data-cam-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.camPreset;
        const preset = CAMERA_PRESETS[key];
        if (!preset) return;
        autoTour = false;
        syncTourButton();
        flyTo(preset.pos, preset.target);
        document.querySelectorAll("[data-cam-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });

    const tourBtn = document.getElementById("btn3dAutoTour");
    if (tourBtn) {
      tourBtn.addEventListener("click", () => {
        autoTour = !autoTour;
        syncTourButton();
      });
    }

    const xrayBtn = document.getElementById("btn3dXray");
    if (xrayBtn) {
      xrayBtn.addEventListener("click", () => {
        xrayMode = !xrayMode;
        xrayBtn.classList.toggle("is-active", xrayMode);
        xrayBtn.textContent = xrayMode ? "✦ Chế độ AAA PBR" : "◈ X-Ray Heatmap";
        rebuildDynamicScene();
        updateTelemetryBar();
      });
    }

    const fsBtn = document.getElementById("btn3dFullscreen");
    if (fsBtn && container) {
      fsBtn.addEventListener("click", () => {
        if (!document.fullscreenElement) {
          container.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.();
        }
      });
    }

    const closeBtn = document.getElementById("btn3dCloseInspector");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        updateInspector("");
        rebuildDynamicScene();
      });
    }
  }

  function handleResize() {
    if (!renderer || !camera || !canvasWrap) return;
    const w = canvasWrap.clientWidth;
    const h = canvasWrap.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function animate() {
    if (!visible) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.getElapsedTime();

    if (autoTour && !camState.dragging) {
      camState.desiredSpherical.theta += dt * 0.14;
    }

    // Smooth cinematic damping
    const damp = 1 - Math.exp(-5.5 * dt);
    camState.target.lerp(camState.desiredTarget, damp);
    camState.spherical.radius += (camState.desiredSpherical.radius - camState.spherical.radius) * damp;
    camState.spherical.theta += (camState.desiredSpherical.theta - camState.spherical.theta) * damp;
    camState.spherical.phi += (camState.desiredSpherical.phi - camState.spherical.phi) * damp;

    const sph = new THREE.Spherical(camState.spherical.radius, camState.spherical.phi, camState.spherical.theta);
    camera.position.setFromSpherical(sph).add(camState.target);
    camera.lookAt(camState.target);

    // Animate outbound project energy orbs
    for (const p of flowParticles) {
      p.t = (p.t + dt * p.speed) % 1;
      p.curve.getPointAt(p.t, p.mesh.position);
      const s = 0.8 + Math.sin(elapsed * 6 + p.t * 10) * 0.25;
      p.mesh.scale.setScalar(s);
    }

    // Subtle beacon pulse & hover halo boost
    beaconMeshes.forEach((b, i) => {
      const s = 0.85 + Math.sin(elapsed * 3.5 + i) * 0.25;
      b.scale.setScalar(s);
    });
    bayObjects.forEach((obj, code) => {
      const targetOp = code === selectedCode ? 0.65 : (code === hoveredCode ? 0.45 : 0.16);
      obj.halo.material.opacity += (targetOp - obj.halo.material.opacity) * 0.15;
    });

    // Gentle floating warehouse dust
    if (dustPoints) {
      dustPoints.rotation.y = elapsed * 0.015;
    }

    renderer.render(scene, camera);
  }

  function init() {
    if (initialized || typeof window.THREE === "undefined") return;
    container = document.getElementById("warehouse3dStage");
    canvasWrap = document.getElementById("warehouse3dCanvasWrap");
    tooltipEl = document.getElementById("hud3dTooltip");
    inspectorEl = document.getElementById("hud3dInspector");
    inspectorBodyEl = document.getElementById("hud3dInspectorBody");
    inspectorTitleEl = document.getElementById("hud3dInspectorTitle");
    inspectorZoneEl = document.getElementById("hud3dInspectorZone");
    if (!container || !canvasWrap) return;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091115);
    scene.fog = new THREE.FogExp2(0x091115, 0.0145);

    const w = canvasWrap.clientWidth || 960;
    const h = canvasWrap.clientHeight || 620;
    camera = new THREE.PerspectiveCamera(44, w / h, 0.3, 180);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.2 : 2));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = !isMobile;
    if (!isMobile) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputEncoding = THREE.sRGBEncoding;

    canvasWrap.replaceChildren(renderer.domElement);
    scene.environment = createEnvironmentMap(renderer);

    camState.target = new THREE.Vector3(0, 2.2, 0.5);
    camState.desiredTarget = new THREE.Vector3(0, 2.2, 0.5);
    flyTo(CAMERA_PRESETS.overview.pos, CAMERA_PRESETS.overview.target);

    clock = new THREE.Clock();
    buildWarehouseArchitecture();
    setupLighting();
    setupPointerInteraction();
    bindToolbarEvents();
    window.addEventListener("resize", handleResize);
    document.addEventListener("fullscreenchange", () => setTimeout(handleResize, 60));

    initialized = true;
    computeBayStats(latestData);
    rebuildDynamicScene();
    updateTelemetryBar();
  }

  window.Warehouse3D = {
    updateData(data) {
      latestData = data || latestData;
      computeBayStats(latestData);
      if (initialized) {
        rebuildDynamicScene();
        updateTelemetryBar();
        if (selectedCode) updateInspector(selectedCode);
      }
    },
    setVisible(isVisible) {
      visible = Boolean(isVisible);
      if (visible) {
        if (!initialized) init();
        requestAnimationFrame(() => {
          handleResize();
          if (clock) clock.getDelta();
          if (!rafId && initialized) animate();
        });
      }
    }
  };
})();
