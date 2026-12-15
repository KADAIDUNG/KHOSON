/* AAA 3D Digital Twin — Mặt bằng Kho Vật Tư (Three.js r146)
 * Dựng theo đúng bản vẽ Mặt bằng tầng trệt:
 * - Khu kệ dưới gác lửng: Dãy kệ VLH sát vách sau, Kệ VLH giữa nhà, 2 Kệ ngang, Khu vực hàng lỗi, Máy hút ẩm
 * - Vách ngăn + 2 Cửa trượt ngang + Bảng thông tin
 * - Khu phía trước (Mặt tiền): Cửa phải, Cửa trái, Cầu thang chữ L lên gác lửng, Bàn làm việc
 * - Khu sân ngoài mặt tiền: Khu Khí công nghiệp & Nhiên liệu
 */
(function () {
  "use strict";

  const ZONE_META = {
    "Sơn": {
      color: 0xef805a,
      hex: "#ef805a",
      emissive: 0x8f2c10,
      label: "KHU SƠN & HÓA CHẤT"
    },
    "VLH": {
      color: 0x8cc87d,
      hex: "#8cc87d",
      emissive: 0x265920,
      label: "KHU KỆ ĐỰNG VLH"
    },
    "Khí": {
      color: 0x5ec2df,
      hex: "#5ec2df",
      emissive: 0x114f66,
      label: "KHU KHÍ & NHIÊN LIỆU"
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

  // Bố cục đúng theo bản vẽ mặt bằng tầng trệt với mã kệ A, B, C, D, E:
  // Kho trong nhà CHỈ để Dây hàn (11012) và Thuốc hàn (11013) — không để Sơn hay hóa chất
  // - 2 kệ trong sát vách sau: KỆ A (phải) & KỆ B (trái) — 3 tầng 9 ô (120 hộp/ô)
  // - Đối diện giữa nhà: KỆ C — 3 tầng 9 ô (120 hộp/ô)
  // - 2 kệ ngang hai bên: KỆ D (bên phải) & KỆ E (bên trái)
  // - Bên hông tường (Z > +15.2): Kho Khí & Nhiên liệu
  const BAY_LAYOUT = [
    { id: "A", codes: ["11012"], brandFilter: "HYD", zone: "VLH", x: -10.2, z: -5.2, w: 2.8, d: 9.8, rackType: "vlh9", slotLabel: "KỆ A · Sát vách sau (phải)", displayName: "Dây hàn · Hyundai (HYD)" },
    { id: "B", codes: ["11012"], brandFilter: "KUT", zone: "VLH", x: -10.2, z: 5.2, w: 2.8, d: 9.8, rackType: "vlh9", slotLabel: "KỆ B · Sát vách sau (trái)", displayName: "Dây hàn · Kuang Tai (KUT)" },
    { id: "C", codes: ["11013"], brandFilter: "MAIN", zone: "VLH", x: 0.2, z: 0.0, w: 2.8, d: 10.6, rackType: "vlh9", slotLabel: "KỆ C · Đối diện giữa nhà", displayName: "Thuốc hàn" },
    { id: "D", codes: ["11012"], brandFilter: "OTHER", zone: "VLH", x: -3.6, z: -13.4, w: 8.6, d: 2.4, rackType: "vlh_horiz", slotLabel: "KỆ D · Kệ ngang bên phải", displayName: "Dây hàn · Kim Tuyền & khác" },
    { id: "E", codes: ["11013"], brandFilter: "EXTRA", zone: "VLH", x: -3.6, z: 13.4, w: 8.6, d: 2.4, rackType: "vlh_horiz", slotLabel: "KỆ E · Kệ ngang bên trái", displayName: "Thuốc hàn · Khu E" },
    { id: "KHI", codes: ["11011"], zone: "Khí", x: -5.2, z: 20.2, w: 8.6, d: 5.2, rackType: "gas", slotLabel: "KHO KHÍ · Công nghiệp", displayName: "Khí công nghiệp" },
    { id: "PALLET", codes: ["11012", "11013"], zone: "VLH", x: 5.4, z: 20.2, w: 8.4, d: 5.4, rackType: "pallet", slotLabel: "KHU PALLET · Hàng chờ xếp kệ", displayName: "Pallet chờ xếp kệ" }
  ];

  const CAMERA_PRESETS = {
    overview: { pos: [26, 26, 30], target: [-0.5, 2.0, 4.5] },
    vlh: { pos: [-4.8, 6.2, 16.5], target: [-6.5, 2.2, -2.5] },
    son: { pos: [3.5, 11.5, -21.5], target: [-4.5, 2.0, -10.5] },
    front: { pos: [22, 11.5, 12.5], target: [6.2, 2.4, 2.0] },
    khi: { pos: [14, 12, 34], target: [0.2, 2.0, 20.2] }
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
  let mezzanineGroup = null;
  let dustPoints = null;
  let beaconMeshes = [];
  let infoBoardMesh = null;

  let latestData = { stock: [], inbound: [], filtered: [], errors: 0 };
  let bayStats = new Map();

  let xrayMode = false;
  let showMezzanine = true;
  let autoTour = true;
  let selectedCode = "";
  let selectedCellNum = 0;
  let hoveredCode = "";
  let hoveredCellNum = 0;
  let cellSearchQuery = "";

  const ASSIGN_STORAGE_KEY = "khoson_rack_assignments_v2";
  const INDOOR_RACK_IDS = ["A", "B", "C", "D", "E", "PALLET"];
  const CELL_OPTIONS = [
    { group: "Chưa xếp vào kệ", items: ["PALLET"] },
    { group: "Kệ A (3 tầng · 9 ô)", items: ["A", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"] },
    { group: "Kệ B (3 tầng · 9 ô)", items: ["B", "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9"] },
    { group: "Kệ C (3 tầng · 9 ô)", items: ["C", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"] },
    { group: "Kệ D (2 tầng · 4 ô)", items: ["D", "D1", "D2", "D3", "D4"] },
    { group: "Kệ E (2 tầng · 4 ô)", items: ["E", "E1", "E2", "E3", "E4"] }
  ];
  const VALID_ASSIGN_TARGETS = new Set(CELL_OPTIONS.flatMap((g) => g.items));
  let rackAssignments = {};
  let assignableStockList = [];

  // Quy cách trọng lượng thật: Thuốc hàn (11013) = 15 kg/hộp; Dây hàn (11012) = 25 kg/hộp
  function kgPerBoxForCode(code) {
    return code === "11013" ? 15 : 25;
  }

  function kgToBoxes(kg, code) {
    if (!kg || kg <= 0) return 0;
    return Math.max(1, Math.round(kg / kgPerBoxForCode(code)));
  }

  function parseAssignTarget(target) {
    const t = String(target || "").trim().toUpperCase();
    const mABC = t.match(/^([ABC])([1-9])$/);
    if (mABC) return { bayId: mABC[1], cellNum: Number(mABC[2]), label: t };
    const mDE = t.match(/^([DE])([1-4])$/);
    if (mDE) return { bayId: mDE[1], cellNum: Number(mDE[2]), label: t };
    if (INDOOR_RACK_IDS.includes(t)) return { bayId: t, cellNum: 0, label: t };
    return null;
  }

  // Mapping cellNum (1..9) -> { col (0..2 along Z), tier (0=bottom, 1=mid, 2=top) }
  // Facing the rack from the center aisle:
  // Top->Bottom, Left->Right: 1,2,3 (left col) | 4,5,6 (mid col) | 7,8,9 (right col)
  function cellNumToColTier(rackId, cellNum) {
    const idx = cellNum - 1; // 0..8
    const visualCol = Math.floor(idx / 3); // 0=left, 1=mid, 2=right
    const tier = 2 - (idx % 3); // 0->top(2), 1->mid(1), 2->bottom(0)
    // Kệ A & B face +X (left = +Z = col 2); Kệ C faces -X (left = -Z = col 0)
    const col = rackId === "C" ? visualCol : (2 - visualCol);
    return { col, tier };
  }

  const cellLabelTexCache = new Map();
  function createCellBadgeMesh(text) {
    if (!cellLabelTexCache.has(text)) {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 64;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "rgba(15, 24, 28, 0.92)";
      roundRect(ctx, 4, 4, 120, 56, 10);
      ctx.fill();
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 4;
      roundRect(ctx, 4, 4, 120, 56, 10);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 34px 'Be Vietnam Pro', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 64, 34);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      cellLabelTexCache.set(text, new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    }
    return new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.38), cellLabelTexCache.get(text));
  }

  function loadRackAssignments() {
    try {
      const saved = JSON.parse(localStorage.getItem(ASSIGN_STORAGE_KEY) || "{}");
      if (saved && typeof saved === "object") rackAssignments = saved;
    } catch {
      rackAssignments = {};
    }
  }

  function saveRackAssignments() {
    try {
      localStorage.setItem(ASSIGN_STORAGE_KEY, JSON.stringify(rackAssignments));
    } catch {}
  }

  function defaultBayForRow(code, bKey) {
    if (code === "11012") {
      if (bKey === "HYD") return "A";
      if (bKey === "KUT") return "B";
      return "D";
    }
    if (code === "11013") {
      return (bKey === "KIT" || bKey === "OTHER") ? "E" : "C";
    }
    if (code === "11011") return "KHI";
    return ""; // Nhiên liệu (23000) và Sơn không bố trí ở khu kho này
  }

  function assignKeyForRow(material, bKey) {
    return `${String(material || "").trim()}||${bKey}`;
  }

  loadRackAssignments();

  const VLH_BRANDS = {
    HYD: { code: "HYD", name: "Hyundai", bg: "#174a8c", stripe: "#56a8ff", text: "#ffffff", accent: "#6eb8ff" },
    KUT: { code: "KUT", name: "Kuang Tai", bg: "#b86b11", stripe: "#ffd166", text: "#ffffff", accent: "#ffd166" },
    KIT: { code: "KIT", name: "Kim Tuyền", bg: "#1e7348", stripe: "#7ee8b0", text: "#ffffff", accent: "#7ee8b0" },
    OTHER: { code: "VLH", name: "Khác", bg: "#4e6353", stripe: "#acc595", text: "#f4f7f2", accent: "#acc595" }
  };
  const brandMatCache = new Map();

  function detectVlhBrand(batch) {
    const b = String(batch || "").toUpperCase();
    if (b.includes("HYD")) return "HYD";
    if (b.includes("KUT")) return "KUT";
    if (b.includes("KIT")) return "KIT";
    return "OTHER";
  }

  function getBrandBoxMaterial(brandKey, typeLabel) {
    const cacheKey = `${brandKey}||${typeLabel}`;
    if (brandMatCache.has(cacheKey)) return brandMatCache.get(cacheKey);
    const brand = VLH_BRANDS[brandKey] || VLH_BRANDS.OTHER;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");

    // Cardboard / industrial carton base
    ctx.fillStyle = brand.bg;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle carton border & packing tape
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = brand.stripe;
    ctx.fillRect(0, 46, 512, 18);
    ctx.fillRect(0, 456, 512, 16);

    // White shipping label box
    ctx.fillStyle = "rgba(255,255,255,0.93)";
    roundRect(ctx, 34, 96, 444, 210, 14);
    ctx.fill();

    // Brand name
    ctx.fillStyle = brand.bg;
    ctx.font = "800 58px 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(brand.name.toUpperCase(), 256, 178);

    // Sub-badge (HYD / KUT / KIT + product type)
    ctx.fillStyle = "#2b3834";
    ctx.font = "700 32px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(`${brand.code} · ${typeLabel}`, 256, 240);

    // Barcode lines at bottom of label
    ctx.fillStyle = "#1c2623";
    for (let x = 76; x < 436; x += 12) {
      ctx.fillRect(x, 262, (x % 24 === 0) ? 5 : 2, 26);
    }

    // Handling icons strip
    ctx.fillStyle = brand.text;
    ctx.globalAlpha = 0.8;
    ctx.font = "700 24px 'Be Vietnam Pro', sans-serif";
    ctx.fillText("WELDING MATERIAL · KEEP DRY", 256, 392);
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.52,
      metalness: 0.12
    });
    brandMatCache.set(cacheKey, mat);
    return mat;
  }

  // Danh sách file .glb xuất từ Hyper3D Rodin (đặt trong thư mục models/)
  // Có file nào web tự nạp model 3D thật, chưa có file thì tự dùng khối dự phòng
  const MODEL_FILES = {
    paintDrum: { path: "models/paint-drum.glb", targetHeight: 1.08 },
    weldingCrate: { path: "models/welding-crate.glb", targetHeight: 0.96 },
    weldingSpool: { path: "models/welding-spool.glb", targetHeight: 0.88 },
    weldingHyd: { path: "models/welding-hyd.glb", targetHeight: 0.98 },
    weldingKut: { path: "models/welding-kut.glb", targetHeight: 0.98 },
    weldingKit: { path: "models/welding-kit.glb", targetHeight: 0.98 },
    gasCylinder: { path: "models/gas-cylinder.glb", targetHeight: 1.72 },
    fuelTank: { path: "models/fuel-tank.glb", targetHeight: 1.85 }
  };
  const loadedModels = new Map();

  function preloadCustomModels() {
    if (typeof THREE === "undefined" || typeof THREE.GLTFLoader !== "function") return;
    if (location.protocol === "file:") return; // Tránh lỗi CORS khi mở file:// trực tiếp
    const loader = new THREE.GLTFLoader();
    Object.entries(MODEL_FILES).forEach(([key, cfg]) => {
      loader.load(
        cfg.path,
        (gltf) => {
          const root = gltf.scene;
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxH = size.y || 1;
          const scale = cfg.targetHeight / maxH;
          root.scale.setScalar(scale);
          root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

          const wrapper = new THREE.Group();
          wrapper.add(root);
          wrapper.traverse((node) => {
            if (node.isMesh) {
              node.castShadow = !isMobile;
              node.receiveShadow = !isMobile;
            }
          });
          loadedModels.set(key, wrapper);
          if (initialized) rebuildDynamicScene();
        },
        undefined,
        () => {} // Chưa có file .glb -> âm thầm dùng khối mặc định
      );
    });
  }

  function cloneModel(key) {
    const proto = loadedModels.get(key);
    return proto ? proto.clone(true) : null;
  }

  const camState = {
    target: null,
    desiredTarget: null,
    spherical: { radius: 40, theta: 0.72, phi: 0.96 },
    desiredSpherical: { radius: 40, theta: 0.72, phi: 0.96 },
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

  function createEnvironmentMap(rendererInstance) {
    const pmrem = new THREE.PMREMGenerator(rendererInstance);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0c1519);

    const stripGeo = new THREE.PlaneGeometry(18, 2.2);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, side: THREE.DoubleSide });
    [-8, 2, 12].forEach((x) => {
      const m = new THREE.Mesh(stripGeo, stripMat);
      m.position.set(x, 12, 0);
      m.rotation.x = Math.PI / 2;
      envScene.add(m);
    });

    const warmPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshBasicMaterial({ color: 0xff8352, side: THREE.DoubleSide })
    );
    warmPanel.position.set(-18, 5, 0);
    warmPanel.rotation.y = Math.PI / 2;
    envScene.add(warmPanel);

    const coolPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 10),
      new THREE.MeshBasicMaterial({ color: 0x4db5d6, side: THREE.DoubleSide })
    );
    coolPanel.position.set(20, 5, 0);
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

    // Dark industrial epoxy base
    ctx.fillStyle = "#121b1f";
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle concrete micro-grain
    for (let i = 0; i < 12000; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const v = 18 + Math.floor(Math.random() * 16);
      ctx.fillStyle = `rgba(${v + 4}, ${v + 12}, ${v + 14}, 0.22)`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Tile grid
    ctx.strokeStyle = "rgba(135, 175, 185, 0.08)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }

    // Lối đi giữa hai dãy kệ (pale green-tinted walkway matching blueprint)
    // Floor plane is 24.4 wide (X: -12.4 .. +12.0), 30.8 deep (Z: -15.4 .. +15.4)
    const toU = (x) => ((x + 12.4) / 24.4) * 1024;
    const toV = (z) => ((z + 15.4) / 30.8) * 1024;

    ctx.fillStyle = "rgba(132, 184, 152, 0.14)";
    // Main vertical aisle between back VLH rack and center rack
    ctx.fillRect(toU(-8.2), toV(-11.4), toU(-1.4) - toU(-8.2), toV(11.4) - toV(-11.4));
    // Upper corridor from CỬA PHẢI through sliding door
    ctx.fillRect(toU(-8.2), toV(-10.4), toU(11.8) - toU(-8.2), toV(-7.2) - toV(-10.4));
    // Lower corridor from CỬA TRÁI through sliding door
    ctx.fillRect(toU(-8.2), toV(7.2), toU(11.8) - toU(-8.2), toV(10.4) - toV(7.2));

    // Yellow safety dashed borders along corridors
    ctx.strokeStyle = "rgba(235, 184, 68, 0.45)";
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(toU(-8.2), toV(-11.4), toU(-1.4) - toU(-8.2), toV(11.4) - toV(-11.4));
    ctx.setLineDash([]);

    // Khu vực hàng lỗi (top-left orange box)
    ctx.fillStyle = "rgba(235, 130, 62, 0.32)";
    ctx.fillRect(toU(-11.8), toV(-14.7), toU(-8.5) - toU(-11.8), toV(-11.8) - toV(-14.7));
    ctx.strokeStyle = "#f28c46";
    ctx.lineWidth = 4;
    ctx.strokeRect(toU(-11.8), toV(-14.7), toU(-8.5) - toU(-11.8), toV(-11.8) - toV(-14.7));

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = isMobile ? 2 : 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createFloorLabel(text, hex, w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = hex;
    ctx.globalAlpha = 0.85;
    ctx.font = "800 36px 'Be Vietnam Pro', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 256, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function createSignSprite(title, subtitle, accentHex, highlight) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 164;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 512, 164);

    ctx.fillStyle = highlight ? "rgba(24, 38, 42, 0.95)" : "rgba(12, 20, 24, 0.85)";
    roundRect(ctx, 10, 10, 492, 144, 16);
    ctx.fill();

    ctx.strokeStyle = highlight ? "#ffffff" : accentHex;
    ctx.lineWidth = highlight ? 5 : 3;
    roundRect(ctx, 10, 10, 492, 144, 16);
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.fillRect(26, 28, 10, 108);

    ctx.fillStyle = "#f4f7f5";
    ctx.font = "700 32px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(title, 52, 72);

    ctx.fillStyle = accentHex;
    ctx.font = "600 26px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(subtitle, 52, 120);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(4.8, 1.55, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  function updateInfoBoardTexture() {
    if (!infoBoardMesh) return;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#16262a";
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = "#e2a24a";
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = "#f2b866";
    ctx.font = "800 28px 'Be Vietnam Pro', sans-serif";
    ctx.fillText("BẢNG THÔNG TIN KHO", 32, 56);

    const totalSku = [...bayStats.values()].reduce((s, b) => s + b.skuCount, 0);
    ctx.fillStyle = "#e8f2f0";
    ctx.font = "600 22px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(`• Tổng mã tồn kho: ${numFmt.format(totalSku)} mã`, 32, 114);
    ctx.fillText(`• Khu vực hàng lỗi: ${numFmt.format(latestData.errors || 0)} dòng`, 32, 156);
    ctx.fillText(`• Trạng thái: Đồng bộ Google Sheets`, 32, 198);

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    infoBoardMesh.material.map = tex;
    infoBoardMesh.material.needsUpdate = true;
  }

  function buildWarehouseArchitecture() {
    // Ground floor slab (matching blueprint: X = -12.4 .. +12.0, Z = -15.4 .. +15.4)
    const floorMat = new THREE.MeshStandardMaterial({
      map: createFloorTexture(),
      roughness: 0.36,
      metalness: 0.32
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24.4, 30.8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-0.2, 0, 0);
    floor.receiveShadow = !isMobile;
    scene.add(floor);

    // Outdoor concrete yard for Mặt tiền & Khu Khí
    const yard = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x091014, roughness: 0.88, metalness: 0.12 })
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.y = -0.05;
    scene.add(yard);

    // Architectural walls (cutaway height 5.4m on back/sides, low walls on front for clear visibility)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x26343a, roughness: 0.65, metalness: 0.25 });
    const glassWallMat = new THREE.MeshStandardMaterial({
      color: 0x6ba6ba,
      roughness: 0.18,
      metalness: 0.5,
      transparent: true,
      opacity: 0.26
    });
    const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x3b4f58, roughness: 0.4, metalness: 0.75 });
    const slidingDoorMat = new THREE.MeshStandardMaterial({
      color: 0x7fd0e6,
      emissive: 0x164552,
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.6,
      transparent: true,
      opacity: 0.55
    });

    const addWall = (w, h, d, x, y, z, mat = wallMat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = !isMobile;
      m.receiveShadow = !isMobile;
      scene.add(m);
      return m;
    };

    // Vách sau (Left wall X = -12.2)
    addWall(0.35, 5.4, 30.8, -12.2, 2.7, 0);
    // Tường trên (Top wall Z = -15.2)
    addWall(24.2, 5.4, 0.35, -0.2, 2.7, -15.2);
    // Tường dưới (Bottom wall Z = +15.2)
    addWall(24.2, 5.4, 0.35, -0.2, 2.7, 15.2);

    // Vách ngăn giữa KHU KỆ DƯỚI GÁC LỬNG và KHU PHÍA TRƯỚC (X = +2.2)
    // Segment trên: Z = -15.2 .. -10.5
    addWall(0.24, 5.4, 4.7, 2.2, 2.7, -12.85);
    // Segment giữa (sau kệ giữa nhà): Z = -7.0 .. +7.0
    addWall(0.24, 5.4, 14.0, 2.2, 2.7, 0);
    // Segment dưới: Z = +10.5 .. +15.2
    addWall(0.24, 5.4, 4.7, 2.2, 2.7, 12.85);

    // 2 Cửa trượt ngang vào khu kệ (Z = -8.75 & Z = +8.75, X = +2.2)
    [-8.75, 8.75].forEach((cz) => {
      // Overhead steel track
      addWall(0.36, 0.24, 4.2, 2.2, 3.8, cz, doorFrameMat);
      // Half-open sliding glass/aluminum door panel
      addWall(0.12, 3.6, 1.9, 2.32, 1.8, cz - 1.1, slidingDoorMat);
    });

    // Tường mặt tiền (Right facade X = +11.8) — cutaway height 3.8m with CỬA PHẢI (Z = -8.75) & CỬA TRÁI (Z = +8.75)
    addWall(0.3, 3.8, 4.7, 11.8, 1.9, -12.85, wallMat);
    addWall(0.3, 3.8, 13.8, 11.8, 1.9, 0, glassWallMat);
    addWall(0.3, 3.8, 4.7, 11.8, 1.9, 12.85, wallMat);

    // === CẦU THANG CHỮ L LÊN GÁC LỬNG (X = 2.6 .. 9.6, Z = -3.8 .. +1.2) ===
    const stairGroup = new THREE.Group();
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x455a63, roughness: 0.48, metalness: 0.65 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2a24a, roughness: 0.35, metalness: 0.7 });

    // Lower flight (5 steps going -Z from Z = +1.4 to Z = -1.2 at X = 8.4)
    for (let i = 0; i < 5; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 0.55), stepMat);
      step.position.set(8.4, 0.25 + i * 0.36, 1.1 - i * 0.52);
      stairGroup.add(step);
    }
    // Corner landing platform
    const landing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.26, 2.3), stepMat);
    landing.position.set(8.4, 1.95, -2.2);
    stairGroup.add(landing);

    // Upper flight (10 steps climbing -X from X = 7.0 to X = 2.4 at Z = -2.2 up to Y = 5.4)
    for (let i = 0; i < 10; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 2.1), stepMat);
      step.position.set(7.0 - i * 0.48, 2.25 + i * 0.34, -2.2);
      stairGroup.add(step);
    }
    // Handrail along upper flight
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.1, 0.1), railMat);
    rail.position.set(4.8, 4.65, -1.15);
    rail.rotation.z = -0.61;
    stairGroup.add(rail);
    scene.add(stairGroup);

    // === BẢNG THÔNG TIN (mounted on partition wall X = 2.42, Z = +3.6) ===
    infoBoardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.7, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.15 })
    );
    infoBoardMesh.position.set(2.42, 2.35, 3.6);
    scene.add(infoBoardMesh);
    updateInfoBoardTexture();

    // === BÀN LÀM VIỆC (bottom-right corner X = 7.2, Z = 13.0) ===
    const deskGroup = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f553e, roughness: 0.55, metalness: 0.15 });
    const topDesk = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.7), woodMat);
    topDesk.position.set(7.2, 1.15, 13.2);
    deskGroup.add(topDesk);
    [5.2, 9.2].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 1.5), doorFrameMat);
      leg.position.set(lx, 0.57, 13.2);
      deskGroup.add(leg);
    });
    // Monitor on desk
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x1a2428, emissive: 0x1f6c80, emissiveIntensity: 0.65 })
    );
    monitor.position.set(6.5, 1.65, 13.4);
    deskGroup.add(monitor);
    // Office chair
    const chair = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.75, 12), doorFrameMat);
    chair.position.set(6.5, 0.45, 11.9);
    deskGroup.add(chair);
    scene.add(deskGroup);

    // === MÁY HÚT ẨM (bottom-left corner X = -10.3, Z = 13.4) ===
    const dehumGroup = new THREE.Group();
    const dehumBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 2.5, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xd4dde0, roughness: 0.35, metalness: 0.45 })
    );
    dehumBody.position.set(-10.3, 1.25, 13.4);
    dehumGroup.add(dehumBody);
    const dehumLed = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.25),
      new THREE.MeshBasicMaterial({ color: 0x38e58d })
    );
    dehumLed.position.set(-10.3, 2.05, 12.64);
    dehumLed.rotation.y = Math.PI;
    dehumGroup.add(dehumLed);
    scene.add(dehumGroup);

    // === KHU VỰC HÀNG LỖI (top-left orange corner X = -10.2, Z = -13.3) ===
    const errCage = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 1.8, 2.5),
      new THREE.MeshStandardMaterial({
        color: 0xf28c46,
        emissive: 0x99360a,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.35
      })
    );
    errCage.position.set(-10.2, 0.9, -13.3);
    scene.add(errCage);

    // === GÁC LỬNG (Tầng 2 — không chất vật tư, bán trong suốt để nhìn xuyên xuống kệ) ===
    mezzanineGroup = new THREE.Group();
    const mezzSlab = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 0.22, 30.4),
      new THREE.MeshStandardMaterial({
        color: 0x3b545e,
        roughness: 0.35,
        metalness: 0.55,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      })
    );
    mezzSlab.position.set(-5.0, 5.45, 0);
    mezzanineGroup.add(mezzSlab);

    // Safety handrail along front edge of mezzanine (X = +2.2)
    const mezzRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.0, 30.2),
      new THREE.MeshStandardMaterial({ color: 0xe2a24a, transparent: true, opacity: 0.55, wireframe: true })
    );
    mezzRail.position.set(2.2, 6.05, 0);
    mezzanineGroup.add(mezzRail);
    scene.add(mezzanineGroup);

    // === SÀN KHO KHÍ (bên hông tường Z > +15.2) ===
    const gasSlab = new THREE.Mesh(
      new THREE.BoxGeometry(24.0, 0.12, 9.6),
      new THREE.MeshStandardMaterial({ color: 0x132026, roughness: 0.48, metalness: 0.35 })
    );
    gasSlab.position.set(-0.2, 0.02, 20.2);
    gasSlab.receiveShadow = !isMobile;
    scene.add(gasSlab);

    // === FLOOR LABELS matching blueprint ===
    const labels = [
      { text: "LỐI ĐI GIỮA HAI DÃY KỆ", hex: "#9ad6b0", x: -4.8, z: 0, w: 9.5, h: 2.2, rotZ: Math.PI / 2 },
      { text: "CỬA PHẢI →", hex: "#f4c26b", x: 13.6, z: -8.75, w: 4.5, h: 1.2, rotZ: 0 },
      { text: "CỬA TRÁI →", hex: "#f4c26b", x: 13.6, z: 8.75, w: 4.5, h: 1.2, rotZ: 0 },
      { text: "BÀN LÀM VIỆC", hex: "#b8ccd4", x: 7.2, z: 11.2, w: 4.6, h: 1.1, rotZ: 0 },
      { text: "KHU VỰC HÀNG LỖI", hex: "#ff9b54", x: -10.2, z: -13.3, w: 3.6, h: 1.0, rotZ: 0 },
      { text: "MÁY HÚT ẨM", hex: "#7fe0b0", x: -10.3, z: 11.8, w: 3.4, h: 0.9, rotZ: 0 },
      { text: "KHO KHÍ", hex: "#68d0ee", x: -5.2, z: 24.1, w: 5.5, h: 1.3, rotZ: 0 },
      { text: "PALLET CHỜ XẾP KỆ", hex: "#ffd166", x: 5.4, z: 24.1, w: 7.4, h: 1.3, rotZ: 0 }
    ];
    labels.forEach((l) => {
      const m = createFloorLabel(l.text, l.hex, l.w, l.h);
      m.position.set(l.x, 0.04, l.z);
      m.rotation.z = l.rotZ;
      scene.add(m);
    });

    // Floating dust motes
    const dustCount = isMobile ? 60 : 220;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = 0.6 + Math.random() * 7.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 30;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    dustPoints = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xa8d8e6,
      size: 0.1,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    scene.add(dustPoints);
  }

  function setupLighting() {
    scene.add(new THREE.HemisphereLight(0xb8d9eb, 0x1a2428, 0.72));

    const dir = new THREE.DirectionalLight(0xfff5e8, isMobile ? 1.45 : 1.3);
    dir.position.set(18, 28, 16);
    if (!isMobile) {
      dir.castShadow = true;
      dir.shadow.mapSize.width = 2048;
      dir.shadow.mapSize.height = 2048;
      dir.shadow.camera.near = 4;
      dir.shadow.camera.far = 80;
      dir.shadow.camera.left = -26;
      dir.shadow.camera.right = 26;
      dir.shadow.camera.top = 26;
      dir.shadow.camera.bottom = -26;
      dir.shadow.bias = -0.0005;
    }
    scene.add(dir);

    [
      { color: 0x8cd97c, x: -7.5, y: 4.8, z: 0, intensity: 1.4 },
      { color: 0xff8654, x: -3.5, y: 4.8, z: -11, intensity: 1.2 },
      { color: 0xffe4b8, x: 7.2, y: 5.5, z: 4, intensity: 1.1 },
      { color: 0x54ccf0, x: 0, y: 6.5, z: 20.2, intensity: 1.5 }
    ].forEach((cfg) => {
      const l = new THREE.PointLight(cfg.color, cfg.intensity, 26, 1.5);
      l.position.set(cfg.x, cfg.y, cfg.z);
      scene.add(l);
    });
  }

  function buildRackFrame(width, height, depth, accentColor, isXray, bayCols = 1, rackId = "") {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: isXray ? accentColor : 0x2d3e45,
      emissive: isXray ? accentColor : 0x000000,
      emissiveIntensity: isXray ? 0.35 : 0,
      roughness: 0.45,
      metalness: 0.78,
      transparent: isXray,
      opacity: isXray ? 0.45 : 1,
      wireframe: isXray
    });

    // Vertical posts dividing rack into bayCols compartments along Z (3 cols x 3 tiers = 9 cells for A, B, C)
    const postGeo = new THREE.BoxGeometry(0.14, height, 0.14);
    for (let c = 0; c <= bayCols; c++) {
      const pz = -depth / 2 + (c / bayCols) * depth;
      [-width / 2, width / 2].forEach((px) => {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(px, height / 2, pz);
        post.castShadow = !isXray && !isMobile;
        group.add(post);
      });
    }

    const beamMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: isXray ? 0.65 : 0.22,
      roughness: 0.38,
      metalness: 0.65
    });
    const tierYs = [0.22, 1.72, 3.22];
    tierYs.forEach((y) => {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.1, 0.08, depth - 0.08),
        new THREE.MeshStandardMaterial({
          color: 0x1c262b,
          roughness: 0.7,
          metalness: 0.3,
          transparent: isXray,
          opacity: isXray ? 0.22 : 1
        })
      );
      deck.position.set(0, y, 0);
      group.add(deck);

      // Front & back steel rack beams
      [-width / 2, width / 2].forEach((px) => {
        const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, depth + 0.06), beamMat);
        sideBeam.position.set(px, y, 0);
        group.add(sideBeam);
      });
    });

    // Gắn biển đánh số 9 ô (A1..A9, B1..B9, C1..C9) mặt hướng ra lối đi
    if (bayCols === 3 && ["A", "B", "C"].includes(rackId)) {
      const cellLen = depth / 3;
      const faceSign = rackId === "C" ? -1 : 1;
      for (let num = 1; num <= 9; num++) {
        const { col, tier } = cellNumToColTier(rackId, num);
        const cz = -depth / 2 + (col + 0.5) * cellLen;
        const badge = createCellBadgeMesh(`${rackId}${num}`);
        badge.position.set(faceSign * (width / 2 + 0.08), tierYs[tier] + 0.08, cz);
        badge.rotation.y = faceSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        group.add(badge);
      }
    }

    return group;
  }

  // Khung kệ ngang D & E: 2 tầng × 2 khoang bất đối xứng (tỷ lệ 2,5 : 1) = 4 ô (1,2 dài · 3,4 ngắn)
  function buildHorizontalDERackFrame(width, height, depth, accentColor, isXray, rackId) {
    const group = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: isXray ? accentColor : 0x2d3e45,
      emissive: isXray ? accentColor : 0x000000,
      emissiveIntensity: isXray ? 0.35 : 0,
      roughness: 0.45,
      metalness: 0.78,
      transparent: isXray,
      opacity: isXray ? 0.45 : 1,
      wireframe: isXray
    });

    // Tỷ lệ chia chiều ngang X: khoang 1-2 dài 2.5/3.5, khoang 3-4 dài 1/3.5
    const splitX = -width / 2 + width * (2.5 / 3.5);
    const postGeo = new THREE.BoxGeometry(0.14, height, 0.14);
    [-width / 2, splitX, width / 2].forEach((px) => {
      [-depth / 2, depth / 2].forEach((pz) => {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(px, height / 2, pz);
        post.castShadow = !isXray && !isMobile;
        group.add(post);
      });
    });

    const beamMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: isXray ? 0.65 : 0.22,
      roughness: 0.38,
      metalness: 0.65
    });
    const tierYs = [0.22, 1.72]; // 2 tầng
    tierYs.forEach((y) => {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.08, 0.08, depth - 0.1),
        new THREE.MeshStandardMaterial({
          color: 0x1c262b,
          roughness: 0.7,
          metalness: 0.3,
          transparent: isXray,
          opacity: isXray ? 0.22 : 1
        })
      );
      deck.position.set(0, y, 0);
      group.add(deck);

      [-depth / 2, depth / 2].forEach((pz) => {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.11, 0.08), beamMat);
        beam.position.set(0, y, pz);
        group.add(beam);
      });
    });

    // Biển số 4 ô (D1..D4 hướng +Z, E1..E4 hướng -Z vào lối đi)
    const faceSign = rackId === "D" ? 1 : -1;
    const longCenterX = (-width / 2 + splitX) / 2;
    const shortCenterX = (splitX + width / 2) / 2;
    const cellCoords = [
      { num: 1, x: longCenterX, y: tierYs[1] + 0.08 },
      { num: 2, x: longCenterX, y: tierYs[0] + 0.08 },
      { num: 3, x: shortCenterX, y: tierYs[1] + 0.08 },
      { num: 4, x: shortCenterX, y: tierYs[0] + 0.08 }
    ];
    cellCoords.forEach((c) => {
      const badge = createCellBadgeMesh(`${rackId}${c.num}`);
      badge.position.set(c.x, c.y, faceSign * (depth / 2 + 0.08));
      badge.rotation.y = faceSign > 0 ? 0 : Math.PI;
      group.add(badge);
    });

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
    const ratio = maxTotal > 0 ? Math.min(1, Math.max(0.1, stat.totalQty / maxTotal)) : 0.15;
    const itemColor = isXray ? heatColor(ratio) : new THREE.Color(zoneCfg.color);

    const cargoMat = new THREE.MeshStandardMaterial({
      color: itemColor,
      emissive: isXray ? itemColor : new THREE.Color(zoneCfg.emissive),
      emissiveIntensity: isXray ? 0.55 + ratio * 0.65 : 0.15,
      roughness: layout.zone === "VLH" ? 0.52 : 0.28,
      metalness: layout.zone === "VLH" ? 0.35 : 0.76,
      transparent: isXray,
      opacity: isXray ? 0.84 : 1
    });

    const fillCount = stat.skuCount === 0 ? 0 : Math.max(2, Math.min(isMobile ? 12 : 18, Math.round(2 + ratio * (isMobile ? 10 : 16))));
    const seg = isMobile ? 10 : 18;

    if (layout.rackType === "gas") {
      const bodyGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.65, seg);
      const count = Math.min(isMobile ? 14 : 21, fillCount + 4);
      for (let i = 0; i < count; i++) {
        const col = i % 7;
        const row = Math.floor(i / 7);
        const custom = !isXray ? cloneModel("gasCylinder") : null;
        if (custom) {
          custom.position.set(-3.3 + col * 1.1, 0.2, -1.4 + row * 1.25);
          bayGroup.add(custom);
        } else {
          const cyl = new THREE.Mesh(bodyGeo, cargoMat);
          cyl.position.set(-3.3 + col * 1.1, 1.05, -1.4 + row * 1.25);
          cyl.castShadow = !isXray && !isMobile;
          bayGroup.add(cyl);
        }
      }
    } else if (layout.rackType === "pallet") {
      // KHU PALLET CHỜ XẾP KỆ (vị trí khu nhiên liệu cũ): đóng pallet gỗ xếp hộp Dây hàn (25kg) & Thuốc hàn (15kg)
      const woodMat = new THREE.MeshStandardMaterial({ color: 0xa47c48, roughness: 0.78, metalness: 0.08 });
      const PALLET_COLS = 3;
      const PALLET_ROWS = 2;
      const BOXES_PER_PALLET = 60; // 4 × 3 × 5 hộp/pallet
      const totalBoxes = Math.min(PALLET_COLS * PALLET_ROWS * BOXES_PER_PALLET, stat.exactBoxes || 0);
      stat.boxCount = totalBoxes;
      stat.maxBoxes = PALLET_COLS * PALLET_ROWS * BOXES_PER_PALLET;

      // Vẽ 6 bệ pallet gỗ sẵn trong khu chờ xếp
      const palletGeo = new THREE.BoxGeometry(2.2, 0.16, 2.0);
      for (let pr = 0; pr < PALLET_ROWS; pr++) {
        for (let pc = 0; pc < PALLET_COLS; pc++) {
          const px = -2.65 + pc * 2.65;
          const pz = -1.25 + pr * 2.5;
          const base = new THREE.Mesh(palletGeo, woodMat);
          base.position.set(px, 0.28, pz);
          base.receiveShadow = !isMobile;
          bayGroup.add(base);
        }
      }
      if (totalBoxes <= 0) return;

      // Xếp hộp theo từng hãng lên các pallet gỗ
      const brandOrder = [];
      for (const [bKey, count] of (stat.brandBoxes || new Map()).entries()) {
        for (let k = 0; k < count && brandOrder.length < totalBoxes; k++) brandOrder.push(bKey);
      }
      while (brandOrder.length < totalBoxes) brandOrder.push("OTHER");

      const boxGeo = new THREE.BoxGeometry(0.46, 0.26, 0.56);
      const brandBuckets = new Map();
      const dummy = new THREE.Object3D();

      for (let i = 0; i < totalBoxes; i++) {
        const pIdx = Math.floor(i / BOXES_PER_PALLET);
        const inP = i % BOXES_PER_PALLET;
        const pr = Math.floor(pIdx / PALLET_COLS);
        const pc = pIdx % PALLET_COLS;
        if (pr >= PALLET_ROWS) break;

        const ly = Math.floor(inP / 12);
        const inLayer = inP % 12;
        const iz = Math.floor(inLayer / 4);
        const ix = inLayer % 4;

        const baseX = -2.65 + pc * 2.65;
        const baseZ = -1.25 + pr * 2.5;
        dummy.position.set(
          baseX - 0.78 + ix * 0.52,
          0.5 + ly * 0.28,
          baseZ - 0.62 + iz * 0.62
        );
        dummy.updateMatrix();
        const bKey = brandOrder[i];
        if (!brandBuckets.has(bKey)) brandBuckets.set(bKey, []);
        brandBuckets.get(bKey).push(dummy.matrix.clone());
      }

      brandBuckets.forEach((matrices, bKey) => {
        const mat = !isXray ? getBrandBoxMaterial(bKey, "PALLET VLH") : cargoMat;
        const inst = new THREE.InstancedMesh(boxGeo, mat, matrices.length);
        matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = !isXray && !isMobile;
        bayGroup.add(inst);
      });
    } else if (layout.rackType === "vlh_horiz") {
      // KỆ D & E: 2 tầng × 2 khoang bất đối xứng (tỷ lệ 2,5 : 1) = 4 ô
      // Ô 1, 2 (khoang dài): 10 ngang × 3 rộng × 5 cao = 150 hộp/ô
      // Ô 3, 4 (khoang ngắn): 4 ngang × 3 rộng × 5 cao = 60 hộp/ô (150 / 60 = đúng 2,5 lần)
      const typeLabel = layout.codes.includes("11013") ? "THUỐC HÀN" : "DÂY HÀN";
      const splitX = -layout.w / 2 + layout.w * (2.5 / 3.5);
      const tierBaseYs = [0.26, 1.76];
      const cellSpecs = [
        { num: 1, x0: -layout.w / 2 + 0.14, x1: splitX - 0.12, y0: tierBaseYs[1], nx: 10, nz: 3, ny: 5, cap: 150 },
        { num: 2, x0: -layout.w / 2 + 0.14, x1: splitX - 0.12, y0: tierBaseYs[0], nx: 10, nz: 3, ny: 5, cap: 150 },
        { num: 3, x0: splitX + 0.12, x1: layout.w / 2 - 0.14, y0: tierBaseYs[1], nx: 4, nz: 3, ny: 5, cap: 60 },
        { num: 4, x0: splitX + 0.12, x1: layout.w / 2 - 0.14, y0: tierBaseYs[0], nx: 4, nz: 3, ny: 5, cap: 60 }
      ];

      const cellContents = [[], [], [], []];
      const cellUsage = [0, 0, 0, 0];

      // 1) Các mã chỉ định đích danh ô D1..D4 / E1..E4
      for (const [cellNum, brandBoxMap] of (stat.cellBrandBoxes || new Map()).entries()) {
        if (cellNum < 1 || cellNum > 4) continue;
        let cur = cellNum - 1;
        for (const [bKey, boxVal] of brandBoxMap.entries()) {
          let boxes = Math.round(boxVal);
          while (boxes > 0 && cur < 4) {
            const free = cellSpecs[cur].cap - cellUsage[cur];
            if (free <= 0) { cur++; continue; }
            const take = Math.min(boxes, free);
            for (let k = 0; k < take; k++) cellContents[cur].push(bKey);
            cellUsage[cur] += take;
            boxes -= take;
          }
        }
      }

      // 2) Các mã gán chung vào kệ D/E: ưu tiên tầng đáy (ô 2, 4) rồi tầng trên (ô 1, 3)
      const fillOrder = [1, 3, 0, 2]; // 0-based indices for cells 2, 4, 1, 3
      const unassigned = [...(stat.unassignedBrandBoxes || new Map()).entries()].sort((a, b) => b[1] - a[1]);
      for (const [bKey, boxVal] of unassigned) {
        let boxes = Math.round(boxVal);
        for (const cIdx of fillOrder) {
          if (boxes <= 0) break;
          const free = cellSpecs[cIdx].cap - cellUsage[cIdx];
          if (free <= 0) continue;
          const take = Math.min(boxes, free);
          for (let k = 0; k < take; k++) cellContents[cIdx].push(bKey);
          cellUsage[cIdx] += take;
          boxes -= take;
        }
      }

      const totalBoxes = cellUsage.reduce((s, n) => s + n, 0);
      stat.boxCount = totalBoxes;
      stat.maxBoxes = 420;
      stat.cellUsage = cellUsage;
      stat.cellCaps = cellSpecs.map((s) => s.cap);
      if (totalBoxes <= 0) return;

      const usableZ = layout.d - 0.34;
      const usableY = 1.30;
      const boxGeo = new THREE.BoxGeometry(0.51, (usableY / 5) * 0.90, (usableZ / 3) * 0.90);
      const brandBuckets = new Map();
      const dummy = new THREE.Object3D();

      for (let cIdx = 0; cIdx < 4; cIdx++) {
        const itemsInCell = cellContents[cIdx];
        if (!itemsInCell.length) continue;
        const spec = cellSpecs[cIdx];
        const stepX = (spec.x1 - spec.x0) / spec.nx;
        const stepZ = usableZ / spec.nz;
        const stepY = usableY / spec.ny;

        for (let inCell = 0; inCell < itemsInCell.length; inCell++) {
          const ly = Math.floor(inCell / (spec.nx * spec.nz));
          const inLayer = inCell % (spec.nx * spec.nz);
          const iz = Math.floor(inLayer / spec.nx);
          const ix = inLayer % spec.nx;

          dummy.position.set(
            spec.x0 + (ix + 0.5) * stepX,
            spec.y0 + (ly + 0.5) * stepY,
            -usableZ / 2 + (iz + 0.5) * stepZ
          );
          dummy.updateMatrix();
          const bKey = itemsInCell[inCell] || "OTHER";
          if (!brandBuckets.has(bKey)) brandBuckets.set(bKey, []);
          brandBuckets.get(bKey).push(dummy.matrix.clone());
        }
      }

      brandBuckets.forEach((matrices, bKey) => {
        const mat = !isXray ? getBrandBoxMaterial(bKey, typeLabel) : cargoMat;
        const inst = new THREE.InstancedMesh(boxGeo, mat, matrices.length);
        matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = !isXray && !isMobile;
        bayGroup.add(inst);
      });
    } else {
      // KỆ A, B, C: 3 tầng × 3 cột = 9 ô (A1..A9, B1..B9, C1..C9); mỗi ô 120 hộp (6 ngang × 4 rộng × 5 cao)
      const COLS = 3;
      const TIERS = 3;
      const BOX_ALONG_Z = 6;
      const BOX_ALONG_X = 4;
      const BOX_ALONG_Y = 5;
      const BOXES_PER_CELL = BOX_ALONG_Z * BOX_ALONG_X * BOX_ALONG_Y; // 120 hộp/ô
      const MAX_BOXES = COLS * TIERS * BOXES_PER_CELL; // 1.080 hộp/kệ

      const cellLen = layout.d / COLS;
      const usableZ = cellLen - 0.26;
      const usableX = layout.w - 0.34;
      const usableY = 1.32;
      const stepZ = usableZ / BOX_ALONG_Z;
      const stepX = usableX / BOX_ALONG_X;
      const stepY = usableY / BOX_ALONG_Y;

      const boxGeo = new THREE.BoxGeometry(stepX * 0.90, stepY * 0.92, stepZ * 0.90);
      const tierBaseYs = [0.26, 1.76, 3.26];
      const typeLabel = layout.codes.includes("11013") ? "THUỐC HÀN" : "DÂY HÀN";

      // Chuẩn bị 9 ô (1..9): xếp trước các mã được chỉ định đúng ô (vd A1), sau đó tự động lấp ô trống cho mã gán chung cả kệ
      const cellContents = Array.from({ length: 9 }, () => []); // index 0 = ô 1 ... index 8 = ô 9
      const cellUsage = new Array(9).fill(0);

      // 1) Các mã được chỉ định đích danh từng ô (cellNum 1..9) — tính đúng số hộp (15kg thuốc hàn / 25kg dây hàn)
      for (const [cellNum, brandBoxMap] of (stat.cellBrandBoxes || new Map()).entries()) {
        if (cellNum < 1 || cellNum > 9) continue;
        let curCell = cellNum - 1;
        for (const [bKey, boxVal] of brandBoxMap.entries()) {
          let boxes = Math.round(boxVal);
          while (boxes > 0 && curCell < 9) {
            const free = BOXES_PER_CELL - cellUsage[curCell];
            if (free <= 0) { curCell++; continue; }
            const take = Math.min(boxes, free);
            for (let k = 0; k < take; k++) cellContents[curCell].push(bKey);
            cellUsage[curCell] += take;
            boxes -= take;
          }
        }
      }

      // 2) Các mã gán chung vào kệ (cellNum = 0): tự điền lần lượt từ ô 3,6,9 (tầng đáy) -> 2,5,8 -> 1,4,7
      const fillOrder = [2, 5, 8, 1, 4, 7, 0, 3, 6];
      const unassignedBrands = [...(stat.unassignedBrandBoxes || new Map()).entries()].sort((a, b) => b[1] - a[1]);
      for (const [bKey, boxVal] of unassignedBrands) {
        let boxes = Math.round(boxVal);
        for (const cIdx of fillOrder) {
          if (boxes <= 0) break;
          const free = BOXES_PER_CELL - cellUsage[cIdx];
          if (free <= 0) continue;
          const take = Math.min(boxes, free);
          for (let k = 0; k < take; k++) cellContents[cIdx].push(bKey);
          cellUsage[cIdx] += take;
          boxes -= take;
        }
      }

      const totalBoxes = cellUsage.reduce((s, n) => s + n, 0);
      stat.boxCount = totalBoxes;
      stat.maxBoxes = MAX_BOXES;
      stat.cellUsage = cellUsage;
      if (totalBoxes <= 0) return;

      const brandBuckets = new Map();
      const dummy = new THREE.Object3D();
      for (let cIdx = 0; cIdx < 9; cIdx++) {
        const itemsInCell = cellContents[cIdx];
        if (!itemsInCell.length) continue;
        const { col, tier } = cellNumToColTier(layout.id, cIdx + 1);
        const cellStartZ = -layout.d / 2 + col * cellLen + 0.13;

        for (let inCell = 0; inCell < itemsInCell.length; inCell++) {
          const layerY = Math.floor(inCell / (BOX_ALONG_Z * BOX_ALONG_X));
          const inLayer = inCell % (BOX_ALONG_Z * BOX_ALONG_X);
          const ix = Math.floor(inLayer / BOX_ALONG_Z);
          const iz = inLayer % BOX_ALONG_Z;

          const pz = cellStartZ + (iz + 0.5) * stepZ;
          const px = -usableX / 2 + (ix + 0.5) * stepX;
          const py = tierBaseYs[tier] + (layerY + 0.5) * stepY;

          dummy.position.set(px, py, pz);
          dummy.updateMatrix();

          const bKey = itemsInCell[inCell] || "OTHER";
          if (!brandBuckets.has(bKey)) brandBuckets.set(bKey, []);
          brandBuckets.get(bKey).push(dummy.matrix.clone());
        }
      }

      brandBuckets.forEach((matrices, bKey) => {
        const mat = !isXray ? getBrandBoxMaterial(bKey, typeLabel) : cargoMat;
        const inst = new THREE.InstancedMesh(boxGeo, mat, matrices.length);
        matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = !isXray && !isMobile;
        inst.receiveShadow = !isXray && !isMobile;
        bayGroup.add(inst);
      });
    }
  }

  function rebuildDynamicScene() {
    if (!scene) return;
    if (dynamicGroup) scene.remove(dynamicGroup);
    dynamicGroup = new THREE.Group();
    bayObjects.clear();
    interactiveMeshes = [];
    beaconMeshes = [];

    let maxTotal = 0;
    bayStats.forEach((s) => { if (s.totalQty > maxTotal) maxTotal = s.totalQty; });

    BAY_LAYOUT.forEach((layout) => {
      const stat = bayStats.get(layout.id) || {
        id: layout.id,
        codes: layout.codes,
        name: layout.displayName,
        zone: layout.zone,
        slotLabel: layout.slotLabel,
        totalQty: 0,
        skuCount: 0,
        units: new Map(),
        brands: new Map(),
        items: []
      };
      const zoneCfg = ZONE_META[layout.zone];
      const bayGroup = new THREE.Group();
      bayGroup.position.set(layout.x, 0, layout.z);
      const height = layout.zone === "Khí" ? 3.2 : (layout.rackType === "vlh_horiz" ? 3.25 : 4.7);

      if (layout.rackType === "vlh_horiz") {
        bayGroup.add(buildHorizontalDERackFrame(layout.w, height, layout.d, zoneCfg.color, xrayMode, layout.id));
      } else if (layout.zone !== "Khí" && layout.rackType !== "pallet") {
        const bayCols = ["A", "B", "C"].includes(layout.id) ? 3 : 1;
        bayGroup.add(buildRackFrame(layout.w, height, layout.d, zoneCfg.color, xrayMode, bayCols, layout.id));
      } else {
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(layout.w + 0.5, 0.2, layout.d + 0.5),
          new THREE.MeshStandardMaterial({ color: layout.rackType === "pallet" ? 0x1d2622 : 0x16242b, roughness: 0.45, metalness: 0.5 })
        );
        pad.position.y = 0.1;
        bayGroup.add(pad);
        if (layout.zone === "Khí") {
          const fence = new THREE.Mesh(
            new THREE.BoxGeometry(layout.w + 0.6, 2.2, layout.d + 0.6),
            new THREE.MeshBasicMaterial({ color: zoneCfg.color, wireframe: true, transparent: true, opacity: 0.35 })
          );
          fence.position.y = 1.2;
          bayGroup.add(fence);
        }
      }

      populateBayCargo(bayGroup, layout, stat, maxTotal, xrayMode);

      const isSelected = selectedCode === layout.id;
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(layout.w + 0.8, layout.d + 0.8),
        new THREE.MeshBasicMaterial({
          color: isSelected ? 0xffffff : zoneCfg.color,
          transparent: true,
          opacity: isSelected ? 0.36 : 0.12,
          side: THREE.DoubleSide
        })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.05;
      bayGroup.add(halo);

      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshBasicMaterial({ color: stat.skuCount > 0 ? zoneCfg.color : 0xd64c42 })
      );
      beacon.position.set(layout.w / 2, height + 0.2, layout.d / 2);
      bayGroup.add(beacon);
      beaconMeshes.push(beacon);

      const unitSummary = stat.units.size === 1
        ? `${numFmt.format([...stat.units.values()][0])} ${[...stat.units.keys()][0]}`
        : `${numFmt.format(stat.totalQty)} · ${stat.skuCount} mã`;
      const titlePrefix = layout.id.length === 1 ? `KỆ ${layout.id}` : layout.id;
      const sprite = createSignSprite(
        `${titlePrefix} · ${layout.displayName}`,
        stat.skuCount > 0 ? unitSummary : "Trống theo bộ lọc",
        zoneCfg.hex,
        isSelected
      );
      sprite.position.set(0, height + 1.15, 0);
      bayGroup.add(sprite);

      // Tạo vùng bấm (hitbox) cho TỪNG Ô riêng biệt trên Kệ A, B, C (9 ô) và D, E (4 ô)
      if (["A", "B", "C"].includes(layout.id)) {
        const cellLen = layout.d / 3;
        const tierBaseYs = [0.22, 1.72, 3.22];
        for (let num = 1; num <= 9; num++) {
          const { col, tier } = cellNumToColTier(layout.id, num);
          const cz = -layout.d / 2 + (col + 0.5) * cellLen;
          const cy = tierBaseYs[tier] + 0.75;
          const cellHit = new THREE.Mesh(
            new THREE.BoxGeometry(layout.w + 0.25, 1.44, cellLen - 0.08),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          cellHit.position.set(0, cy, cz);
          cellHit.userData = { code: layout.id, cellNum: num, zone: layout.zone };
          bayGroup.add(cellHit);
          interactiveMeshes.push(cellHit);

          if (selectedCode === layout.id && selectedCellNum === num) {
            const hl = new THREE.Mesh(
              new THREE.BoxGeometry(layout.w + 0.18, 1.42, cellLen - 0.08),
              new THREE.MeshBasicMaterial({ color: 0xffd166, wireframe: true })
            );
            hl.position.set(0, cy, cz);
            bayGroup.add(hl);
          }
        }
      } else if (["D", "E"].includes(layout.id)) {
        const splitX = -layout.w / 2 + layout.w * (2.5 / 3.5);
        const longW = splitX - (-layout.w / 2);
        const shortW = layout.w / 2 - splitX;
        const longX = -layout.w / 2 + longW / 2;
        const shortX = splitX + shortW / 2;
        const tierBaseYs = [0.22, 1.72];
        const deSpecs = [
          { num: 1, x: longX, y: tierBaseYs[1] + 0.75, w: longW - 0.08 },
          { num: 2, x: longX, y: tierBaseYs[0] + 0.75, w: longW - 0.08 },
          { num: 3, x: shortX, y: tierBaseYs[1] + 0.75, w: shortW - 0.08 },
          { num: 4, x: shortX, y: tierBaseYs[0] + 0.75, w: shortW - 0.08 }
        ];
        deSpecs.forEach((s) => {
          const cellHit = new THREE.Mesh(
            new THREE.BoxGeometry(s.w, 1.44, layout.d + 0.25),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          cellHit.position.set(s.x, s.y, 0);
          cellHit.userData = { code: layout.id, cellNum: s.num, zone: layout.zone };
          bayGroup.add(cellHit);
          interactiveMeshes.push(cellHit);

          if (selectedCode === layout.id && selectedCellNum === s.num) {
            const hl = new THREE.Mesh(
              new THREE.BoxGeometry(s.w, 1.42, layout.d + 0.18),
              new THREE.MeshBasicMaterial({ color: 0xffd166, wireframe: true })
            );
            hl.position.set(s.x, s.y, 0);
            bayGroup.add(hl);
          }
        });
      } else {
        const hitBox = new THREE.Mesh(
          new THREE.BoxGeometry(layout.w + 0.6, height + 1.0, layout.d + 0.6),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitBox.position.y = (height + 1.0) / 2;
        hitBox.userData = { code: layout.id, cellNum: 0, zone: layout.zone };
        bayGroup.add(hitBox);
        interactiveMeshes.push(hitBox);
      }

      dynamicGroup.add(bayGroup);
      bayObjects.set(layout.id, { group: bayGroup, halo, layout, stat });
    });

    scene.add(dynamicGroup);
    updateInfoBoardTexture();
  }

  function computeBayStats(data) {
    bayStats.clear();
    BAY_LAYOUT.forEach((b) => {
      bayStats.set(b.id, {
        id: b.id,
        code: b.id.length === 1 ? `KỆ ${b.id}` : b.id,
        codes: b.codes,
        name: b.displayName,
        zone: b.zone,
        slotLabel: b.slotLabel,
        totalQty: 0,
        exactBoxes: 0,
        skuCount: 0,
        units: new Map(),
        brands: new Map(),
        brandBoxes: new Map(),
        cellBrandBoxes: new Map(),
        unassignedBrandBoxes: new Map(),
        itemsMap: new Map(),
        items: []
      });
    });

    const stockRows = (data.filtered || []).filter((x) => x.type === "Tồn kho");
    const assignMap = new Map();
    for (const row of stockRows) {
      const code = getGroupCode(row.group);
      const bKey = detectVlhBrand(row.batch);
      const isIndoorVlh = code === "11012" || code === "11013";
      const aKey = assignKeyForRow(row.material, bKey);
      let bayId = "";
      let cellNum = 0;
      let assignTarget = "";
      if (isIndoorVlh) {
        const parsed = parseAssignTarget(rackAssignments[aKey]);
        if (parsed) {
          bayId = parsed.bayId;
          cellNum = parsed.cellNum;
          assignTarget = parsed.label;
        } else {
          bayId = defaultBayForRow(code, bKey);
          assignTarget = bayId;
        }
      } else {
        bayId = defaultBayForRow(code, bKey);
      }
      const stat = bayStats.get(bayId);
      if (!stat) continue;

      const unit = String(row.unit || "").trim() || "Không rõ";
      const displayUnit = /^t[aấ]n$/i.test(unit) ? "kg" : unit;
      const displayQty = /^t[aấ]n$/i.test(unit) ? row.qty * 1000 : row.qty;
      const rowBoxes = isIndoorVlh && displayQty > 0 ? displayQty / kgPerBoxForCode(code) : 0;

      if (isIndoorVlh) {
        const existingA = assignMap.get(aKey) || {
          key: aKey,
          material: String(row.material || "").trim() || "Không có mã",
          description: String(row.description || "").trim(),
          code,
          brand: bKey,
          qtyKg: 0,
          boxes: 0,
          bayId,
          assignTarget
        };
        existingA.qtyKg += displayQty;
        existingA.boxes += rowBoxes;
        existingA.bayId = bayId;
        existingA.assignTarget = assignTarget;
        assignMap.set(aKey, existingA);
      }

      stat.totalQty += Math.abs(row.qty);
      stat.exactBoxes += rowBoxes;
      stat.units.set(displayUnit, (stat.units.get(displayUnit) || 0) + displayQty);
      if (stat.zone === "VLH" && Math.abs(displayQty) > 0) {
        stat.brands.set(bKey, (stat.brands.get(bKey) || 0) + displayQty);
        stat.brandBoxes.set(bKey, (stat.brandBoxes.get(bKey) || 0) + rowBoxes);
        if (cellNum >= 1 && cellNum <= 9) {
          if (!stat.cellBrandBoxes.has(cellNum)) stat.cellBrandBoxes.set(cellNum, new Map());
          const cm = stat.cellBrandBoxes.get(cellNum);
          cm.set(bKey, (cm.get(bKey) || 0) + rowBoxes);
        } else {
          stat.unassignedBrandBoxes.set(bKey, (stat.unassignedBrandBoxes.get(bKey) || 0) + rowBoxes);
        }
      }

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
    assignableStockList = [...assignMap.values()]
      .filter((x) => Math.abs(x.qtyKg) > 1e-6)
      .sort((a, b) => b.qtyKg - a.qtyKg);
  }

  function renderAssignPanel() {
    const panel = document.getElementById("hud3dAssignPanel");
    const listEl = document.getElementById("hud3dAssignList");
    const summaryEl = document.getElementById("hud3dAssignSummary");
    if (!panel || !listEl || panel.hidden) return;

    const search = String(document.getElementById("hud3dAssignSearch")?.value || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

    if (summaryEl) {
      summaryEl.innerHTML = INDOOR_RACK_IDS.map((id) => {
        const s = bayStats.get(id);
        const boxes = Math.round(s?.exactBoxes || 0);
        const name = id === "PALLET" ? "Pallet" : `Kệ <b>${id}</b>`;
        return `<span>${name}: ${numFmt.format(boxes)} hộp</span>`;
      }).join("");
    }

    const filtered = assignableStockList.filter((item) => {
      if (!search) return true;
      const bName = (VLH_BRANDS[item.brand] || VLH_BRANDS.OTHER).name;
      const text = `${item.material} ${item.description} ${item.brand} ${bName} ke ${item.bayId}`
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      return text.includes(search);
    });

    listEl.replaceChildren();
    if (!filtered.length) {
      listEl.innerHTML = `<p class="hud-empty">Không tìm thấy vật tư Dây hàn / Thuốc hàn nào.</p>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of filtered) {
      const b = VLH_BRANDS[item.brand] || VLH_BRANDS.OTHER;
      const kgPer = kgPerBoxForCode(item.code);
      const boxes = Math.max(1, Math.round(item.boxes || (item.qtyKg / kgPer)));
      const row = document.createElement("div");
      row.className = "hud3d-assign-row";
      row.style.borderLeft = `3px solid ${b.accent}`;

      const info = document.createElement("div");
      info.className = "hud3d-assign-info";
      info.innerHTML = `
        <strong>${escapeHtml(item.material)} · ${b.name} (${b.code})</strong>
        <small>${escapeHtml(item.description || "—")} · ${numFmt.format(item.qtyKg)} kg (${numFmt.format(boxes)} hộp · ${kgPer}kg/hộp)</small>
      `;

      const select = document.createElement("select");
      select.setAttribute("aria-label", `Chọn kệ hoặc ô cho ${item.material}`);
      CELL_OPTIONS.forEach((grp) => {
        const og = document.createElement("optgroup");
        og.label = grp.group;
        grp.items.forEach((code) => {
          const label = code === "PALLET" ? "Pallet chờ" : (code.length === 1 ? `Kệ ${code} (tự xếp)` : `Ô ${code}`);
          const opt = new Option(label, code);
          if (code === item.assignTarget) opt.selected = true;
          og.appendChild(opt);
        });
        select.appendChild(og);
      });
      select.addEventListener("change", () => {
        rackAssignments[item.key] = select.value;
        saveRackAssignments();
        computeBayStats(latestData);
        rebuildDynamicScene();
        updateTelemetryBar();
        if (selectedCode) updateInspector(selectedCode);
        renderAssignPanel();
      });

      row.append(info, select);
      frag.appendChild(row);
    }
    listEl.appendChild(frag);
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

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function refreshAfterAssignment() {
    saveRackAssignments();
    computeBayStats(latestData);
    rebuildDynamicScene();
    updateTelemetryBar();
    if (selectedCode) updateInspector(selectedCode, selectedCellNum);
  }

  function updateInspector(code, cellNum = 0) {
    selectedCode = code || "";
    selectedCellNum = Number(cellNum) || 0;
    if (!inspectorEl) return;
    if (!selectedCode || !bayStats.has(selectedCode)) {
      inspectorEl.hidden = true;
      return;
    }
    const stat = bayStats.get(selectedCode);
    const zoneCfg = ZONE_META[stat.zone];
    const hasCells = ["A", "B", "C", "D", "E"].includes(stat.id);
    const activeCellCode = (hasCells && selectedCellNum > 0) ? `${stat.id}${selectedCellNum}` : "";

    inspectorZoneEl.textContent = activeCellCode
      ? `PHÂN BỔ TRỰC TIẾP · Ô ${activeCellCode} (${stat.slotLabel})`
      : `${stat.slotLabel} · NHÓM ${(stat.codes || []).join(", ")}`;
    inspectorZoneEl.style.color = activeCellCode ? "#ffd166" : zoneCfg.hex;
    inspectorTitleEl.textContent = activeCellCode ? `Ô ${activeCellCode} · ${stat.name}` : stat.name;

    const unitBadges = [...stat.units.entries()]
      .map(([u, q]) => `<span class="hud-chip"><strong>${numFmt.format(q)}</strong> ${u}</span>`)
      .join("") || `<span class="hud-chip">Trống</span>`;

    // Sơ đồ ô bấm được trực tiếp (A1..A9, B1..B9, C1..C9 hoặc D1..D4, E1..E4)
    let cellGridHtml = "";
    if (stat.cellUsage && ["A", "B", "C"].includes(stat.id)) {
      cellGridHtml = `<div class="hud-section-label">BẤM CHỌN Ô ĐỂ PHÂN BỔ (${stat.id}1–${stat.id}9 · 120 HỘP/Ô)</div>
         <div class="hud-cell-grid">${[1, 4, 7, 2, 5, 8, 3, 6, 9].map((num) => {
           const used = stat.cellUsage[num - 1] || 0;
           const pct = Math.round((used / 120) * 100);
           const active = selectedCellNum === num ? " is-selected" : "";
           return `<button type="button" class="hud-cell-box${used > 0 ? " is-used" : ""}${active}" data-pick-cell="${num}"><b>${stat.id}${num}</b><span>${used}/120 (${pct}%)</span></button>`;
         }).join("")}</div>`;
    } else if (stat.cellUsage && ["D", "E"].includes(stat.id)) {
      const caps = stat.cellCaps || [150, 150, 60, 60];
      cellGridHtml = `<div class="hud-section-label">BẤM CHỌN Ô ĐỂ PHÂN BỔ (${stat.id}1–${stat.id}2 DÀI 2,5× ${stat.id}3–${stat.id}4)</div>
         <div class="hud-cell-grid hud-cell-grid-de">${[1, 3, 2, 4].map((num) => {
           const used = stat.cellUsage[num - 1] || 0;
           const cap = caps[num - 1] || 150;
           const pct = Math.round((used / cap) * 100);
           const active = selectedCellNum === num ? " is-selected" : "";
           return `<button type="button" class="hud-cell-box${used > 0 ? " is-used" : ""}${active}" data-pick-cell="${num}"><b>${stat.id}${num}</b><span>${used}/${cap} (${pct}%)</span></button>`;
         }).join("")}</div>`;
    }

    // Nếu đang chọn 1 ô cụ thể (A1..E4): hiện giao diện xếp / rút hàng trực tiếp vào đúng ô đó!
    if (activeCellCode) {
      const cellIdx = selectedCellNum - 1;
      const cellCap = ["D", "E"].includes(stat.id) ? ((stat.cellCaps || [150, 150, 60, 60])[cellIdx] || 150) : 120;
      const cellUsed = (stat.cellUsage && stat.cellUsage[cellIdx]) || 0;
      const inThisCell = assignableStockList.filter((it) => it.assignTarget === activeCellCode);

      const qNorm = cellSearchQuery.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
      const candidates = assignableStockList
        .filter((it) => it.assignTarget !== activeCellCode)
        .filter((it) => {
          if (!qNorm) return true;
          const bName = (VLH_BRANDS[it.brand] || VLH_BRANDS.OTHER).name;
          return `${it.material} ${it.description} ${it.brand} ${bName} ${it.assignTarget}`
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(qNorm);
        })
        // Ưu tiên hàng đang ở Pallet chờ lên đầu danh sách!
        .sort((a, b) => Number(b.assignTarget === "PALLET") - Number(a.assignTarget === "PALLET") || b.qtyKg - a.qtyKg);

      const inCellHtml = inThisCell.length
        ? inThisCell.map((it) => {
            const b = VLH_BRANDS[it.brand] || VLH_BRANDS.OTHER;
            const kgPer = kgPerBoxForCode(it.code);
            const boxes = Math.max(1, Math.round(it.boxes || it.qtyKg / kgPer));
            return `
              <div class="hud-assign-item is-placed" style="border-left:3px solid ${b.accent}">
                <div>
                  <strong>${escapeHtml(it.material)} · ${b.name} (${b.code})</strong>
                  <small>${escapeHtml(it.description || "—")} · ${numFmt.format(it.qtyKg)} kg (${boxes} hộp)</small>
                </div>
                <button type="button" class="hud-act-btn is-remove" data-unassign-key="${escapeHtml(it.key)}" title="Đưa ra Pallet chờ">✕ Pallet</button>
              </div>`;
          }).join("")
        : `<p class="hud-empty">Chưa có mã nào được gán đích danh vào Ô ${activeCellCode}. Chọn mã bên dưới để xếp vào ô này.</p>`;

      const candHtml = candidates.slice(0, 20).map((it) => {
        const b = VLH_BRANDS[it.brand] || VLH_BRANDS.OTHER;
        const kgPer = kgPerBoxForCode(it.code);
        const boxes = Math.max(1, Math.round(it.boxes || it.qtyKg / kgPer));
        const curLoc = it.assignTarget === "PALLET" ? "Pallet chờ" : (it.assignTarget.length === 1 ? `Kệ ${it.assignTarget}` : `Ô ${it.assignTarget}`);
        return `
          <div class="hud-assign-item" style="border-left:3px solid ${b.accent}">
            <div>
              <strong>${escapeHtml(it.material)} · ${b.name} (${b.code})</strong>
              <small>${escapeHtml(it.description || "—")} · ${boxes} hộp (${kgPer}kg) · Đang ở: ${curLoc}</small>
            </div>
            <button type="button" class="hud-act-btn is-add" data-assign-key="${escapeHtml(it.key)}">+ Vào ${activeCellCode}</button>
          </div>`;
      }).join("") || `<p class="hud-empty">Không tìm thấy mã hàng phù hợp.</p>`;

      inspectorBodyEl.innerHTML = `
        <div class="hud-chips">
          <span class="hud-chip" style="border-color:#ffd166">Ô <strong>${activeCellCode}</strong>: <strong>${cellUsed}</strong> / ${cellCap} hộp (${Math.round((cellUsed / cellCap) * 100)}%)</span>
        </div>
        ${cellGridHtml}
        <div class="hud-section-label">ĐANG XẾP TRONG Ô ${activeCellCode} (${inThisCell.length} mã)</div>
        <div class="hud-item-list">${inCellHtml}</div>
        <div class="hud-section-label">THÊM HÀNG VÀO Ô ${activeCellCode}</div>
        <div class="hud-cell-search">
          <input type="search" id="hudCellSearchInput" value="${escapeHtml(cellSearchQuery)}" placeholder="Tìm mã, tên, hãng HYD/KUT/KIT..." />
        </div>
        <div class="hud-item-list">${candHtml}</div>
        <div class="hud-footer-actions">
          <button type="button" id="hudBtnAllPallet" class="hud3d-mini-btn">📦 Ra Pallet hết</button>
          <button type="button" id="hudBtnResetAssign" class="hud3d-mini-btn">↺ Mặc định</button>
        </div>
      `;

      // Bind cell picker, add, remove, search
      inspectorBodyEl.querySelectorAll("[data-pick-cell]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedCellNum = Number(btn.dataset.pickCell);
          rebuildDynamicScene();
          updateInspector(stat.id, selectedCellNum);
        });
      });
      inspectorBodyEl.querySelectorAll("[data-assign-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          rackAssignments[btn.dataset.assignKey] = activeCellCode;
          refreshAfterAssignment();
        });
      });
      inspectorBodyEl.querySelectorAll("[data-unassign-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          rackAssignments[btn.dataset.unassignKey] = "PALLET";
          refreshAfterAssignment();
        });
      });
      const searchEl = document.getElementById("hudCellSearchInput");
      if (searchEl) {
        searchEl.addEventListener("input", () => {
          cellSearchQuery = searchEl.value;
          const pos = searchEl.selectionStart;
          updateInspector(stat.id, selectedCellNum);
          const nextInput = document.getElementById("hudCellSearchInput");
          if (nextInput) { nextInput.focus(); nextInput.setSelectionRange(pos, pos); }
        });
      }
      document.getElementById("hudBtnAllPallet")?.addEventListener("click", () => {
        assignableStockList.forEach((it) => { rackAssignments[it.key] = "PALLET"; });
        refreshAfterAssignment();
      });
      document.getElementById("hudBtnResetAssign")?.addEventListener("click", () => {
        rackAssignments = {};
        refreshAfterAssignment();
      });
      inspectorEl.hidden = false;
      return;
    }

    // Chế độ xem tổng quan kệ (KHO KHÍ, PALLET, hoặc chưa chọn ô)
    const topRows = stat.items.slice(0, 8).map((item) => `
      <div class="hud-item-row">
        <div>
          <strong>${escapeHtml(item.material)}</strong>
          <small>${escapeHtml(item.description || "Không có mô tả")}</small>
        </div>
        <span>${numFmt.format(item.qty)} ${escapeHtml(item.unit)}</span>
      </div>
    `).join("") || `<p class="hud-empty">Không có vật tư nào ở khu vực này.</p>`;

    const brandSection = (stat.zone === "VLH" && stat.brands && stat.brands.size > 0)
      ? `<div class="hud-section-label">TỒN THEO HÃNG (MÃ LÔ)</div>
         <div class="hud-chips">${[...stat.brands.entries()]
           .sort((a, b) => b[1] - a[1])
           .map(([k, q]) => {
             const b = VLH_BRANDS[k] || VLH_BRANDS.OTHER;
             return `<span class="hud-chip" style="border-left:3px solid ${b.accent}"><strong>${b.name} (${b.code})</strong>: ${numFmt.format(q)} kg</span>`;
           }).join("")}</div>`
      : "";

    const capacityLabel = stat.id === "PALLET"
      ? "KHU PALLET CHỜ XẾP (6 PALLET · 60 HỘP/PALLET)"
      : "SỨC CHỨA KHU VỰC";
    const capacitySection = stat.maxBoxes
      ? `<div class="hud-section-label">${capacityLabel}</div>
         <div class="hud-chips">
           <span class="hud-chip"><strong>${numFmt.format(stat.boxCount || 0)}</strong> / ${numFmt.format(stat.maxBoxes)} hộp</span>
           <span class="hud-chip">Đầy <strong>${Math.round(((stat.boxCount || 0) / stat.maxBoxes) * 100)}%</strong></span>
         </div>`
      : "";

    inspectorBodyEl.innerHTML = `
      <div class="hud-chips">${unitBadges}</div>
      ${capacitySection}
      ${cellGridHtml}
      ${brandSection}
      <div class="hud-section-label">TOP VẬT TƯ TỒN KHO (${stat.skuCount} mã)</div>
      <div class="hud-item-list">${topRows}</div>
      <a class="hud-jump-btn" href="#stock">Mở bảng chi tiết Tồn kho ↗</a>
    `;
    inspectorBodyEl.querySelectorAll("[data-pick-cell]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedCellNum = Number(btn.dataset.pickCell);
        rebuildDynamicScene();
        updateInspector(stat.id, selectedCellNum);
      });
    });
    inspectorEl.hidden = false;
  }

  function updateTelemetryBar() {
    const el = document.getElementById("hud3dTelemetry");
    if (!el) return;
    const totalSku = [...bayStats.values()].reduce((s, b) => s + b.skuCount, 0);
    el.innerHTML = `
      <span><b>TẦNG TRỆT</b> Mặt bằng thật</span>
      <span><b>${totalSku}</b> Mã tồn kho</span>
      <span><b>${latestData.errors || 0}</b> Hàng lỗi</span>
      <span><b>${xrayMode ? "X-RAY" : "AAA PBR"}</b> · Gác lửng ${showMezzanine ? "Hiện" : "Ẩn"}</span>
    `;
  }

  function syncTourButton() {
    const btn = document.getElementById("btn3dAutoTour");
    if (btn) btn.classList.toggle("is-active", autoTour);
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
      return {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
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
            const { code, cellNum } = hits[0].object.userData;
            const obj = bayObjects.get(code);
            if (obj) {
              selectedCode = code;
              selectedCellNum = cellNum || 0;
              rebuildDynamicScene();
              updateInspector(code, selectedCellNum);
              const { x, z } = obj.layout;
              flyTo([x + (code === "C" ? -8.5 : 8.5), 6.2, z + (code === "D" ? 8.5 : (code === "E" ? -8.5 : 7.5))], [x, 2.0, z]);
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

    const panRight = new THREE.Vector3();
    const panForward = new THREE.Vector3();
    const applyScreenPan = (dx, dy) => {
      const speed = camState.spherical.radius * 0.0015;
      camera.updateMatrixWorld();
      panRight.setFromMatrixColumn(camera.matrixWorld, 0);
      panRight.y = 0;
      if (panRight.lengthSq() > 1e-6) panRight.normalize();

      panForward.crossVectors(camera.up, panRight).normalize();

      camState.desiredTarget.addScaledVector(panRight, -dx * speed);
      camState.desiredTarget.addScaledVector(panForward, dy * speed);
      camState.desiredTarget.x = Math.max(-16, Math.min(20, camState.desiredTarget.x));
      camState.desiredTarget.z = Math.max(-16, Math.min(26, camState.desiredTarget.z));
    };

    dom.addEventListener("pointermove", (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointers.size === 2) {
        const m = getPinchMetrics();
        if (lastPinchDist > 0) {
          camState.desiredSpherical.radius = Math.max(10, Math.min(56, camState.desiredSpherical.radius + (lastPinchDist - m.dist) * 0.08));
        }
        applyScreenPan(m.midX - lastPinchMidX, m.midY - lastPinchMidY);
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
          applyScreenPan(dx, dy);
        } else {
          const sens = e.pointerType === "touch" ? 0.0085 : 0.0065;
          camState.desiredSpherical.theta -= dx * sens;
          camState.desiredSpherical.phi = Math.max(0.26, Math.min(1.42, camState.desiredSpherical.phi - dy * (sens * 0.9)));
        }
        if (tooltipEl) tooltipEl.hidden = true;
        return;
      }

      if (e.pointerType === "touch" || isMobile) return;
      const rect = dom.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) {
        const { code, cellNum } = hits[0].object.userData;
        hoveredCode = code;
        hoveredCellNum = cellNum || 0;
        dom.style.cursor = "pointer";
        const stat = bayStats.get(code);
        if (stat && tooltipEl) {
          const cellTitle = cellNum ? `Ô ${code}${cellNum} · ${stat.name}` : `${stat.code} · ${stat.name}`;
          const cellHint = cellNum ? `Bấm để phân bổ hàng trực tiếp vào Ô ${code}${cellNum}` : `${stat.slotLabel} · ${stat.skuCount} mã tồn`;
          tooltipEl.innerHTML = `<strong>${cellTitle}</strong><span>${cellHint}</span>`;
          tooltipEl.style.left = `${e.clientX - rect.left + 14}px`;
          tooltipEl.style.top = `${e.clientY - rect.top - 12}px`;
          tooltipEl.hidden = false;
        }
      } else {
        hoveredCode = "";
        hoveredCellNum = 0;
        dom.style.cursor = "grab";
        if (tooltipEl) tooltipEl.hidden = true;
      }
    });

    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      autoTour = false;
      syncTourButton();
      camState.desiredSpherical.radius = Math.max(10, Math.min(56, camState.desiredSpherical.radius + e.deltaY * 0.025));
    }, { passive: false });

    dom.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function bindToolbarEvents() {
    document.querySelectorAll("[data-cam-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = CAMERA_PRESETS[btn.dataset.camPreset];
        if (!preset) return;
        autoTour = false;
        syncTourButton();
        flyTo(preset.pos, preset.target);
        document.querySelectorAll("[data-cam-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });

    document.getElementById("btn3dAssign")?.addEventListener("click", () => {
      // Mở nhanh trình phân bổ trực tiếp bằng cách chọn Ô A1 và hướng góc nhìn vào kệ
      autoTour = false;
      syncTourButton();
      selectedCode = "A";
      selectedCellNum = 1;
      rebuildDynamicScene();
      updateInspector("A", 1);
      flyTo(CAMERA_PRESETS.vlh.pos, CAMERA_PRESETS.vlh.target);
    });

    document.getElementById("btn3dAutoTour")?.addEventListener("click", () => {
      autoTour = !autoTour;
      syncTourButton();
    });

    const mezzBtn = document.getElementById("btn3dMezzanine");
    if (mezzBtn) {
      mezzBtn.addEventListener("click", () => {
        showMezzanine = !showMezzanine;
        if (mezzanineGroup) mezzanineGroup.visible = showMezzanine;
        mezzBtn.classList.toggle("is-active", showMezzanine);
        mezzBtn.textContent = showMezzanine ? "▤ Gác lửng: Hiện" : "▤ Gác lửng: Ẩn";
        updateTelemetryBar();
      });
    }

    const xrayBtn = document.getElementById("btn3dXray");
    if (xrayBtn) {
      xrayBtn.addEventListener("click", () => {
        xrayMode = !xrayMode;
        xrayBtn.classList.toggle("is-active", xrayMode);
        xrayBtn.textContent = xrayMode ? "✦ Chế độ PBR" : "◈ X-Ray";
        rebuildDynamicScene();
        updateTelemetryBar();
      });
    }

    document.getElementById("btn3dFullscreen")?.addEventListener("click", () => {
      if (!document.fullscreenElement) container?.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.();
    });

    document.getElementById("btn3dCloseInspector")?.addEventListener("click", () => {
      selectedCellNum = 0;
      updateInspector("");
      rebuildDynamicScene();
    });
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
      camState.desiredSpherical.theta += dt * 0.12;
    }

    const damp = 1 - Math.exp(-5.5 * dt);
    camState.target.lerp(camState.desiredTarget, damp);
    camState.spherical.radius += (camState.desiredSpherical.radius - camState.spherical.radius) * damp;
    camState.spherical.theta += (camState.desiredSpherical.theta - camState.spherical.theta) * damp;
    camState.spherical.phi += (camState.desiredSpherical.phi - camState.spherical.phi) * damp;

    const sph = new THREE.Spherical(camState.spherical.radius, camState.spherical.phi, camState.spherical.theta);
    camera.position.setFromSpherical(sph).add(camState.target);
    camera.lookAt(camState.target);

    beaconMeshes.forEach((b, i) => b.scale.setScalar(0.85 + Math.sin(elapsed * 3.5 + i) * 0.25));
    bayObjects.forEach((obj, code) => {
      const targetOp = code === selectedCode ? 0.36 : (code === hoveredCode ? 0.28 : 0.12);
      obj.halo.material.opacity += (targetOp - obj.halo.material.opacity) * 0.15;
    });
    if (dustPoints) dustPoints.rotation.y = elapsed * 0.012;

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
    scene.fog = new THREE.FogExp2(0x091115, 0.013);

    const w = canvasWrap.clientWidth || 960;
    const h = canvasWrap.clientHeight || 620;
    camera = new THREE.PerspectiveCamera(44, w / h, 0.3, 180);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.2 : 2));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = !isMobile;
    if (!isMobile) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputEncoding = THREE.sRGBEncoding;

    canvasWrap.replaceChildren(renderer.domElement);
    scene.environment = createEnvironmentMap(renderer);

    camState.target = new THREE.Vector3(0.5, 2.0, 0);
    camState.desiredTarget = new THREE.Vector3(0.5, 2.0, 0);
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
    preloadCustomModels();
  }

  window.Warehouse3D = {
    updateData(data) {
      latestData = data || latestData;
      computeBayStats(latestData);
      if (initialized) {
        rebuildDynamicScene();
        updateTelemetryBar();
        if (selectedCode) updateInspector(selectedCode, selectedCellNum);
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
