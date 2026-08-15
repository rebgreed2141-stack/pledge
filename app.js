"use strict";

const PAGE_WIDTH = 1323;
const PAGE_HEIGHT = 1871;
const SIGN_BOX = { x: 700, y: 480, width: 460, height: 180 };

const pad = document.getElementById("signature-pad");
const guide = document.getElementById("signature-guide");
const clearBtn = document.getElementById("clear-btn");
const confirmBtn = document.getElementById("confirm-btn");
const saveBtn = document.getElementById("save-btn");
const statusBadge = document.getElementById("sign-status");
const docImage = document.getElementById("document-image");
const penWidthInput = document.getElementById("pen-width");
const penWidthLabel = document.getElementById("pen-width-label");

let ctx;
let drawing = false;
let hasInk = false;
let confirmed = false;
let lastPoint = null;
let penWidth = Number(localStorage.getItem("pledgePenWidth") || 4);

function setupCanvas() {
  pad.width = SIGN_BOX.width;
  pad.height = SIGN_BOX.height;
  ctx = pad.getContext("2d");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = penWidth;
}

function pointerPoint(event) {
  const rect = pad.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (pad.width / rect.width),
    y: (event.clientY - rect.top) * (pad.height / rect.height)
  };
}

function startStroke(event) {
  if (confirmed) return;
  event.preventDefault();
  drawing = true;
  pad.setPointerCapture(event.pointerId);
  lastPoint = pointerPoint(event);
  ctx.beginPath();
  ctx.moveTo(lastPoint.x, lastPoint.y);
}

function moveStroke(event) {
  if (!drawing || confirmed) return;
  event.preventDefault();
  const p = pointerPoint(event);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  lastPoint = p;
  if (!hasInk) {
    hasInk = true;
    guide.classList.add("hidden");
    updateStatus();
  }
}

function endStroke(event) {
  if (!drawing) return;
  event.preventDefault();
  drawing = false;
  lastPoint = null;
  try { pad.releasePointerCapture(event.pointerId); } catch (_) {}
}

function updateStatus() {
  statusBadge.classList.remove("has-sign", "confirmed");
  if (confirmed) {
    statusBadge.textContent = "署名確定済み";
    statusBadge.classList.add("confirmed");
  } else if (hasInk) {
    statusBadge.textContent = "署名あり";
    statusBadge.classList.add("has-sign");
  } else {
    statusBadge.textContent = "未署名";
  }
  saveBtn.disabled = !confirmed;
  confirmBtn.disabled = confirmed;
  pad.classList.toggle("locked", confirmed);
}

function clearSignature() {
  ctx.clearRect(0, 0, pad.width, pad.height);
  hasInk = false;
  confirmed = false;
  guide.classList.remove("hidden");
  confirmBtn.textContent = "署名を確定";
  updateStatus();
}

function confirmSignature() {
  if (!hasInk) {
    alert("署名欄に署名してから確定してください。");
    return;
  }
  confirmed = true;
  confirmBtn.textContent = "確定済み";
  updateStatus();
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

function makeFileName() {
  const d = new Date();
  const pad2 = n => String(n).padStart(2, "0");
  return `誓約書_署名済_${d.getFullYear()}${pad2(d.getMonth()+1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}.pdf`;
}

async function saveSignedPdf() {
  if (!confirmed) return;
  saveBtn.disabled = true;
  saveBtn.textContent = "PDF作成中...";
  try {
    if (!docImage.complete) await docImage.decode();
    const finalCanvas = document.createElement("canvas");
    finalCanvas.width = PAGE_WIDTH;
    finalCanvas.height = PAGE_HEIGHT;
    const fctx = finalCanvas.getContext("2d");
    fctx.fillStyle = "#ffffff";
    fctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    fctx.drawImage(docImage, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    fctx.drawImage(pad, SIGN_BOX.x, SIGN_BOX.y, SIGN_BOX.width, SIGN_BOX.height);

    const jpegBlob = await canvasToBlob(finalCanvas, "image/jpeg", 0.96);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const pdfBytes = buildImagePdf(jpegBytes, PAGE_WIDTH, PAGE_HEIGHT);
    const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(pdfBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = makeFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (error) {
    console.error(error);
    alert("PDFの作成に失敗しました。もう一度お試しください。");
  } finally {
    saveBtn.disabled = !confirmed;
    saveBtn.textContent = "署名入りPDFを保存";
  }
}

function switchTab(name) {
  document.querySelectorAll(".tab-btn").forEach(btn => btn.classList.toggle("active", btn.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("active", panel.id === `tab-${name}`));
}

document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
pad.addEventListener("pointerdown", startStroke);
pad.addEventListener("pointermove", moveStroke);
pad.addEventListener("pointerup", endStroke);
pad.addEventListener("pointercancel", endStroke);
clearBtn.addEventListener("click", clearSignature);
confirmBtn.addEventListener("click", confirmSignature);
saveBtn.addEventListener("click", saveSignedPdf);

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
updateStatus();
loadVersion();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(console.error));
}
