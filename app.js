"use strict";

const PAGE_WIDTH = 1323;
const PAGE_HEIGHT = 1871;
const SIGN_BOX = { x: 735, y: 400, width: 460, height: 180 };
const DATE_POS = { x: 1020, y: 295 };
const DB_NAME = "pledgePdfStore";
const DB_VERSION = 1;
const STORE_NAME = "pdfs";

const pad = document.getElementById("signature-pad");
const guide = document.getElementById("signature-guide");
const clearBtn = document.getElementById("clear-btn");
const saveBtn = document.getElementById("save-btn");
const dateBtn = document.getElementById("date-btn");
const zoomBtn = document.getElementById("zoom-btn");
const listBtn = document.getElementById("list-btn");
const statusBadge = document.getElementById("sign-status");
const saveState = document.getElementById("save-state");
const selectedDateLabel = document.getElementById("selected-date-label");
const dateTextOnPaper = document.getElementById("date-text-on-paper");
const docImage = document.getElementById("document-image");
const penWidthInput = document.getElementById("pen-width");
const penWidthLabel = document.getElementById("pen-width-label");
const dateInput = document.getElementById("date-input");
const dateApplyBtn = document.getElementById("date-apply-btn");
const zoomPad = document.getElementById("zoom-signature-pad");
const zoomClearBtn = document.getElementById("zoom-clear-btn");
const zoomDoneBtn = document.getElementById("zoom-done-btn");
const staffList = document.getElementById("staff-list");
const saveDateInfo = document.getElementById("save-date-info");
const savedList = document.getElementById("saved-list");
const editDateInput = document.getElementById("edit-date-input");
const editDateApplyBtn = document.getElementById("edit-date-apply-btn");
const editDateFile = document.getElementById("edit-date-file");

let ctx;
let zoomCtx;
let drawing = false;
let zoomDrawing = false;
let hasInk = false;
let lastPoint = null;
let zoomLastPoint = null;
let penWidth = Number(localStorage.getItem("pledgePenWidth") || 4);
let selectedDate = new Date();
let staffMembers = [];
let savedAfterLastChange = false;
let editingSavedRecord = null;

function setupCanvas() {
  pad.width = SIGN_BOX.width;
  pad.height = SIGN_BOX.height;
  ctx = pad.getContext("2d");
  applyPenStyle(ctx, penWidth);
}

function applyPenStyle(targetCtx, width) {
  targetCtx.lineCap = "round";
  targetCtx.lineJoin = "round";
  targetCtx.strokeStyle = "#111111";
  targetCtx.lineWidth = width;
}

function pointerPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height)
  };
}

function startStroke(event) {
  event.preventDefault();
  drawing = true;
  pad.setPointerCapture(event.pointerId);
  lastPoint = pointerPoint(event, pad);
  ctx.beginPath();
  ctx.moveTo(lastPoint.x, lastPoint.y);
}

function moveStroke(event) {
  if (!drawing) return;
  event.preventDefault();
  const p = pointerPoint(event, pad);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  lastPoint = p;
  markInkChanged();
}

function endStroke(event) {
  if (!drawing) return;
  event.preventDefault();
  drawing = false;
  lastPoint = null;
  try { pad.releasePointerCapture(event.pointerId); } catch (_) {}
}

function markInkChanged() {
  if (!hasInk) {
    hasInk = true;
    guide.classList.add("hidden");
  }
  savedAfterLastChange = false;
  updateStatus();
}

function updateStatus() {
  statusBadge.classList.remove("has-sign", "confirmed");
  if (hasInk) {
    statusBadge.textContent = "署名あり";
    statusBadge.classList.add("has-sign");
  } else {
    statusBadge.textContent = "未署名";
  }
  saveBtn.disabled = !hasInk;
  saveState.textContent = savedAfterLastChange ? "保存済み" : "未保存";
  saveState.classList.toggle("saved", savedAfterLastChange);
}

function clearSignature() {
  ctx.clearRect(0, 0, pad.width, pad.height);
  hasInk = false;
  savedAfterLastChange = false;
  guide.classList.remove("hidden");
  updateStatus();
}


function localDateInputValue(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalDate(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function reiwaYear(date) {
  return date.getFullYear() - 2018;
}

function updateDateDisplay() {
  const y = selectedDate.getFullYear();
  const m = selectedDate.getMonth() + 1;
  const d = selectedDate.getDate();
  selectedDateLabel.textContent = `${y}年${m}月${d}日`;
  dateTextOnPaper.textContent = `令和${reiwaYear(selectedDate)}年${m}月${d}日`;
  dateInput.value = localDateInputValue(selectedDate);
  savedAfterLastChange = false;
  updateStatus();
}

function openModal(id) {
  const modal = document.getElementById(id);
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

dateBtn.addEventListener("click", () => {
  dateInput.value = localDateInputValue(selectedDate);
  openModal("date-modal");
});

dateApplyBtn.addEventListener("click", () => {
  if (!dateInput.value) {
    alert("日付を選択してください。");
    return;
  }
  selectedDate = parseLocalDate(dateInput.value);
  updateDateDisplay();
  closeModal("date-modal");
});

document.querySelectorAll("[data-close]").forEach(btn => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

document.querySelectorAll(".modal").forEach(modal => {
  modal.addEventListener("click", event => {
    if (event.target === modal && modal.id !== "zoom-modal") closeModal(modal.id);
  });
});

function prepareZoomCanvas() {
  const rect = document.querySelector(".zoom-pad-wrap").getBoundingClientRect();
  const scale = Math.max(1, window.devicePixelRatio || 1);
  zoomPad.width = Math.max(900, Math.round(rect.width * scale));
  zoomPad.height = Math.max(360, Math.round(rect.height * scale));
  zoomCtx = zoomPad.getContext("2d");
  applyPenStyle(zoomCtx, penWidth * (zoomPad.width / SIGN_BOX.width));
  zoomCtx.drawImage(pad, 0, 0, zoomPad.width, zoomPad.height);
}

function startZoomStroke(event) {
  event.preventDefault();
  zoomDrawing = true;
  zoomPad.setPointerCapture(event.pointerId);
  zoomLastPoint = pointerPoint(event, zoomPad);
  zoomCtx.beginPath();
  zoomCtx.moveTo(zoomLastPoint.x, zoomLastPoint.y);
}

function moveZoomStroke(event) {
  if (!zoomDrawing) return;
  event.preventDefault();
  const p = pointerPoint(event, zoomPad);
  zoomCtx.lineTo(p.x, p.y);
  zoomCtx.stroke();
  zoomLastPoint = p;
}

function endZoomStroke(event) {
  if (!zoomDrawing) return;
  event.preventDefault();
  zoomDrawing = false;
  zoomLastPoint = null;
  try { zoomPad.releasePointerCapture(event.pointerId); } catch (_) {}
}

zoomBtn.addEventListener("click", () => {
  openModal("zoom-modal");
  requestAnimationFrame(prepareZoomCanvas);
});

zoomClearBtn.addEventListener("click", () => {
  zoomCtx.clearRect(0, 0, zoomPad.width, zoomPad.height);
});

zoomDoneBtn.addEventListener("click", () => {
  ctx.clearRect(0, 0, pad.width, pad.height);
  ctx.drawImage(zoomPad, 0, 0, pad.width, pad.height);
  hasInk = canvasHasInk(pad);
  savedAfterLastChange = false;
  guide.classList.toggle("hidden", hasInk);
  updateStatus();
  closeModal("zoom-modal");
});

zoomPad.addEventListener("pointerdown", startZoomStroke);
zoomPad.addEventListener("pointermove", moveZoomStroke);
zoomPad.addEventListener("pointerup", endZoomStroke);
zoomPad.addEventListener("pointercancel", endZoomStroke);

function canvasHasInk(canvas) {
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return true;
  }
  return false;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("画像の作成に失敗しました。")), type, quality);
  });
}

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

function textBytes(text) {
  return new TextEncoder().encode(text);
}

function buildImagePdf(jpegBytes, imageWidth, imageHeight) {
  const parts = [];
  const offsets = [0];
  let length = 0;
  const push = bytes => { parts.push(bytes); length += bytes.length; };
  const pushText = text => push(textBytes(text));

  push(new Uint8Array([0x25,0x50,0x44,0x46,0x2D,0x31,0x2E,0x34,0x0A,0x25,0xE2,0xE3,0xCF,0xD3,0x0A]));

  function startObject(n) {
    offsets[n] = length;
    pushText(`${n} 0 obj\n`);
  }
  function endObject() { pushText("endobj\n"); }

  startObject(1);
  pushText("<< /Type /Catalog /Pages 2 0 R >>\n");
  endObject();

  startObject(2);
  pushText("<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n");
  endObject();

  startObject(3);
  pushText("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\n");
  endObject();

  startObject(4);
  pushText(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  push(jpegBytes);
  pushText("\nendstream\n");
  endObject();

  const content = textBytes("q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n");
  startObject(5);
  pushText(`<< /Length ${content.length} >>\nstream\n`);
  push(content);
  pushText("endstream\n");
  endObject();

  const xrefOffset = length;
  pushText("xref\n0 6\n");
  pushText("0000000000 65535 f \n");
  for (let i = 1; i <= 5; i++) {
    pushText(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  }
  pushText("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF\n");
  return concatBytes(parts);
}

function drawDateOnCanvas(fctx) {
  const text = `令和${reiwaYear(selectedDate)}年${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日`;
  fctx.save();
  fctx.fillStyle = "#111111";
  fctx.font = '26px "Yu Mincho", "Hiragino Mincho ProN", serif';
  fctx.textAlign = "center";
  fctx.textBaseline = "middle";
  fctx.fillText(text, DATE_POS.x, DATE_POS.y);
  fctx.restore();
}

async function createSignedPdfBlob() {
  if (!docImage.complete) await docImage.decode();
  const finalCanvas = document.createElement("canvas");
  finalCanvas.width = PAGE_WIDTH;
  finalCanvas.height = PAGE_HEIGHT;
  const fctx = finalCanvas.getContext("2d");
  fctx.fillStyle = "#ffffff";
  fctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  fctx.drawImage(docImage, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  drawDateOnCanvas(fctx);
  fctx.drawImage(pad, SIGN_BOX.x, SIGN_BOX.y, SIGN_BOX.width, SIGN_BOX.height);

  const jpegBlob = await canvasToBlob(finalCanvas, "image/jpeg", 0.96);
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const pdfBytes = buildImagePdf(jpegBytes, PAGE_WIDTH, PAGE_HEIGHT);
  return new Blob([pdfBytes], { type: "application/pdf" });
}


function findBytes(haystack, needle, start = 0) {
  outer:
  for (let i = start; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function asciiBytes(text) {
  return new TextEncoder().encode(text);
}

async function extractJpegFromGeneratedPdf(pdfBlob) {
  const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const imagePos = findBytes(bytes, asciiBytes("/Subtype /Image"));
  if (imagePos < 0) throw new Error("保存PDF内の画像を確認できません。");

  const lengthPos = findBytes(bytes, asciiBytes("/Length "), imagePos);
  if (lengthPos < 0) throw new Error("保存PDFの画像サイズを確認できません。");

  let p = lengthPos + 8;
  let lengthText = "";
  while (p < bytes.length && bytes[p] >= 48 && bytes[p] <= 57) {
    lengthText += String.fromCharCode(bytes[p]);
    p++;
  }
  const imageLength = Number(lengthText);
  if (!Number.isFinite(imageLength) || imageLength <= 0) {
    throw new Error("保存PDFの画像サイズが不正です。");
  }

  const streamPos = findBytes(bytes, asciiBytes("stream\n"), p);
  if (streamPos < 0) throw new Error("保存PDFの画像データを確認できません。");

  const imageStart = streamPos + 7;
  const imageEnd = imageStart + imageLength;
  if (imageEnd > bytes.length) throw new Error("保存PDFの画像データが不完全です。");

  return new Blob([bytes.slice(imageStart, imageEnd)], { type: "image/jpeg" });
}

function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("保存PDFの画像を開けませんでした。"));
    };
    img.src = url;
  });
}

function drawSpecificDateOnCanvas(fctx, date) {
  const text = `令和${reiwaYear(date)}年${date.getMonth() + 1}月${date.getDate()}日`;
  fctx.save();
  fctx.fillStyle = "#111111";
  fctx.font = '26px "Yu Mincho", "Hiragino Mincho ProN", serif';
  fctx.textAlign = "center";
  fctx.textBaseline = "middle";
  fctx.fillText(text, DATE_POS.x, DATE_POS.y);
  fctx.restore();
}

async function rebuildSavedPdfWithDate(record, newDate) {
  if (!docImage.complete) await docImage.decode();

  const jpegBlob = await extractJpegFromGeneratedPdf(record.blob);
  const savedImage = await blobToImage(jpegBlob);

  const finalCanvas = document.createElement("canvas");
  finalCanvas.width = PAGE_WIDTH;
  finalCanvas.height = PAGE_HEIGHT;
  const fctx = finalCanvas.getContext("2d");

  fctx.drawImage(savedImage, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);

  // 過去の位置変更分も含め、日付が入る右上部分を元テンプレートで復元
  const clearBox = { x: 730, y: 235, width: 430, height: 105 };
  fctx.drawImage(
    docImage,
    clearBox.x, clearBox.y, clearBox.width, clearBox.height,
    clearBox.x, clearBox.y, clearBox.width, clearBox.height
  );

  drawSpecificDateOnCanvas(fctx, newDate);

  const newJpegBlob = await canvasToBlob(finalCanvas, "image/jpeg", 0.96);
  const newJpegBytes = new Uint8Array(await newJpegBlob.arrayBuffer());
  const pdfBytes = buildImagePdf(newJpegBytes, PAGE_WIDTH, PAGE_HEIGHT);
  return new Blob([pdfBytes], { type: "application/pdf" });
}

function openEditSavedDate(record) {
  editingSavedRecord = record;
  editDateFile.textContent = record.name;
  editDateInput.value = record.documentDate || localDateInputValue(new Date());
  openModal("edit-date-modal");
}

function normalizeStaffName(name) {
  return String(name || "").replace(/[\s\u3000]+/g, "");
}

async function loadStaffMembers() {
  try {
    const res = await fetch("staff_m.json", { cache: "no-store" });
    if (!res.ok) throw new Error("staff_m.json を読み込めませんでした。");
    const data = await res.json();
    staffMembers = data.filter(s => s && s.active === true).map(s => ({ ...s, displayName: normalizeStaffName(s.name) }));
  } catch (error) {
    console.error(error);
    staffMembers = [];
  }
}

function openSaveModal() {
  if (!hasInk) return;
  const year = selectedDate.getFullYear();
  saveDateInfo.textContent = `保存名：${year}_職員名.pdf（職員名を選択してください）`;
  staffList.innerHTML = "";
  if (!staffMembers.length) {
    staffList.innerHTML = '<div class="empty-message">職員名簿を読み込めませんでした。</div>';
  } else {
    for (const staff of staffMembers) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "staff-btn";
      btn.textContent = staff.displayName;
      btn.addEventListener("click", () => saveForStaff(staff));
      staffList.appendChild(btn);
    }
  }
  openModal("save-modal");
}

async function saveForStaff(staff) {
  const fileName = `${selectedDate.getFullYear()}_${staff.displayName}.pdf`;
  const existing = await getSavedPdf(fileName);
  if (existing) {
    const ok = confirm(`${fileName} はすでに保存されています。上書きしますか？`);
    if (!ok) return;
  }

  saveBtn.disabled = true;
  saveBtn.textContent = "保存中...";
  try {
    const blob = await createSignedPdfBlob();
    await putSavedPdf({
      name: fileName,
      blob,
      staffId: staff.id,
      staffName: staff.displayName,
      documentDate: localDateInputValue(selectedDate),
      savedAt: new Date().toISOString()
    });
    savedAfterLastChange = true;
    updateStatus();
    closeModal("save-modal");
    alert(`${fileName}\nを端末内に保存しました。`);
  } catch (error) {
    console.error(error);
    alert("PDFの保存に失敗しました。もう一度お試しください。");
  } finally {
    saveBtn.disabled = !hasInk;
    saveBtn.textContent = "保存";
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "name" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function putSavedPdf(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function getSavedPdf(name) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(name);
    req.onsuccess = () => { const value = req.result || null; db.close(); resolve(value); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}


async function deleteSavedPdf(name) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(name);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function getAllSavedPdfs() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => { const value = req.result || []; db.close(); resolve(value); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

async function showSavedList() {
  openModal("saved-list-modal");
  savedList.innerHTML = '<div class="empty-message">読み込み中...</div>';
  try {
    const records = await getAllSavedPdfs();
    records.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
    savedList.innerHTML = "";
    if (!records.length) {
      savedList.innerHTML = '<div class="empty-message">保存済みPDFはありません。</div>';
      return;
    }
    for (const record of records) {
      const item = document.createElement("div");
      item.className = "saved-item";
      const info = document.createElement("div");
      const name = document.createElement("div");
      name.className = "saved-name";
      name.textContent = record.name;
      const meta = document.createElement("div");
      meta.className = "saved-meta";
      const savedDate = record.savedAt ? new Date(record.savedAt).toLocaleString("ja-JP") : "";
      meta.textContent = `誓約日 ${record.documentDate || "-"} / 保存 ${savedDate}`;
      info.append(name, meta);
      const actions = document.createElement("div");
      actions.className = "saved-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "open-btn";
      openBtn.textContent = "開く";
      openBtn.addEventListener("click", () => openSavedPdf(record));

      const printBtn = document.createElement("button");
      printBtn.type = "button";
      printBtn.className = "print-btn";
      printBtn.textContent = "印刷";
      printBtn.addEventListener("click", () => printSavedPdf(record));

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "edit-date-btn";
      editBtn.textContent = "日付変更";
      editBtn.addEventListener("click", () => openEditSavedDate(record));

      actions.append(openBtn, printBtn, editBtn);
      item.append(info, actions);
      savedList.appendChild(item);
    }
  } catch (error) {
    console.error(error);
    savedList.innerHTML = '<div class="empty-message">一覧を読み込めませんでした。</div>';
  }
}


function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("画像を読み込めませんでした。"));
    reader.readAsDataURL(blob);
  });
}

async function printSavedPdf(record) {
  // ポップアップブロックを避けるため、クリック直後に印刷用画面を開く
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    alert("印刷画面を開けませんでした。ブラウザのポップアップを許可してください。");
    return;
  }

  printWindow.document.write(
    '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
    '<title>印刷準備中</title></head><body style="font-family:sans-serif;padding:24px;">' +
    '印刷データを準備しています...</body></html>'
  );
  printWindow.document.close();

  try {
    const jpegBlob = await extractJpegFromGeneratedPdf(record.blob);
    const dataUrl = await blobToDataUrl(jpegBlob);

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${record.name}</title>
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
  .page { width: 210mm; height: 297mm; margin: 0 auto; display: flex; align-items: stretch; justify-content: stretch; }
  .page img { display: block; width: 210mm; height: 297mm; object-fit: fill; }
  @page { size: A4 portrait; margin: 0; }
  @media print {
    html, body { width: 210mm; height: 297mm; }
    .page { margin: 0; }
  }
</style>
</head>
<body>
  <div class="page"><img id="print-image" src="${dataUrl}" alt=""></div>
<script>
  const img = document.getElementById("print-image");
  const runPrint = () => {
    setTimeout(() => {
      window.focus();
      window.print();
    }, 250);
  };
  if (img.complete) runPrint();
  else img.addEventListener("load", runPrint, { once: true });
<\/script>
</body>
</html>`);
    printWindow.document.close();
  } catch (error) {
    console.error(error);
    printWindow.document.body.innerHTML =
      '<div style="font-family:sans-serif;padding:24px;">印刷データを作成できませんでした。</div>';
    alert("印刷データの作成に失敗しました。");
  }
}

function openSavedPdf(record) {
  const url = URL.createObjectURL(record.blob);
  const w = window.open(url, "_blank");
  if (!w) {
    const a = document.createElement("a");
    a.href = url;
    a.download = record.name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}


editDateApplyBtn.addEventListener("click", async () => {
  if (!editingSavedRecord) return;
  if (!editDateInput.value) {
    alert("変更する日付を選択してください。");
    return;
  }

  const record = editingSavedRecord;
  const newDate = parseLocalDate(editDateInput.value);
  const staffName = normalizeStaffName(record.staffName || record.name.replace(/^\d{4}_/, "").replace(/\.pdf$/i, ""));
  const newFileName = `${newDate.getFullYear()}_${staffName}.pdf`;

  if (newFileName !== record.name) {
    const sameNameRecord = await getSavedPdf(newFileName);
    if (sameNameRecord) {
      const ok = confirm(`${newFileName} はすでに保存されています。上書きしますか？`);
      if (!ok) return;
    }
  }

  editDateApplyBtn.disabled = true;
  editDateApplyBtn.textContent = "変更中...";
  try {
    const newBlob = await rebuildSavedPdfWithDate(record, newDate);

    const updated = {
      ...record,
      name: newFileName,
      blob: newBlob,
      staffName,
      documentDate: localDateInputValue(newDate),
      savedAt: new Date().toISOString()
    };

    // 年が変わってファイル名が変わる場合は旧ファイルを消してから保存
    if (newFileName !== record.name) {
      await deleteSavedPdf(record.name);
    }
    await putSavedPdf(updated);

    editingSavedRecord = null;
    closeModal("edit-date-modal");
    await showSavedList();
    alert(`${newFileName}\nの日付を変更して上書きしました。`);
  } catch (error) {
    console.error(error);
    alert("日付の変更に失敗しました。");
  } finally {
    editDateApplyBtn.disabled = false;
    editDateApplyBtn.textContent = "日付を変更して上書き";
  }
});

function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("active", panel.id === `tab-${name}`));
}

document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
pad.addEventListener("pointerdown", startStroke);
pad.addEventListener("pointermove", moveStroke);
pad.addEventListener("pointerup", endStroke);
pad.addEventListener("pointercancel", endStroke);
if (clearBtn) clearBtn.addEventListener("click", clearSignature);
saveBtn.addEventListener("click", openSaveModal);
listBtn.addEventListener("click", showSavedList);

penWidthInput.value = String(penWidth);
penWidthLabel.textContent = String(penWidth);
penWidthInput.addEventListener("input", () => {
  penWidth = Number(penWidthInput.value);
  penWidthLabel.textContent = String(penWidth);
  localStorage.setItem("pledgePenWidth", String(penWidth));
  if (ctx) ctx.lineWidth = penWidth;
});

async function loadVersion() {
  try {
    const res = await fetch("version.json", { cache: "no-store" });
    const data = await res.json();
    const text = `Ver.${data.version}`;
    document.getElementById("app-version").textContent = text;
    document.getElementById("current-version-text").textContent = text;
  } catch (_) {
    document.getElementById("app-version").textContent = "Ver.-";
    document.getElementById("current-version-text").textContent = "確認できません";
  }
}

document.getElementById("version-reload-btn").addEventListener("click", loadVersion);

setupCanvas();
updateDateDisplay();
updateStatus();
loadStaffMembers();
loadVersion();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(console.error);
  });
}
