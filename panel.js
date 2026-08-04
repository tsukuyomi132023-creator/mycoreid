/* Esta página (generador.html) añade, sobre el comportamiento común
   de renderSessionUI(), la lógica del bloqueo de acceso (auth-gate):
   el generador solo existe aquí. */
onSessionRender(function(session){
  const gate = document.getElementById('auth-gate');
  const content = document.getElementById('generador-content');

  if(session){
    gate.classList.add('hidden');
    content.classList.remove('hidden');
  } else {
    gate.classList.remove('hidden');
    content.classList.add('hidden');
  }
});

document.getElementById('gate-login').addEventListener('click', () => openModal(modalLogin));
document.getElementById('gate-signup').addEventListener('click', () => openModal(modalSignup));

/* La sección de registro de carnets solo la puede ver una cuenta con rol
   de Administrador. Se reevalúa cada vez que cambia la sesión. */
onSessionRender(function(session){
  const wrap = document.getElementById('registry-only-admin');
  const isAdmin = !!session && session.role === 'admin';
  wrap.classList.toggle('hidden', !isAdmin);
  if(isAdmin) renderRegistry();
});

/* ---------- Comportamiento del generador según el rol ----------
   Una cuenta Administrador emite carnets de inmediato. Una cuenta
   Usuario llena el mismo formulario, pero el resultado se envía como
   una solicitud pendiente de aprobación: por eso se oculta la
   importación masiva por CSV (pensada para instituciones) y cambia
   el texto del botón principal. */
onSessionRender(function(session){
  const isAdmin = !!session && session.role === 'admin';
  const isUser = !!session && session.role === 'usuario';

  const csvTabBtn = document.getElementById('gen-tab-csv-btn');
  csvTabBtn.classList.toggle('hidden', !isAdmin);
  if(!isAdmin && csvTabBtn.classList.contains('active')){
    document.querySelector('.gen-tab[data-tab="manual"]').click();
  }

  document.getElementById('gen-btn').textContent = isAdmin ? 'Generar carnet digital' : 'Enviar solicitud de carnet';
  document.getElementById('gen-btn-note').textContent = isAdmin
    ? ''
    : 'Tu solicitud quedará pendiente hasta que un administrador la apruebe.';
  document.getElementById('generator-desc').textContent = isAdmin
    ? 'Genera credenciales una por una o carga un CSV completo de usuarios. Esta función requiere haber iniciado sesión.'
    : 'Completa el formulario para solicitar tu credencial digital. Un administrador revisará y aprobará tu solicitud.';

  document.getElementById('requests-only-admin').classList.toggle('hidden', !isAdmin);
  if(isAdmin) renderRequests();

  document.getElementById('requests-only-user').classList.toggle('hidden', !isUser);
  if(isUser) renderMyRequests();
});

/* =========================================================
   GENERADOR — pestañas manual / CSV
   ========================================================= */
document.querySelectorAll('.gen-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.gen-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const target = tab.getAttribute('data-tab');
    document.getElementById('tab-manual').classList.toggle('hidden', target !== 'manual');
    document.getElementById('tab-csv').classList.toggle('hidden', target !== 'csv');
  });
});

/* =========================================================
   VENCIMIENTO AUTOMÁTICO SEGÚN ROL
   ========================================================= */
const ROLE_VALIDITY = {
  'Estudiante': { years: 1 },
  'Docente': { years: 2 },
  'Empleado': { years: 3 },
  'Proveedor': { years: 1 },
  // "Fin de contrato" es variable (6–12 meses): se autocompleta a 9 meses
  // (punto medio) como sugerencia, pero el campo queda editable para
  // ajustarlo al contrato real de la persona.
  'Contratista': { months: 9 },
  'Visitante': { days: 1 }
};

function pad2(n){ return String(n).padStart(2, '0'); }

function formatDateDDMMYYYY(date){
  return `${pad2(date.getDate())}/${pad2(date.getMonth()+1)}/${date.getFullYear()}`;
}

function computeVenceForRole(role){
  const rule = ROLE_VALIDITY[role];
  if(!rule) return '';
  const d = new Date();
  if(rule.years) d.setFullYear(d.getFullYear() + rule.years);
  if(rule.months) d.setMonth(d.getMonth() + rule.months);
  if(rule.days) d.setDate(d.getDate() + rule.days);
  return formatDateDDMMYYYY(d);
}

// Parseo estricto: exige un calendario real (ej. 31/02/2026 se rechaza).
function parseDateStrict(str){
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str || '');
  if(!m) return null;
  const day = parseInt(m[1], 10), month = parseInt(m[2], 10), year = parseInt(m[3], 10);
  if(month < 1 || month > 12) return null;
  const date = new Date(year, month - 1, day);
  if(date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

// La fecha de vencimiento debe ser posterior al momento en que se crea el carnet
// (no puede quedar en un año/fecha ya pasada respecto a hoy).
function checkVenceDate(str){
  const date = parseDateStrict(str);
  if(!date) return { ok: false, reason: 'formato' };
  const today = new Date();
  today.setHours(0,0,0,0);
  if(date <= today) return { ok: false, reason: 'pasado' };
  return { ok: true, date };
}

// Igual que parseDateStrict, pero acepta día/mes con uno o dos dígitos
// (ej. 5/6/2027 o 05/06/2027). Se usa al importar CSV, donde no debe
// importar el formato exacto en que venga escrita la fecha.
function parseDateFlexible(str){
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((str || '').trim());
  if(!m) return null;
  const day = parseInt(m[1], 10), month = parseInt(m[2], 10), year = parseInt(m[3], 10);
  if(month < 1 || month > 12) return null;
  const date = new Date(year, month - 1, day);
  if(date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

// Validación flexible para fechas de CSV: acepta cualquier orden D/M/AAAA
// y devuelve la fecha ya normalizada a DD/MM/AAAA para que el carnet
// siempre la muestre en ese formato, sin importar cómo venía en el archivo.
function checkVenceDateFlexible(str){
  const date = parseDateFlexible(str);
  if(!date) return { ok: false, reason: 'formato' };
  const today = new Date();
  today.setHours(0,0,0,0);
  if(date <= today) return { ok: false, reason: 'pasado' };
  return { ok: true, date, normalized: formatDateDDMMYYYY(date) };
}

function validateVenceField(){
  const input = document.getElementById('f-vence');
  const hint = document.getElementById('f-vence-hint');
  const val = input.value.trim();
  if(!val){ hint.textContent = ''; hint.className = 'field-hint'; return true; }
  const check = checkVenceDate(val);
  if(!check.ok){
    hint.textContent = check.reason === 'formato'
      ? 'Formato inválido. Usa DD/MM/AAAA con una fecha de calendario real.'
      : 'La fecha de vencimiento debe ser posterior a hoy: no puede quedar en un año ya pasado.';
    hint.className = 'field-hint error';
    return false;
  }
  hint.textContent = 'Fecha válida.';
  hint.className = 'field-hint ok';
  return true;
}

/* ---------- Cargo: autocompleta vencimiento y muestra "Otros" ---------- */
document.getElementById('f-cargo').addEventListener('change', (e) => {
  const role = e.target.value;
  document.getElementById('f-cargo-otro-wrap').classList.toggle('hidden', role !== 'Otros');

  const venceInput = document.getElementById('f-vence');
  const hint = document.getElementById('f-vence-hint');

  // Al cambiar de cargo/rol se borra la fecha anterior: cada rol tiene su
  // propia vigencia y no debe arrastrar la fecha calculada para el rol previo.
  venceInput.value = '';
  hint.textContent = '';
  hint.className = 'field-hint';

  if(role === 'Otros'){
    // El usuario define manualmente cuándo vence el carnet.
    hint.textContent = 'Ingresa manualmente la fecha en que vencerá este carnet.';
    hint.className = 'field-hint';
  } else if(ROLE_VALIDITY[role]){
    venceInput.value = computeVenceForRole(role);
    validateVenceField();
    if(role === 'Contratista'){
      hint.textContent = 'Sugerencia según fin de contrato (6–12 meses). Ajústala si es necesario.';
      hint.className = 'field-hint';
    }
  }
  renderCard();
});

/* ---------- Helpers de tarjeta ---------- */
function initials(nombre, apellidos){
  const n = (nombre||'').trim()[0] || '';
  const a = (apellidos||'').trim()[0] || '';
  return (n+a).toUpperCase() || 'ID';
}

let photoDataUrl = null;      // imagen final (ya recortada) usada en el carnet
let logoDataUrl = null;
let photoOriginalDataUrl = null; // imagen original sin recortar, para poder re-editar sin perder calidad
let logoOriginalDataUrl = null;
let photoTransform = null;    // { zoom, offX, offY } — offX/offY como fracción del tamaño del recorte
let logoTransform = null;

/* =========================================================
   EDITOR DE IMAGEN — tamaño (zoom) y posición para foto y logo
   ========================================================= */
const EDITOR_OUTPUT_SIZE = 480; // resolución de salida del recorte
const IMG_EDITOR_STAGE_PX = 260; // tamaño del lienzo visible en el modal

function loadImageElement(src){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Dibuja la imagen original sobre un canvas cuadrado aplicando el zoom y
// desplazamiento elegidos por el usuario, y devuelve el resultado ya recortado.
async function cropImageToDataUrl(dataUrl, transform, kind){
  const img = await loadImageElement(dataUrl);
  const size = EDITOR_OUTPUT_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const baseScale = size / Math.min(img.naturalWidth, img.naturalHeight);
  const scale = baseScale * (transform.zoom || 1);
  ctx.save();
  ctx.translate(size/2 + (transform.offX || 0) * size, size/2 + (transform.offY || 0) * size);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.naturalWidth/2, -img.naturalHeight/2);
  ctx.restore();
  const mime = kind === 'logo' ? 'image/png' : 'image/jpeg';
  return canvas.toDataURL(mime, 0.92);
}

let imgEditorTarget = null; // 'photo' | 'logo'
let imgEditorImgEl = null;
let imgEditorState = { zoom: 1, offX: 0, offY: 0 };
let imgEditorDragging = false;
let imgEditorDragStart = null;

function clampImgEditorOffsets(dispW, dispH){
  const maxOffXpx = Math.max(0, (dispW - IMG_EDITOR_STAGE_PX) / 2);
  const maxOffYpx = Math.max(0, (dispH - IMG_EDITOR_STAGE_PX) / 2);
  const maxOffXfrac = maxOffXpx / IMG_EDITOR_STAGE_PX;
  const maxOffYfrac = maxOffYpx / IMG_EDITOR_STAGE_PX;
  imgEditorState.offX = Math.max(-maxOffXfrac, Math.min(maxOffXfrac, imgEditorState.offX));
  imgEditorState.offY = Math.max(-maxOffYfrac, Math.min(maxOffYfrac, imgEditorState.offY));
}

function applyImageEditorTransform(){
  const img = imgEditorImgEl;
  if(!img) return;
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const baseScale = IMG_EDITOR_STAGE_PX / Math.min(iw, ih);
  const scale = baseScale * imgEditorState.zoom;
  const dispW = iw * scale, dispH = ih * scale;
  clampImgEditorOffsets(dispW, dispH);
  img.style.width = `${dispW}px`;
  img.style.height = `${dispH}px`;
  img.style.left = `${(IMG_EDITOR_STAGE_PX - dispW)/2 + imgEditorState.offX * IMG_EDITOR_STAGE_PX}px`;
  img.style.top = `${(IMG_EDITOR_STAGE_PX - dispH)/2 + imgEditorState.offY * IMG_EDITOR_STAGE_PX}px`;
}

async function openImageEditor(target){
  const original = target === 'photo' ? photoOriginalDataUrl : logoOriginalDataUrl;
  if(!original) return;
  imgEditorTarget = target;
  const transform = target === 'photo' ? photoTransform : logoTransform;
  imgEditorState = { zoom: transform?.zoom || 1, offX: transform?.offX || 0, offY: transform?.offY || 0 };

  document.getElementById('img-editor-title').textContent =
    target === 'photo' ? 'Editar foto de perfil' : 'Editar logo de la institución';

  const imgEl = document.getElementById('img-editor-img');
  imgEl.src = original;
  await new Promise(res => { if(imgEl.complete && imgEl.naturalWidth) res(); else imgEl.onload = res; });
  imgEditorImgEl = imgEl;

  document.getElementById('img-editor-zoom').value = imgEditorState.zoom;
  applyImageEditorTransform();
  openModal(document.getElementById('modal-image-editor'));
}

const imgEditorStage = document.getElementById('img-editor-stage');
imgEditorStage.addEventListener('pointerdown', (e) => {
  if(!imgEditorImgEl) return;
  imgEditorDragging = true;
  imgEditorStage.setPointerCapture(e.pointerId);
  imgEditorDragStart = { x: e.clientX, y: e.clientY, offX: imgEditorState.offX, offY: imgEditorState.offY };
});
imgEditorStage.addEventListener('pointermove', (e) => {
  if(!imgEditorDragging) return;
  const dx = (e.clientX - imgEditorDragStart.x) / IMG_EDITOR_STAGE_PX;
  const dy = (e.clientY - imgEditorDragStart.y) / IMG_EDITOR_STAGE_PX;
  imgEditorState.offX = imgEditorDragStart.offX + dx;
  imgEditorState.offY = imgEditorDragStart.offY + dy;
  applyImageEditorTransform();
});
function endImgEditorDrag(){ imgEditorDragging = false; }
imgEditorStage.addEventListener('pointerup', endImgEditorDrag);
imgEditorStage.addEventListener('pointerleave', endImgEditorDrag);
imgEditorStage.addEventListener('pointercancel', endImgEditorDrag);

document.getElementById('img-editor-zoom').addEventListener('input', (e) => {
  imgEditorState.zoom = parseFloat(e.target.value);
  applyImageEditorTransform();
});

document.getElementById('img-editor-reset').addEventListener('click', () => {
  imgEditorState = { zoom: 1, offX: 0, offY: 0 };
  document.getElementById('img-editor-zoom').value = 1;
  applyImageEditorTransform();
});

document.getElementById('img-editor-save').addEventListener('click', async () => {
  const target = imgEditorTarget;
  if(!target) return;
  const original = target === 'photo' ? photoOriginalDataUrl : logoOriginalDataUrl;
  const cropped = await cropImageToDataUrl(original, imgEditorState, target);
  if(target === 'photo'){
    photoTransform = { ...imgEditorState };
    photoDataUrl = cropped;
    document.getElementById('upload-preview-img').src = photoDataUrl;
  } else {
    logoTransform = { ...imgEditorState };
    logoDataUrl = cropped;
    document.getElementById('upload-preview-img-logo').src = logoDataUrl;
  }
  closeModals();
  renderCard();
});

const fFotoInput = document.getElementById('f-foto');
const uploadZone = document.getElementById('upload-zone');
const uploadPreviewWrap = document.getElementById('upload-preview-wrap');
const uploadPreviewImg = document.getElementById('upload-preview-img');
const uploadLabelEmpty = document.getElementById('upload-label-empty');

// Clic en la zona abre el explorador de archivos, salvo que el clic
// venga del botón "ver indicaciones" o del botón "Quitar" (ya manejados aparte).
uploadZone.addEventListener('click', (e) => {
  if(e.target.closest('#upload-info-link') || e.target.closest('#upload-remove-btn') || e.target.closest('#upload-edit-btn')) return;
  fFotoInput.click();
});

fFotoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if(!file) return;
  if(!file.type.startsWith('image/')){
    showAlert('Por favor selecciona un archivo de imagen (JPG, PNG o WEBP).', 'Archivo no válido');
    fFotoInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    photoOriginalDataUrl = ev.target.result;
    photoTransform = { zoom: 1, offX: 0, offY: 0 };
    photoDataUrl = await cropImageToDataUrl(photoOriginalDataUrl, photoTransform, 'photo');
    uploadPreviewImg.src = photoDataUrl;
    document.getElementById('upload-label').textContent = file.name;
    uploadPreviewWrap.classList.remove('hidden');
    uploadLabelEmpty.classList.add('hidden');
    document.getElementById('upload-edit-btn').classList.remove('hidden');
    renderCard();
  };
  reader.readAsDataURL(file);
});

document.getElementById('upload-edit-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  openImageEditor('photo');
});

document.getElementById('upload-remove-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  photoDataUrl = null;
  photoOriginalDataUrl = null;
  photoTransform = null;
  fFotoInput.value = '';
  uploadPreviewWrap.classList.add('hidden');
  uploadLabelEmpty.classList.remove('hidden');
  document.getElementById('upload-edit-btn').classList.add('hidden');
  renderCard();
});

document.getElementById('upload-info-link').addEventListener('click', (e) => {
  e.stopPropagation();
  openModal(document.getElementById('modal-photo-info'));
});
document.getElementById('photo-info-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  openModal(document.getElementById('modal-photo-info'));
});

const fLogoInput = document.getElementById('f-logo');
const uploadZoneLogo = document.getElementById('upload-zone-logo');
const uploadPreviewWrapLogo = document.getElementById('upload-preview-wrap-logo');
const uploadLabelLogoEmpty = document.getElementById('upload-label-logo-empty');

uploadZoneLogo.addEventListener('click', (e) => {
  if(e.target.closest('#upload-edit-btn-logo') || e.target.closest('#upload-remove-btn-logo')) return;
  fLogoInput.click();
});

fLogoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if(!file) return;
  if(!file.type.startsWith('image/')){
    showAlert('Por favor selecciona un archivo de imagen (JPG, PNG o WEBP).', 'Archivo no válido');
    fLogoInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    logoOriginalDataUrl = ev.target.result;
    logoTransform = { zoom: 1, offX: 0, offY: 0 };
    logoDataUrl = await cropImageToDataUrl(logoOriginalDataUrl, logoTransform, 'logo');
    document.getElementById('upload-preview-img-logo').src = logoDataUrl;
    document.getElementById('upload-label-logo').textContent = file.name;
    uploadPreviewWrapLogo.classList.remove('hidden');
    uploadLabelLogoEmpty.classList.add('hidden');
    document.getElementById('upload-edit-btn-logo').classList.remove('hidden');
    renderCard();
  };
  reader.readAsDataURL(file);
});

document.getElementById('upload-edit-btn-logo').addEventListener('click', (e) => {
  e.stopPropagation();
  openImageEditor('logo');
});

document.getElementById('upload-remove-btn-logo').addEventListener('click', (e) => {
  e.stopPropagation();
  logoDataUrl = null;
  logoOriginalDataUrl = null;
  logoTransform = null;
  fLogoInput.value = '';
  uploadPreviewWrapLogo.classList.add('hidden');
  uploadLabelLogoEmpty.classList.remove('hidden');
  document.getElementById('upload-edit-btn-logo').classList.add('hidden');
  renderCard();
});

document.getElementById('f-vence').addEventListener('input', (e) => {
  let v = e.target.value.replace(/\D/g,'').slice(0,8);
  let out = v;
  if(v.length > 4) out = `${v.slice(0,2)}/${v.slice(2,4)}/${v.slice(4)}`;
  else if(v.length > 2) out = `${v.slice(0,2)}/${v.slice(2)}`;
  e.target.value = out;
  validateVenceField();
});

['f-nombre','f-apellidos','f-id','f-org','f-cargo','f-vence','f-activo','f-cargo-otro'].forEach(id => {
  document.getElementById(id).addEventListener('input', renderCard);
  document.getElementById(id).addEventListener('change', renderCard);
});

function currentCargo(){
  const cargo = document.getElementById('f-cargo').value;
  if(cargo === 'Otros'){
    return document.getElementById('f-cargo-otro').value.trim() || 'Otros';
  }
  return cargo || 'Cargo';
}

let qr = null;

function renderCard(){
  const nombre = document.getElementById('f-nombre').value.trim();
  const apellidos = document.getElementById('f-apellidos').value.trim();
  const id = document.getElementById('f-id').value.trim() || 'ID-XXXX-XXXX';
  const org = document.getElementById('f-org').value.trim() || 'Institución';
  const cargo = currentCargo();
  const vence = document.getElementById('f-vence').value.trim() || 'DD/MM/AAAA';
  const activo = document.getElementById('f-activo').checked;
  const nombreCompleto = (nombre || apellidos) ? `${nombre} ${apellidos}`.trim() : 'Nombre Apellido';

  document.getElementById('prev-name').textContent = nombreCompleto;
  document.getElementById('prev-role').textContent = cargo;
  document.getElementById('prev-id').textContent = id;
  document.getElementById('prev-org-name').textContent = org;
  document.getElementById('prev-vence').textContent = vence;

  const photoEl = document.getElementById('prev-photo');
  if(photoDataUrl){
    photoEl.style.backgroundImage = `url(${photoDataUrl})`;
    photoEl.style.backgroundSize = 'cover';
    photoEl.style.backgroundPosition = 'center';
    photoEl.textContent = '';
  } else {
    photoEl.style.backgroundImage = '';
    photoEl.textContent = (nombre || apellidos) ? initials(nombre, apellidos) : 'ID';
  }

  const logoEl = document.getElementById('prev-org-logo');
  if(logoDataUrl){
    logoEl.style.backgroundImage = `url(${logoDataUrl})`;
    logoEl.style.backgroundSize = 'cover';
    logoEl.style.backgroundPosition = 'center';
    logoEl.textContent = '';
  } else {
    logoEl.style.backgroundImage = '';
    logoEl.textContent = org === 'Institución' ? 'IN' : org.slice(0,2).toUpperCase();
  }

  const statusEl = document.getElementById('prev-status');
  statusEl.textContent = activo ? 'ACTIVO' : 'REVOCADO';
  statusEl.classList.toggle('inactive', !activo);

  renderQR(buildVerificationPayload({
    id, nombre: nombreCompleto, org, cargo, vence,
    estado: activo ? 'activa' : 'revocada',
    foto: photoDataUrl, logo: logoDataUrl
  }));
}

function buildVerificationPayload(data){
  const now = new Date().toISOString();
  const base = {
    sistema: 'CoreID',
    id: data.id,
    nombre: data.nombre,
    organizacion: data.org,
    cargo: data.cargo,
    estado: data.estado,
    emision: data.emision || now.slice(0,10),
    vencimiento: data.vence,
    ultimaActualizacion: now
  };
  const firma = signToken(base);
  return { ...base, firma };
}

function buildVerificationUrl(payload){
  return `${location.origin}${location.pathname}#verificar?token=${encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(payload)))))}`;
}

function renderQRInto(containerEl, payload, size = 100){
  containerEl.innerHTML = '';
  return new QRCode(containerEl, {
    text: buildVerificationUrl(payload),
    width: size,
    height: size,
    colorDark: '#080b14',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}

function renderQR(payload){
  qr = renderQRInto(document.getElementById('qrcode-canvas'), payload);
}

document.getElementById('f-activo').addEventListener('change', renderCard);

/* ---------- Confirmar antes de generar (manual) ---------- */
const modalConfirm = document.getElementById('modal-confirm');
let pendingCard = null;

async function idExists(id){
  const cards = await getCards();
  const pending = (await getRequests()).filter(r => r.estado === 'pendiente');
  const idLower = id.toLowerCase();
  return cards.some(c => c.id.toLowerCase() === idLower) || pending.some(r => r.cardData.id.toLowerCase() === idLower);
}

document.getElementById('f-id').addEventListener('input', async (e) => {
  const hint = document.getElementById('f-id-hint');
  const val = e.target.value.trim();
  if(!val){ hint.textContent = ''; hint.className = 'field-hint'; return; }
  if(await idExists(val)){
    hint.textContent = 'Este ID ya está en uso por otro carnet. Usa un ID distinto.';
    hint.className = 'field-hint error';
  } else {
    hint.textContent = 'ID disponible.';
    hint.className = 'field-hint ok';
  }
});

document.getElementById('gen-btn').addEventListener('click', async () => {
  const nombre = document.getElementById('f-nombre').value.trim();
  const apellidos = document.getElementById('f-apellidos').value.trim();
  const id = document.getElementById('f-id').value.trim();
  const org = document.getElementById('f-org').value.trim();
  const cargo = document.getElementById('f-cargo').value;
  const vence = document.getElementById('f-vence').value.trim();
  const sendEmail = document.getElementById('f-send-email').value.trim();
  const sendPhone = document.getElementById('f-send-phone').value.trim();

  if(!nombre || !apellidos || !id || !org || !cargo || !vence){
    await showAlert('Completa nombre, apellidos, ID, institución, cargo y fecha de vencimiento antes de generar el carnet.', 'Faltan datos');
    return;
  }
  if(cargo === 'Otros' && !document.getElementById('f-cargo-otro').value.trim()){
    await showAlert('Especifica el cargo en el campo de texto.', 'Falta un dato');
    return;
  }
  const venceCheck = checkVenceDate(vence);
  if(!venceCheck.ok){
    await showAlert(
      venceCheck.reason === 'formato'
        ? 'La fecha de vencimiento no tiene un formato válido. Usa DD/MM/AAAA con una fecha real.'
        : 'La fecha de vencimiento debe ser posterior a hoy. No puede corresponder a un año ya pasado.',
      'Fecha de vencimiento inválida'
    );
    return;
  }
  if(await idExists(id)){
    await showAlert('Ese número de identificación ya está en uso por otro carnet. Cambia el ID e inténtalo de nuevo.', 'ID duplicado');
    return;
  }

  pendingCard = {
    id, nombre: `${nombre} ${apellidos}`, org, cargo: currentCargo(), vence,
    estado: document.getElementById('f-activo').checked ? 'activa' : 'revocada',
    foto: photoDataUrl, logo: logoDataUrl,
    sendEmail: sendEmail || null, sendPhone: sendPhone || null,
    emision: new Date().toISOString().slice(0,10)
  };

  document.getElementById('confirm-details').innerHTML = `
    <div class="verify-row"><span class="vk">Nombre</span><span class="vv">${pendingCard.nombre}</span></div>
    <div class="verify-row"><span class="vk">ID</span><span class="vv">${pendingCard.id}</span></div>
    <div class="verify-row"><span class="vk">Institución</span><span class="vv">${pendingCard.org}</span></div>
    <div class="verify-row"><span class="vk">Cargo</span><span class="vv">${pendingCard.cargo}</span></div>
    <div class="verify-row"><span class="vk">Vence</span><span class="vv">${pendingCard.vence}</span></div>
    <div class="verify-row"><span class="vk">Estado</span><span class="vv">${pendingCard.estado === 'activa' ? 'Activa' : 'Revocada'}</span></div>
    ${pendingCard.sendEmail ? `<div class="verify-row"><span class="vk">Enviar a correo</span><span class="vv">${pendingCard.sendEmail}</span></div>` : ''}
    ${pendingCard.sendPhone ? `<div class="verify-row"><span class="vk">Enviar a celular</span><span class="vv">${pendingCard.sendPhone}</span></div>` : ''}
  `;

  const session = getSession();
  const isAdmin = !!session && session.role === 'admin';
  document.getElementById('confirm-modal-eyebrow').textContent = isAdmin ? 'Confirmar datos' : 'Confirmar solicitud';
  document.getElementById('confirm-modal-title').textContent = isAdmin ? 'Revisa antes de generar' : 'Revisa antes de enviar tu solicitud';
  document.getElementById('confirm-modal-sub').textContent = isAdmin
    ? 'Verifica que la información sea correcta. Una vez generado, el carnet quedará disponible con su código QR.'
    : 'Verifica que la información sea correcta. Un administrador deberá aprobar la solicitud antes de que el carnet quede activo.';
  document.getElementById('confirm-generate-btn').textContent = isAdmin ? 'Confirmar y generar carnet' : 'Confirmar y enviar solicitud';

  openModal(modalConfirm);
});

document.getElementById('confirm-generate-btn').addEventListener('click', async () => {
  if(!pendingCard) return;
  const session = getSession();

  if(session && session.role === 'usuario'){
    await saveRequest({
      id: uid('SOL'),
      cardData: pendingCard,
      estado: 'pendiente',
      requestedBy: session.email,
      requestedByOrg: session.orgName,
      createdAt: new Date().toISOString()
    });

    pendingCard = null;
    closeModals();
    resetManualForm();
    await renderMyRequests();
    showAlert('Tu solicitud de carnet fue enviada. Un administrador debe aprobarla antes de que quede activa.', 'Solicitud enviada');
    return;
  }

  const payload = buildVerificationPayload(pendingCard);
  await saveCard({ ...pendingCard, firma: payload.firma, issuedBy: session ? session.email : 'desconocido', createdAt: new Date().toISOString() });

  pendingCard = null;
  closeModals();
  resetManualForm();
  await renderRegistry();

  const card = document.getElementById('preview-card');
  card.style.transition = 'box-shadow .3s ease';
  card.style.boxShadow = '0 30px 60px rgba(0,0,0,0.5), 0 0 60px rgba(61,242,208,0.35)';
  setTimeout(() => { card.style.boxShadow = '0 30px 60px rgba(0,0,0,0.5), 0 0 40px rgba(61,242,208,0.06)'; }, 500);
});

/* =========================================================
   CSV IMPORT
   ========================================================= */
const csvDrop = document.getElementById('csv-drop');
const csvInput = document.getElementById('csv-input');
csvDrop.addEventListener('click', () => csvInput.click());
csvDrop.addEventListener('dragover', (e) => { e.preventDefault(); csvDrop.style.borderColor = 'var(--cyan)'; });
csvDrop.addEventListener('dragleave', () => { csvDrop.style.borderColor = 'var(--border)'; });
csvDrop.addEventListener('drop', (e) => {
  e.preventDefault();
  csvDrop.style.borderColor = 'var(--border)';
  if(e.dataTransfer.files[0]) parseCSVFile(e.dataTransfer.files[0]);
});
csvInput.addEventListener('change', (e) => {
  if(e.target.files[0]) parseCSVFile(e.target.files[0]);
});

/* ---------- CSV: foto de perfil (plantilla) para todo el archivo ---------- */
const csvPhotoInput = document.getElementById('csv-photo-input');
const csvUploadZonePhoto = document.getElementById('csv-upload-zone-photo');
const csvPhotoPreviewWrap = document.getElementById('csv-photo-preview-wrap');
const csvPhotoLabelEmpty = document.getElementById('csv-photo-label-empty');

csvUploadZonePhoto.addEventListener('click', (e) => {
  if(e.target.closest('#csv-photo-remove-btn')) return;
  csvPhotoInput.click();
});

csvPhotoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if(!file) return;
  if(!file.type.startsWith('image/')){
    showAlert('Por favor selecciona un archivo de imagen (JPG, PNG o WEBP).', 'Archivo no válido');
    csvPhotoInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    csvPhotoDataUrl = ev.target.result;
    document.getElementById('csv-photo-preview-img').src = csvPhotoDataUrl;
    document.getElementById('csv-photo-label').textContent = file.name;
    csvPhotoPreviewWrap.classList.remove('hidden');
    csvPhotoLabelEmpty.classList.add('hidden');
  };
  reader.readAsDataURL(file);
});

document.getElementById('csv-photo-remove-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  csvPhotoDataUrl = null;
  csvPhotoInput.value = '';
  csvPhotoPreviewWrap.classList.add('hidden');
  csvPhotoLabelEmpty.classList.remove('hidden');
});

/* ---------- CSV: logo de la institución para todo el archivo ---------- */
const csvLogoInput = document.getElementById('csv-logo-input');
const csvUploadZoneLogo = document.getElementById('csv-upload-zone-logo');
const csvLogoPreviewWrap = document.getElementById('csv-logo-preview-wrap');
const csvLogoLabelEmpty = document.getElementById('csv-logo-label-empty');

csvUploadZoneLogo.addEventListener('click', (e) => {
  if(e.target.closest('#csv-logo-remove-btn')) return;
  csvLogoInput.click();
});

csvLogoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if(!file) return;
  if(!file.type.startsWith('image/')){
    showAlert('Por favor selecciona un archivo de imagen (JPG, PNG o WEBP).', 'Archivo no válido');
    csvLogoInput.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    csvLogoDataUrl = ev.target.result;
    document.getElementById('csv-logo-preview-img').src = csvLogoDataUrl;
    document.getElementById('csv-logo-label').textContent = file.name;
    csvLogoPreviewWrap.classList.remove('hidden');
    csvLogoLabelEmpty.classList.add('hidden');
  };
  reader.readAsDataURL(file);
});

document.getElementById('csv-logo-remove-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  csvLogoDataUrl = null;
  csvLogoInput.value = '';
  csvLogoPreviewWrap.classList.add('hidden');
  csvLogoLabelEmpty.classList.remove('hidden');
});

/* ---------- CSV: borrar todo (archivo, foto, logo) ---------- */
document.getElementById('csv-clear-all-btn').addEventListener('click', async () => {
  const ok = await showConfirm('¿Borrar el CSV cargado, la foto y el logo? Esta acción no se puede deshacer.', { title: 'Borrar todo', confirmText: 'Borrar todo', danger: true });
  if(!ok) return;

  parsedRows = [];
  csvInput.value = '';
  document.getElementById('csv-results').classList.add('hidden');
  document.getElementById('csv-tbody').innerHTML = '';

  csvPhotoDataUrl = null;
  csvPhotoInput.value = '';
  csvPhotoPreviewWrap.classList.add('hidden');
  csvPhotoLabelEmpty.classList.remove('hidden');

  csvLogoDataUrl = null;
  csvLogoInput.value = '';
  csvLogoPreviewWrap.classList.add('hidden');
  csvLogoLabelEmpty.classList.remove('hidden');
});

document.getElementById('csv-template-link').addEventListener('click', (e) => {
  e.stopPropagation();
  const sample = 'nombre,apellidos,id,organizacion,cargo,vencimiento,correo,celular\nAna,Pérez,ID-1001-AAPP,Colegio Ejemplo,Estudiante,31/12/2027,ana.perez@correo.com,+506 8888-1111\nLuis,Gómez,ID-1002-LGOM,Colegio Ejemplo,Docente,30/06/2027,,\n';
  const blob = new Blob([sample], {type:'text/csv'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'plantilla_coreid.csv';
  a.click();
});

let parsedRows = [];
let csvPhotoDataUrl = null; // foto de perfil (plantilla) aplicada a todos los carnets del CSV
let csvLogoDataUrl = null;  // logo de la institución aplicado a todos los carnets del CSV

async function validateRow(row, seenIds){
  const errors = [];
  const nombre = (row.nombre||'').trim();
  const apellidos = (row.apellidos||'').trim();
  const id = (row.id||'').trim();
  const org = (row.organizacion||'').trim();
  const cargo = (row.cargo||'').trim();
  let vence = (row.vencimiento||'').trim();
  const correo = (row.correo||'').trim();
  const celular = (row.celular||'').trim();

  if(!nombre) errors.push('falta nombre');
  if(!apellidos) errors.push('falta apellidos');
  if(!id) errors.push('falta ID');
  if(!org) errors.push('falta institución');
  if(!cargo) errors.push('falta cargo');
  if(vence){
    // No importa el orden en que venga escrita la fecha en el CSV (D/M/AAAA
    // o DD/MM/AAAA); se valida como fecha real y se normaliza a DD/MM/AAAA
    // para que así sea como se vea siempre en el carnet.
    const venceCheck = checkVenceDateFlexible(vence);
    if(!venceCheck.ok){
      errors.push(venceCheck.reason === 'formato'
        ? 'fecha inválida (usar D/M/AAAA o DD/MM/AAAA)'
        : 'fecha de vencimiento ya pasada, debe ser posterior a hoy');
    } else {
      vence = venceCheck.normalized;
    }
  } else {
    errors.push('falta fecha de vencimiento');
  }

  if(id){
    const idLower = id.toLowerCase();
    if(await idExists(id)){
      errors.push('ID ya existe en carnets emitidos');
    } else if(seenIds.has(idLower)){
      errors.push('ID duplicado dentro de este mismo archivo');
    } else {
      seenIds.add(idLower);
    }
  }

  return { nombre, apellidos, id, org, cargo, vence, correo, celular, errors, valid: errors.length === 0 };
}

// Lee el archivo probando primero como UTF-8. Si aparece el carácter de
// reemplazo (�) es señal de que el archivo en realidad viene en otra
// codificación (típico de un CSV exportado desde Excel en Windows, que usa
// Windows-1252/Latin-1), así que se vuelve a decodificar con esa
// codificación para que tildes y "ñ" se lean bien.
function readCSVFileText(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const buffer = reader.result;
      const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
      if(utf8Text.indexOf('\uFFFD') !== -1){
        resolve(new TextDecoder('windows-1252', { fatal: false }).decode(buffer));
      } else {
        resolve(utf8Text);
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

function parseCSVFile(file){
  readCSVFileText(file).then(text => {
    Papa.parse(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: h => h.trim().toLowerCase(),
      complete: async (results) => {
        const seenIds = new Set();
        parsedRows = await Promise.all(results.data.map(row => validateRow(row, seenIds)));
        renderCSVPreview();
      }
    });
  }).catch(() => {
    showAlert('No se pudo leer el archivo CSV. Verifica que el archivo no esté dañado e inténtalo de nuevo.', 'Error al leer el archivo');
  });
}

function renderCSVPreview(){
  const tbody = document.getElementById('csv-tbody');
  tbody.innerHTML = '';
  let validCount = 0;

  parsedRows.forEach(row => {
    if(row.valid) validCount++;
    const tr = document.createElement('tr');
    if(!row.valid) tr.classList.add('row-error');
    tr.innerHTML = `
      <td><span class="csv-status-chip ${row.valid?'ok':'err'}">${row.valid?'OK':'Error'}</span></td>
      <td>${row.nombre} ${row.apellidos}</td>
      <td>${row.id}</td>
      <td>${row.org}</td>
      <td>${row.cargo}</td>
      <td>${row.vence}</td>
      <td>${row.correo || '—'}</td>
      <td>${row.celular || '—'}</td>
      <td>${row.errors.join(', ')}</td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('csv-total').textContent = parsedRows.length;
  document.getElementById('csv-valid').textContent = validCount;
  document.getElementById('csv-invalid').textContent = parsedRows.length - validCount;
  document.getElementById('csv-results').classList.remove('hidden');
}

document.getElementById('csv-confirm-btn').addEventListener('click', async () => {
  const validRows = parsedRows.filter(r => r.valid);
  if(validRows.length === 0){
    await showAlert('No hay filas válidas para generar.', 'Nada que generar');
    return;
  }
  const ok = await showConfirm(`Se generarán ${validRows.length} carnet(s) digital(es). ¿Confirmas que los datos son correctos?`, { title: 'Confirmar generación masiva', confirmText: 'Generar carnets' });
  if(!ok) return;

  const session = getSession();
  for(const row of validRows){
    const cardData = {
      id: row.id, nombre: `${row.nombre} ${row.apellidos}`, org: row.org,
      cargo: row.cargo, vence: row.vence, estado: 'activa',
      foto: csvPhotoDataUrl, logo: csvLogoDataUrl,
      sendEmail: row.correo || null, sendPhone: row.celular || null,
      emision: new Date().toISOString().slice(0,10)
    };
    const payload = buildVerificationPayload(cardData);
    await saveCard({ ...cardData, firma: payload.firma, issuedBy: session ? session.email : 'desconocido', createdAt: new Date().toISOString() });
  }
  await renderRegistry();
  await showAlert(`${validRows.length} carnet(s) generado(s) correctamente.`, 'Listo');
  parsedRows = [];
  document.getElementById('csv-results').classList.add('hidden');
  csvInput.value = '';
});

function resetManualForm(){
  document.getElementById('f-nombre').value = '';
  document.getElementById('f-apellidos').value = '';
  document.getElementById('f-id').value = '';
  document.getElementById('f-id-hint').textContent = '';
  document.getElementById('f-org').value = '';
  document.getElementById('f-cargo').value = '';
  document.getElementById('f-cargo-otro').value = '';
  document.getElementById('f-cargo-otro-wrap').classList.add('hidden');
  document.getElementById('f-vence').value = '';
  document.getElementById('f-vence-hint').textContent = '';
  document.getElementById('f-vence-hint').className = 'field-hint';
  document.getElementById('f-activo').checked = true;
  document.getElementById('f-send-email').value = '';
  document.getElementById('f-send-phone').value = '';
  photoDataUrl = null;
  logoDataUrl = null;
  photoOriginalDataUrl = null;
  logoOriginalDataUrl = null;
  photoTransform = null;
  logoTransform = null;
  uploadPreviewWrap.classList.add('hidden');
  uploadLabelEmpty.classList.remove('hidden');
  document.getElementById('upload-edit-btn').classList.add('hidden');
  uploadPreviewWrapLogo.classList.add('hidden');
  uploadLabelLogoEmpty.classList.remove('hidden');
  document.getElementById('upload-edit-btn-logo').classList.add('hidden');
  renderCard();
}

/* =========================================================
   REGISTRO DE CARNETS (solo Administrador)
   Lista todos los carnets emitidos por esta institución (manual + CSV),
   con su actividad de escaneo. Permite ver el detalle completo con
   QR, editar (recarga los datos en el formulario) y borrar,
   individualmente o en bloque.
   ========================================================= */

// El estado que se muestra puede diferir del guardado en el carnet si
// ya venció, igual que en la verificación por QR.
function effectiveCardStatus(card){
  if(card.estado !== 'activa') return card.estado;
  const venceDate = parseDDMMYYYY(card.vence);
  if(venceDate && venceDate < new Date()) return 'vencida';
  return 'activa';
}

async function renderRegistry(){
  const session = getSession();
  if(!session || session.role !== 'admin') return;

  const cards = await getCards();
  const scans = await getScans();

  document.getElementById('reg-stat-total').textContent = cards.length;
  document.getElementById('reg-stat-active').textContent = cards.filter(c => effectiveCardStatus(c) === 'activa').length;
  document.getElementById('reg-stat-scans').textContent = scans.length;

  const searchVal = (document.getElementById('registry-search').value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('registry-filter-status').value;

  const filtered = cards.filter(c => {
    const estado = effectiveCardStatus(c);
    if(statusFilter && estado !== statusFilter) return false;
    if(searchVal){
      const hay = `${c.nombre} ${c.id} ${c.org} ${c.cargo}`.toLowerCase();
      if(!hay.includes(searchVal)) return false;
    }
    return true;
  });

  const tbody = document.getElementById('registry-tbody');
  tbody.innerHTML = '';

  filtered.slice().reverse().forEach(card => {
    const estado = effectiveCardStatus(card);
    const scanCount = scans.filter(s => s.id === card.id).length;
    const tr = document.createElement('tr');
    tr.setAttribute('data-id', card.id);
    tr.innerHTML = `
      <td><input type="checkbox" class="registry-row-check" data-id="${card.id}"></td>
      <td><span class="log-badge ${estado}">${statusLabel(estado)}</span></td>
      <td>${card.nombre}</td>
      <td style="font-family:var(--font-mono); font-size:0.78rem;">${card.id}</td>
      <td>${card.org}</td>
      <td>${card.cargo}</td>
      <td>${card.vence}</td>
      <td>${scanCount}</td>
      <td>
        <div class="reg-row-actions">
          <button type="button" class="reg-row-btn" data-action="view" data-id="${card.id}">Ver</button>
          <button type="button" class="reg-row-btn" data-action="edit" data-id="${card.id}">Editar</button>
          <button type="button" class="reg-row-btn danger" data-action="delete" data-id="${card.id}">Borrar</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('registry-table-wrap').classList.toggle('hidden', cards.length === 0);
  document.getElementById('registry-empty').classList.toggle('hidden', cards.length !== 0);
  document.getElementById('registry-no-matches').classList.toggle('hidden', !(cards.length > 0 && filtered.length === 0));

  document.getElementById('registry-select-all').checked = false;
  updateRegistryBulkButton();
}

function updateRegistryBulkButton(){
  const checked = document.querySelectorAll('.registry-row-check:checked');
  const btn = document.getElementById('registry-delete-selected');
  btn.disabled = checked.length === 0;
  btn.textContent = checked.length > 0 ? `Eliminar seleccionados (${checked.length})` : 'Eliminar seleccionados';
}

document.getElementById('registry-search').addEventListener('input', renderRegistry);
document.getElementById('registry-filter-status').addEventListener('change', renderRegistry);

document.getElementById('registry-select-all').addEventListener('change', (e) => {
  document.querySelectorAll('.registry-row-check').forEach(cb => cb.checked = e.target.checked);
  updateRegistryBulkButton();
});

document.getElementById('registry-tbody').addEventListener('change', (e) => {
  if(e.target.classList.contains('registry-row-check')) updateRegistryBulkButton();
});

document.getElementById('registry-tbody').addEventListener('click', async (e) => {
  const actionBtn = e.target.closest('.reg-row-btn');
  if(actionBtn){
    const id = actionBtn.getAttribute('data-id');
    const action = actionBtn.getAttribute('data-action');
    if(action === 'view'){
      await openRegistryDetail(id);
    } else if(action === 'edit'){
      await editCardFromRegistry(id);
    } else if(action === 'delete'){
      await deleteCardFromRegistry(id);
    }
    return;
  }
  if(e.target.closest('input')) return; // clic en el checkbox: no abrir el detalle
  const row = e.target.closest('tr[data-id]');
  if(row) await openRegistryDetail(row.getAttribute('data-id'));
});

document.getElementById('registry-delete-selected').addEventListener('click', async () => {
  const ids = Array.from(document.querySelectorAll('.registry-row-check:checked')).map(cb => cb.getAttribute('data-id'));
  if(ids.length === 0) return;
  const ok = await showConfirm(`¿Eliminar ${ids.length} carnet(s) seleccionado(s) de forma permanente? Esta acción no se puede deshacer.`, { title: 'Eliminar carnets', confirmText: 'Eliminar', danger: true });
  if(!ok) return;
  for(const id of ids){ await deleteCard(id); }
  await renderRegistry();
});

/* ---------- Detalle: ficha completa + QR ---------- */
let currentDetailCardId = null;

async function openRegistryDetail(cardId){
  const card = (await getCards()).find(c => c.id === cardId);
  if(!card) return;
  currentDetailCardId = cardId;

  const estado = effectiveCardStatus(card);

  document.getElementById('reg-detail-title').textContent = card.nombre;
  document.getElementById('reg-detail-org-name').textContent = card.org;

  const logoEl = document.getElementById('reg-detail-org-logo');
  if(card.logo){
    logoEl.style.backgroundImage = `url(${card.logo})`;
    logoEl.style.backgroundSize = 'cover';
    logoEl.style.backgroundPosition = 'center';
    logoEl.textContent = '';
  } else {
    logoEl.style.backgroundImage = '';
    logoEl.textContent = (card.org || 'IN').slice(0,2).toUpperCase();
  }

  const statusBadge = document.getElementById('reg-detail-status-badge');
  statusBadge.textContent = estado === 'activa' ? 'ACTIVO' : statusLabel(estado).toUpperCase();
  statusBadge.classList.toggle('inactive', estado !== 'activa');

  const photoEl = document.getElementById('reg-detail-photo');
  const nameParts = card.nombre.split(' ');
  if(card.foto){
    photoEl.style.backgroundImage = `url(${card.foto})`;
    photoEl.style.backgroundSize = 'cover';
    photoEl.style.backgroundPosition = 'center';
    photoEl.textContent = '';
  } else {
    photoEl.style.backgroundImage = '';
    photoEl.textContent = initials(nameParts[0], nameParts.slice(-1)[0]);
  }
  document.getElementById('reg-detail-name').textContent = card.nombre;
  document.getElementById('reg-detail-role').textContent = card.cargo;
  document.getElementById('reg-detail-id').textContent = card.id;
  document.getElementById('reg-detail-vence').textContent = card.vence;

  const payload = buildVerificationPayload(card);
  renderQRInto(document.getElementById('reg-detail-qrcode'), payload, 150);

  const scans = (await getScans()).filter(s => s.id === card.id);
  const lastScan = scans.length ? scans[scans.length - 1] : null;

  document.getElementById('reg-detail-info').innerHTML = `
    <div class="verify-row"><span class="vk">Institución</span><span class="vv">${card.org}</span></div>
    <div class="verify-row"><span class="vk">Cargo</span><span class="vv">${card.cargo}</span></div>
    <div class="verify-row"><span class="vk">Fecha de emisión</span><span class="vv">${card.emision || '—'}</span></div>
    <div class="verify-row"><span class="vk">Emitido por</span><span class="vv">${card.issuedBy || '—'}</span></div>
    <div class="verify-row"><span class="vk">Correo de envío</span><span class="vv">${card.sendEmail || '—'}</span></div>
    <div class="verify-row"><span class="vk">Celular de envío</span><span class="vv">${card.sendPhone || '—'}</span></div>
    <div class="verify-row"><span class="vk">Veces escaneado</span><span class="vv">${scans.length}</span></div>
    <div class="verify-row"><span class="vk">Último escaneo</span><span class="vv">${lastScan ? new Date(lastScan.timestamp).toLocaleString('es-CR') : 'Nunca'}</span></div>
  `;

  openModal(document.getElementById('modal-registry-detail'));
}

/* ---------- Editar: recarga los datos en el formulario manual ----------
   El carnet se retira del registro al entrar en modo edición (así se
   evita el conflicto de "ID duplicado" al guardar) y vuelve a
   aparecer solo cuando la persona confirma la generación con los
   datos actualizados. */
async function editCardFromRegistry(cardId){
  const card = (await getCards()).find(c => c.id === cardId);
  if(!card) return;
  const ok = await showConfirm('Editar este carnet lo retirará del registro hasta que generes uno nuevo con los datos actualizados. ¿Deseas continuar?', { title: 'Editar carnet', confirmText: 'Editar' });
  if(!ok) return;

  await deleteCard(cardId);
  closeModals();
  loadCardIntoForm(card);
  await renderRegistry();
}

function loadCardIntoForm(card){
  document.querySelector('.gen-tab[data-tab="manual"]').click();

  const nameParts = card.nombre.split(' ');
  document.getElementById('f-nombre').value = nameParts[0] || '';
  document.getElementById('f-apellidos').value = nameParts.slice(1).join(' ') || '';
  document.getElementById('f-id').value = card.id;
  document.getElementById('f-id-hint').textContent = '';
  document.getElementById('f-id-hint').className = 'field-hint';
  document.getElementById('f-org').value = card.org;

  const cargoSelect = document.getElementById('f-cargo');
  const knownCargos = Array.from(cargoSelect.options).map(o => o.value);
  if(knownCargos.includes(card.cargo)){
    cargoSelect.value = card.cargo;
    document.getElementById('f-cargo-otro-wrap').classList.add('hidden');
    document.getElementById('f-cargo-otro').value = '';
  } else {
    cargoSelect.value = 'Otros';
    document.getElementById('f-cargo-otro-wrap').classList.remove('hidden');
    document.getElementById('f-cargo-otro').value = card.cargo;
  }

  document.getElementById('f-vence').value = card.vence;
  validateVenceField();
  document.getElementById('f-activo').checked = card.estado === 'activa';
  document.getElementById('f-send-email').value = card.sendEmail || '';
  document.getElementById('f-send-phone').value = card.sendPhone || '';

  // La foto y el logo ya guardados se recargan tal cual (ya recortados);
  // no hay imagen original disponible para reabrir el editor de recorte.
  photoDataUrl = card.foto || null;
  photoOriginalDataUrl = null;
  photoTransform = null;
  if(photoDataUrl){
    uploadPreviewImg.src = photoDataUrl;
    document.getElementById('upload-label').textContent = 'foto-actual';
    uploadPreviewWrap.classList.remove('hidden');
    uploadLabelEmpty.classList.add('hidden');
    document.getElementById('upload-edit-btn').classList.add('hidden');
  } else {
    uploadPreviewWrap.classList.add('hidden');
    uploadLabelEmpty.classList.remove('hidden');
  }

  logoDataUrl = card.logo || null;
  logoOriginalDataUrl = null;
  logoTransform = null;
  if(logoDataUrl){
    document.getElementById('upload-preview-img-logo').src = logoDataUrl;
    document.getElementById('upload-label-logo').textContent = 'logo-actual';
    uploadPreviewWrapLogo.classList.remove('hidden');
    uploadLabelLogoEmpty.classList.add('hidden');
    document.getElementById('upload-edit-btn-logo').classList.add('hidden');
  } else {
    uploadPreviewWrapLogo.classList.add('hidden');
    uploadLabelLogoEmpty.classList.remove('hidden');
  }

  renderCard();
  document.getElementById('generador').scrollIntoView({ behavior: 'smooth' });
}

/* ---------- Borrar (individual y desde el modal de detalle) ---------- */
async function deleteCardFromRegistry(cardId){
  const ok = await showConfirm('¿Eliminar este carnet de forma permanente? Esta acción no se puede deshacer.', { title: 'Eliminar carnet', confirmText: 'Eliminar', danger: true });
  if(!ok) return;
  await deleteCard(cardId);
  await renderRegistry();
}

document.getElementById('reg-detail-edit-btn').addEventListener('click', async () => {
  if(!currentDetailCardId) return;
  await editCardFromRegistry(currentDetailCardId);
});

document.getElementById('reg-detail-delete-btn').addEventListener('click', async () => {
  if(!currentDetailCardId) return;
  await deleteCardFromRegistry(currentDetailCardId);
  closeModals();
});

/* =========================================================
   SOLICITUDES DE CARNET
   Las cuentas con rol de Usuario no emiten carnets directamente:
   sus envíos del formulario quedan aquí como solicitudes pendientes
   hasta que una cuenta Administrador las apruebe (se convierte en un
   carnet real, con firma y QR) o las rechace.
   ========================================================= */

function requestStatusLabel(estado){
  return { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' }[estado] || estado;
}

/* ---------- Panel de administrador: solicitudes pendientes ---------- */
async function renderRequests(){
  const session = getSession();
  if(!session || session.role !== 'admin') return;

  const requests = await getRequests();
  document.getElementById('req-stat-pending').textContent = requests.filter(r => r.estado === 'pendiente').length;
  document.getElementById('req-stat-approved').textContent = requests.filter(r => r.estado === 'aprobada').length;
  document.getElementById('req-stat-rejected').textContent = requests.filter(r => r.estado === 'rechazada').length;

  const pending = requests.filter(r => r.estado === 'pendiente');
  const tbody = document.getElementById('requests-tbody');
  tbody.innerHTML = '';

  pending.slice().reverse().forEach(req => {
    const c = req.cardData;
    const tr = document.createElement('tr');
    tr.setAttribute('data-id', req.id);
    tr.innerHTML = `
      <td><span class="log-badge pendiente">Pendiente</span></td>
      <td>${c.nombre}</td>
      <td style="font-family:var(--font-mono); font-size:0.78rem;">${c.id}</td>
      <td>${c.org}</td>
      <td>${c.cargo}</td>
      <td>${c.vence}</td>
      <td>${req.requestedBy}</td>
      <td>
        <div class="reg-row-actions">
          <button type="button" class="reg-row-btn" data-action="view" data-id="${req.id}">Ver</button>
          <button type="button" class="reg-row-btn" data-action="approve" data-id="${req.id}">Aprobar</button>
          <button type="button" class="reg-row-btn danger" data-action="reject" data-id="${req.id}">Rechazar</button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('requests-table-wrap').classList.toggle('hidden', pending.length === 0);
  document.getElementById('requests-empty').classList.toggle('hidden', pending.length !== 0);
}

document.getElementById('requests-tbody').addEventListener('click', async (e) => {
  const actionBtn = e.target.closest('.reg-row-btn');
  if(!actionBtn) return;
  const id = actionBtn.getAttribute('data-id');
  const action = actionBtn.getAttribute('data-action');
  if(action === 'view') await openRequestDetail(id);
  else if(action === 'approve') await approveRequest(id);
  else if(action === 'reject') await rejectRequest(id);
});

let currentDetailRequestId = null;

async function openRequestDetail(requestId){
  const req = (await getRequests()).find(r => r.id === requestId);
  if(!req) return;
  currentDetailRequestId = requestId;
  const c = req.cardData;

  document.getElementById('req-detail-title').textContent = c.nombre;
  document.getElementById('req-detail-info').innerHTML = `
    <div class="verify-row"><span class="vk">ID solicitado</span><span class="vv">${c.id}</span></div>
    <div class="verify-row"><span class="vk">Institución</span><span class="vv">${c.org}</span></div>
    <div class="verify-row"><span class="vk">Cargo</span><span class="vv">${c.cargo}</span></div>
    <div class="verify-row"><span class="vk">Vence</span><span class="vv">${c.vence}</span></div>
    <div class="verify-row"><span class="vk">Estado solicitado</span><span class="vv">${c.estado === 'activa' ? 'Activa' : 'Revocada'}</span></div>
    <div class="verify-row"><span class="vk">Solicitado por</span><span class="vv">${req.requestedBy}</span></div>
    <div class="verify-row"><span class="vk">Institución solicitante</span><span class="vv">${req.requestedByOrg || '—'}</span></div>
    <div class="verify-row"><span class="vk">Correo de envío</span><span class="vv">${c.sendEmail || '—'}</span></div>
    <div class="verify-row"><span class="vk">Celular de envío</span><span class="vv">${c.sendPhone || '—'}</span></div>
    <div class="verify-row"><span class="vk">Fecha de solicitud</span><span class="vv">${new Date(req.createdAt).toLocaleString('es-CR')}</span></div>
  `;
  openModal(document.getElementById('modal-request-detail'));
}

async function approveRequest(requestId){
  const requests = await getRequests();
  const req = requests.find(r => r.id === requestId);
  if(!req) return;

  const cards = await getCards();
  if(cards.some(c => c.id.toLowerCase() === req.cardData.id.toLowerCase())){
    await showAlert('Ese número de identificación ya está en uso por otro carnet emitido. Rechaza esta solicitud y pide a la persona que envíe una nueva con un ID distinto.', 'ID duplicado');
    return;
  }

  const ok = await showConfirm(`¿Aprobar la solicitud de ${req.cardData.nombre}? Se emitirá el carnet con su código QR.`, { title: 'Aprobar solicitud', confirmText: 'Aprobar y emitir' });
  if(!ok) return;

  const session = getSession();
  const payload = buildVerificationPayload(req.cardData);
  await saveCard({ ...req.cardData, firma: payload.firma, issuedBy: session ? session.email : 'desconocido', createdAt: new Date().toISOString() });

  await updateRequest(req.id, { estado: 'aprobada', reviewedAt: new Date().toISOString() });

  closeModals();
  await renderRequests();
  await renderRegistry();
}

async function rejectRequest(requestId){
  const requests = await getRequests();
  const req = requests.find(r => r.id === requestId);
  if(!req) return;

  const ok = await showConfirm(`¿Rechazar la solicitud de ${req.cardData.nombre}? La persona podrá ver que fue rechazada.`, { title: 'Rechazar solicitud', confirmText: 'Rechazar', danger: true });
  if(!ok) return;

  await updateRequest(req.id, { estado: 'rechazada', reviewedAt: new Date().toISOString() });

  closeModals();
  await renderRequests();
}

document.getElementById('req-detail-approve-btn').addEventListener('click', async () => {
  if(!currentDetailRequestId) return;
  await approveRequest(currentDetailRequestId);
});
document.getElementById('req-detail-reject-btn').addEventListener('click', async () => {
  if(!currentDetailRequestId) return;
  await rejectRequest(currentDetailRequestId);
});

/* ---------- Cuenta de usuario: estado de mis solicitudes ---------- */
async function renderMyRequests(){
  const session = getSession();
  if(!session || session.role !== 'usuario') return;

  const mine = (await getRequests()).filter(r => r.requestedBy === session.email);
  const tbody = document.getElementById('my-requests-tbody');
  tbody.innerHTML = '';

  mine.slice().reverse().forEach(req => {
    const c = req.cardData;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="log-badge ${req.estado === 'aprobada' ? 'activa' : (req.estado === 'rechazada' ? 'revocada' : 'pendiente')}">${requestStatusLabel(req.estado)}</span></td>
      <td>${c.nombre}</td>
      <td style="font-family:var(--font-mono); font-size:0.78rem;">${c.id}</td>
      <td>${c.org}</td>
      <td>${c.cargo}</td>
      <td>${c.vence}</td>
      <td>${new Date(req.createdAt).toLocaleDateString('es-CR')}</td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('my-requests-table-wrap').classList.toggle('hidden', mine.length === 0);
  document.getElementById('my-requests-empty').classList.toggle('hidden', mine.length !== 0);
}

/* =========================================================
   VERIFICACIÓN QR — se activa vía #verificar?token=...
   ========================================================= */
function statusLabel(estado){
  return { activa: 'Activa', suspendida: 'Suspendida', vencida: 'Vencida', revocada: 'Revocada' }[estado] || 'Desconocido';
}
function statusIcon(estado){
  const icons = {
    activa: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 12l2 2 4-4M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z"/></svg>',
    suspendida: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
    vencida: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
    revocada: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
    invalida: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>'
  };
  return icons[estado] || icons.invalida;
}

function parseDDMMYYYY(str){
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str||'');
  if(!m) return null;
  return new Date(`${m[3]}-${m[2]}-${m[1]}`);
}

async function logScan(entry){
  await saveScan(entry);
}

function showGeneratorSections(){
  document.getElementById('verificar').classList.add('hidden');
  // Vuelve a aplicar la visibilidad de auth-gate / generador
  // según la sesión actual (misma lógica registrada con onSessionRender).
  renderSessionUI();
}

async function renderVerification(token){
  const section = document.getElementById('verificar');
  const content = document.getElementById('verify-content');
  section.classList.remove('hidden');
  document.getElementById('generador').classList.add('hidden');

  let payload = null;
  let parseOk = true;
  try{
    payload = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(token)))));
  }catch(e){ parseOk = false; }

  if(!parseOk || !payload || !payload.id){
    content.innerHTML = renderInvalidResult();
    await logScan({ id: 'N/D', nombre: null, estado: 'invalida', resultLabel: 'QR inválido', authOk: false, timestamp: new Date().toISOString() });
    return;
  }

  // Re-verificar la firma para detectar manipulación del QR
  const { firma, ...base } = payload;
  const expectedFirma = signToken(base);
  const authOk = firma === expectedFirma;

  // Buscar el carnet real en la "base de datos" para tomar el estado vigente (no el que viene en el QR)
  const cards = await getCards();
  const card = cards.find(c => c.id === payload.id);

  let estadoReal = card ? card.estado : payload.estado;
  // Vencimiento real
  const venceDate = parseDDMMYYYY(card ? card.vence : payload.vencimiento);
  if(venceDate && venceDate < new Date() && estadoReal === 'activa'){
    estadoReal = 'vencida';
  }
  if(!authOk) estadoReal = 'invalida';

  content.innerHTML = renderResult({
    id: payload.id,
    nombre: card ? card.nombre : payload.nombre,
    org: card ? card.org : payload.organizacion,
    cargo: card ? card.cargo : payload.cargo,
    foto: card ? card.foto : payload.foto,
    estado: estadoReal,
    emision: card ? card.emision : payload.emision,
    vencimiento: card ? card.vence : payload.vencimiento,
    ultimaActualizacion: payload.ultimaActualizacion,
    authOk,
    encontrado: !!card
  });

  await logScan({
    id: payload.id,
    nombre: card ? card.nombre : payload.nombre,
    estado: estadoReal,
    resultLabel: statusLabel(estadoReal),
    authOk,
    timestamp: new Date().toISOString()
  });
}

function renderInvalidResult(){
  return `
    <div class="auth-banner fail">⚠ Este código no pudo ser leído como una credencial válida de CoreID.</div>
    <div class="verify-result">
      <div class="verify-head">
        <div class="verify-status-big invalida">${statusIcon('invalida')}</div>
        <div><h3>Credencial no reconocida</h3><p>El contenido del QR no corresponde al formato de CoreID.</p></div>
      </div>
    </div>
  `;
}

function renderResult(d){
  const photoHtml = d.foto
    ? `<img class="verify-photo" src="${d.foto}" alt="Foto">`
    : `<div class="verify-photo">${initials((d.nombre||'').split(' ')[0], (d.nombre||'').split(' ').slice(-1)[0])}</div>`;

  const authBanner = d.authOk
    ? `<div class="auth-banner">✓ Este código fue generado por CoreID y no muestra señales de alteración.</div>`
    : `<div class="auth-banner fail">⚠ La firma de este código no coincide. Podría ser una copia o una modificación no autorizada. No conceder acceso.</div>`;

  const notFoundBanner = (!d.encontrado && d.authOk)
    ? `<div class="auth-banner fail" style="margin-top:-8px;">⚠ Esta credencial no existe en el registro de carnets emitidos por CoreID.</div>`
    : '';

  return `
    ${authBanner}
    ${notFoundBanner}
    <div class="verify-result">
      <div class="verify-head">
        <div class="verify-status-big ${d.estado}">${statusIcon(d.estado)}</div>
        <div><h3>Credencial ${statusLabel(d.estado).toLowerCase()}</h3><p>Resultado de la verificación en tiempo real</p></div>
      </div>

      <div class="verify-block" style="border-top:none; padding-top:0; margin-top:0;">
        <div class="vb-label">Identidad del usuario</div>
        <div class="verify-identity">
          ${photoHtml}
          <div>
            <div style="font-family:var(--font-display); font-weight:700; font-size:1.05rem;">${d.nombre || '—'}</div>
            <div style="font-size:0.8rem; color:var(--text-dim);">${d.cargo || '—'} · ${d.org || '—'}</div>
          </div>
        </div>
        <div class="verify-row"><span class="vk">ID único de CoreID</span><span class="vv">${d.id}</span></div>
      </div>

      <div class="verify-block">
        <div class="vb-label">Validez de la credencial</div>
        <div class="verify-row"><span class="vk">Fecha de emisión</span><span class="vv">${d.emision || '—'}</span></div>
        <div class="verify-row"><span class="vk">Fecha de vencimiento</span><span class="vv">${d.vencimiento || '—'}</span></div>
        <div class="verify-row"><span class="vk">Última actualización</span><span class="vv">${d.ultimaActualizacion ? new Date(d.ultimaActualizacion).toLocaleString('es-CR') : '—'}</span></div>
      </div>

      <div class="verify-block">
        <div class="vb-label">Permisos de acceso</div>
        <div class="verify-row"><span class="vk">Áreas autorizadas</span><span class="vv">Acceso general</span></div>
        <div class="verify-row"><span class="vk">Horario permitido</span><span class="vv">Horario institucional</span></div>
        <div class="verify-row"><span class="vk">Nivel de acceso</span><span class="vv">${d.cargo || 'Estándar'}</span></div>
      </div>
    </div>
  `;
}

function checkHashForVerification(){
  const hash = window.location.hash;
  if(hash.startsWith('#verificar?token=')){
    const token = hash.split('token=')[1];
    renderVerification(token);
  }
}
window.addEventListener('hashchange', checkHashForVerification);

/* Si se está mostrando un resultado de verificación y la persona hace clic
   en "Generador" (ancla dentro de esta misma página), regresa a la vista
   normal del generador antes de saltar a la sección. */
document.querySelectorAll('.nav-links a').forEach(link => {
  link.addEventListener('click', () => {
    if(window.location.hash.startsWith('#verificar')) showGeneratorSections();
  });
});

/* ---------- init ---------- */
renderSessionUI();
renderCard();
checkHashForVerification();
