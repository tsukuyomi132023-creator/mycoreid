/* =========================================================
   COREID — Lógica común (sesión, login, registro, modales)
   Persistencia: Supabase (ver getUsers/saveUser, getCards/saveCard,
   getRequests/saveRequest, getScans/saveScan más abajo).
   La firma del QR (signToken) sigue calculándose en el cliente —
   ver nota de seguridad pendiente: mover a Edge Function.
   ========================================================= */

/* ---------- Salvaguarda contra doble carga ----------
   Si por error este archivo llega a incluirse dos veces en la misma
   página (dos <script src="common.js">, o el hosting lo inyecta más
   de una vez), la segunda ejecución NO debe volver a declarar
   `const`/`let` de nivel superior: eso lanza un SyntaxError que
   detiene TODO el archivo a medias y deja funciones sin definir
   (por ejemplo onSessionRender, usada por panel.js). Este guardián
   hace que la segunda ejecución no haga nada. */
if (window.__coreidCommonLoaded) {
  console.warn('common.js se intentó cargar más de una vez — revisa que no esté incluido dos veces en el HTML.');
} else {
window.__coreidCommonLoaded = true;

// Nota: persistSession/autoRefreshToken/detectSessionInUrl van en false a
// propósito. CoreID NO usa supabase.auth (el login/sesión se maneja a mano
// con la tabla `usuarios` + localStorage propio, ver SESSION_KEY abajo).
// Sin esto, createClient() intenta tocar localStorage por dentro para su
// propio manejo de sesión, y si el navegador bloquea ese acceso (Tracking
// Prevention en Edge, modo incógnito estricto, iframes de vista previa,
// etc.), createClient() lanza una excepción que detiene TODO el resto de
// este archivo a medias -- dejando getUsers/getCards/getRequests/etc. sin
// definir, aunque nada de eso tenga que ver con autenticación.
const supabase = window.supabase.createClient(
  'https://texoonzrakavytecxavc.supabase.co',
  'sb_publishable_lXqMYrOWuR-4xZ-8w-QhJw_9E7GUnKB',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  }
);

// Solo la sesión (quién está logueado en ESTE navegador) sigue en
// localStorage: es información local del dispositivo, no algo que deba
// compartirse entre usuarios/dispositivos como sí pasa con usuarios,
// carnets, escaneos y solicitudes (esos ahora viven en Supabase).
const SESSION_KEY = 'coreid_session';

function dbGet(key, fallback){
  try{
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  }catch(e){ return fallback; }
}
function dbSet(key, value){
  localStorage.setItem(key, JSON.stringify(value));
}

function uid(prefix='ID'){
  const rand = Math.random().toString(36).slice(2,8).toUpperCase();
  return `${prefix}-${rand.slice(0,4)}-${rand.slice(4)}`;
}

// Firma simple para "detectar" si un QR fue alterado/fabricado fuera de CoreID.
// No es seguridad criptográfica real -- es una demostración del concepto.
function signToken(obj){
  const str = JSON.stringify(obj);
  let hash = 0;
  for(let i=0; i<str.length; i++){
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/* ---------- Sesión ---------- */
function getSession(){ return dbGet(SESSION_KEY, null); }
function setSession(session){ dbSet(SESSION_KEY, session); renderSessionUI(); }
function clearSession(){ localStorage.removeItem(SESSION_KEY); renderSessionUI(); }

/* =========================================================
   MAPEO JS (camelCase) <-> COLUMNAS DE SUPABASE (snake_case)
   El resto del código (panel.js) trabaja con objetos camelCase
   (sendEmail, issuedBy, cardData, etc.). Postgres/Supabase usa
   snake_case por convención. Estas funciones traducen en ambos
   sentidos para que nunca se le mande a Supabase una columna
   que no existe.
   ========================================================= */
function userToRow(u){
  return { id: u.id, name: u.name, email: u.email, password: u.password, role: u.role, org_name: u.orgName, created_at: u.createdAt };
}
function rowToUser(r){
  return { id: r.id, name: r.name, email: r.email, password: r.password, role: r.role, orgName: r.org_name, createdAt: r.created_at };
}

function cardToRow(c){
  return {
    id: c.id, nombre: c.nombre, org: c.org, cargo: c.cargo, vence: c.vence,
    estado: c.estado, foto: c.foto, logo: c.logo,
    send_email: c.sendEmail, send_phone: c.sendPhone,
    emision: c.emision, firma: c.firma, issued_by: c.issuedBy, created_at: c.createdAt
  };
}
function rowToCard(r){
  return {
    id: r.id, nombre: r.nombre, org: r.org, cargo: r.cargo, vence: r.vence,
    estado: r.estado, foto: r.foto, logo: r.logo,
    sendEmail: r.send_email, sendPhone: r.send_phone,
    emision: r.emision, firma: r.firma, issuedBy: r.issued_by, createdAt: r.created_at
  };
}
// changes puede traer solo algunas llaves (ej. { estado: 'revocada' }); se
// mapea solo lo que venga, para no pisar el resto de la fila con undefined.
function cardChangesToRow(changes){
  const map = { sendEmail: 'send_email', sendPhone: 'send_phone', issuedBy: 'issued_by', createdAt: 'created_at' };
  const row = {};
  for(const key in changes){ row[map[key] || key] = changes[key]; }
  return row;
}

function scanToRow(s){
  return { carnet_id: s.id, nombre: s.nombre, estado: s.estado, result_label: s.resultLabel, auth_ok: s.authOk, timestamp: s.timestamp };
}
function rowToScan(r){
  return { id: r.carnet_id, nombre: r.nombre, estado: r.estado, resultLabel: r.result_label, authOk: r.auth_ok, timestamp: r.timestamp };
}

function requestToRow(req){
  return {
    id: req.id, card_data: req.cardData, estado: req.estado,
    requested_by: req.requestedBy, requested_by_org: req.requestedByOrg,
    created_at: req.createdAt, reviewed_at: req.reviewedAt || null
  };
}
function rowToRequest(r){
  return {
    id: r.id, cardData: r.card_data, estado: r.estado,
    requestedBy: r.requested_by, requestedByOrg: r.requested_by_org,
    createdAt: r.created_at, reviewedAt: r.reviewed_at
  };
}
function requestChangesToRow(changes){
  const map = { reviewedAt: 'reviewed_at' };
  const row = {};
  for(const key in changes){ row[map[key] || key] = changes[key]; }
  return row;
}

async function getUsers(){
  const { data, error } = await supabase.from('usuarios').select('*');
  if(error){ console.error(error); return []; }
  return data.map(rowToUser);
}
async function saveUser(user){
  const { error } = await supabase.from('usuarios').insert(userToRow(user));
  if(error) console.error(error);
}
async function deleteUser(id){
  const { error } = await supabase.from('usuarios').delete().eq('id', id);
  if(error) console.error(error);
}

async function getCards(){
  const { data, error } = await supabase.from('carnets').select('*');
  if(error){ console.error(error); return []; }
  return data.map(rowToCard);
}
async function saveCard(card){
  const { error } = await supabase.from('carnets').insert(cardToRow(card));
  if(error) console.error(error);
}
async function updateCard(id, changes){
  const { error } = await supabase.from('carnets').update(cardChangesToRow(changes)).eq('id', id);
  if(error) console.error(error);
}
async function deleteCard(id){
  const { error } = await supabase.from('carnets').delete().eq('id', id);
  if(error) console.error(error);
}

async function getScans(){
  const { data, error } = await supabase.from('escaneos').select('*');
  if(error){ console.error(error); return []; }
  return data.map(rowToScan);
}
async function saveScan(scan){
  const { error } = await supabase.from('escaneos').insert(scanToRow(scan));
  if(error) console.error(error);
}

/* ---------- Solicitudes de carnet (cuentas con rol de Usuario) ----------
   Una cuenta de Usuario no puede emitir carnets directamente: llena el
   mismo formulario, pero el resultado se guarda aquí como una solicitud
   pendiente hasta que una cuenta Administrador la apruebe o la rechace. */
async function getRequests(){
  const { data, error } = await supabase.from('solicitudes').select('*');
  if(error){ console.error(error); return []; }
  return data.map(rowToRequest);
}
async function saveRequest(req){
  const { error } = await supabase.from('solicitudes').insert(requestToRow(req));
  if(error) console.error(error);
}
async function updateRequest(id, changes){
  const { error } = await supabase.from('solicitudes').update(requestChangesToRow(changes)).eq('id', id);
  if(error) console.error(error);
}

/* ---------- UI: sesión en el nav ----------
   renderSessionUI() actualiza únicamente el bloque de navegación
   (login/crear cuenta vs. píldora de rol + cerrar sesión), que es
   idéntico en ambas páginas. Cada página puede registrar, mediante
   onSessionRender(fn), lógica adicional propia (por ejemplo, mostrar
   u ocultar el generador en generador.html). */
const sessionRenderHooks = [];
function onSessionRender(fn){ sessionRenderHooks.push(fn); }

function renderSessionUI(){
  const session = getSession();
  const guest = document.getElementById('nav-right-guest');
  const logged = document.getElementById('nav-right-session');

  if(session){
    guest.classList.add('hidden');
    logged.classList.remove('hidden');
    document.getElementById('nav-role-text').textContent = session.role === 'admin' ? `Admin · ${session.orgName}` : session.orgName;
    document.getElementById('nav-role-pill').classList.toggle('role-admin', session.role === 'admin');
  } else {
    guest.classList.remove('hidden');
    logged.classList.add('hidden');
  }

  sessionRenderHooks.forEach(fn => fn(session));
}

/* ---------- Logo: siempre regresa a la página principal ---------- */
const logoEl = document.querySelector('.logo');
if(logoEl) logoEl.addEventListener('click', () => { window.location.href = 'index.html'; });

/* ---------- Modales genéricos ---------- */
function openModal(modal){
  document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open'));
  modal.classList.add('open');
}
function closeModals(){
  document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open'));
}
document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', closeModals));
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => { if(e.target === overlay) closeModals(); });
});
document.addEventListener('keydown', (e) => { if(e.key === 'Escape') closeModals(); });

/* ---------- Reemplazo de alert()/confirm() nativos ----------
   En algunos entornos embebidos (iframes, vistas previas) los diálogos
   nativos del navegador pueden quedar bloqueados silenciosamente y
   devolver false sin mostrar nada. Por eso CoreID usa su propio modal. */
const modalGeneric = document.getElementById('modal-generic');
const genericTitle = document.getElementById('generic-title');
const genericMessage = document.getElementById('generic-message');
const genericConfirmBtn = document.getElementById('generic-confirm-btn');
const genericCancelBtn = document.getElementById('generic-cancel-btn');

function showAlert(message, title = 'Aviso'){
  return new Promise(resolve => {
    genericTitle.textContent = title;
    genericMessage.textContent = message;
    genericConfirmBtn.textContent = 'Entendido';
    genericConfirmBtn.classList.remove('danger');
    genericCancelBtn.classList.add('hidden');
    const onConfirm = () => { cleanup(); resolve(true); };
    function cleanup(){
      genericConfirmBtn.removeEventListener('click', onConfirm);
      genericCancelBtn.classList.remove('hidden');
      closeModals();
    }
    genericConfirmBtn.addEventListener('click', onConfirm);
    openModal(modalGeneric);
  });
}

function showConfirm(message, { title = 'Confirmar acción', confirmText = 'Confirmar', danger = false } = {}){
  return new Promise(resolve => {
    genericTitle.textContent = title;
    genericMessage.textContent = message;
    genericConfirmBtn.textContent = confirmText;
    genericConfirmBtn.classList.toggle('danger', danger);
    genericCancelBtn.classList.remove('hidden');
    function cleanup(){
      genericConfirmBtn.removeEventListener('click', onConfirm);
      genericCancelBtn.removeEventListener('click', onCancel);
      closeModals();
    }
    function onConfirm(){ cleanup(); resolve(true); }
    function onCancel(){ cleanup(); resolve(false); }
    genericConfirmBtn.addEventListener('click', onConfirm);
    genericCancelBtn.addEventListener('click', onCancel);
    openModal(modalGeneric);
  });
}

const modalLogin = document.getElementById('modal-login');
const modalSignup = document.getElementById('modal-signup');
// panel.js (generador.html) los usa directamente como globales.
window.modalLogin = modalLogin;
window.modalSignup = modalSignup;

document.getElementById('open-login').addEventListener('click', () => openModal(modalLogin));
document.getElementById('open-signup').addEventListener('click', () => openModal(modalSignup));

document.querySelectorAll('[data-switch-to]').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.getAttribute('data-switch-to');
    openModal(target === 'login' ? modalLogin : modalSignup);
  });
});

document.querySelectorAll('.plan-cta').forEach(btn => {
  btn.addEventListener('click', () => openModal(modalSignup));
});

/* ---------- Selección de rol en signup ---------- */
let selectedSignupRole = 'admin';
document.querySelectorAll('.role-opt').forEach(opt => {
  opt.addEventListener('click', () => {
    document.querySelectorAll('.role-opt').forEach(o => o.classList.remove('selected'));
    opt.classList.add('selected');
    selectedSignupRole = opt.getAttribute('data-role');
    document.getElementById('signup-name-label').textContent =
      selectedSignupRole === 'admin' ? 'Nombre de la institución u organización' : 'Nombre completo';
    document.getElementById('signup-name').placeholder =
      selectedSignupRole === 'admin' ? 'Nombre de la institución' : 'Tu nombre completo';
  });
});

/* ---------- Crear cuenta ---------- */
document.getElementById('signup-submit').addEventListener('click', async () => {
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim().toLowerCase();
  const password = document.getElementById('signup-password').value;
  const errorBox = document.getElementById('signup-error');

  if(!name || !email || !password){
    errorBox.textContent = 'Completa todos los campos.';
    errorBox.classList.add('show');
    return;
  }
  if(password.length < 8){
    errorBox.textContent = 'La contraseña debe tener al menos 8 caracteres.';
    errorBox.classList.add('show');
    return;
  }
  const users = await getUsers();
  if(users.some(u => u.email === email)){
    errorBox.textContent = 'Ya existe una cuenta con ese correo.';
    errorBox.classList.add('show');
    return;
  }

  const newUser = {
    id: uid('USR'),
    name, email, password, // demo: contraseña en texto plano — ver nota de seguridad abajo
    role: selectedSignupRole,
    orgName: name,
    createdAt: new Date().toISOString()
  };
  await saveUser(newUser);
  errorBox.classList.remove('show');

  setSession({ userId: newUser.id, email, role: newUser.role, orgName: newUser.orgName });
  closeModals();
  document.getElementById('signup-name').value = '';
  document.getElementById('signup-email').value = '';
  document.getElementById('signup-password').value = '';
});

/* ---------- Iniciar sesión ---------- */
document.getElementById('login-submit').addEventListener('click', async () => {
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  const errorBox = document.getElementById('login-error');

  const users = await getUsers();
  const found = users.find(u => u.email === email && u.password === password);
  if(!found){
    errorBox.textContent = 'Correo o contraseña incorrectos.';
    errorBox.classList.add('show');
    return;
  }
  errorBox.classList.remove('show');
  setSession({ userId: found.id, email: found.email, role: found.role, orgName: found.orgName });
  closeModals();
  document.getElementById('login-email').value = '';
  document.getElementById('login-password').value = '';
});

document.getElementById('btn-logout').addEventListener('click', () => {
  clearSession();
  window.location.hash = '';
});

/* ---------- Mi cuenta / eliminar cuenta ---------- */
const modalAccount = document.getElementById('modal-account');

document.getElementById('nav-role-pill').addEventListener('click', () => {
  const session = getSession();
  if(!session) return;
  document.getElementById('account-name').textContent = session.orgName;
  document.getElementById('account-email').textContent = session.email;
  document.getElementById('account-role-note').textContent = session.role === 'admin'
    ? 'Esta cuenta tiene rol de Administrador: puede emitir carnets e importar CSV.'
    : 'Esta cuenta tiene rol de Usuario: puede generar y portar su propia credencial.';
  openModal(modalAccount);
});

document.getElementById('account-delete-btn').addEventListener('click', async () => {
  const session = getSession();
  if(!session) return;
  const ok = await showConfirm('¿Eliminar esta cuenta de forma permanente? Perderás el acceso institucional. Esta acción no se puede deshacer.', { title: 'Eliminar cuenta', confirmText: 'Eliminar cuenta', danger: true });
  if(!ok) return;

  await deleteUser(session.userId);
  clearSession();
  window.location.hash = '';
  await showAlert('Tu cuenta ha sido eliminada.', 'Cuenta eliminada');
});

} // cierre del guardián window.__coreidCommonLoaded
