const SHEET_ID = "1CaSqTkGwf5SEf2oWLuripnxBwOZvLc1q1kUq1n2EXYc";
const GIDS = {
  inbound: "0",
  stock: "1647974832",
  movement: "1908215423",
  paintRatio: "754629630",
  endedProjects: "748749546"
};

const state = {
  inbound: [],
  stock: [],
  movement: [],
  unified: [],
  endedProjects: new Set(),
  paintRatios: new Map(),
  errors: 0
};

const charts = {};
const numberAnimations = new WeakMap();
const reportTables = new Map();
const REPORT_PAGE_SIZE = 20;
let selectedStockGroup = "";
let selectedConsumptionProject = "";
const BUSINESS_GROUPS = {
  "Sơn": new Set(["11000", "11001", "11020"]),
  "VLH": new Set(["11013", "11012", "11010"]),
  "Khí": new Set(["11011", "23000"])
};
const MATERIAL_NAMES = {
  "11000": "Sơn",
  "11001": "Dung môi, hóa chất",
  "11020": "Hóa chất làm sạch",
  "11013": "Thuốc hàn",
  "11012": "Dây hàn",
  "11010": "Que hàn",
  "11011": "Khí công nghiệp",
  "23000": "Nhiên liệu"
};

const byId = (id) => document.getElementById(id);
const numFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const trendNumFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 });
const dateFmt = new Intl.DateTimeFormat("vi-VN");

function csvUrl(gid) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}&_t=${Date.now()}`;
}

function parseNumber(value) {
  if (value === null || value === undefined) return 0;
  const cleaned = String(value).trim().replace(/\s/g, "").replace(/,/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  const usDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/);
  if (usDate) {
    const month = Number(usDate[1]);
    const day = Number(usDate[2]);
    const year = Number(usDate[3]);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return date;
    }
    return null;
  }

  const localIsoDate = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (localIsoDate) {
    return new Date(
      Number(localIsoDate[1]),
      Number(localIsoDate[2]) - 1,
      Number(localIsoDate[3])
    );
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getBusinessGroup(rawGroup) {
  const text = String(rawGroup || "").trim();
  const codeMatch = text.match(/^(\d{5})/);
  const code = codeMatch ? codeMatch[1] : "";
  if (BUSINESS_GROUPS["Sơn"].has(code)) return "Sơn";
  if (BUSINESS_GROUPS["VLH"].has(code)) return "VLH";
  if (BUSINESS_GROUPS["Khí"].has(code)) return "Khí";
  return "Khác";
}

function normalizeBusinessQuantity(item) {
  const isVlh = item.businessGroup === "VLH";
  const isKilogram = /^(kg|kig?|kilogram)$/i.test(String(item.unit || "").trim());
  if (isVlh && isKilogram) {
    item.qty /= 1000;
    item.unit = "Tấn";
  }
  return item;
}

function normalizeSearchText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

function cleanProjectName(rawName) {
  let name = String(rawName || "").trim().replace(/\s+/g, " ");
  if (!name) return "";
  name = name.replace(/^(?:(?:DG|VT|D\d+)\s+(?:TN|XK)\b|(?:DG|VT|D\d+)\b)\s*[-–—:]?\s*/i, "");
  return name.trim();
}

function mapInbound(row) {
  const qty = parseNumber(row["Qty in unit of entry"] ?? row["Số lượng"] ?? 0);
  const date = parseDate(row["Document Date"] ?? row["Ngày chứng từ"]);
  const item = {
    type: "Nhập kho",
    date,
    group: row["Phân nhóm (Material group)"] || "Không rõ",
    businessGroup: getBusinessGroup(row["Phân nhóm (Material group)"]),
    material: row["Material"] || row["Mã vật tư (Material)"] || "",
    description: row["Material Description"] || row["Diễn giải (Material description)"] || "",
    batch: row["Batch"] || row["Lô (Batch)"] || "",
    project: cleanProjectName(row["Project name"] || row["Tên dự án (Project name)"] || ""),
    receiver: String(row["Đơn vị nhận"] ?? "").trim(),
    qty,
    unit: row["Unit of Entry"] || row["Đơn vị tính chính (Base unit)"] || "",
    movement: row["Document Header Text"] || ""
  };
  item.isValid = Boolean(item.material || item.description) && Number.isFinite(item.qty);
  return normalizeBusinessQuantity(item);
}

function mapStock(row) {
  const qty = parseNumber(row["Số lượng tồn (UU) (Unrestricted used sto"] ?? 0);
  const item = {
    type: "Tồn kho",
    date: null,
    group: row["Phân nhóm (Material group)"] || "Không rõ",
    businessGroup: getBusinessGroup(row["Phân nhóm (Material group)"]),
    material: row["Mã vật tư (Material)"] || "",
    description: row["Diễn giải (Material description)"] || "",
    batch: row["Lô (Batch)"] || "",
    project: cleanProjectName(row["Tên dự án (Project name)"] || ""),
    qty,
    unit: row["Đơn vị tính chính (Base unit)"] || "",
    movement: "Current Stock"
  };
  item.isValid = Boolean(item.material || item.description) && Number.isFinite(item.qty);
  return normalizeBusinessQuantity(item);
}

function mapMovement(row) {
  const qty = parseNumber(row["Quantity"] ?? row["Qty in unit of entry"] ?? 0);
  const date = parseDate(row["Document Date"] ?? row["Posting Date"]);
  const item = {
    type: "Giao dịch",
    date,
    group: row["Phân nhóm (Material group)"] || "Không rõ",
    businessGroup: getBusinessGroup(row["Phân nhóm (Material group)"]),
    material: row["Material"] || "",
    description: row["Material Description"] || "",
    batch: row["Batch"] || "",
    project: cleanProjectName(row["Project name"] || ""),
    qty,
    unit: row["Base Unit of Measure"] || row["Unit of Entry"] || "",
    movement: row["Movement Type Text"] || row["Document Header Text"] || ""
  };
  item.isValid = Boolean(item.material || item.description) && Number.isFinite(item.qty);
  return normalizeBusinessQuantity(item);
}

function loadCsv(url) {
  return new Promise((resolve, reject) => {
    Papa.parse(url, {
      header: true,
      skipEmptyLines: true,
      download: true,
      complete: (result) => resolve(result.data || []),
      error: reject
    });
  });
}

function aggregate(list, keyFn, valueFn = (x) => x.qty) {
  const map = new Map();
  for (const item of list) {
    const key = keyFn(item);
    map.set(key, (map.get(key) || 0) + valueFn(item));
  }
  return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
}

function renderReportPage(id) {
  const report = reportTables.get(id);
  const body = byId(`${id}Body`);
  const pagination = document.querySelector(`[data-pagination="${id}"]`);
  const pages = Math.max(1, Math.ceil(report.rows.length / REPORT_PAGE_SIZE));
  report.page = Math.min(Math.max(report.page, 0), pages - 1);
  body.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const item of report.rows.slice(report.page * REPORT_PAGE_SIZE, (report.page + 1) * REPORT_PAGE_SIZE)) {
    const cells = Array.isArray(item) ? item : item.cells;
    const details = !Array.isArray(item) && Array.isArray(item.details) ? item.details : null;
    const row = document.createElement("tr");
    if (!Array.isArray(item) && item.className) row.className = item.className;
    for (const value of cells) {
      const cell = document.createElement("td");
      cell.textContent = String(value);
      row.appendChild(cell);
    }
    fragment.appendChild(row);

    if (details && details.length) {
      row.classList.add("row-expandable");
      row.title = "Bấm để xem / ẩn chi tiết các lượt";
      const subRows = details.map((subCells) => {
        const subTr = document.createElement("tr");
        subTr.className = "row-sub-detail";
        subTr.hidden = true;
        for (const v of subCells) {
          const td = document.createElement("td");
          td.textContent = String(v);
          subTr.appendChild(td);
        }
        fragment.appendChild(subTr);
        return subTr;
      });
      row.addEventListener("click", () => {
        const open = !row.classList.contains("is-expanded");
        row.classList.toggle("is-expanded", open);
        const firstTd = row.firstElementChild;
        if (firstTd) {
          firstTd.textContent = firstTd.textContent.replace(/^[▸▾]/, open ? "▾" : "▸");
        }
        subRows.forEach((tr) => { tr.hidden = !open; });
      });
    }
  }
  if (!report.rows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = body.closest("table").querySelectorAll("th").length;
    cell.className = "report-empty";
    cell.textContent = "Không có dữ liệu phù hợp.";
    row.appendChild(cell);
    fragment.appendChild(row);
  }
  body.appendChild(fragment);
  byId(`${id}Count`).textContent = `${numFmt.format(report.rows.length)} dòng`;
  pagination.querySelector("span").textContent = `Trang ${report.page + 1} / ${pages}`;
  pagination.querySelector('[data-direction="-1"]').disabled = report.page === 0;
  pagination.querySelector('[data-direction="1"]').disabled = report.page >= pages - 1;
}

function setReportRows(id, rows) {
  reportTables.set(id, { rows, page: 0 });
  renderReportPage(id);
}

function isTransfer(item) {
  const description = String(item.movement || "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\bchuyen\s+(ton|batch)\b/.test(description);
}

function trendUnit(item) {
  return String(item.unit || "").trim().toLocaleUpperCase("vi-VN");
}

function getTrendRows(data) {
  return data.filter((item) =>
    item.type === "Nhập kho" && item.date && item.qty !== 0 &&
    trendUnit(item) && !isTransfer(item)
  );
}

function trendMaterial(item) {
  const group = String(item.group || "").trim();
  const code = group.match(/^(\d{5})(?:\D|$)/);
  return code ? code[1] : group;
}

function populateTrendMaterials(rows) {
  const select = byId("trendMaterial");
  const previous = select.value;
  const materials = new Map();
  for (const row of rows) {
    const key = trendMaterial(row);
    if (!materials.has(key)) materials.set(key, MATERIAL_NAMES[key] || row.group);
  }
  const keys = [...materials.keys()].sort((a, b) => materials.get(a).localeCompare(materials.get(b), "vi"));
  select.replaceChildren();
  if (!keys.length) {
    select.add(new Option("Không có dữ liệu", ""));
    select.disabled = true;
    return "";
  }
  keys.forEach((key) => select.add(new Option(materials.get(key), key)));
  select.disabled = false;
  select.value = materials.has(previous) ? previous : keys[0];
  return select.value;
}

function populateTrendUnits(rows) {
  const select = byId("trendUnit");
  const previous = select.value;
  const counts = new Map();
  for (const row of rows) {
    const unit = trendUnit(row);
    counts.set(unit, (counts.get(unit) || 0) + 1);
  }
  const units = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b, "vi"));
  select.replaceChildren();
  if (!units.length) {
    select.add(new Option("Không có dữ liệu", ""));
    select.disabled = true;
    return "";
  }
  units.forEach((unit) => select.add(new Option(unit, unit)));
  select.disabled = false;
  select.value = counts.has(previous) ? previous : units[0];
  return select.value;
}

function monthlyInOut(rows, unit) {
  const months = new Map();
  for (const row of rows) {
    if (trendUnit(row) !== unit) continue;
    const key = `${row.date.getFullYear()}-${String(row.date.getMonth() + 1).padStart(2, "0")}`;
    if (!months.has(key)) months.set(key, { inbound: 0, outbound: 0 });
    const totals = months.get(key);
    if (row.qty > 0) totals.inbound += row.qty;
    else totals.outbound -= row.qty;
  }
  const keys = [...months.keys()].sort();
  if (!keys.length) return [];
  const [startYear, startMonth] = keys[0].split("-").map(Number);
  const [endYear, endMonth] = keys[keys.length - 1].split("-").map(Number);
  const results = [];
  for (let month = startYear * 12 + startMonth - 1; month <= endYear * 12 + endMonth - 1; month++) {
    const key = `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}`;
    results.push({ month: key, ...(months.get(key) || { inbound: 0, outbound: 0 }) });
  }
  return results;
}

function populateConsumptionSelect(id, options, allLabel) {
  const select = byId(id);
  const previous = select.value;
  select.replaceChildren();
  if (!options.length) {
    select.add(new Option("Không có dữ liệu", ""));
    select.disabled = true;
    return "";
  }
  if (allLabel) select.add(new Option(allLabel, ""));
  options.forEach(([value, label]) => select.add(new Option(label, value)));
  select.disabled = false;
  select.value = options.some(([value]) => value === previous) ? previous : (allLabel ? "" : options[0][0]);
  return select.value;
}

function consumptionMaterialKey(row) {
  const material = String(row.material || "").trim();
  return JSON.stringify([material, material ? "" : String(row.description || "").trim()]);
}

function formatPaintSplit(materialCode, qty, unit) {
  const ratio = state.paintRatios.get(String(materialCode || "").trim());
  if (!ratio || !qty) return "—";
  const sonQty = qty * ratio.sonRatio;
  const keoQty = qty * ratio.keoRatio;
  const u = unit ? ` ${unit}` : "";
  if (ratio.keo > 0) {
    return `${numFmt.format(sonQty)} Sơn + ${numFmt.format(keoQty)} Keo${u}`;
  }
  return `${numFmt.format(sonQty)} Sơn${u}`;
}

function isEndedProject(name) {
  return state.endedProjects.has(normalizeProjectKey(name));
}

function renderProjectDetails(bars, unit) {
  const panel = byId("projectDetails");
  if (!panel) return;
  const matched = selectedConsumptionProject
    ? bars.filter((row) => row.project === selectedConsumptionProject)
    : [];
  panel.hidden = !selectedConsumptionProject || !matched.length;
  if (panel.hidden) return;

  const ended = isEndedProject(selectedConsumptionProject);
  byId("projectDetailsTitle").textContent = ended
    ? `🔴 ${selectedConsumptionProject} (Đã kết thúc)`
    : selectedConsumptionProject;
  const unitSummaryMap = new Map();
  for (const r of matched) {
    const u = r.unit || unit || "";
    unitSummaryMap.set(u, (unitSummaryMap.get(u) || 0) + r.qty);
  }
  const unitSummaryText = [...unitSummaryMap.entries()]
    .map(([u, q]) => `${trendNumFmt.format(q)}${u ? ` ${u}` : ""}`)
    .join(" · ");
  byId("projectDetailsSummary").textContent =
    `${matched.length} mã vật tư · Tổng xuất: ${unitSummaryText}`;

  const body = byId("projectDetailsBody");
  body.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const row of matched) {
    const rowUnit = row.unit || unit || "";
    const tr = document.createElement("tr");
    if (ended) tr.className = "row-ended";
    for (const val of [
      row.businessGroup || "Khác",
      row.materialCode || "Không có mã",
      row.description || "—",
      trendNumFmt.format(row.qty),
      rowUnit,
      formatPaintSplit(row.materialCode, row.qty, rowUnit)
    ]) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }
    fragment.appendChild(tr);
  }
  body.appendChild(fragment);
}

function renderConsumption(data) {
  const outbound = getTrendRows(data).filter((row) => row.qty < 0);
  const rows = outbound.filter((row) => String(row.project || "").trim());
  const projects = [...new Set(rows.map((row) => row.project.trim()))]
    .sort((a, b) => a.localeCompare(b, "vi"));
  const project = populateConsumptionSelect(
    "consumptionProject",
    projects.map((name) => [name, isEndedProject(name) ? `🔴 ${name} (Đã kết thúc)` : name]),
    "Tất cả dự án"
  );
  const selectedGroup = byId("consumptionGroup")?.value || "";
  const projectRows = rows.filter((row) =>
    (!project || row.project.trim() === project) &&
    (!selectedGroup || row.businessGroup === selectedGroup)
  );
  const materials = new Map();
  for (const row of projectRows) {
    const key = consumptionMaterialKey(row);
    if (!materials.has(key)) materials.set(key, [row.material, row.description].filter(Boolean).join(" · "));
  }
  const materialOptions = [...materials.entries()].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const material = populateConsumptionSelect("consumptionMaterial", materialOptions, "Tất cả vật tư");
  const materialRows = projectRows.filter((row) => !material || consumptionMaterialKey(row) === material);
  const unit = "";
  const totals = new Map();
  for (const row of materialRows) {
    const rowUnit = trendUnit(row);
    const matKey = consumptionMaterialKey(row);
    const projName = row.project.trim();
    const key = JSON.stringify([projName, matKey, rowUnit]);
    if (!totals.has(key)) {
      totals.set(key, {
        project: projName,
        businessGroup: row.businessGroup || "Khác",
        material: materials.get(matKey),
        materialCode: String(row.material || "").trim(),
        description: String(row.description || "").trim(),
        unit: rowUnit,
        qty: 0
      });
    }
    totals.get(key).qty -= row.qty;
  }
  const bars = [...totals.values()].sort((a, b) => b.qty - a.qty || a.project.localeCompare(b.project, "vi") || a.material.localeCompare(b.material, "vi"));

  // Gộp theo từng Dự án × 3 nhóm vật tư (Sơn, VLH, Khí) để vẽ biểu đồ chồng gọn gàng
  const projectMap = new Map();
  for (const row of bars) {
    if (!projectMap.has(row.project)) {
      projectMap.set(row.project, {
        project: row.project,
        ended: isEndedProject(row.project),
        "Sơn": 0,
        "VLH": 0,
        "Khí": 0,
        "Khác": 0,
        groupUnits: { "Sơn": new Map(), "VLH": new Map(), "Khí": new Map(), "Khác": new Map() },
        total: 0
      });
    }
    const p = projectMap.get(row.project);
    const grp = ["Sơn", "VLH", "Khí"].includes(row.businessGroup) ? row.businessGroup : "Khác";
    p[grp] += row.qty;
    p.groupUnits[grp].set(row.unit, (p.groupUnits[grp].get(row.unit) || 0) + row.qty);
    p.total += row.qty;
  }
  const stackedProjects = [...projectMap.values()].sort(
    (a, b) => b.total - a.total || a.project.localeCompare(b.project, "vi")
  );
  if (selectedConsumptionProject && !projectMap.has(selectedConsumptionProject)) {
    selectedConsumptionProject = "";
  }

  const groupDefs = [
    { key: "Sơn", color: "#e26038" },
    { key: "VLH", color: "#899e72" },
    { key: "Khí", color: "#538fa6" }
  ];
  if (stackedProjects.some((p) => p["Khác"] > 0)) {
    groupDefs.push({ key: "Khác", color: "#9c8bc4" });
  }

  const series = groupDefs.map((g) => ({
    name: g.key,
    type: "bar",
    stack: "total",
    barMaxWidth: 24,
    itemStyle: { color: g.color, borderRadius: 2 },
    emphasis: { focus: "series" },
    data: stackedProjects.map((p) => ({
      value: p[g.key] || 0,
      project: p.project,
      ended: p.ended,
      total: p.total,
      unit,
      itemStyle: p.ended ? { borderColor: "#c63631", borderWidth: 1.5 } : undefined
    }))
  }));

  // Series trong suốt chỉ để hiện tổng số ở cuối thanh chồng
  series.push({
    name: "Tổng",
    type: "bar",
    stack: "total",
    barMaxWidth: 24,
    silent: true,
    itemStyle: { color: "transparent" },
    tooltip: { show: false },
    label: {
      show: true,
      position: "right",
      formatter: (params) => trendNumFmt.format(params.data.total),
      color: "#384b44",
      fontWeight: 700,
      fontSize: 11
    },
    data: stackedProjects.map((p) => ({ value: 0, total: p.total, project: p.project }))
  });

  charts.consumption.setOption({
    ...chartOptionBase(),
    legend: {
      top: 0,
      left: 0,
      data: groupDefs.map((g) => g.key),
      textStyle: { color: "#4e6058", fontSize: 11, fontWeight: 600 }
    },
    grid: { left: 12, right: 95, top: 36, bottom: 28, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (items) => {
        const idx = items?.[0]?.dataIndex;
        const p = stackedProjects[idx];
        if (!p) return "";
        const title = p.ended ? `🔴 ${p.project} (Đã kết thúc)` : p.project;
        const lines = groupDefs
          .filter((g) => p[g.key] > 0)
          .map((g) => {
            const detail = [...p.groupUnits[g.key].entries()]
              .map(([u, q]) => `${trendNumFmt.format(q)} ${u}`)
              .join(" + ");
            return `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${g.color};margin-right:6px"></span>${g.key}: <b>${detail}</b>`;
          });
        const totalLine = unit
          ? `Tổng: <b>${trendNumFmt.format(p.total)} ${unit}</b> · `
          : "";
        return `<div style="font-size:12px;line-height:1.6"><b>${title}</b><br/>${lines.join("<br/>")}<br/><span style="color:#65756a">${totalLine}Bấm vào thanh để xem chi tiết mã VT</span></div>`;
      }
    },
    xAxis: { type: "value", name: unit || "Tất cả ĐVT", splitLine: { lineStyle: { color: "#edf1f2" } }, axisLabel: { color: "#809097" } },
    yAxis: {
      type: "category",
      inverse: true,
      triggerEvent: true,
      data: stackedProjects.map((p) => `${p.ended ? "[KT] " : ""}${p.project}`),
      axisLabel: {
        width: 250,
        overflow: "truncate",
        fontSize: 11,
        fontWeight: (val) => String(val).startsWith("[KT] ") ? 700 : 500,
        color: (val) => String(val).startsWith("[KT] ") ? "#c63631" : "#4b5e56"
      }
    },
    dataZoom: stackedProjects.length > 12
      ? [{ type: "slider", yAxisIndex: 0, right: 4, width: 12, startValue: 0, endValue: 11 }, { type: "inside", yAxisIndex: 0 }]
      : [],
    series,
    graphic: stackedProjects.length ? [] : [{ type: "text", left: "center", top: "middle", style: { text: "Không có dữ liệu phù hợp", fill: "#809097", fontSize: 13 } }]
  }, true);

  renderProjectDetails(bars, unit);

  const missingProject = outbound.length - rows.length;
  byId("consumptionNote").textContent = `Biểu đồ chồng gộp 3 nhóm Sơn · VLH · Khí cho từng dự án (nhãn đỏ [KT] = dự án đã kết thúc). Bấm vào bất kỳ thanh dự án nào để mở chi tiết từng mã vật tư bên dưới. ${numFmt.format(missingProject)} dòng xuất thiếu dự án không được tính.`;
  const search = normalizeSearchText(byId("projectReportSearch").value);
  setReportRows("projectReport", bars.filter((row) =>
    !search || normalizeSearchText(`${row.project} ${row.material} ${row.unit}`).includes(search)
  ).map((row) => {
    const ended = isEndedProject(row.project);
    return {
      className: ended ? "row-ended" : "",
      cells: [
        row.project,
        ended ? "Đã kết thúc" : "Hoạt động",
        row.materialCode || "Không có mã",
        row.description || "—",
        trendNumFmt.format(row.qty),
        row.unit
      ]
    };
  }));

  // Bảng vật tư tồn kho theo dự án (ưu tiên dự án đã kết thúc lên trên và tô đỏ)
  const stockByProj = new Map();
  const stockRows = data.filter((r) => r.type === "Tồn kho" && String(r.project || "").trim());
  for (const r of stockRows) {
    const proj = r.project.trim();
    if (project && proj !== project) continue;
    if (selectedGroup && r.businessGroup !== selectedGroup) continue;
    const matCode = String(r.material || "").trim();
    const displayed = displayStockQuantity(r);
    const u = String(displayed.unit || "").trim() || "Không rõ";
    const key = JSON.stringify([proj, matCode, u.toLocaleUpperCase("vi-VN")]);
    if (!stockByProj.has(key)) {
      stockByProj.set(key, {
        project: proj,
        material: matCode,
        description: String(r.description || "").trim(),
        qty: 0,
        unit: u,
        ended: isEndedProject(proj)
      });
    }
    stockByProj.get(key).qty += displayed.qty;
  }
  const projectStockList = [...stockByProj.values()]
    .filter((row) => Math.abs(row.qty) > 1e-9)
    .filter((row) => !search || normalizeSearchText(`${row.project} ${row.material} ${row.description}`).includes(search))
    .sort((a, b) => Number(b.ended) - Number(a.ended) || b.qty - a.qty || a.project.localeCompare(b.project, "vi"));

  setReportRows("projectStockReport", projectStockList.map((row) => ({
    className: row.ended ? "row-ended" : "",
    cells: [
      row.project,
      row.ended ? "Đã kết thúc" : "Hoạt động",
      row.material || "Không có mã",
      row.description || "—",
      trendNumFmt.format(row.qty),
      row.unit,
      formatPaintSplit(row.material, row.qty, row.unit)
    ]
  })));
}

function dateInputValue(date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initializeComparisonDates() {
  if (byId("compareDayB").value) return;
  const latestTime = state.inbound.reduce((latest, row) => row.date ? Math.max(latest, row.date.getTime()) : latest, -Infinity);
  const latest = Number.isFinite(latestTime) ? new Date(latestTime) : new Date();
  const month = new Date(latest.getFullYear(), latest.getMonth(), 1);
  const shiftedMonth = (offset) => dateInputValue(new Date(month.getFullYear(), month.getMonth() + offset, 1)).slice(0, 7);
  byId("compareDayB").value = dateInputValue(latest);
  byId("compareDayA").value = dateInputValue(new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() - 1));
  byId("compareMonthA1").value = shiftedMonth(-1);
  byId("compareMonthA2").value = shiftedMonth(-2);
  byId("compareMonthB1").value = shiftedMonth(0);
  byId("compareMonthB2").value = shiftedMonth(-1);
  const previousQuarter = new Date(latest.getFullYear(), Math.floor(latest.getMonth() / 3) * 3 - 3, 1);
  for (const [side, date] of [["A", previousQuarter], ["B", latest]]) {
    byId(`compareYear${side}`).value = date.getFullYear();
    byId(`compareQuarter${side}`).value = String(Math.floor(date.getMonth() / 3) + 1);
  }
}

function comparisonPeriod(mode, side) {
  if (mode === "day") {
    const input = byId(`compareDay${side}`);
    const value = input.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) return null;
    const start = parseDate(value);
    if (!start) return null;
    return { label: dateFmt.format(start), ranges: [[start, new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)]] };
  }
  if (mode === "month" || mode === "twoMonths") {
    const months = [byId(`compareMonth${side}1`).value];
    if (mode === "twoMonths") months.push(byId(`compareMonth${side}2`).value);
    if (months.some((value) => !/^\d{4}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) || new Set(months).size !== months.length) return null;
    const ranges = months.map((value) => {
      const [year, month] = value.split("-").map(Number);
      return [new Date(year, month - 1, 1), new Date(year, month, 1)];
    });
    return { label: months.map((value) => `${value.slice(5)}/${value.slice(0, 4)}`).join(" + "), ranges };
  }
  const year = Number(byId(`compareYear${side}`).value);
  const quarter = Number(byId(`compareQuarter${side}`).value);
  if (!Number.isInteger(year) || year < 1900 || year > 9999 || ![1, 2, 3, 4].includes(quarter)) return null;
  const startMonth = (quarter - 1) * 3;
  return { label: `Quý ${quarter}/${year}`, ranges: [[new Date(year, startMonth, 1), new Date(year, startMonth + 3, 1)]] };
}

function rowsInPeriod(rows, period) {
  return rows.filter((row) => period.ranges.some(([start, end]) => row.date >= start && row.date < end));
}

function comparisonTotals(rows) {
  const totals = { inbound: 0, outbound: 0, missingProject: 0, projects: new Map() };
  for (const row of rows) {
    if (row.qty > 0) totals.inbound += row.qty;
    else {
      totals.outbound -= row.qty;
      const project = String(row.project || "").trim();
      if (project) totals.projects.set(project, (totals.projects.get(project) || 0) - row.qty);
      else totals.missingProject++;
    }
  }
  return totals;
}

function renderComparison() {
  const mode = byId("compareMode").value;
  document.querySelectorAll("[data-compare-mode]").forEach((label) => {
    label.hidden = !label.dataset.compareMode.split(" ").includes(mode);
  });
  const periodA = comparisonPeriod(mode, "A");
  const periodB = comparisonPeriod(mode, "B");
  const error = byId("compareError");
  const results = byId("comparisonResults");
  if (!periodA || !periodB) {
    error.textContent = mode === "twoMonths"
      ? "Chọn đủ hai tháng khác nhau cho mỗi kỳ."
      : "Chọn đầy đủ ngày, tháng hoặc quý và năm hợp lệ cho cả hai kỳ.";
    error.hidden = false;
    results.hidden = true;
    return;
  }
  error.hidden = true;
  results.hidden = false;

  const eligible = getTrendRows(applyFilters(true));
  const groups = new Map();
  eligible.forEach((row) => groups.set(trendMaterial(row), MATERIAL_NAMES[trendMaterial(row)] || row.group));
  const groupOptions = [...groups.entries()].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const group = populateConsumptionSelect("compareGroup", groupOptions);
  const groupRows = eligible.filter((row) => trendMaterial(row) === group);
  const materials = new Map();
  groupRows.forEach((row) => materials.set(consumptionMaterialKey(row), [row.material, row.description].filter(Boolean).join(" · ")));
  const materialOptions = [...materials.entries()].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const material = populateConsumptionSelect("compareMaterial", materialOptions, "Tất cả mã vật tư");
  const materialRows = groupRows.filter((row) => !material || consumptionMaterialKey(row) === material);
  const units = [...new Set(materialRows.map(trendUnit))].sort((a, b) => a.localeCompare(b, "vi"));
  const unit = populateConsumptionSelect("compareUnit", units.map((name) => [name, name]));
  if (!group || !unit) {
    error.textContent = "Không có dữ liệu nhập – xuất có đơn vị phù hợp với bộ lọc hiện tại.";
    error.hidden = false;
    results.hidden = true;
    return;
  }
  const selectedRows = materialRows.filter((row) => trendUnit(row) === unit);
  const rowsA = rowsInPeriod(selectedRows, periodA);
  const rowsB = rowsInPeriod(selectedRows, periodB);
  const a = comparisonTotals(rowsA);
  const b = comparisonTotals(rowsB);

  const summary = byId("comparisonSummary");
  summary.replaceChildren();
  for (const [name, period, totals, count] of [["A", periodA, a, rowsA.length], ["B", periodB, b, rowsB.length]]) {
    const card = document.createElement("article");
    const heading = document.createElement("h3");
    heading.textContent = `Kỳ ${name} · ${period.label}`;
    card.appendChild(heading);
    for (const [label, value] of [["Nhập", totals.inbound], ["Xuất", totals.outbound]]) {
      const line = document.createElement("p");
      line.textContent = `${label}: `;
      const quantity = document.createElement("strong");
      quantity.textContent = `${trendNumFmt.format(value)} ${unit}`;
      line.appendChild(quantity);
      card.appendChild(line);
    }
    const note = document.createElement("p");
    note.textContent = `${numFmt.format(count)} dòng phù hợp · ${numFmt.format(totals.missingProject)} dòng xuất thiếu dự án`;
    card.appendChild(note);
    summary.appendChild(card);
  }
  const colors = ["#087f74", "#d98251"];
  charts.compareFlow.setOption({
    ...chartOptionBase(),
    legend: { data: ["Kỳ A", "Kỳ B"], top: 0 },
    tooltip: { trigger: "axis", valueFormatter: (value) => `${trendNumFmt.format(value)} ${unit}` },
    xAxis: { type: "category", data: ["Nhập", "Xuất"] },
    yAxis: { type: "value", name: unit, splitLine: { lineStyle: { color: "#edf1f2" } } },
    series: [a, b].map((total, index) => ({
      name: index ? "Kỳ B" : "Kỳ A", type: "bar", barMaxWidth: 48, data: [total.inbound, total.outbound],
      itemStyle: { color: colors[index], borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: "top", formatter: (params) => trendNumFmt.format(params.value) }
    }))
  }, true);

  const projects = [...new Set([...a.projects.keys(), ...b.projects.keys()])]
    .sort((x, y) => Math.max(b.projects.get(y) || 0, a.projects.get(y) || 0) - Math.max(b.projects.get(x) || 0, a.projects.get(x) || 0) || x.localeCompare(y, "vi"));
  const comparisonRow = (label, first, second) => {
    const difference = second - first;
    const signed = (value) => `${value > 0 ? "+" : ""}${trendNumFmt.format(value)}`;
    return [label, trendNumFmt.format(first), trendNumFmt.format(second), signed(difference),
      first === 0 ? "—" : `${difference > 0 ? "+" : ""}${numFmt.format(difference / first * 100)}%`, unit];
  };
  setReportRows("compareReport", [
    comparisonRow("Tổng nhập", a.inbound, b.inbound),
    comparisonRow("Tổng xuất", a.outbound, b.outbound),
    ...projects.map((project) => comparisonRow(`Dự án · ${project}`, a.projects.get(project) || 0, b.projects.get(project) || 0))
  ]);
  charts.compareProjects.setOption({
    ...chartOptionBase(),
    grid: { left: 12, right: 45, top: 38, bottom: 25, containLabel: true },
    legend: { data: ["Kỳ A", "Kỳ B"], top: 0 },
    tooltip: {
      trigger: "item",
      formatter: (params) => {
        const text = document.createElement("div");
        text.textContent = `${params.name} · ${params.seriesName}: ${trendNumFmt.format(params.value)} ${unit}`;
        return text;
      }
    },
    xAxis: { type: "value", name: unit, splitLine: { lineStyle: { color: "#edf1f2" } } },
    yAxis: { type: "category", inverse: true, data: projects, axisLabel: { width: 220, overflow: "truncate", fontSize: 10 } },
    dataZoom: projects.length > 8 ? [{ type: "slider", yAxisIndex: 0, right: 4, width: 12, startValue: 0, endValue: 7 }, { type: "inside", yAxisIndex: 0 }] : [],
    series: [a, b].map((total, index) => ({
      name: index ? "Kỳ B" : "Kỳ A", type: "bar", barMaxWidth: 16,
      data: projects.map((project) => total.projects.get(project) || 0),
      itemStyle: { color: colors[index], borderRadius: [0, 4, 4, 0] }
    })),
    graphic: projects.length ? [] : [{ type: "text", left: "center", top: "middle", style: { text: "Không có dữ liệu xuất theo dự án", fill: "#809097", fontSize: 12 } }]
  }, true);
}

function animateNumber(el, endValue, formatter = numFmt) {
  cancelAnimationFrame(numberAnimations.get(el));
  const start = 0;
  const duration = 700;
  const startTime = performance.now();
  const step = (now) => {
    const progress = Math.min((now - startTime) / duration, 1);
    const current = start + (endValue - start) * (1 - Math.pow(1 - progress, 3));
    el.textContent = formatter.format(current);
    if (progress < 1) numberAnimations.set(el, requestAnimationFrame(step));
  };
  numberAnimations.set(el, requestAnimationFrame(step));
}

function applyFilters(ignoreDates = false) {
  const from = !ignoreDates && byId("fromDate").value ? parseDate(byId("fromDate").value) : null;
  const to = !ignoreDates && byId("toDate").value ? parseDate(byId("toDate").value) : null;
  const businessGroup = byId("businessGroupFilter").value.trim().toLowerCase();
  const group = byId("groupFilter").value.trim().toLowerCase();
  const keyword = byId("searchFilter").value.trim().toLowerCase();

  return state.unified.filter((r) => {
    if (from && r.date && r.date < from) return false;
    if (to && r.date && r.date > new Date(to.getTime() + 86399999)) return false;
    if (businessGroup && r.businessGroup.toLowerCase() !== businessGroup) return false;
    if (group && r.group.toLowerCase() !== group) return false;
    if (keyword) {
      const text = normalizeSearchText(`${r.material} ${r.description} ${r.project || ""} ${r.receiver || ""}`);
      if (!text.includes(normalizeSearchText(keyword))) return false;
    }
    return true;
  });
}

function renderKpi(data) {
  const inbound = data.filter((x) => x.type === "Nhập kho");
  const stock = data.filter((x) => x.type === "Tồn kho");
  const movement = data.filter((x) => x.type === "Giao dịch");
  const totalInbound = inbound.reduce((s, x) => s + x.qty, 0);
  const selectedGroup = byId("businessGroupFilter").value;
  animateNumber(byId("kpiInbound"), inbound.length);
  const inSon = inbound.filter((x) => x.businessGroup === "Sơn").length;
  const inVlh = inbound.filter((x) => x.businessGroup === "VLH").length;
  const inKhi = inbound.filter((x) => x.businessGroup === "Khí").length;
  const inOther = inbound.length - inSon - inVlh - inKhi;
  const inSplitEl = byId("kpiInboundSplit");
  if (inSplitEl) {
    inSplitEl.innerHTML = `
      <div class="kpi-move-stat is-son"><strong>${numFmt.format(inSon)}</strong><span>Sơn</span></div>
      <div class="kpi-move-stat is-vlh"><strong>${numFmt.format(inVlh)}</strong><span>VLH</span></div>
      <div class="kpi-move-stat is-khi"><strong>${numFmt.format(inKhi)}</strong><span>Khí</span></div>
      ${inOther > 0 ? `<div class="kpi-move-stat is-other"><strong>${numFmt.format(inOther)}</strong><span>Nhóm khác</span></div>` : ""}
    `;
  }
  animateNumber(byId("kpiMove"), movement.length);
  const moveInCount = movement.filter((x) => !isTransfer(x) && x.qty > 0).length;
  const moveOutCount = movement.filter((x) => !isTransfer(x) && x.qty < 0).length;
  const moveOtherCount = movement.length - moveInCount - moveOutCount;
  const moveSplitEl = byId("kpiMoveSplit");
  if (moveSplitEl) {
    moveSplitEl.innerHTML = `
      <div class="kpi-move-stat is-in"><strong>${numFmt.format(moveInCount)}</strong><span>Phiếu nhập</span></div>
      <div class="kpi-move-stat is-out"><strong>${numFmt.format(moveOutCount)}</strong><span>Phiếu xuất</span></div>
      ${moveOtherCount > 0 ? `<div class="kpi-move-stat is-other"><strong>${numFmt.format(moveOtherCount)}</strong><span>Chuyển tồn / khác</span></div>` : ""}
    `;
  }
  animateNumber(byId("kpiMaterial"), new Set(data.map((x) => x.material).filter(Boolean)).size);
  const countGroupMaterials = (grp) =>
    new Set(data.filter((x) => x.material && x.businessGroup === grp).map((x) => x.material)).size;
  const matSon = countGroupMaterials("Sơn");
  const matVlh = countGroupMaterials("VLH");
  const matKhi = countGroupMaterials("Khí");
  const matKhac = countGroupMaterials("Khác");
  const matSplitEl = byId("kpiMaterialSplit");
  if (matSplitEl) {
    matSplitEl.innerHTML = `
      <div class="kpi-move-stat is-son"><strong>${numFmt.format(matSon)}</strong><span>Sơn</span></div>
      <div class="kpi-move-stat is-vlh"><strong>${numFmt.format(matVlh)}</strong><span>VLH</span></div>
      <div class="kpi-move-stat is-khi"><strong>${numFmt.format(matKhi)}</strong><span>Khí</span></div>
      ${matKhac > 0 ? `<div class="kpi-move-stat is-other"><strong>${numFmt.format(matKhac)}</strong><span>Nhóm khác</span></div>` : ""}
    `;
  }
  const projectKeys = new Set(
    data.map((x) => normalizeProjectKey(x.project)).filter(Boolean)
  );
  const endedProjectCount = [...projectKeys].filter((k) => state.endedProjects.has(k)).length;
  const activeProjectCount = projectKeys.size - endedProjectCount;
  animateNumber(byId("kpiProject"), projectKeys.size);
  const projSplitEl = byId("kpiProjectSplit");
  if (projSplitEl) {
    projSplitEl.innerHTML = `
      <div class="kpi-move-stat is-in"><strong>${numFmt.format(activeProjectCount)}</strong><span>Hoạt động</span></div>
      <div class="kpi-move-stat is-out"><strong>${numFmt.format(endedProjectCount)}</strong><span>Kết thúc</span></div>
    `;
  }
  animateNumber(byId("kpiError"), state.errors);
  byId("kpiInbound").title = `Tổng SL nhập: ${numFmt.format(totalInbound)}`;

  // Tách tồn kho theo từng đơn vị tính
  const unitTotals = new Map();
  for (const item of stock) {
    const rawUnit = String(item.unit || "").trim();
    const key = rawUnit ? rawUnit.toLocaleUpperCase("vi-VN") : "__NONE__";
    const entry = unitTotals.get(key) || { label: rawUnit || "Chưa có ĐVT", qty: 0 };
    entry.qty += item.qty;
    unitTotals.set(key, entry);
  }
  const units = [...unitTotals.values()]
    .filter((u) => Math.abs(u.qty) > 1e-9)
    .sort((a, b) => Math.abs(b.qty) - Math.abs(a.qty));

  const kpiStockEl = byId("kpiStock");
  const kpiNoteEl = kpiStockEl.closest(".kpi-card").querySelector(".kpi-note");
  cancelAnimationFrame(numberAnimations.get(kpiStockEl));

  if (units.length <= 1) {
    kpiStockEl.classList.remove("kpi-stock-multi", "kpi-stock-grid");
    const single = units[0] || { label: "", qty: 0 };
    animateNumber(kpiStockEl, single.qty);
    kpiStockEl.title = single.label
      ? `Tồn kho chính xác: ${numFmt.format(single.qty)} ${single.label}`
      : `Tồn kho chính xác: ${numFmt.format(single.qty)}`;
    if (selectedGroup === "VLH") {
      kpiNoteEl.textContent = single.label
        ? `ĐVT: ${single.label} (Kg quy đổi sang tấn)`
        : "Kg được quy đổi sang tấn";
    } else {
      kpiNoteEl.textContent = single.label ? `Đơn vị tính: ${single.label}` : "Tổng số lượng";
    }
  } else {
    kpiStockEl.classList.add("kpi-stock-multi");
    kpiStockEl.classList.toggle("kpi-stock-grid", units.length >= 3);
    kpiStockEl.replaceChildren();
    for (const u of units) {
      const row = document.createElement("span");
      row.className = "kpi-unit-row";
      const val = document.createElement("strong");
      val.textContent = numFmt.format(u.qty);
      const unitTag = document.createElement("em");
      unitTag.textContent = u.label;
      row.append(val, unitTag);
      kpiStockEl.appendChild(row);
    }
    kpiStockEl.title = units.map((u) => `${numFmt.format(u.qty)} ${u.label}`).join(" | ");
    kpiNoteEl.textContent = selectedGroup === "VLH"
      ? `Tách ${units.length} ĐVT · Kg quy đổi sang tấn`
      : `Tách theo ${units.length} đơn vị tính`;
  }
}

function renderTable(data) {
  const tbody = byId("dataTableBody");
  tbody.innerHTML = "";
  const sorted = [...data].sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0)).slice(0, 250);
  const rows = sorted.map((r) => `
    <tr>
      <td>${r.type}</td>
      <td>${r.date ? dateFmt.format(r.date) : "-"}</td>
      <td>${r.businessGroup || "-"}</td>
      <td>${r.group || "-"}</td>
      <td>${r.material || "-"}</td>
      <td>${r.description || "-"}</td>
      <td>${r.batch || "-"}</td>
      <td>${r.project || "-"}</td>
      <td>${r.receiver || "-"}</td>
      <td>${numFmt.format(r.qty)}</td>
      <td>${r.unit || "-"}</td>
      <td>${r.movement || "-"}</td>
    </tr>
  `).join("");
  tbody.insertAdjacentHTML("beforeend", rows);
  byId("tableCount").textContent = `${numFmt.format(data.length)} dòng (hiển thị 250 dòng mới nhất)`;
}

function stockDetails(stock, code) {
  const grouped = new Map();
  for (const [index, row] of stock.entries()) {
    if (trendMaterial(row) !== code) continue;
    const material = String(row.material || "").trim();
    const unit = String(row.unit || "").trim();
    const key = JSON.stringify([material, unit.toLocaleUpperCase("vi-VN"), material && unit ? "" : index]);
    if (!grouped.has(key)) {
      grouped.set(key, { material, description: row.description, unit, qty: 0 });
    }
    grouped.get(key).qty += row.qty;
  }
  return [...grouped.values()].sort((a, b) =>
    a.material.localeCompare(b.material, "vi") || a.unit.localeCompare(b.unit, "vi")
  );
}

function stockTotalsByUnit(stock, code) {
  const grouped = new Map();
  for (const [index, row] of stock.entries()) {
    if (trendMaterial(row) !== code) continue;
    const unit = String(row.unit || "").trim();
    const key = unit ? unit.toLocaleUpperCase("vi-VN") : `missing-${index}`;
    if (!grouped.has(key)) {
      grouped.set(key, { unit: unit || `Không rõ (dòng ${index + 1})`, qty: 0 });
    }
    grouped.get(key).qty += row.qty;
  }
  return [...grouped.values()].sort((a, b) => a.unit.localeCompare(b.unit, "vi"));
}

function displayStockQuantity(row) {
  const isTon = String(row.unit || "").trim().toLocaleLowerCase("vi-VN") === "tấn";
  if (isTon) {
    return { qty: row.qty * 1000, unit: "kg" };
  }
  return { qty: row.qty, unit: row.unit };
}

function renderStockReports(stock) {
  const overview = [];
  for (const [businessGroup, codes] of Object.entries(BUSINESS_GROUPS)) {
    for (const code of codes) {
      for (const total of stockTotalsByUnit(stock, code)) {
        overview.push([businessGroup, `${code} · ${MATERIAL_NAMES[code]}`, trendNumFmt.format(total.qty), total.unit]);
      }
    }
  }
  setReportRows("overviewStock", overview);

  const groups = new Map();
  for (const row of stock) {
    const code = trendMaterial(row);
    if (!groups.has(code)) groups.set(code, { name: row.group, businessGroup: row.businessGroup });
  }
  const details = [];
  for (const [code, group] of groups) {
    for (const row of stockDetails(stock, code)) {
      const displayed = displayStockQuantity(row);
      details.push([group.businessGroup, group.name, row.material || "Không có mã", row.description || "—",
        trendNumFmt.format(displayed.qty), displayed.unit || "Không rõ"]);
    }
  }
  details.sort((a, b) => a[0].localeCompare(b[0], "vi") || a[1].localeCompare(b[1], "vi") || a[2].localeCompare(b[2], "vi"));
  setReportRows("stockReport", details);
}

function renderMovementReport(rows, unit) {
  const totals = new Map();
  for (const row of rows) {
    if (trendUnit(row) !== unit) continue;
    const month = dateInputValue(row.date).slice(0, 7);
    const key = JSON.stringify([month, consumptionMaterialKey(row)]);
    if (!totals.has(key)) totals.set(key, {
      month, material: String(row.material || "").trim(), description: String(row.description || "").trim(), inbound: 0, outbound: 0
    });
    const total = totals.get(key);
    if (row.qty > 0) total.inbound += row.qty;
    else total.outbound -= row.qty;
  }
  const grouped = [...totals.values()].sort((a, b) =>
    b.month.localeCompare(a.month) || a.material.localeCompare(b.material, "vi") || a.description.localeCompare(b.description, "vi")
  );
  setReportRows("movementReport", grouped.map((row) => [
    `${row.month.slice(5)}/${row.month.slice(0, 4)}`, row.material || "Không có mã", row.description || "—",
    trendNumFmt.format(row.inbound), trendNumFmt.format(row.outbound), unit
  ]));
}

function renderStockDetails(stock) {
  const panel = byId("stockDetails");
  panel.hidden = !selectedStockGroup;
  if (!selectedStockGroup) return;
  byId("stockDetailsTitle").textContent = `${selectedStockGroup} · ${MATERIAL_NAMES[selectedStockGroup]}`;
  const rows = stockDetails(stock, selectedStockGroup);
  const body = byId("stockDetailsBody");
  body.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const displayed = displayStockQuantity(row);
    const tr = document.createElement("tr");
    for (const value of [row.material || "Không có mã", row.description || "—", trendNumFmt.format(displayed.qty), displayed.unit || "Không rõ"]) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    }
    fragment.appendChild(tr);
  }
  body.appendChild(fragment);
  byId("stockDetailsEmpty").hidden = rows.length > 0;
  byId("stockDetails").querySelector(".stock-details-scroll").hidden = rows.length === 0;
}

function selectStockGroup(code) {
  if (code && !Object.prototype.hasOwnProperty.call(MATERIAL_NAMES, code)) return;
  selectedStockGroup = code;
  byId("stockGroupSelect").value = code;
  renderStockDetails(applyFilters().filter((row) => row.type === "Tồn kho"));
}

function chartOptionBase() {
  return {
    textStyle: { fontFamily: "Be Vietnam Pro", color: "#607077" },
    grid: { left: 12, right: 45, top: 34, bottom: 28, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#ffffff",
      borderColor: "#dce4e7",
      textStyle: { color: "#172126" },
      axisPointer: { type: "shadow", shadowStyle: { color: "rgba(8,127,116,0.06)" } }
    }
  };
}

function renderStockChart(chart, stockOnly, businessGroup) {
  const stockGroupCodes = Object.keys(MATERIAL_NAMES).filter((code) => BUSINESS_GROUPS[businessGroup].has(code));
  const stockBars = stockGroupCodes.flatMap((code) => {
    const totals = stockTotalsByUnit(stockOnly, code);
    return totals.map((total, index) => ({
      name: code,
      unit: total.unit,
      value: [total.qty, code, total.unit, index, totals.length]
    }));
  });
  chart.setOption({
    ...chartOptionBase(),
    grid: { left: 2, right: 75, top: 20, bottom: 20, containLabel: true },
    tooltip: {
      trigger: "item",
      formatter: (p) => {
        const text = document.createElement("div");
        text.textContent = `${p.name} · ${MATERIAL_NAMES[p.name]}: ${trendNumFmt.format(p.value[0])} ${p.data.unit}`;
        return text;
      }
    },
    xAxis: { type: "value", splitNumber: 3, splitLine: { lineStyle: { color: "#edf1f2" } }, axisLabel: { color: "#809097", hideOverlap: true } },
    yAxis: {
      type: "category", triggerEvent: true,
      data: stockGroupCodes.slice().reverse(),
      axisLabel: { color: "#607077", width: 115, overflow: "truncate", fontSize: 10, formatter: (code) => `${code} · ${MATERIAL_NAMES[code]}` }
    },
    series: [{
      type: "custom",
      dimensions: ["quantity", "group", "unit", "index", "unitCount"],
      encode: { x: "quantity", y: "group" },
      data: stockBars,
      renderItem: (params, api) => {
        const quantity = api.value(0);
        const code = api.value(1);
        const unit = api.value(2);
        const index = api.value(3);
        const unitCount = api.value(4);
        const end = api.coord([quantity, code]);
        const zero = api.coord([0, code]);
        const band = Math.abs(api.size([0, 1])[1]);
        const height = Math.min(16, Math.max(4, (band * 0.72) / unitCount - 2));
        const y = end[1] + (index - (unitCount - 1) / 2) * (height + 2);
        const colors = ["#168f82", "#d78251", "#708f78", "#819eaa"];
        return {
          type: "group",
          children: [
            { type: "rect", shape: { x: Math.min(zero[0], end[0]), y: y - height / 2, width: Math.max(1, Math.abs(end[0] - zero[0])), height, r: 3 }, style: { fill: colors[index % colors.length] } },
            { type: "text", style: { x: end[0] + (quantity < 0 ? -6 : 6), y, text: `${trendNumFmt.format(quantity)} ${unit}`, fill: "#465a4e", font: "10px Be Vietnam Pro", align: quantity < 0 ? "right" : "left", verticalAlign: "middle" } }
          ]
        };
      }
    }],
    graphic: stockBars.length ? [] : [{ type: "text", left: "center", top: "middle", style: { text: "Không có dữ liệu", fill: "#809097", fontSize: 11 } }]
  }, true);
}

function renderCharts(data) {
  const stockOnly = data.filter((x) => x.type === "Tồn kho");
  renderStockReports(stockOnly);
  renderStockChart(charts.stockSon, stockOnly, "Sơn");
  renderStockChart(charts.stockVlh, stockOnly, "VLH");
  renderStockChart(charts.stockKhi, stockOnly, "Khí");
  renderStockDetails(stockOnly);

  const groupPie = aggregate(stockOnly, (x) => x.businessGroup).sort((a, b) => b.value - a.value).slice(0, 10);
  charts.groupPie.setOption({
    tooltip: { trigger: "item", formatter: (p) => `${p.name}<br/>${numFmt.format(p.value)} (${p.percent}%)` },
    legend: { top: 0, textStyle: { color: "#607077", fontSize: 11 } },
    series: [{
      type: "pie",
      radius: ["35%", "68%"],
      roseType: "area",
      itemStyle: { borderRadius: 7, borderColor: "#ffffff", borderWidth: 3 },
      data: groupPie
    }]
  });

  const trendRows = getTrendRows(data);
  const selectedMaterial = populateTrendMaterials(trendRows);
  const materialRows = trendRows.filter((row) => trendMaterial(row) === selectedMaterial);
  const selectedUnit = populateTrendUnits(materialRows);
  const monthly = monthlyInOut(materialRows, selectedUnit);
  renderMovementReport(materialRows, selectedUnit);
  charts.inboundTrend.setOption({
    ...chartOptionBase(),
    legend: { data: ["Nhập", "Xuất"], top: 0, textStyle: { color: "#607077" } },
    tooltip: {
      trigger: "axis",
      valueFormatter: (value) => `${trendNumFmt.format(value)} ${selectedUnit}`
    },
    xAxis: {
      type: "category",
      data: monthly.map((x) => x.month),
      axisLine: { lineStyle: { color: "#dce4e7" } },
      axisLabel: { color: "#809097", formatter: (value) => `${value.slice(5)}/${value.slice(0, 4)}` }
    },
    yAxis: { type: "value", splitLine: { lineStyle: { color: "#edf1f2" } }, axisLabel: { color: "#809097" } },
    series: [
      { name: "Nhập", type: "line", symbolSize: 7, data: monthly.map((x) => x.inbound),
        lineStyle: { width: 3, color: "#087f74" }, itemStyle: { color: "#087f74" } },
      { name: "Xuất", type: "line", symbolSize: 7, data: monthly.map((x) => x.outbound),
        lineStyle: { width: 3, color: "#d64c42" }, itemStyle: { color: "#d64c42" } }
    ]
  }, true);

  renderConsumption(data);
}

function populateFilters() {
  const groups = [...new Set(state.unified.map((x) => x.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  byId("groupFilter").innerHTML = `<option value="">Tất cả</option>${groups.map((g) => `<option>${g}</option>`).join("")}`;
}

let lastDailyReportText = "";

function getLatestInboundDateStr() {
  const latestTime = state.inbound.reduce(
    (latest, row) => (row.date && !isTransfer(row) ? Math.max(latest, row.date.getTime()) : latest),
    -Infinity
  );
  return Number.isFinite(latestTime) ? dateInputValue(new Date(latestTime)) : dateInputValue(new Date());
}

function summarizeByUnit(rows, absValue = false) {
  const map = new Map();
  for (const r of rows) {
    const raw = String(r.unit || "").trim();
    const key = raw ? raw.toLocaleUpperCase("vi-VN") : "__NONE__";
    const entry = map.get(key) || { label: raw || "Chưa có ĐVT", qty: 0 };
    entry.qty += absValue ? Math.abs(r.qty) : r.qty;
    map.set(key, entry);
  }
  return [...map.values()]
    .filter((u) => Math.abs(u.qty) > 1e-9)
    .sort((a, b) => Math.abs(b.qty) - Math.abs(a.qty));
}

function renderDailyReport() {
  const dateInput = byId("dailyReportDate");
  if (!dateInput) return;
  if (!dateInput.value) {
    dateInput.value = dateInputValue(new Date());
  }
  const selectedDateStr = dateInput.value;
  const selectedGroup = byId("dailyGroupFilter")?.value || "";
  const displayDate = selectedDateStr
    ? `${selectedDateStr.slice(8, 10)}/${selectedDateStr.slice(5, 7)}/${selectedDateStr.slice(0, 4)}`
    : "Hôm nay";

  byId("dailyReportHeading").textContent = `Báo cáo kho ngày ${displayDate}`;
  byId("dailyReportSubtitle").textContent = selectedGroup
    ? `Phạm vi: Nhóm ${selectedGroup} · Tồn kho hiện tại & nhập – xuất ngày ${displayDate}`
    : `Phạm vi: Tất cả (Sơn · VLH · Khí) · Tồn kho hiện tại & nhập – xuất ngày ${displayDate}`;

  const dayRows = state.inbound.filter((r) => {
    if (!r.date || r.qty === 0 || isTransfer(r)) return false;
    if (dateInputValue(r.date) !== selectedDateStr) return false;
    if (selectedGroup && r.businessGroup !== selectedGroup) return false;
    return true;
  });

  const inRows = dayRows.filter((r) => r.qty > 0);
  const outRows = dayRows.filter((r) => r.qty < 0);
  const inUnits = summarizeByUnit(inRows, true);
  const outUnits = summarizeByUnit(outRows, true);

  byId("dailyInCount").textContent = numFmt.format(inRows.length);
  byId("dailyInNote").textContent = `${numFmt.format(inRows.length)} dòng nhập trong ngày`;
  byId("dailyInUnits").innerHTML = inUnits.length
    ? inUnits.map((u) => `<div class="kpi-move-stat is-in"><strong>${numFmt.format(u.qty)}</strong><span>${u.label}</span></div>`).join("")
    : `<div class="kpi-move-stat"><strong>0</strong><span>Chưa có phát sinh</span></div>`;

  byId("dailyOutCount").textContent = numFmt.format(outRows.length);
  byId("dailyOutNote").textContent = `${numFmt.format(outRows.length)} dòng xuất trong ngày`;
  byId("dailyOutUnits").innerHTML = outUnits.length
    ? outUnits.map((u) => `<div class="kpi-move-stat is-out"><strong>${numFmt.format(u.qty)}</strong><span>${u.label}</span></div>`).join("")
    : `<div class="kpi-move-stat"><strong>0</strong><span>Chưa có phát sinh</span></div>`;

  // Tồn kho hiện tại theo nhóm lọc
  const stockRows = state.stock.filter((r) => !selectedGroup || r.businessGroup === selectedGroup);
  const stockUnits = summarizeByUnit(stockRows, false);
  const stockEl = byId("dailyStockSummary");
  if (stockUnits.length <= 1) {
    stockEl.classList.remove("kpi-stock-multi", "kpi-stock-grid");
    const single = stockUnits[0] || { qty: 0, label: "" };
    stockEl.textContent = numFmt.format(single.qty);
    byId("dailyStockNote").textContent = single.label ? `ĐVT: ${single.label}` : "Ảnh chụp tồn hiện tại";
  } else {
    stockEl.classList.add("kpi-stock-multi");
    stockEl.classList.toggle("kpi-stock-grid", stockUnits.length >= 3);
    stockEl.replaceChildren();
    for (const u of stockUnits) {
      const row = document.createElement("span");
      row.className = "kpi-unit-row";
      const val = document.createElement("strong");
      val.textContent = numFmt.format(u.qty);
      const tag = document.createElement("em");
      tag.textContent = u.label;
      row.append(val, tag);
      stockEl.appendChild(row);
    }
    byId("dailyStockNote").textContent = `Tách theo ${stockUnits.length} đơn vị tính`;
  }

  const activeDayProjects = [...new Set(outRows.map((r) => r.project).filter(Boolean))];
  byId("dailyProjectCount").textContent = numFmt.format(activeDayProjects.length);
  byId("dailyProjectNote").textContent = activeDayProjects.length
    ? activeDayProjects.slice(0, 2).join(", ") + (activeDayProjects.length > 2 ? ` +${activeDayProjects.length - 2}` : "")
    : "Không có xuất dự án trong ngày";

  // Tra cứu tồn kho hiện tại theo từng mã vật tư
  const stockByMaterial = new Map();
  for (const s of state.stock) {
    const code = String(s.material || "").trim();
    if (!code) continue;
    const disp = displayStockQuantity(s);
    const u = String(disp.unit || "").trim();
    const uKey = u ? u.toLocaleUpperCase("vi-VN") : "__NONE__";
    if (!stockByMaterial.has(code)) stockByMaterial.set(code, new Map());
    const uMap = stockByMaterial.get(code);
    const entry = uMap.get(uKey) || { label: u, qty: 0 };
    entry.qty += disp.qty;
    uMap.set(uKey, entry);
  }
  const formatMaterialStock = (materialCode) => {
    const uMap = stockByMaterial.get(String(materialCode || "").trim());
    if (!uMap) return "0";
    const entries = [...uMap.values()].filter((e) => Math.abs(e.qty) > 1e-9);
    if (!entries.length) return "0";
    return entries.map((e) => `${trendNumFmt.format(e.qty)}${e.label ? ` ${e.label}` : ""}`).join(" · ");
  };

  // Bảng 1: Tổng hợp Nhập - Xuất trong ngày (gộp các mã trùng, bấm để xổ chi tiết)
  const dailyGrouped = new Map();
  for (const r of dayRows) {
    const isIn = r.qty > 0;
    const matCode = String(r.material || "").trim();
    const unitRaw = String(r.unit || "").trim();
    const key = JSON.stringify([isIn ? "IN" : "OUT", matCode, unitRaw.toLocaleUpperCase("vi-VN")]);
    if (!dailyGrouped.has(key)) {
      dailyGrouped.set(key, {
        isIn,
        businessGroup: r.businessGroup || "Khác",
        material: matCode,
        description: String(r.description || "").trim(),
        unit: unitRaw || "—",
        totalQty: 0,
        projects: new Set(),
        receivers: new Set(),
        hasEndedProject: false,
        items: []
      });
    }
    const g = dailyGrouped.get(key);
    const absQty = Math.abs(r.qty);
    g.totalQty += absQty;
    if (r.project) {
      g.projects.add(r.project);
      if (isEndedProject(r.project)) g.hasEndedProject = true;
    }
    if (r.receiver) g.receivers.add(r.receiver);
    g.items.push(r);
  }

  const movementTableRows = [...dailyGrouped.values()]
    .sort((a, b) => Number(b.isIn) - Number(a.isIn) || b.totalQty - a.totalQty || a.material.localeCompare(b.material, "vi"))
    .map((g) => {
      const projArr = [...g.projects];
      const projLabel = projArr.length === 0
        ? "—"
        : (projArr.length === 1
          ? (isEndedProject(projArr[0]) ? `${projArr[0]} (Đã kết thúc)` : projArr[0])
          : `${projArr.length} dự án (${projArr[0]}…)`);
      const recvArr = [...g.receivers];
      const recvLabel = recvArr.length === 0
        ? "—"
        : (recvArr.length === 1 ? recvArr[0] : `${recvArr.length} đơn vị (${recvArr[0]}…)`);
      const stockText = formatMaterialStock(g.material);
      const countTag = g.items.length > 1 ? ` (${g.items.length} lượt)` : "";
      const details = g.items.map((r, idx) => {
        const absQty = Math.abs(r.qty);
        const ended = r.project && isEndedProject(r.project);
        return [
          `↳ Lượt #${idx + 1}`,
          r.batch ? `Lô: ${r.batch}` : (r.businessGroup || "—"),
          r.material || "Không có mã",
          r.movement ? `${r.description || "—"} · ${r.movement}` : (r.description || "—"),
          r.project ? (ended ? `${r.project} (Đã kết thúc)` : r.project) : "—",
          r.receiver || "—",
          trendNumFmt.format(absQty),
          r.unit || "—",
          "",
          formatPaintSplit(r.material, absQty, r.unit)
        ];
      });
      return {
        className: g.hasEndedProject ? "row-ended" : (g.isIn ? "row-daily-in" : "row-daily-out"),
        cells: [
          `▸ ${g.isIn ? "Nhập kho" : "Xuất kho"}${countTag}`,
          g.businessGroup,
          g.material || "Không có mã",
          g.description || "—",
          projLabel,
          recvLabel,
          trendNumFmt.format(g.totalQty),
          g.unit,
          stockText,
          formatPaintSplit(g.material, g.totalQty, g.unit)
        ],
        details
      };
    });
  setReportRows("dailyMovementReport", movementTableRows);

  // Bảng 2: Tóm tắt Tồn kho hiện tại theo nhóm vật tư & ĐVT
  const dailyStockRows = [];
  for (const [businessGroup, codes] of Object.entries(BUSINESS_GROUPS)) {
    if (selectedGroup && businessGroup !== selectedGroup) continue;
    for (const code of codes) {
      const codeStock = stockRows.filter((r) => trendMaterial(r) === code);
      const skuCount = new Set(codeStock.map((r) => String(r.material || "").trim()).filter(Boolean)).size;
      for (const total of stockTotalsByUnit(stockRows, code)) {
        dailyStockRows.push([
          businessGroup,
          `${code} · ${MATERIAL_NAMES[code]}`,
          numFmt.format(skuCount),
          trendNumFmt.format(total.qty),
          total.unit
        ]);
      }
    }
  }
  setReportRows("dailyStockReport", dailyStockRows);

  // Chuẩn bị nội dung text copy gửi Zalo / Email
  const fmtUnitList = (list) => list.length ? list.map((u) => `${numFmt.format(u.qty)} ${u.label}`).join(" | ") : "0";
  const lines = [
    `📊 BÁO CÁO KHO VẬT TƯ NGÀY ${displayDate}${selectedGroup ? ` (${selectedGroup})` : ""}`,
    `────────────────────`,
    `1. NHẬP TRONG NGÀY (${inRows.length} dòng): ${fmtUnitList(inUnits)}`,
    `2. XUẤT TRONG NGÀY (${outRows.length} dòng): ${fmtUnitList(outUnits)}`,
    activeDayProjects.length ? `   • Dự án xuất: ${activeDayProjects.join(", ")}` : `   • Dự án xuất: Không phát sinh`,
    `3. TỒN KHO HIỆN TẠI: ${fmtUnitList(stockUnits)}`,
    ...dailyStockRows.map((r) => `   • [${r[0]}] ${r[1]}: ${r[3]} ${r[4]} (${r[2]} mã)`),
    `────────────────────`,
    `Link xem chi tiết: ${location.origin}${location.pathname}#daily`
  ];
  lastDailyReportText = lines.join("\n");
}

function renderAll() {
  const filtered = applyFilters();
  renderKpi(filtered);
  renderTable(filtered);
  renderCharts(filtered);
  renderComparison();
  renderDailyReport();
  if (window.Warehouse3D) {
    window.Warehouse3D.updateData({
      stock: state.stock,
      inbound: state.inbound,
      filtered,
      errors: state.errors
    });
  }
  requestAnimationFrame(resizeVisibleCharts);
}

function createCharts() {
  const initChart = (id) => {
    const element = byId(id);
    return echarts.init(element, null, { width: element.clientWidth || 600, height: element.clientHeight || 290 });
  };
  [["stockSon", "chartStockSon"], ["stockVlh", "chartStockVlh"], ["stockKhi", "chartStockKhi"]].forEach(([key, id]) => {
    charts[key] = initChart(id);
    charts[key].on("click", (params) => {
      if ((params.componentType === "series" && params.seriesType === "custom") ||
          (params.componentType === "yAxis" && params.targetType === "axisLabel")) {
        selectStockGroup(params.name || params.value);
      }
    });
  });
  charts.groupPie = initChart("chartStockGroupPie");
  charts.inboundTrend = initChart("chartInboundTrend");
  charts.consumption = initChart("chartConsumption");
  charts.consumption.on("click", (params) => {
    const clickedName = params?.data?.project ||
      (params?.componentType === "yAxis" ? String(params.value || "").replace(/^\[KT\]\s*/, "") : "");
    if (!clickedName) return;
    selectedConsumptionProject = selectedConsumptionProject === clickedName ? "" : clickedName;
    renderConsumption(applyFilters());
  });
  charts.compareFlow = initChart("chartCompareFlow");
  charts.compareProjects = initChart("chartCompareProjects");
  window.addEventListener("resize", resizeVisibleCharts);
}

function resizeVisibleCharts() {
  Object.values(charts).forEach((chart) => {
    const element = chart.getDom();
    if (element.clientWidth && element.clientHeight) {
      chart.resize({ width: element.clientWidth, height: element.clientHeight });
    }
  });
}

const PAGES = {
  overview: ["TỔNG QUAN", "Bàn điều hành kho", "Một góc nhìn rõ ràng cho từng nhóm vật tư."],
  stock: ["TỒN KHO", "Tồn kho vật tư", "Theo dõi số lượng hiện có theo từng nhóm."],
  movements: ["NHẬP – XUẤT", "Dòng chảy vật tư", "Theo dõi nhập và xuất theo tháng."],
  projects: ["DỰ ÁN", "Vật tư theo dự án", "Lượng xuất kho ước tính cho từng dự án."],
  compare: ["SO SÁNH", "Đối chiếu hai kỳ", "So sánh nhập, xuất và lượng xuất theo dự án."],
  details: ["DỮ LIỆU", "Dữ liệu chi tiết", "Tra cứu các dòng dữ liệu đã chuẩn hóa."],
  daily: ["BÁO CÁO NGÀY", "Báo cáo tồn kho & nhập – xuất", "Tổng hợp tồn kho hiện tại và phát sinh nhập – xuất trong ngày."],
  warehouse3d: ["DIGITAL TWIN 3D", "Không gian kho 3D AAA", "Quan sát tồn kho 3 phân khu và luồng xuất dự án trực tiếp trong không gian 3D."]
};

function showPage() {
  const requested = location.hash.slice(1);
  const page = Object.prototype.hasOwnProperty.call(PAGES, requested) ? requested : "overview";
  document.querySelectorAll("[data-view]").forEach((view) => { view.hidden = view.dataset.view !== page; });
  document.querySelectorAll("[data-page]").forEach((link) => {
    const active = link.dataset.page === page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const [eyebrow, title, subtitle] = PAGES[page];
  byId("pageEyebrow").textContent = eyebrow;
  byId("pageTitle").textContent = title;
  byId("pageSubtitle").textContent = subtitle;
  if (window.Warehouse3D) {
    window.Warehouse3D.setVisible(page === "warehouse3d");
  }
  requestAnimationFrame(resizeVisibleCharts);
}

function normalizeProjectKey(name) {
  return cleanProjectName(name).toLowerCase();
}

function parseEndedProjects(rows) {
  const ended = new Set();
  for (const row of rows || []) {
    const key = normalizeProjectKey(row["Project name"] ?? row["Tên dự án"] ?? "");
    if (!key) continue;
    const status = String(row["Status"] ?? row["Trạng thái"] ?? "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    if (!status || status.includes("ket thuc") || status.includes("hoan thanh") || status.includes("dong")) {
      ended.add(key);
    }
  }
  return ended;
}

function parsePaintRatios(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const material = String(row["Mã vật tư (Material)"] ?? row["Material"] ?? "").trim();
    if (!material) continue;
    const slSon = parseNumber(row["SL Sơn"] ?? 0);
    const slKeo = parseNumber(row["SL Keo"] ?? 0);
    const total = slSon + slKeo;
    if (total > 0) {
      map.set(material, {
        son: slSon,
        keo: slKeo,
        total,
        sonRatio: slSon / total,
        keoRatio: slKeo / total
      });
    }
  }
  return map;
}

async function loadData() {
  byId("loading").classList.remove("hidden");
  try {
    const [inboundRaw, stockRaw, movementRaw, paintRatioRaw, endedProjectsRaw] = await Promise.all([
      loadCsv(csvUrl(GIDS.inbound)),
      loadCsv(csvUrl(GIDS.stock)),
      loadCsv(csvUrl(GIDS.movement)),
      loadCsv(csvUrl(GIDS.paintRatio)).catch(() => []),
      loadCsv(csvUrl(GIDS.endedProjects)).catch(() => [])
    ]);

    state.inbound = inboundRaw.map(mapInbound);
    state.stock = stockRaw.map(mapStock);
    state.movement = movementRaw.map(mapMovement);
    state.unified = [...state.inbound, ...state.stock, ...state.movement];
    state.paintRatios = parsePaintRatios(paintRatioRaw);
    state.endedProjects = parseEndedProjects(endedProjectsRaw);
    state.errors = state.unified.filter((x) => !x.isValid).length;

    populateFilters();
    initializeComparisonDates();
    renderAll();
    resizeVisibleCharts();
  } catch (error) {
    alert(`Lỗi tải dữ liệu: ${error.message || error}`);
  } finally {
    byId("loading").classList.add("hidden");
  }
}

function registerEvents() {
  const stockGroupSelect = byId("stockGroupSelect");
  Object.entries(MATERIAL_NAMES).forEach(([code, name]) => stockGroupSelect.add(new Option(`${code} · ${name}`, code)));
  stockGroupSelect.addEventListener("change", () => selectStockGroup(stockGroupSelect.value));
  byId("closeStockDetails").addEventListener("click", () => selectStockGroup(""));
  byId("closeProjectDetails")?.addEventListener("click", () => {
    selectedConsumptionProject = "";
    renderConsumption(applyFilters());
  });
  ["fromDate", "toDate", "businessGroupFilter", "groupFilter", "searchFilter"].forEach((id) => {
    byId(id).addEventListener("input", renderAll);
  });
  byId("refreshBtn").addEventListener("click", loadData);
  byId("trendMaterial").addEventListener("change", renderAll);
  byId("trendUnit").addEventListener("change", renderAll);
  ["consumptionProject", "consumptionGroup", "consumptionMaterial"].forEach((id) => {
    byId(id)?.addEventListener("change", renderAll);
  });
  byId("projectReportSearch").addEventListener("input", () => renderConsumption(applyFilters()));
  byId("dailyReportDate")?.addEventListener("change", renderDailyReport);
  byId("dailyGroupFilter")?.addEventListener("change", renderDailyReport);
  byId("btnDailyToday")?.addEventListener("click", () => {
    byId("dailyReportDate").value = dateInputValue(new Date());
    renderDailyReport();
  });
  byId("btnDailyLatest")?.addEventListener("click", () => {
    byId("dailyReportDate").value = getLatestInboundDateStr();
    renderDailyReport();
  });
  byId("btnDailyPrint")?.addEventListener("click", () => window.print());
  document.querySelectorAll("[data-pagination]").forEach((pagination) => {
    pagination.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        const id = pagination.dataset.pagination;
        const report = reportTables.get(id);
        report.page += Number(button.dataset.direction);
        renderReportPage(id);
      });
    });
  });
  ["compareMode", "compareGroup", "compareMaterial", "compareUnit", "compareDayA", "compareDayB",
    "compareMonthA1", "compareMonthA2", "compareMonthB1", "compareMonthB2",
    "compareYearA", "compareYearB", "compareQuarterA", "compareQuarterB"].forEach((id) => {
    byId(id).addEventListener("change", () => {
      renderComparison();
      resizeVisibleCharts();
    });
  });
  function selectBusinessGroup(group) {
    byId("businessGroupFilter").value = group;
    byId("groupFilter").value = "";
    renderAll();
  }
  [["quickSon", "Sơn"], ["quickVlh", "VLH"], ["quickKhi", "Khí"]].forEach(([id, group]) => {
    byId(id).addEventListener("click", () => selectBusinessGroup(group));
  });
  byId("resetFilterBtn").addEventListener("click", () => {
    byId("fromDate").value = "";
    byId("toDate").value = "";
    byId("businessGroupFilter").value = "";
    byId("groupFilter").value = "";
    byId("searchFilter").value = "";
    renderAll();
  });
  window.addEventListener("hashchange", () => {
    showPage();
    window.scrollTo({ top: 0, behavior: "auto" });
  });
}

createCharts();
registerEvents();
showPage();
loadData();
