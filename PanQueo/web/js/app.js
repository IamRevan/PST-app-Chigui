// API Base Configuration (mutable via Configuración)
function getDefaultApiBase() {
  if (window.location.hostname && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
    return `${window.location.protocol}//${window.location.hostname}:3000/api`;
  }
  return 'http://localhost:3000/api';
}

function isValidApiBase(url) {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getApiBase() {
  const saved = (localStorage.getItem('API_BASE') || '').trim();
  if (saved && isValidApiBase(saved)) return saved.replace(/\/+$/, '');
  return getDefaultApiBase();
}

const REAUTH_ENDPOINTS = [
  '/auth/cambiar-password',
  '/auth/mfa/iniciar',
  '/auth/mfa/desactivar',
  '/auth/cambiar-email',
];
const NO_LOGOUT_401_CODES = new Set([
  'PASSWORD_INCORRECTA',
  'CREDENCIALES_INVALIDAS',
  'MFA_INVALIDO',
]);
const FORCE_LOGOUT_401_CODES = new Set([
  'NO_AUTENTICADO',
  'SESION_REVOCADA',
  'SESION_EXPIRADA',
  'TOKEN_INVALIDO',
]);

let isLoggedIn = false;
let currentUser = null;
let pendingMfaToken = null;
let resetToken = null;
let activeOrderFilter = 'all';
let activeInventoryFilter = 'all';
let splashIntervalId = null;
let lastFocusedElement = null;
let registerClientFromOrder = false;
let PQ_CLIENTES_CACHE = [];

function debounce(fn, delay = 250) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Fecha local YYYY-MM-DD (toISOString() usa UTC y se desfasa en la tarde/noche de Venezuela).
function fechaLocalYMD(fecha = new Date()) {
  const d = new Date(fecha);
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

// La sesión web vive en una cookie httpOnly; JS nunca ve el token.
// El token CSRF sí es legible (double-submit) y se envía en cada mutación.
function getCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

class ApiError extends Error {
  constructor(message, { status = 0, code = null, data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

// Centralized API Fetch Helper
async function apiFetch(endpoint, options = {}) {
  const { skipAuthRedirect = false, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();
  const headers = { ...(rest.headers || {}) };

  if (rest.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCookie('pq_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let response;
  try {
    response = await fetch(`${getApiBase()}${endpoint}`, {
      ...rest,
      method,
      headers,
      credentials: 'include',
    });
  } catch (networkError) {
    console.error(`API Error (${endpoint}):`, networkError);
    throw new ApiError('No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.', {
      code: 'SIN_CONEXION',
    });
  }

  const raw = await response.text();
  let data = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = { message: raw }; }
  }

  if (!response.ok) {
    const error = new ApiError(data?.message || `Error ${response.status}`, {
      status: response.status,
      code: data?.code || null,
      data: data?.data || null,
    });

    // Una sesión inválida devuelve al login, pero un 401 de reautenticación
    // (contraseña actual incorrecta al cambiar clave o MFA) NO cierra la sesión.
    const isReauthRoute = REAUTH_ENDPOINTS.some((p) => endpoint.startsWith(p));
    const keepSession = NO_LOGOUT_401_CODES.has(error.code) || (isReauthRoute && !FORCE_LOGOUT_401_CODES.has(error.code));
    if (response.status === 401 && !skipAuthRedirect && !keepSession) {
      handleSessionExpired(error.code);
    }
    throw error;
  }

  return data;
}

function resetSessionState() {
  isLoggedIn = false;
  currentUser = null;
  pendingMfaToken = null;
  if (window.__pqTasaTimer) {
    clearInterval(window.__pqTasaTimer);
    window.__pqTasaTimer = null;
  }
  PQ_CALC = { recetas: [], recetaId: null, costo: null, qty: 1, margin: 35 };
  PQ_REP = { tab: 'produccion', produccion: null, mermas: null, trazabilidad: null, balance: null, historial: null };
  PQ_PEDIDO = { cliente: null, lineas: {} };
  PQ_NUEVA_RECETA.id = null;
  PQ_NUEVA_RECETA.ingredientes = [];
  PQ_LISTA_COMPRA.id = null;
  PQ_LISTA_COMPRA.items = [];
  PQ_CLIENTES_CACHE = [];
  securityMfaState = { habilitado: false, pendiente: false, codigos_restantes: 0 };
  const rec = document.getElementById('sec-mfa-recovery');
  if (rec) { rec.textContent = ''; rec.classList.add('hidden'); }
  closeSheets();
  closeModal();
  document.querySelectorAll('.full-screen-view.active').forEach((v) => v.classList.remove('active'));
}

function handleSessionExpired(code) {
  if (!isLoggedIn) return;
  resetSessionState();
  const main = document.getElementById('main-app');
  const auth = document.getElementById('auth-screen');
  if (main) main.classList.add('hidden');
  if (auth) auth.classList.remove('hidden');
  showLogin();
  showError(code === 'SESION_REVOCADA'
    ? 'Tu sesión fue cerrada. Inicia sesión de nuevo.'
    : 'Sesión expirada. Por favor, inicia sesión de nuevo.');
}

// ========== INITIALIZATION & SPLASH ==========
let authCheckDone = false;
let splashElapsed = false;

document.addEventListener('DOMContentLoaded', async () => {
  wrapFullScreenViews();
  initEventListeners();
  initTheme();
  checkApiStatus();
  initSplash();
  await checkAuth();
});

function stopSplash() {
  if (splashIntervalId) {
    clearInterval(splashIntervalId);
    splashIntervalId = null;
  }
  const container = document.getElementById('confetti-container');
  if (container) container.textContent = '';
}

function revealStartScreen() {
  if (!authCheckDone || !splashElapsed) return;
  stopSplash();
  const splash = document.getElementById('splash-screen');
  if (splash) splash.classList.add('hidden');

  const main = document.getElementById('main-app');
  const auth = document.getElementById('auth-screen');
  if (isLoggedIn) {
    if (main) main.classList.remove('hidden');
    if (auth) auth.classList.add('hidden');
  } else {
    if (main) main.classList.add('hidden');
    if (auth) auth.classList.remove('hidden');
  }
}

// Envuelve cada vista full-screen en un panel único: en móvil es un contenedor
// transparente (display:contents) y en desktop (≥1024px) se convierte en la
// tarjeta modal centrada con backdrop (Ver css/shell.css).
function wrapFullScreenViews() {
  document.querySelectorAll('.full-screen-view').forEach(v => {
    if (v.querySelector(':scope > .fsv-panel')) return;
    const panel = document.createElement('div');
    panel.className = 'fsv-panel';
    while (v.firstChild) panel.appendChild(v.firstChild);
    v.appendChild(panel);
  });
}

function initSplash() {
  const container = document.getElementById('confetti-container');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (container && !reduceMotion) {
    function createSprinkle() {
      const sprinkle = document.createElement('div');
      sprinkle.classList.add('sprinkle');
      const colors = ['#ffc107', '#625f4d', '#ffffff', '#fabd00'];
      const color = colors[Math.floor(Math.random() * colors.length)];
      const isOval = Math.random() > 0.5;
      const width = Math.random() * 4 + 4;
      const height = Math.random() * 8 + 6;
      sprinkle.style.width = width + 'px';
      sprinkle.style.height = height + 'px';
      sprinkle.style.backgroundColor = color;
      if (isOval) sprinkle.style.borderRadius = '999px';
      sprinkle.style.left = Math.random() * 100 + 'vw';
      const duration = Math.random() * 3 + 4;
      const delay = Math.random() * 5;
      sprinkle.style.animationDuration = duration + 's';
      sprinkle.style.animationDelay = delay + 's';
      container.appendChild(sprinkle);
      setTimeout(() => { sprinkle.remove(); }, (duration + delay) * 1000);
    }
    for (let i = 0; i < 40; i++) createSprinkle();
    splashIntervalId = setInterval(createSprinkle, 250);
  }

  const splash = document.getElementById('splash-screen');
  if (splash) {
    const finish = () => {
      splashElapsed = true;
      revealStartScreen();
    };

    splash.addEventListener('click', finish);
    splash.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    });
    setTimeout(finish, 1500);
  }
}

async function checkAuth() {
  try {
    const res = await apiFetch('/auth/perfil', { skipAuthRedirect: true });
    currentUser = res?.data || null;
    isLoggedIn = true;
    onSessionReady();
  } catch (error) {
    isLoggedIn = false;
    currentUser = null;
    if (error?.status && error.status !== 401) {
      console.warn('[auth] No se pudo verificar la sesión:', error.message);
    }
  } finally {
    authCheckDone = true;
    revealStartScreen();
    processAuthUrlActions();
  }
}

function initEventListeners() {
  // Teclado global: Enter en formularios de Auth + Escape para cerrar modales/sheets/vistas
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('modal-overlay');
      if (modal && !modal.classList.contains('hidden')) {
        e.preventDefault();
        closeModal();
        return;
      }
      if (document.querySelector('.pq-sheet.open')) {
        e.preventDefault();
        closeSheets();
        return;
      }
      const activeView = document.querySelector('.full-screen-view.active');
      if (activeView) {
        e.preventDefault();
        closeView(activeView.id);
        return;
      }
    }

    if (e.key === 'Enter') {
      const tag = e.target?.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA') return;
      const auth = document.getElementById('auth-screen');
      if (auth && !auth.classList.contains('hidden')) {
        e.preventDefault();
        if (!document.getElementById('login-form')?.classList.contains('hidden')) handleLogin();
        else if (!document.getElementById('mfa-form')?.classList.contains('hidden')) handleMfaVerify();
        else if (!document.getElementById('register-form')?.classList.contains('hidden')) handleRegister();
        else if (!document.getElementById('reset-password-form')?.classList.contains('hidden')) handleResetPassword();
        else if (!document.getElementById('reset-form')?.classList.contains('hidden')) handleReset();
      }
    }
  });

  // Search input listeners con debounce (250ms)
  const invSearch = document.getElementById('inventory-search');
  if (invSearch) invSearch.addEventListener('input', debounce(() => renderInventory(), 250));

  const ordersSearch = document.getElementById('orders-search');
  if (ordersSearch) ordersSearch.addEventListener('input', debounce(() => renderOrders(), 250));

  const clientsSearch = document.getElementById('clients-search');
  if (clientsSearch) clientsSearch.addEventListener('input', debounce(() => renderClients(), 250));

  const selClientSearch = document.getElementById('select-client-search');
  if (selClientSearch) selClientSearch.addEventListener('input', debounce(() => renderSelectClientList(), 250));

  // Inventory filter pills
  const invFilters = document.getElementById('inventory-filters');
  if (invFilters) {
    invFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      invFilters.querySelectorAll('button').forEach(b => {
        b.className = 'inactive-pill px-3 py-1 rounded-full font-label-bold text-label-bold whitespace-nowrap hover:bg-secondary-container/50 transition-all shadow-sm text-xs';
      });
      btn.className = 'active-pill px-3 py-1 rounded-full font-label-bold text-label-bold whitespace-nowrap transition-all shadow-sm text-xs';
      activeInventoryFilter = btn.dataset.filter || 'all';
      renderInventory();
    });
  }

  // Orders filter pills
  const ordFilters = document.getElementById('orders-filters');
  if (ordFilters) {
    ordFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      ordFilters.querySelectorAll('button').forEach(b => {
        b.className = 'px-3 py-1 rounded-full bg-surface-container-highest text-on-surface-variant font-label-bold text-label-bold whitespace-nowrap hover:bg-secondary-container/50 transition-colors text-xs';
      });
      btn.className = 'px-3 py-1 rounded-full bg-primary-container text-on-primary-container font-label-bold text-label-bold whitespace-nowrap text-xs';
      activeOrderFilter = btn.dataset.filter || 'all';
      renderOrders();
    });
  }
}

// ========== AUTHENTICATION HANDLERS ==========
const AUTH_FORMS = ['login-form', 'mfa-form', 'register-form', 'reset-form', 'reset-password-form'];

function togglePassword() {
  const pwd = document.getElementById('login-password');
  const eyeBtn = document.querySelector('#login-form .input-eye');
  const eyeIcon = eyeBtn?.querySelector('.material-symbols-outlined') || eyeBtn;
  if (pwd) {
    if (pwd.type === 'password') {
      pwd.type = 'text';
      if (eyeIcon) eyeIcon.textContent = 'visibility_off';
      if (eyeBtn) eyeBtn.setAttribute('aria-pressed', 'true');
    } else {
      pwd.type = 'password';
      if (eyeIcon) eyeIcon.textContent = 'visibility';
      if (eyeBtn) eyeBtn.setAttribute('aria-pressed', 'false');
    }
  }
}

function showLogin() {
  hideAllAuthForms();
  document.getElementById('login-form').classList.remove('hidden');
  const email = document.getElementById('login-email');
  if (email) email.focus();
}

function showMfa() {
  hideAllAuthForms();
  document.getElementById('mfa-form').classList.remove('hidden');
  const code = document.getElementById('mfa-code');
  if (code) code.focus();
}

function showRegister() {
  hideAllAuthForms();
  document.getElementById('register-form').classList.remove('hidden');
  const nombre = document.getElementById('reg-nombre');
  if (nombre) nombre.focus();
}

function showReset() {
  hideAllAuthForms();
  document.getElementById('reset-form').classList.remove('hidden');
  const email = document.getElementById('reset-email');
  if (email) email.focus();
}

function showResetPassword(token) {
  resetToken = token || null;
  hideAllAuthForms();
  document.getElementById('reset-password-form').classList.remove('hidden');
  const pwd = document.getElementById('rp-password');
  if (pwd) pwd.focus();
}

function hideAllAuthForms() {
  AUTH_FORMS.forEach((id) => {
    const form = document.getElementById(id);
    if (form) form.classList.add('hidden');
  });
  showError('');
  setAuthNotice('');
  const resend = document.getElementById('resend-verify-link');
  if (resend) resend.classList.add('hidden');
}

function showError(msg) {
  const el = document.getElementById('error-message');
  if (!el) return;
  if (!msg) {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
}

function setAuthNotice(msg, type = 'info') {
  const el = document.getElementById('auth-notice');
  if (!el) return;
  if (!msg) {
    el.textContent = '';
    el.classList.add('hidden');
    el.classList.remove('is-ok', 'is-error');
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden', 'is-ok', 'is-error');
  if (type === 'ok') el.classList.add('is-ok');
  if (type === 'error') el.classList.add('is-error');
}

function enterApp(user) {
  if (user) currentUser = user;
  isLoggedIn = true;
  pendingMfaToken = null;
  // Limpieza de la versión anterior basada en JWT en localStorage
  localStorage.removeItem('token');
  localStorage.removeItem('user');

  const auth = document.getElementById('auth-screen');
  const main = document.getElementById('main-app');
  if (auth) auth.classList.add('hidden');
  if (main) main.classList.remove('hidden');
  setAuthNotice('');
  showError('');
  onSessionReady();
}

function setLoginBusy(button, busy, busyText) {
  if (!button) return () => {};
  const original = button.innerHTML;
  if (busy) {
    button.disabled = true;
    button.textContent = busyText;
  }
  return () => {
    button.disabled = false;
    button.innerHTML = original;
  };
}

async function handleLogin() {
  const email = document.getElementById('login-email')?.value.trim();
  const password = document.getElementById('login-password')?.value || '';

  if (!email || !password) {
    showError('Todos los campos son requeridos');
    return;
  }

  const restore = setLoginBusy(
    document.querySelector('#login-form .btn-primary'),
    true,
    'Iniciando sesión...'
  );

  try {
    const res = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      skipAuthRedirect: true,
    });

    if (res?.status === 'mfa_required' || res?.code === 'MFA_REQUERIDO') {
      pendingMfaToken = res?.data?.mfa_token || null;
      showMfa();
      setAuthNotice('Ingresa el código de 6 dígitos de tu aplicación autenticadora o un código de recuperación.');
      return;
    }

    enterApp(res?.data?.user);
  } catch (err) {
    if (err.code === 'EMAIL_NO_VERIFICADO') {
      showError(err.message);
      const resend = document.getElementById('resend-verify-link');
      if (resend) resend.classList.remove('hidden');
      const emailInput = document.getElementById('login-email');
      if (emailInput && !emailInput.value) emailInput.value = email;
      return;
    }
    showError(err.message || 'Error al iniciar sesión. Verifica tus credenciales o la conexión con el servidor.');
  } finally {
    restore();
  }
}

async function handleMfaVerify() {
  const code = document.getElementById('mfa-code')?.value.trim();
  if (!pendingMfaToken) {
    showLogin();
    showError('La verificación expiró. Inicia sesión de nuevo.');
    return;
  }
  if (!code) {
    showError('Ingresa el código de verificación.');
    return;
  }

  const restore = setLoginBusy(
    document.querySelector('#mfa-form .btn-primary'),
    true,
    'Verificando...'
  );

  try {
    const res = await apiFetch('/auth/mfa/verificar', {
      method: 'POST',
      body: JSON.stringify({ mfa_token: pendingMfaToken, code }),
      skipAuthRedirect: true,
    });
    enterApp(res?.data?.user);
  } catch (err) {
    if (err.code === 'MFA_TOKEN_INVALIDO') {
      pendingMfaToken = null;
      showLogin();
      showError('La verificación expiró. Inicia sesión de nuevo.');
      return;
    }
    showError(err.code === 'MFA_INVALIDO'
      ? 'Código de verificación inválido. Revisa la hora de tu dispositivo.'
      : (err.message || 'No se pudo verificar el código.'));
  } finally {
    restore();
  }
}

function validatePasswordLocally(password, confirm) {
  if (!password) return 'La contraseña es obligatoria.';
  if (password.length < 12) return 'La contraseña debe tener al menos 12 caracteres.';
  if (password.length > 72) return 'La contraseña no puede superar los 72 caracteres.';
  if (confirm !== undefined && password !== confirm) return 'Las contraseñas no coinciden.';
  return null;
}

async function handleRegister() {
  const nombre = document.getElementById('reg-nombre')?.value.trim();
  const apellido = document.getElementById('reg-apellido')?.value.trim();
  const email = document.getElementById('reg-email')?.value.trim();
  const telefono = document.getElementById('reg-telefono')?.value.trim();
  const password = document.getElementById('reg-password')?.value || '';
  const confirm = document.getElementById('reg-password-confirm')?.value || '';

  if (!nombre || !apellido || !email || !telefono || !password) {
    showError('Todos los campos son requeridos');
    return;
  }

  const passwordError = validatePasswordLocally(password, confirm);
  if (passwordError) {
    showError(passwordError);
    return;
  }

  const restore = setLoginBusy(
    document.querySelector('#register-form .btn-primary'),
    true,
    'Registrando...'
  );

  try {
    const res = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ nombre, apellido, email, telefono, password }),
      skipAuthRedirect: true,
    });

    const emailLoginInput = document.getElementById('login-email');
    if (emailLoginInput) emailLoginInput.value = email;
    hideAllAuthForms();
    document.getElementById('login-form').classList.remove('hidden');
    setAuthNotice(res?.message || 'Registro recibido. Revisa tu correo para verificar la cuenta.', 'ok');
  } catch (err) {
    showError(err.message || 'Error al registrar usuario. Verifica la conexión con el servidor.');
  } finally {
    restore();
  }
}

async function handleResendVerification() {
  const email = document.getElementById('login-email')?.value.trim();
  if (!email) {
    showError('Escribe tu correo para reenviar la verificación.');
    return;
  }

  try {
    const res = await apiFetch('/auth/reenviar-verificacion', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRedirect: true,
    });
    setAuthNotice(res?.message || 'Si el correo está pendiente, enviamos un nuevo enlace.', 'ok');
  } catch (err) {
    showError(err.message || 'No se pudo reenviar la verificación.');
  }
}

async function handleVerifyToken(token) {
  if (!token) return;
  try {
    const res = await apiFetch('/auth/verificar-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuthRedirect: true,
    });
    if (!isLoggedIn) {
      showLogin();
      setAuthNotice(res?.message || 'Correo verificado. Ya puedes iniciar sesión.', 'ok');
    } else {
      showToast('Correo verificado', 'success');
    }
  } catch (err) {
    if (!isLoggedIn) showLogin();
    showError(err.message || 'El enlace de verificación no es válido o expiró.');
  }
}

async function handleReset() {
  const email = document.getElementById('reset-email')?.value.trim();
  if (!email) {
    showError('Ingresa tu correo');
    return;
  }

  const restore = setLoginBusy(
    document.querySelector('#reset-form .btn-primary'),
    true,
    'Enviando...'
  );

  try {
    const res = await apiFetch('/auth/solicitar-recuperacion', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRedirect: true,
    });
    setAuthNotice(res?.message || 'Si el correo está registrado, recibirás las instrucciones.', 'ok');
  } catch (err) {
    showError(err.message || 'No se pudo enviar la solicitud.');
  } finally {
    restore();
  }
}

async function handleResetPassword() {
  const password = document.getElementById('rp-password')?.value || '';
  const confirm = document.getElementById('rp-confirm')?.value || '';

  if (!resetToken) {
    showReset();
    showError('El enlace no es válido o expiró. Solicita uno nuevo.');
    return;
  }

  const passwordError = validatePasswordLocally(password, confirm);
  if (passwordError) {
    showError(passwordError);
    return;
  }

  const restore = setLoginBusy(
    document.querySelector('#reset-password-form .btn-primary'),
    true,
    'Guardando...'
  );

  try {
    const res = await apiFetch('/auth/restablecer-password', {
      method: 'POST',
      body: JSON.stringify({ token: resetToken, password }),
      skipAuthRedirect: true,
    });
    resetToken = null;
    resetSessionState();
    document.getElementById('main-app')?.classList.add('hidden');
    document.getElementById('auth-screen')?.classList.remove('hidden');
    showLogin();
    setAuthNotice(res?.message || 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.', 'ok');
  } catch (err) {
    showError(err.message || 'No se pudo restablecer la contraseña.');
  } finally {
    restore();
  }
}

async function handleLogout() {
  if (!confirm('¿Deseas cerrar sesión?')) return;

  try {
    await apiFetch('/auth/logout', { method: 'POST', skipAuthRedirect: true });
  } catch (error) {
    console.warn('[auth] logout:', error.message);
  } finally {
    resetSessionState();
    localStorage.removeItem('token');
    localStorage.removeItem('user');

    document.getElementById('main-app')?.classList.add('hidden');
    document.getElementById('auth-screen')?.classList.remove('hidden');
    showLogin();
    setAuthNotice('Sesión cerrada correctamente.', 'ok');
  }
}

// Acciones que llegan por enlace de correo (?verify=... / ?reset=...)
function processAuthUrlActions() {
  const params = new URLSearchParams(window.location.search);
  const verify = params.get('verify');
  const reset = params.get('reset');
  if (!verify && !reset) return;

  window.history.replaceState({}, document.title, window.location.pathname);

  if (verify) {
    handleVerifyToken(verify);
  } else if (reset) {
    // El enlace de recuperación invalida la sesión vigente en el servidor.
    isLoggedIn = false;
    currentUser = null;
    document.getElementById('main-app')?.classList.add('hidden');
    document.getElementById('auth-screen')?.classList.remove('hidden');
    showResetPassword(reset);
  }
}

// ========== VIEW NAVIGATION & TABS ==========
function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  const target = document.getElementById('tab-' + tabId) || document.getElementById('tab-dashboard');
  if (target) target.classList.add('active');

  document.querySelectorAll('.bottom-nav .nav-item').forEach(btn => {
    btn.classList.remove('active');
    if (btn.dataset.tab === tabId) btn.classList.add('active');
  });

  // Sincronizar el item activo del sidebar de escritorio
  document.querySelectorAll('.pq-sidebar .pq-nav-item[data-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  document.querySelectorAll('.full-screen-view.active').forEach(v => v.classList.remove('active'));
  renderTab(tabId);
}

function openView(viewId) {
  if (!document.querySelector('.full-screen-view.active') && document.activeElement instanceof HTMLElement) {
    lastFocusedElement = document.activeElement;
  }
  document.querySelectorAll('.full-screen-view').forEach(v => v.classList.remove('active'));
  const view = document.getElementById(viewId);
  if (view) {
    view.classList.add('active');
    const firstFocusable = view.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button');
    if (firstFocusable) firstFocusable.focus();
  }
}

function closeView(viewId) {
  const view = document.getElementById(viewId);
  if (view) view.classList.remove('active');
  if (!document.querySelector('.full-screen-view.active') && lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
    const target = lastFocusedElement;
    lastFocusedElement = null;
    if (document.contains(target)) target.focus();
  }
}

// Views triggers
function openRegisterLot() {
  if (!puedeGestionarCatalogo()) {
    showToast('No tienes permisos para registrar lotes.', 'error');
    return;
  }
  openView('view-register-lot');
  cargarIngredientesParaLote();
}
function openRegisterClient(fromOrder = false) {
  registerClientFromOrder = Boolean(fromOrder);
  const form = document.getElementById('registerClientForm');
  if (form) form.reset();
  const errEl = document.getElementById('cli-cedula-error');
  const cedInput = document.getElementById('cli-cedula');
  if (errEl) errEl.classList.add('hidden');
  if (cedInput) cedInput.classList.remove('border-error', 'text-error');
  openView('view-register-client');
}
function openNewOrder() { openView('view-new-order'); }
function openOrderSuccess() { openView('view-order-success'); }
function openOrderDetail() { openView('view-order-detail'); }
function openStockError() { openView('view-stock-error'); }
function openMoreSheet() {
  updateRoleVisibility();
  openSheet('sheet-more');
}
function openSettings() {
  openView('view-settings');
  const sel = document.getElementById('settings-currency');
  if (sel) sel.value = PQ_CURRENCY.mode || 'dual';
  const apiInput = document.getElementById('settings-api-url');
  if (apiInput) apiInput.value = localStorage.getItem('API_BASE') || '';
  const status = document.getElementById('settings-api-status');
  if (status) status.textContent = '';
  syncThemeSettingsUI(document.documentElement.classList.contains('dark') ? 'dark' : 'light');
}

function testApiConnection() {
  const input = document.getElementById('settings-api-url');
  const status = document.getElementById('settings-api-status');
  const url = (input?.value || '').trim();
  if (!url) { if (status) status.textContent = 'Ingresa una URL'; return; }
  if (!isValidApiBase(url)) { if (status) status.textContent = '✗ URL inválida (usa http:// o https://)'; return; }
  const base = url.replace(/\/+$/, '');
  if (status) status.textContent = 'Probando…';
  fetch(`${base}/health`, { method: 'GET' })
    .then((r) => {
      if (status) status.textContent = r.ok ? '✓ Conectado' : `✗ Error ${r.status}`;
    })
    .catch(() => {
      if (status) status.textContent = '✗ Sin conexión';
    });
}

function saveSettings() {
  const input = document.getElementById('settings-api-url');
  const url = (input?.value || '').trim();
  if (url) {
    if (!isValidApiBase(url)) {
      showToast('URL de servidor inválida. Usa http:// o https://', 'error');
      return;
    }
    localStorage.setItem('API_BASE', url.replace(/\/+$/, ''));
  } else {
    localStorage.removeItem('API_BASE');
  }
  closeView('view-settings');
  checkApiStatus();
  if (isLoggedIn) {
    loadTasa();
    renderAll();
  }
  showToast('Configuración guardada ✓', 'success');
}
async function openEditProfile() {
  openView('view-edit-profile');
  try {
    const res = await apiFetch('/auth/perfil');
    const u = res?.data || {};
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    set('ep-nombre', u.nombre);
    set('ep-apellido', u.apellido);
    set('ep-email', u.email);
    set('ep-telefono', u.telefono);
  } catch (err) {
    showToast('No se pudo cargar tu perfil', 'error');
  }
}

function openSecurity() {
  openView('view-security');
  loadSecurityOverview();
}
function openHelp() { openModal('Ayuda & Soporte', 'Contacto con soporte técnico: soporte@panqueo.com'); }

// ========== PANEL DE ADMINISTRACIÓN: usuarios y roles ==========
const ADMIN_ROLES = ['admin', 'desarrollador', 'cocinero', 'vendedor'];

const ADMIN_ROL_LABELS = {
  admin: 'Administrador',
  desarrollador: 'Desarrollador',
  cocinero: 'Cocinero',
  vendedor: 'Vendedor',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function hasRole(...roles) {
  return Boolean(currentUser && roles.includes(currentUser.rol));
}

function esAdminODev() {
  return hasRole('admin', 'desarrollador');
}

function puedeGestionarCatalogo() {
  return hasRole('admin', 'desarrollador', 'cocinero');
}

function updateRoleVisibility() {
  const esAdmin = esAdminODev();
  document.querySelectorAll('[data-admin-only]').forEach((el) => {
    el.classList.toggle('hidden', !esAdmin);
  });
  document.querySelectorAll('[data-roles]').forEach((el) => {
    const allowed = (el.dataset.roles || '').split(',').map((r) => r.trim()).filter(Boolean);
    const visible = Boolean(currentUser && allowed.includes(currentUser.rol));
    el.classList.toggle('hidden', !visible);
  });
}

function updateAdminVisibility() {
  updateRoleVisibility();
}

function openAdminUsers() {
  if (!esAdminODev()) {
    showToast('No tienes permisos para gestionar usuarios.', 'error');
    return;
  }
  openView('view-admin-users');
  renderAdminUsers();
}

async function renderAdminUsers() {
  const list = document.getElementById('admin-users-list');
  if (!list) return;
  list.innerHTML = `<div class="p-6 text-center"><div class="loader-ring"></div></div>`;
  try {
    const res = await apiFetch('/admin/usuarios');
    const usuarios = res?.data || [];
    if (!usuarios.length) {
      list.innerHTML = `<p class="text-center text-sm text-secondary py-6">No hay usuarios registrados.</p>`;
      return;
    }
    list.innerHTML = usuarios.map(renderAdminUserCard).join('');
  } catch (err) {
    list.innerHTML = getErrorHTML('No se pudo cargar la lista de usuarios.', 'renderAdminUsers()');
    if (err.status === 403) showToast('No tienes permisos para ver los usuarios.', 'error');
  }
}

function renderAdminUserCard(u) {
  const uid = Number(u.id);
  const esYo = Boolean(currentUser && currentUser.id === uid);
  const rolOptions = ADMIN_ROLES.map((r) =>
    `<option value="${r}"${r === u.rol ? ' selected' : ''}>${ADMIN_ROL_LABELS[r]}</option>`
  ).join('');
  const verificado = u.email_verificado ? '✓' : '✗';
  const mfa = u.mfa_habilitado ? ' · MFA' : '';
  const desactivado = u.activo ? '' : '<p class="sec-hint text-error mt-1">Cuenta desactivada: no puede iniciar sesión.</p>';
  return `
    <div class="sec-card" data-user-id="${uid}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-semibold text-sm truncate">${escapeHtml(u.nombre)} ${escapeHtml(u.apellido)}${esYo ? ' <span class="text-secondary">(tú)</span>' : ''}</div>
          <div class="text-xs text-secondary truncate">${escapeHtml(u.email)}</div>
          <div class="text-xs text-secondary mt-1">Verificado: ${verificado}${mfa}</div>
        </div>
        <button type="button" class="${u.activo ? 'sec-danger-btn' : 'btn btn-primary btn-sm'}" ${esYo ? 'disabled title="No puedes desactivar tu propia cuenta"' : ''} onclick="toggleUserEstado(${uid}, ${!u.activo})">
          ${u.activo ? 'Desactivar' : 'Activar'}
        </button>
      </div>
      <div class="flex items-center gap-2 mt-3">
        <label class="sec-label" for="role-${uid}">Rol</label>
        <select id="role-${uid}" class="pq-input flex-1" ${esYo ? 'disabled title="No puedes cambiarte el rol a ti mismo"' : ''} onchange="changeUserRole(${uid}, this.value)">
          ${rolOptions}
        </select>
      </div>
      ${desactivado}
    </div>`;
}

async function changeUserRole(id, rol) {
  try {
    const res = await apiFetch(`/admin/usuarios/${Number(id)}/rol`, {
      method: 'PATCH',
      body: JSON.stringify({ rol }),
    });
    const nombre = res?.data?.nombre || 'usuario';
    showToast(`Rol de ${nombre} actualizado a ${ADMIN_ROL_LABELS[rol] || rol}`, 'success');
  } catch (err) {
    showToast(err.message || 'No se pudo cambiar el rol', 'error');
    renderAdminUsers();
  }
}

async function toggleUserEstado(id, activo) {
  try {
    await apiFetch(`/admin/usuarios/${Number(id)}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ activo }),
    });
    showToast(activo ? 'Cuenta activada' : 'Cuenta desactivada', 'success');
    renderAdminUsers();
  } catch (err) {
    showToast(err.message || 'No se pudo actualizar el estado', 'error');
  }
}

// Modal Helpers
function openModal(title, body) {
  if (document.activeElement instanceof HTMLElement) lastFocusedElement = document.activeElement;
  const t = document.getElementById('modal-title');
  const b = document.getElementById('modal-body-text');
  if (t) t.textContent = title;
  if (b) b.textContent = body;
  const overlay = document.getElementById('modal-overlay');
  if (overlay) {
    overlay.classList.remove('hidden');
    overlay.querySelector('.btn-close')?.focus();
  }
}

function closeModal() {
  const overlay = document.getElementById('modal-overlay');
  if (overlay) overlay.classList.add('hidden');
  if (lastFocusedElement && typeof lastFocusedElement.focus === 'function' && document.contains(lastFocusedElement)) {
    const target = lastFocusedElement;
    lastFocusedElement = null;
    target.focus();
  }
}

// ============================================================
// ===== FUNDACIONES UNIFICADAS (Fase 3) =====
// Toasts · Dark Mode · Bimoneda DUAL/USD/Bs (tasa BCV real) ·
// Sheets · Alertas FEFO · Estado de API
// ============================================================

// ---------- TOASTS (DOM seguro, sin innerHTML) ----------
function showToast(message, type = 'info', icon = null) {
  const container = document.getElementById('pq-toast-container');
  if (!container) return;
  const normalizedType = type === 'ok' ? 'success' : (['success', 'error', 'info'].includes(type) ? type : 'info');
  const iconName = icon || (normalizedType === 'success' ? 'check_circle' : normalizedType === 'error' ? 'error' : 'info');
  const toast = document.createElement('div');
  toast.className = `pq-toast ${normalizedType}`;

  const iconEl = document.createElement('span');
  iconEl.className = 'material-symbols-outlined';
  iconEl.setAttribute('aria-hidden', 'true');
  iconEl.textContent = iconName;

  const textEl = document.createElement('span');
  textEl.textContent = String(message ?? '');

  toast.appendChild(iconEl);
  toast.appendChild(textEl);
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.25s, transform 0.25s';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}

// ---------- DARK MODE ----------
function syncThemeSettingsUI(mode) {
  const isDark = mode === 'dark';
  const desc = document.getElementById('settings-theme-desc');
  if (desc) desc.textContent = isDark ? 'Modo oscuro seleccionado' : 'Modo claro seleccionado';
  const btnLight = document.getElementById('theme-btn-light');
  const btnDark = document.getElementById('theme-btn-dark');
  const activeCls = 'flex items-center gap-1 px-3 py-1.5 rounded-md transition-all duration-200 bg-primary-container text-on-primary-container';
  const idleCls = 'flex items-center gap-1 px-3 py-1.5 rounded-md transition-all duration-200 text-on-surface-variant';
  if (btnLight) btnLight.className = isDark ? idleCls : activeCls;
  if (btnDark) btnDark.className = isDark ? activeCls : idleCls;
}

function applyTheme(mode) {
  const html = document.documentElement;
  const normalized = mode === 'dark' ? 'dark' : 'light';
  html.classList.toggle('dark', normalized === 'dark');
  html.classList.toggle('light', normalized !== 'dark');
  const icon = document.getElementById('theme-icon');
  if (icon) icon.textContent = normalized === 'dark' ? 'light_mode' : 'dark_mode';
  syncThemeSettingsUI(normalized);
}

function initTheme() {
  applyTheme(localStorage.getItem('PQ_THEME') || 'light');
}

function setTheme(mode) {
  const normalized = mode === 'dark' ? 'dark' : 'light';
  localStorage.setItem('PQ_THEME', normalized);
  applyTheme(normalized);
}

function toggleTheme(persist) {
  const next = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
  applyTheme(next);
  if (persist) {
    localStorage.setItem('PQ_THEME', next);
    showToast(`Tema cambiado a modo ${next === 'dark' ? 'oscuro' : 'claro'}`, 'info', next === 'dark' ? 'dark_mode' : 'light_mode');
  }
}

// ---------- BIMONEDA (tasas BCV USD + EUR, automáticas) ----------
const PQ_CURRENCY = {
  order: ['dual', 'usd', 'bs'],
  modeLabels: { dual: 'DUAL $ / Bs.', usd: 'SOLO USD', bs: 'SOLO Bs.' },
  mode: ['dual', 'usd', 'bs'].includes(localStorage.getItem('PQ_CUR_MODE'))
    ? localStorage.getItem('PQ_CUR_MODE')
    : 'dual',
  rate: parseFloat(localStorage.getItem('PQ_RATE')) || null,
  rateEur: parseFloat(localStorage.getItem('PQ_RATE_EUR')) || null,
  // Tasa con la que se calculan los bolívares: 'usd' o 'eur'
  tasaBase: localStorage.getItem('PQ_TASA_BASE') === 'eur' ? 'eur' : 'usd',
  meta: {
    fuente: localStorage.getItem('PQ_RATE_FUENTE') || null,
    fechaValor: localStorage.getItem('PQ_RATE_FECHA') || null,
    sincronizadoEn: localStorage.getItem('PQ_RATE_SYNC') || null,
  },
  rateFetched: false,
};

/** Tasa activa para convertir a bolívares (según la moneda de trabajo). */
function tasaTrabajo() {
  return PQ_CURRENCY.tasaBase === 'eur' ? PQ_CURRENCY.rateEur : PQ_CURRENCY.rate;
}

/** 'USD' o 'EUR', según la tasa de trabajo elegida. */
function monedaTrabajo() {
  return PQ_CURRENCY.tasaBase === 'eur' ? 'EUR' : 'USD';
}

/** Selecciona la tasa con la que se calculan los bolívares. */
function setTasaBase(base) {
  if (base !== 'usd' && base !== 'eur') return;
  const tasa = base === 'eur' ? PQ_CURRENCY.rateEur : PQ_CURRENCY.rate;
  if (!Number.isFinite(parseFloat(tasa))) {
    showToast(`La tasa del ${base === 'eur' ? 'euro' : 'dólar'} todavía no está disponible`, 'error');
    return;
  }
  if (PQ_CURRENCY.tasaBase === base) {
    renderRatePill();
    updateTasaSheet();
    return;
  }
  PQ_CURRENCY.tasaBase = base;
  localStorage.setItem('PQ_TASA_BASE', base);
  renderRatePill();
  updateTasaSheet();
  renderAll();
  showToast(
    `Ahora los Bs. se calculan con la tasa del ${base === 'eur' ? 'euro' : 'dólar'}: ${fmtRate(tasa)} Bs.`,
    'success',
    'currency_exchange',
  );
}

/** Click en el chip de la pastilla: no debe alternar el modo de vista. */
function seleccionarTasa(event, base) {
  if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  setTasaBase(base);
}

/** Formatea una tasa (Bs por divisa) con 2 decimales. */
function fmtRate(valor) {
  const numero = parseFloat(valor);
  if (!Number.isFinite(numero)) return '—';
  return numero.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Guarda en memoria + localStorage las tasas y su metadata. */
function aplicarTasas(datos) {
  if (!datos) return;
  if (datos.valor_bs_por_usd !== undefined && datos.valor_bs_por_usd !== null) {
    PQ_CURRENCY.rate = parseFloat(datos.valor_bs_por_usd);
    localStorage.setItem('PQ_RATE', String(PQ_CURRENCY.rate));
  }
  if (datos.valor_bs_por_eur !== undefined && datos.valor_bs_por_eur !== null) {
    PQ_CURRENCY.rateEur = parseFloat(datos.valor_bs_por_eur);
    localStorage.setItem('PQ_RATE_EUR', String(PQ_CURRENCY.rateEur));
  }
  if (datos.fuente_referencia) {
    PQ_CURRENCY.meta.fuente = datos.fuente_referencia;
    localStorage.setItem('PQ_RATE_FUENTE', datos.fuente_referencia);
  }
  if (datos.fecha_valor) {
    PQ_CURRENCY.meta.fechaValor = datos.fecha_valor;
    localStorage.setItem('PQ_RATE_FECHA', datos.fecha_valor);
  }
  if (datos.sincronizado_en) {
    PQ_CURRENCY.meta.sincronizadoEn = datos.sincronizado_en;
    localStorage.setItem('PQ_RATE_SYNC', datos.sincronizado_en);
  }

  // Si la tasa elegida deja de existir (p. ej. solo se cargó la otra), se usa la disponible.
  if (PQ_CURRENCY.tasaBase === 'eur' && !PQ_CURRENCY.rateEur && PQ_CURRENCY.rate) {
    PQ_CURRENCY.tasaBase = 'usd';
    localStorage.setItem('PQ_TASA_BASE', 'usd');
  } else if (PQ_CURRENCY.tasaBase === 'usd' && !PQ_CURRENCY.rate && PQ_CURRENCY.rateEur) {
    PQ_CURRENCY.tasaBase = 'eur';
    localStorage.setItem('PQ_TASA_BASE', 'eur');
  }
}

function loadTasa() {
  if (!isLoggedIn) return Promise.resolve(null);
  return apiFetch('/finanzas/tasas/actual')
    .then(res => {
      aplicarTasas(res?.data);
      PQ_CURRENCY.rateFetched = true;
      renderRatePill();
      updateTasaSheet();
      return tasaTrabajo();
    })
    .catch(() => null);
}

function renderRatePill() {
  const rateEl = document.getElementById('rate-label');
  const eurEl = document.getElementById('rate-label-eur');
  const modeEl = document.getElementById('currency-mode-label');
  if (rateEl) rateEl.textContent = PQ_CURRENCY.rate ? fmtRate(PQ_CURRENCY.rate) : 'Sin tasa';
  if (eurEl) eurEl.textContent = PQ_CURRENCY.rateEur ? fmtRate(PQ_CURRENCY.rateEur) : '—';
  if (modeEl) modeEl.textContent = PQ_CURRENCY.modeLabels[PQ_CURRENCY.mode];

  // Chip activo = tasa con la que se calculan los bolívares
  const chipUsd = document.getElementById('rate-chip-usd');
  const chipEur = document.getElementById('rate-chip-eur');
  if (chipUsd) {
    chipUsd.classList.toggle('active', PQ_CURRENCY.tasaBase === 'usd');
    chipUsd.setAttribute('aria-pressed', String(PQ_CURRENCY.tasaBase === 'usd'));
    chipUsd.title = PQ_CURRENCY.tasaBase === 'usd'
      ? 'Tasa de trabajo actual: dólar'
      : 'Usar la tasa del dólar para calcular los bolívares';
  }
  if (chipEur) {
    chipEur.classList.toggle('active', PQ_CURRENCY.tasaBase === 'eur');
    chipEur.setAttribute('aria-pressed', String(PQ_CURRENCY.tasaBase === 'eur'));
    chipEur.title = PQ_CURRENCY.tasaBase === 'eur'
      ? 'Tasa de trabajo actual: euro'
      : 'Usar la tasa del euro para calcular los bolívares';
  }

  const dot = document.getElementById('rate-sync-dot');
  if (dot) {
    const sync = PQ_CURRENCY.meta.sincronizadoEn ? new Date(PQ_CURRENCY.meta.sincronizadoEn).getTime() : 0;
    const fresca = sync && (Date.now() - sync) < 26 * 60 * 60 * 1000;
    dot.classList.toggle('off', !fresca);
    const trabajo = `Tasa de trabajo: ${monedaTrabajo()} (${fmtRate(tasaTrabajo())} Bs.)`;
    if (sync) {
      dot.title = `${trabajo} · Automático BCV · última sincronización: ${new Date(sync).toLocaleString('es-VE')}`;
    } else {
      dot.title = `${trabajo} · Tasa manual (sin sincronización automática)`;
    }
  }
}

/** Cambia el modo de vista de montos desde el sheet (Dual / Solo USD / Solo Bs). */
function setCurrencyMode(mode) {
  if (!PQ_CURRENCY.order.includes(mode)) return;
  PQ_CURRENCY.mode = mode;
  localStorage.setItem('PQ_CUR_MODE', mode);
  renderRatePill();
  updateTasaSheet();
  renderAll();
  showToast(`Vista de montos: ${PQ_CURRENCY.modeLabels[mode]}`, 'info', 'payments');
}

function cycleCurrencyMode() {
  const i = PQ_CURRENCY.order.indexOf(PQ_CURRENCY.mode);
  const next = PQ_CURRENCY.order[(i + 1) % PQ_CURRENCY.order.length];
  setCurrencyMode(next);
}

function fmtBs(usd) {
  const usdNum = parseFloat(usd || 0);
  const tasa = tasaTrabajo();
  if (!Number.isFinite(parseFloat(tasa)) || parseFloat(tasa) <= 0) {
    return `$ ${usdNum.toFixed(2)} (sin tasa)`;
  }
  const bs = usdNum * parseFloat(tasa);
  return `${bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`;
}

/** Formatea un monto USD según el modo bimoneda activo. */
function fmtMoney(usd) {
  const usdNum = parseFloat(usd || 0);
  if (PQ_CURRENCY.mode === 'bs') {
    return tasaTrabajo() ? fmtBs(usdNum) : `$ ${usdNum.toFixed(2)} (sin tasa)`;
  }
  return `$ ${usdNum.toFixed(2)}`;
}

/** Versión con línea secundaria Bs. para KPIs y tarjetas (modo dual). */
function fmtMoneyHTML(usd) {
  const usdNum = parseFloat(usd || 0);
  if (PQ_CURRENCY.mode === 'usd') {
    return `<span>$ ${usdNum.toFixed(2)}</span>`;
  }
  if (!tasaTrabajo()) {
    return `<span>$ ${usdNum.toFixed(2)}</span>`;
  }
  if (PQ_CURRENCY.mode === 'bs') {
    return `<span>${fmtBs(usdNum)}</span>`;
  }
  return `<span class="pq-money-dual"><span>$ ${usdNum.toFixed(2)}</span><span class="pq-money-bs">${fmtBs(usdNum)}</span></span>`;
}

// ---------- SHEETS (bottom-sheet móvil / modal desktop) ----------
function openSheet(sheetId) {
  if (!document.querySelector('.pq-sheet.open') && document.activeElement instanceof HTMLElement) {
    lastFocusedElement = document.activeElement;
  }
  closeSheets(false);
  const overlay = document.getElementById('pq-sheet-overlay');
  const sheet = document.getElementById(sheetId);
  if (overlay) overlay.classList.add('open');
  if (sheet) {
    sheet.classList.add('open');
    sheet.querySelector('.pq-sheet-close, button, input, select')?.focus();
  }
}

function closeSheets(restoreFocus = true) {
  const hadOpen = Boolean(document.querySelector('.pq-sheet.open'));
  document.querySelectorAll('.pq-sheet.open').forEach(s => s.classList.remove('open'));
  const overlay = document.getElementById('pq-sheet-overlay');
  if (overlay) overlay.classList.remove('open');
  if (restoreFocus && hadOpen && lastFocusedElement && typeof lastFocusedElement.focus === 'function' && document.contains(lastFocusedElement)) {
    const target = lastFocusedElement;
    lastFocusedElement = null;
    target.focus();
  }
}

// ---------- TASAS BCV (sheet) ----------
function updateTasaSheet() {
  const usdEl = document.getElementById('pq-tasa-usd');
  const eurEl = document.getElementById('pq-tasa-eur');
  const statusEl = document.getElementById('pq-tasa-status');
  if (usdEl) usdEl.textContent = PQ_CURRENCY.rate ? fmtRate(PQ_CURRENCY.rate) : '—';
  if (eurEl) eurEl.textContent = PQ_CURRENCY.rateEur ? fmtRate(PQ_CURRENCY.rateEur) : '—';

  // Tarjetas seleccionables: la activa es la tasa de trabajo
  const cardUsd = document.getElementById('pq-tasa-card-usd');
  const cardEur = document.getElementById('pq-tasa-card-eur');
  if (cardUsd) {
    cardUsd.classList.toggle('active', PQ_CURRENCY.tasaBase === 'usd');
    cardUsd.setAttribute('aria-pressed', String(PQ_CURRENCY.tasaBase === 'usd'));
  }
  if (cardEur) {
    cardEur.classList.toggle('active', PQ_CURRENCY.tasaBase === 'eur');
    cardEur.setAttribute('aria-pressed', String(PQ_CURRENCY.tasaBase === 'eur'));
  }

  const hintEl = document.getElementById('pq-tasa-hint');
  if (hintEl) {
    const activa = tasaTrabajo();
    hintEl.innerHTML = `Trabajando con la tasa del <strong>${PQ_CURRENCY.tasaBase === 'eur' ? 'euro' : 'dólar'}</strong>${activa ? `: 1 ${monedaTrabajo()} = ${fmtRate(activa)} Bs.` : ''} · los montos en bolívares usan esta tasa.`;
  }

  // Chips de modo de vista: el activo define cómo se muestran los montos.
  ['dual', 'usd', 'bs'].forEach((key) => {
    const chip = document.getElementById(`pq-mode-${key}`);
    if (!chip) return;
    const activo = PQ_CURRENCY.mode === key;
    chip.classList.toggle('active', activo);
    chip.setAttribute('aria-pressed', String(activo));
  });

  if (statusEl) {
    const { fuente, fechaValor, sincronizadoEn } = PQ_CURRENCY.meta;
    if (sincronizadoEn) {
      const fecha = escapeHtml(new Date(sincronizadoEn).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }));
      const valor = fechaValor ? ` · fecha valor ${escapeHtml(fechaValor)}` : '';
      statusEl.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true" style="font-size:15px;">verified</span> Automático · ${escapeHtml(fuente || 'BCV')}${valor}<br>Última sincronización: ${fecha}`;
    } else if (PQ_CURRENCY.rate || PQ_CURRENCY.rateEur) {
      statusEl.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true" style="font-size:15px;">edit</span> Tasa manual${fuente ? ` (${escapeHtml(fuente)})` : ''}. Sincroniza para volver al valor oficial.`;
    } else {
      statusEl.textContent = 'Sin tasa registrada. Sincroniza con el BCV para empezar.';
    }
  }

  const inputUsd = document.getElementById('pq-tasa-input');
  const inputEur = document.getElementById('pq-tasa-input-eur');
  if (inputUsd) inputUsd.value = PQ_CURRENCY.rate || '';
  if (inputEur) inputEur.value = PQ_CURRENCY.rateEur || '';
}

function openTasaSheet() {
  updateTasaSheet();
  openSheet('sheet-tasa');
}

async function sincronizarTasaBCV() {
  const btn = document.getElementById('btn-sync-tasa');
  const statusEl = document.getElementById('pq-tasa-status');
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = 'Consultando bcv.org.ve…';
  try {
    const res = await apiFetch('/finanzas/tasas/sincronizar', {
      method: 'POST',
      body: JSON.stringify({ forzar: true }),
    });
    aplicarTasas(res?.data);
    if (!PQ_CURRENCY.meta.sincronizadoEn) {
      // El backend normalmente ya devuelve `sincronizado_en`; esto es solo un respaldo
      PQ_CURRENCY.meta.sincronizadoEn = new Date().toISOString();
    }
    renderRatePill();
    updateTasaSheet();
    renderAll();
    const respaldo = res?.meta?.respaldo ? ' (fuente de respaldo)' : '';
    showToast(`Tasas actualizadas${respaldo}: $ ${fmtRate(PQ_CURRENCY.rate)} · € ${fmtRate(PQ_CURRENCY.rateEur)} Bs.`, 'success', 'currency_exchange');
  } catch (err) {
    showToast(err.message || 'No se pudo sincronizar con el BCV', 'error');
    updateTasaSheet();
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function saveTasa() {
  const btn = document.getElementById('btn-save-tasa');
  if (btn?.disabled) return;
  const inputUsd = document.getElementById('pq-tasa-input');
  const inputEur = document.getElementById('pq-tasa-input-eur');
  const usd = parseFloat(inputUsd ? inputUsd.value : '');
  const eur = inputEur && inputEur.value !== '' ? parseFloat(inputEur.value) : null;

  if (!usd || usd <= 0) {
    showToast('Ingresa una tasa USD válida (mayor a 0)', 'error');
    return;
  }
  if (eur !== null && (!eur || eur <= 0)) {
    showToast('La tasa EUR debe ser mayor a 0 (o déjala vacía)', 'error');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch('/finanzas/tasas', {
      method: 'POST',
      body: JSON.stringify({
        valor_bs_por_usd: usd,
        valor_bs_por_eur: eur,
        fuente_referencia: 'Manual',
      }),
    });
    aplicarTasas(res?.data || { valor_bs_por_usd: usd, valor_bs_por_eur: eur, fuente_referencia: 'Manual' });
    // Un ajuste manual deja de estar sincronizado con el BCV
    PQ_CURRENCY.meta.sincronizadoEn = null;
    localStorage.removeItem('PQ_RATE_SYNC');
    closeSheets();
    renderRatePill();
    renderAll();
    showToast(`Tasas manuales guardadas: $ ${fmtRate(PQ_CURRENCY.rate)} · € ${fmtRate(PQ_CURRENCY.rateEur)} Bs.`, 'success');
  } catch (err) {
    showToast(err.message || 'No se pudo registrar la tasa', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- NOTIFICACIONES (alertas FEFO reales) ----------
async function openAlertsSheet() {
  if (!isLoggedIn) return;
  updateAlertBadges(0); // optimista: se reactualiza tras la consulta
  const body = document.getElementById('pq-notifs-body');
  if (body) body.innerHTML = getLoadingHTML();
  openSheet('sheet-notifs');
  try {
    const res = await apiFetch('/inventario/alertas');
    const data = res?.data || {};
    const venc = Array.isArray(data.proximosAVencer) ? data.proximosAVencer : [];
    const bajo = Array.isArray(data.stockBajo) ? data.stockBajo : [];
    if (body) {
      body.innerHTML = (venc.length + bajo.length) === 0
        ? getEmptyHTML('Sin alertas activas. Cocina bajo control.')
        : `
        ${bajo.length ? `<h4 style="font-size:12px;color:var(--pq-on-surface-muted);text-transform:uppercase;margin:8px 0;">Stock bajo (${bajo.length})</h4>
        ${bajo.map(a => `
          <div style="display:flex;justify-content:space-between;gap:8px;padding:9px 12px;border-radius:12px;background:var(--pq-error-container);color:var(--pq-on-error-container);margin-bottom:6px;font-size:13px;">
            <span style="font-weight:600;">${escapeHtml(a.nombre || a.ingrediente || 'Ingrediente')}</span>
            <span style="font-weight:700;">${parseFloat(a.stockActual ?? a.cantidad ?? 0)} ${escapeHtml(a.unidad || '')}</span>
          </div>`).join('')}` : ''}
        ${venc.length ? `<h4 style="font-size:12px;color:var(--pq-on-surface-muted);text-transform:uppercase;margin:12px 0 8px;">Lotes por vencer ≤ 7 días (${venc.length})</h4>
        ${venc.map(a => `
          <div style="display:flex;justify-content:space-between;gap:8px;padding:9px 12px;border-radius:12px;background:var(--pq-surface-1);margin-bottom:6px;font-size:13px;">
            <div>
              <div style="font-weight:600;">${escapeHtml(a.ingrediente || 'Lote')}</div>
              <div style="font-size:11px;color:var(--pq-on-surface-muted);">${parseFloat(a.cantidad || 0)} ${escapeHtml(a.unidad || '')} · vence ${escapeHtml(a.fechaVencimiento || '—')}</div>
            </div>
            <span style="font-weight:700;color:var(--pq-warn-text);white-space:nowrap;">${Number(a.diasRestantes) === 0 ? 'HOY' : `${Number(a.diasRestantes) || 0}d`}</span>
          </div>`).join('')}` : ''}
      `;
    }
    updateAlertBadges(venc.length + bajo.length);
  } catch (err) {
    if (body) body.innerHTML = getErrorHTML('No se pudieron cargar las alertas.', 'openAlertsSheet()');
  }
}

function updateAlertBadges(total) {
  ['pq-nav-alert-badge', 'pq-nav-alert-badge-2'].forEach(id => {
    const badge = document.getElementById(id);
    if (!badge) return;
    if (total > 0) {
      badge.textContent = total;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  });
}

// ---------- MÓDULOS SIDEBAR (compras / recetas) ----------
async function openAuthedModule(name) {
  if (!isLoggedIn) return;
  if ((name === 'reportes' || name === 'compras') && !puedeGestionarCatalogo()) {
    showToast('No tienes permisos para acceder a este módulo.', 'error');
    return;
  }
  if (name === 'reportes') {
    updateRoleVisibility();
    openSheet('sheet-reportes');
    await openAuthedModuleReportes();
    return;
  }
  const title = document.getElementById('pq-module-title');
  const sub = document.getElementById('pq-module-sub');
  const body = document.getElementById('pq-module-body');
  body.innerHTML = getLoadingHTML();
  openSheet('sheet-recetas');

  try {
    if (name === 'recetas') {
      if (title) title.textContent = 'Productos';
      if (sub) sub.textContent = 'Catálogo de productos con sus ingredientes y costo neto.';
      const res = await apiFetch('/recetas?limit=50');
      const recetas = Array.isArray(res?.data) ? res.data : (res?.data?.recetas || res?.data?.items || []);
      const canEdit = puedeGestionarCatalogo();
      const canDelete = esAdminODev();
      const nuevaBtn = canEdit ? `
        <button type="button" onclick="openNuevaReceta()" style="width:100%;margin-bottom:12px;padding:11px;border:0;border-radius:12px;background:#785900;color:#fff;font-weight:600;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
          <span class="material-symbols-outlined" aria-hidden="true" style="font-size:18px;">add</span> Nuevo Producto
        </button>` : '';
      if (recetas.length === 0) {
        body.innerHTML = nuevaBtn + getEmptyHTML('No hay productos registrados todavía.');
        return;
      }
      body.innerHTML = nuevaBtn + recetas.map(r => {
        const rid = Number(r.id_receta);
        const rName = escapeHtml(r.nombre_receta);
        return `
        <div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:var(--pq-surface-1);margin-bottom:6px;">
          <div style="width:36px;height:36px;border-radius:10px;background:rgba(255,193,7,.2);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <span class="material-symbols-outlined" aria-hidden="true" style="color:var(--pq-accent-text);">bakery_dining</span>
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:13px;">${rName}</div>
            <div style="font-size:11px;color:var(--pq-on-surface-muted);">${r.precio_sugerido != null ? `Costo: ${fmtMoneyHTML(r.precio_sugerido)} · ` : ''}${escapeHtml(r.instrucciones || '')}</div>
          </div>
          <button type="button" class="pq-icon-btn" style="color:var(--pq-accent-text);" onclick="openRecetaDetalle(${rid})" title="Ver detalle / costo" aria-label="Ver detalle de ${rName}"><span class="material-symbols-outlined" aria-hidden="true">visibility</span></button>
          ${canEdit ? `<button type="button" class="pq-icon-btn" style="color:var(--pq-accent-text);" onclick="openNuevaReceta(${rid})" title="Editar" aria-label="Editar ${rName}"><span class="material-symbols-outlined" aria-hidden="true">edit</span></button>` : ''}
          ${canDelete ? `<button type="button" class="pq-icon-btn" style="color:var(--pq-danger-text);" onclick="eliminarReceta(${rid})" title="Eliminar" aria-label="Eliminar ${rName}"><span class="material-symbols-outlined" aria-hidden="true">delete</span></button>` : ''}
        </div>`;
      }).join('');
    } else if (name === 'compras') {
      if (title) title.textContent = 'Listas de Compra';
      if (sub) sub.textContent = 'Arma tu lista, marca lo comprado y conviértela en lotes (RF-02).';
      const res = await apiFetch('/compras/listas?limit=20');
      const listas = Array.isArray(res?.data) ? res.data : (res?.data?.listas || res?.data?.items || []);
      const canMutateCompras = esAdminODev();
      const nuevaBtn = canMutateCompras ? `
        <button type="button" onclick="openListaCompras()" style="width:100%;margin-bottom:12px;padding:11px;border:0;border-radius:12px;background:#785900;color:#fff;font-weight:600;font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
          <span class="material-symbols-outlined" aria-hidden="true" style="font-size:18px;">add</span> Nueva Lista de Compra
        </button>` : '';
      if (listas.length === 0) {
        body.innerHTML = nuevaBtn + getEmptyHTML('No hay listas de compra registradas.');
        return;
      }
      body.innerHTML = nuevaBtn + listas.map(l => {
        const lid = Number(l.id_lista);
        const estado = l.estado_lista || 'Borrador';
        const color = estado === 'Completada' ? 'var(--pq-success-text)' : 'var(--pq-warn-text)';
        const bg = estado === 'Completada' ? 'rgba(76,175,80,.14)' : 'rgba(255,193,7,.18)';
        return `
        <div style="padding:10px 12px;border-radius:12px;background:var(--pq-surface-1);margin-bottom:8px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
            <div style="font-weight:600;font-size:13px;">Lista #${lid} · ${(l.DetalleListaCompras || []).length} ítem(s)</div>
            <span style="font-size:10px;font-weight:700;padding:3px 9px;border-radius:999px;color:${color};background:${bg};">${escapeHtml(estado)}</span>
          </div>
          ${(l.DetalleListaCompras || []).map(d => `
            <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--pq-on-surface-muted);padding:2px 0;">
              <span>${escapeHtml(d.Ingrediente?.nombre_ing || `Ingrediente #${Number(d.id_ingrediente)}`)}</span>
              <span>sugerido ${parseFloat(d.cantidad_sugerida || 0)}${d.cantidad_comprada ? ` · comprado ${parseFloat(d.cantidad_comprada)}` : ''}</span>
            </div>`).join('')}
          ${estado !== 'Completada' && canMutateCompras ? `
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button type="button" onclick="openListaCompras(${lid})" class="btn-secondary" style="flex:1;padding:9px 12px;border-radius:10px;font-weight:600;font-size:12px;cursor:pointer;">Editar</button>
            <button type="button" onclick="completarLista(${lid})" style="flex:1;padding:9px 12px;border:0;border-radius:10px;background:#785900;color:#fff;font-weight:600;font-size:12px;cursor:pointer;">Completar</button>
          </div>` : ''}
        </div>`;
      }).join('');
    }
  } catch (err) {
    const safeMod = name === 'compras' ? 'compras' : 'recetas';
    body.innerHTML = getErrorHTML('No se pudo cargar el módulo.', `openAuthedModule('${safeMod}')`);
  }
}

// ---------- PRODUCTO (alta/edición en "Productos") ----------
const PQ_NUEVA_RECETA = { id: null, ingredientes: [] };

async function openNuevaReceta(id = null) {
  if (!puedeGestionarCatalogo()) {
    showToast('No tienes permisos para editar productos.', 'error');
    return;
  }
  // Cierra el sheet de "Productos" para que solo quede el formulario.
  closeSheets();
  PQ_NUEVA_RECETA.id = id ? Number(id) : null;
  PQ_NUEVA_RECETA.ingredientes = [];

  const nombre = document.getElementById('nr-nombre');
  const instrucciones = document.getElementById('nr-instrucciones');
  const cantidad = document.getElementById('nr-cantidad');
  const rendimiento = document.getElementById('nr-rendimiento');
  const precio = document.getElementById('nr-precio');

  const titulo = document.getElementById('nr-titulo');
  if (titulo) titulo.textContent = id ? 'Editar Producto' : 'Nuevo Producto';
  const botonGuardar = document.getElementById('nr-guardar');
  if (botonGuardar) botonGuardar.textContent = id ? 'Guardar Cambios' : 'Guardar Producto';

  if (nombre) nombre.value = '';
  if (instrucciones) instrucciones.value = '';
  if (cantidad) cantidad.value = '';
  if (rendimiento) rendimiento.value = '1';
  if (precio) precio.value = '';

  if (PQ_NUEVA_RECETA.id) {
    try {
      const res = await apiFetch(`/recetas/${PQ_NUEVA_RECETA.id}`);
      const r = res?.data || {};
      if (nombre) nombre.value = r.nombre_receta || '';
      if (instrucciones) instrucciones.value = r.instrucciones || '';
      if (rendimiento) rendimiento.value = r.rendimiento || '1';
      if (precio) precio.value = r.precio_sugerido != null ? r.precio_sugerido : '';
      const ings = Array.isArray(r.RecetaIngredientes)
        ? r.RecetaIngredientes
        : (Array.isArray(r.Ingredientes) ? r.Ingredientes : []);
      PQ_NUEVA_RECETA.ingredientes = ings.map((ri) => ({
        id_ingrediente: Number(ri.id_ingrediente),
        nombre_ing: ri.Ingrediente?.nombre_ing || ri.nombre_ing || `Ingrediente #${Number(ri.id_ingrediente)}`,
        unidad_medida: ri.Ingrediente?.unidad_medida || ri.unidad_medida || '',
        cantidad_requerida: parseFloat(ri.cantidad_requerida || 0),
      }));
    } catch (e) {
      PQ_NUEVA_RECETA.id = null;
      showToast(e.message || 'No se pudo cargar el producto para editar.', 'error');
      return;
    }
  }

  nrRenderIngredientes();
  cargarIngredientesParaReceta();
  openView('view-nueva-receta');
}

async function cargarIngredientesParaReceta() {
  const select = document.getElementById('nr-ingrediente');
  if (!select) return;
  select.innerHTML = '<option value="">Cargando…</option>';
  try {
    const res = await apiFetch('/inventario/ingredientes?limit=100');
    const items = Array.isArray(res?.data) ? res.data : (res?.data?.ingredientes || []);
    if (items.length === 0) {
      select.innerHTML = '<option value="">Primero registra un ingrediente</option>';
      return;
    }
    select.innerHTML = '<option value="">Selecciona…</option>' + items.map((i) =>
      `<option value="${Number(i.id_ingrediente)}" data-unidad="${escapeHtml(i.unidad_medida || '')}">${escapeHtml(i.nombre_ing)}</option>`
    ).join('');
    select.onchange = () => {
      const opt = select.selectedOptions[0];
      const unitEl = document.getElementById('nr-unidad');
      if (unitEl) unitEl.textContent = opt?.dataset.unidad || '';
    };
  } catch (err) {
    select.innerHTML = '<option value="">Error al cargar ingredientes</option>';
  }
}

function nrAgregarIngrediente() {
  const select = document.getElementById('nr-ingrediente');
  const id = Number(select?.value);
  const cantidad = parseFloat(document.getElementById('nr-cantidad')?.value);
  const opt = select?.selectedOptions?.[0];
  const unidad = opt?.dataset.unidad || '';
  const nombre = opt?.textContent || '';

  if (!id) { showToast('Selecciona un ingrediente', 'error'); return; }
  if (!cantidad || cantidad <= 0) { showToast('Cantidad inválida', 'error'); return; }
  if (PQ_NUEVA_RECETA.ingredientes.some((i) => i.id_ingrediente === id)) {
    showToast('Ese ingrediente ya está en la receta', 'error');
    return;
  }

  PQ_NUEVA_RECETA.ingredientes.push({ id_ingrediente: id, nombre_ing: nombre, unidad_medida: unidad, cantidad_requerida: cantidad });
  select.value = '';
  document.getElementById('nr-cantidad').value = '';
  const unitEl = document.getElementById('nr-unidad');
  if (unitEl) unitEl.textContent = '';
  nrRenderIngredientes();
}

function nrQuitarIngrediente(id) {
  PQ_NUEVA_RECETA.ingredientes = PQ_NUEVA_RECETA.ingredientes.filter((i) => i.id_ingrediente !== id);
  nrRenderIngredientes();
}

function nrRenderIngredientes() {
  const list = document.getElementById('nr-ingredientes-list');
  if (!list) return;
  if (PQ_NUEVA_RECETA.ingredientes.length === 0) {
    list.innerHTML = '<p class="text-xs text-secondary">Aún no has añadido ingredientes.</p>';
    return;
  }
  list.innerHTML = PQ_NUEVA_RECETA.ingredientes.map((i) => {
    const ingId = Number(i.id_ingrediente);
    const ingName = escapeHtml(i.nombre_ing);
    return `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-radius:10px;background:var(--pq-surface-1);">
      <div><span class="font-semibold text-sm">${ingName}</span> <span class="text-xs text-secondary">· ${parseFloat(i.cantidad_requerida || 0)} ${escapeHtml(i.unidad_medida)}</span></div>
      <button type="button" class="pq-icon-btn" style="color:var(--pq-danger-text);" onclick="nrQuitarIngrediente(${ingId})" title="Quitar" aria-label="Quitar ${ingName}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
    </div>`;
  }).join('');
}

async function saveNuevaReceta() {
  const btn = document.getElementById('nr-guardar');
  if (btn?.disabled) return;
  const nombre = document.getElementById('nr-nombre')?.value.trim();
  const instrucciones = document.getElementById('nr-instrucciones')?.value.trim();
  const rendimiento = document.getElementById('nr-rendimiento')?.value.trim() || '1';
  const precio = parseFloat(document.getElementById('nr-precio')?.value);

  if (!nombre) { showToast('El nombre del producto es obligatorio', 'error'); return; }
  if (PQ_NUEVA_RECETA.ingredientes.length === 0) {
    showToast('Agrega al menos un ingrediente', 'error');
    return;
  }

  const payload = {
    nombre_receta: nombre,
    instrucciones,
    rendimiento,
    precio_sugerido: Number.isFinite(precio) ? precio : null,
    ingredientes: PQ_NUEVA_RECETA.ingredientes.map((i) => ({
      id_ingrediente: Number(i.id_ingrediente),
      cantidad_requerida: i.cantidad_requerida,
    })),
  };

  if (btn) btn.disabled = true;
  try {
    if (PQ_NUEVA_RECETA.id) {
      await apiFetch(`/recetas/${PQ_NUEVA_RECETA.id}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/recetas', { method: 'POST', body: JSON.stringify(payload) });
    }
    PQ_CALC.recetas = [];
    closeView('view-nueva-receta');
    showToast(PQ_NUEVA_RECETA.id ? 'Producto actualizado ✓' : 'Producto guardado ✓', 'success');
    openAuthedModule('recetas');
  } catch (err) {
    showToast(err.message || 'Error al guardar el producto', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Normaliza el precio unitario de un lote (USD, Bs o EUR) a USD usando las tasas BCV vigentes.
function precioLoteEnUSD(lote) {
  const precio = parseFloat(lote?.precio_compra_unitario);
  if (!Number.isFinite(precio) || precio <= 0) return { usd: null, faltaTasa: false };
  const moneda = String(lote.moneda || 'USD').toUpperCase();
  if (moneda === 'BS' || moneda === 'VES') {
    const tasaUsd = parseFloat(PQ_CURRENCY.rate);
    if (!Number.isFinite(tasaUsd) || tasaUsd <= 0) return { usd: null, faltaTasa: true };
    return { usd: precio / tasaUsd, faltaTasa: false };
  }
  if (moneda === 'EUR') {
    const tasaUsd = parseFloat(PQ_CURRENCY.rate);
    const tasaEur = parseFloat(PQ_CURRENCY.rateEur);
    if (Number.isFinite(tasaUsd) && tasaUsd > 0 && Number.isFinite(tasaEur) && tasaEur > 0) {
      return { usd: precio * (tasaEur / tasaUsd), faltaTasa: false };
    }
    return { usd: null, faltaTasa: true };
  }
  return { usd: precio, faltaTasa: false };
}

// Calcula el costo neto en USD sumando (cantidad × precio normalizado del lote más reciente) por ingrediente.
async function calcularCostoProducto() {
  try {
    if (!PQ_CURRENCY.rate) await loadTasa();
    const res = await apiFetch('/inventario/lotes?limit=500');
    const lotes = Array.isArray(res?.data) ? res.data : (res?.data?.lotes || []);

    const ultimoPorIng = new Map();
    for (const l of lotes) {
      const precio = parseFloat(l.precio_compra_unitario);
      if (!Number.isFinite(precio) || precio <= 0) continue;
      const actual = ultimoPorIng.get(l.id_ingrediente);
      if (!actual || new Date(l.fecha_ingreso) > new Date(actual.fecha_ingreso)) {
        ultimoPorIng.set(l.id_ingrediente, l);
      }
    }

    let costo = 0;
    let sinPrecio = false;
    let faltaTasa = false;
    for (const i of PQ_NUEVA_RECETA.ingredientes) {
      const lote = ultimoPorIng.get(i.id_ingrediente);
      if (lote) {
        const conv = precioLoteEnUSD(lote);
        if (conv.usd !== null) {
          costo += (parseFloat(i.cantidad_requerida) || 0) * conv.usd;
        } else {
          if (conv.faltaTasa) faltaTasa = true;
          else sinPrecio = true;
        }
      } else {
        sinPrecio = true;
      }
    }

    const campo = document.getElementById('nr-precio');
    if (campo) campo.value = costo > 0 ? costo.toFixed(2) : '';
    if (faltaTasa) {
      showToast('Falta la tasa BCV vigente para convertir lotes en Bs/EUR a USD.', 'error');
    } else if (sinPrecio) {
      showToast('Se calcularon los que tienen precio; registra precios en los lotes para el resto.', 'error');
    } else if (costo > 0) {
      showToast('Costo neto normalizado en USD ✓', 'success');
    } else {
      showToast('No se pudo calcular: registra precios de compra en los lotes.', 'error');
    }
  } catch (err) {
    showToast('No se pudo calcular el costo', 'error');
  }
}

async function eliminarReceta(id) {
  if (!esAdminODev()) {
    showToast('No tienes permisos para eliminar productos.', 'error');
    return;
  }
  if (!confirm('¿Eliminar este producto? Esta acción no se puede deshacer.')) return;
  try {
    await apiFetch(`/recetas/${Number(id)}`, { method: 'DELETE' });
    PQ_CALC.recetas = [];
    showToast('Producto eliminado ✓', 'success');
    openAuthedModule('recetas');
  } catch (err) {
    showToast(err.message || 'Error al eliminar el producto', 'error');
  }
}

function cerrarNuevaReceta() {
  closeView('view-nueva-receta');
  openAuthedModule('recetas');
}

// ---------- LISTA DE COMPRA (editor, paridad con la app móvil) ----------
const PQ_LISTA_COMPRA = { id: null, items: [] };

const lcMapDetalle = (d) => ({
  id_detalle_lista: d.id_detalle_lista,
  id_ingrediente: d.id_ingrediente,
  nombre_ing: d.Ingrediente?.nombre_ing || `Ingrediente #${d.id_ingrediente}`,
  unidad_medida: d.Ingrediente?.unidad_medida || '',
  cantidad_sugerida: parseFloat(d.cantidad_sugerida || 0),
  precio_estimado_unitario: parseFloat(d.precio_estimado_unitario || 0),
  comprado: parseFloat(d.cantidad_comprada || 0) > 0,
  cantidad_comprada: parseFloat(d.cantidad_comprada || 0),
});

async function openListaCompras(id = null) {
  if (!esAdminODev()) {
    showToast('No tienes permisos para editar listas de compra.', 'error');
    return;
  }
  closeSheets();
  PQ_LISTA_COMPRA.id = id ? Number(id) : null;
  PQ_LISTA_COMPRA.items = [];

  if (PQ_LISTA_COMPRA.id) {
    try {
      const res = await apiFetch('/compras/listas?limit=50');
      const listas = Array.isArray(res?.data) ? res.data : (res?.data?.listas || res?.data?.items || []);
      const lista = listas.find((l) => Number(l.id_lista) === PQ_LISTA_COMPRA.id);
      if (lista) {
        PQ_LISTA_COMPRA.items = (lista.DetalleListaCompras || []).map(lcMapDetalle);
      }
    } catch (e) {
      showToast(e.message || 'No se pudo cargar la lista de compra', 'error');
      return;
    }
  }

  lcRender();
  cargarIngredientesParaLista();
  openView('view-lista-compras');
}

async function cargarIngredientesParaLista() {
  const select = document.getElementById('lc-ingrediente');
  if (!select) return;
  select.innerHTML = '<option value="">Cargando…</option>';
  try {
    const res = await apiFetch('/inventario/ingredientes?limit=100');
    const items = Array.isArray(res?.data) ? res.data : (res?.data?.ingredientes || []);
    if (items.length === 0) {
      select.innerHTML = '<option value="">Primero registra un ingrediente</option>';
      return;
    }
    select.innerHTML = '<option value="">Selecciona…</option>' + items.map((i) =>
      `<option value="${Number(i.id_ingrediente)}" data-unidad="${escapeHtml(i.unidad_medida || '')}">${escapeHtml(i.nombre_ing)}</option>`
    ).join('');
  } catch (err) {
    select.innerHTML = '<option value="">Error al cargar ingredientes</option>';
  }
}

function lcAgregarItem() {
  const select = document.getElementById('lc-ingrediente');
  const id = Number(select?.value);
  const cantidad = parseFloat(document.getElementById('lc-cantidad')?.value);
  const precio = parseFloat(document.getElementById('lc-precio')?.value) || 0;
  const opt = select?.selectedOptions?.[0];
  const unidad = opt?.dataset.unidad || '';
  const nombre = opt?.textContent || '';

  if (!id) { showToast('Selecciona un ingrediente', 'error'); return; }
  if (!cantidad || cantidad <= 0) { showToast('Cantidad inválida', 'error'); return; }
  if (PQ_LISTA_COMPRA.items.some((i) => i.id_ingrediente === id)) {
    showToast('Ese ingrediente ya está en la lista', 'error');
    return;
  }

  PQ_LISTA_COMPRA.items.push({
    id_detalle_lista: null,
    id_ingrediente: id,
    nombre_ing: nombre,
    unidad_medida: unidad,
    cantidad_sugerida: cantidad,
    precio_estimado_unitario: precio,
    comprado: false,
    cantidad_comprada: 0,
  });
  select.value = '';
  document.getElementById('lc-cantidad').value = '';
  document.getElementById('lc-precio').value = '';
  lcRender();
}

function lcQuitarItem(idIng) {
  PQ_LISTA_COMPRA.items = PQ_LISTA_COMPRA.items.filter((i) => i.id_ingrediente !== idIng);
  lcRender();
}

function lcToggleComprado(idIng) {
  const item = PQ_LISTA_COMPRA.items.find((i) => i.id_ingrediente === idIng);
  if (!item) return;
  item.comprado = !item.comprado;
  item.cantidad_comprada = item.comprado ? item.cantidad_sugerida : 0;
  lcRender();
}

function lcRender() {
  const resumen = document.getElementById('lc-resumen');
  const list = document.getElementById('lc-items');
  const pendientes = PQ_LISTA_COMPRA.items.filter((i) => !i.comprado).length;
  const comprados = PQ_LISTA_COMPRA.items.filter((i) => i.comprado).length;
  const totalEst = PQ_LISTA_COMPRA.items.reduce((s, i) => s + i.cantidad_sugerida * i.precio_estimado_unitario, 0);

  if (resumen) {
    resumen.innerHTML = `
      <div style="flex:1;padding:10px;border-radius:12px;background:var(--pq-surface-1);text-align:center;">
        <div style="font-family:Poppins,sans-serif;font-weight:700;font-size:18px;">${pendientes}</div>
        <div style="font-size:11px;color:var(--pq-on-surface-muted);">Pendientes</div>
      </div>
      <div style="flex:1;padding:10px;border-radius:12px;background:var(--pq-surface-1);text-align:center;">
        <div style="font-family:Poppins,sans-serif;font-weight:700;font-size:18px;color:#2e7d32;">${comprados}</div>
        <div style="font-size:11px;color:var(--pq-on-surface-muted);">Comprados</div>
      </div>
      <div style="flex:1;padding:10px;border-radius:12px;background:var(--pq-surface-1);text-align:center;">
        <div style="font-family:Poppins,sans-serif;font-weight:700;font-size:18px;">${fmtMoneyHTML(totalEst)}</div>
        <div style="font-size:11px;color:var(--pq-on-surface-muted);">Total est.</div>
      </div>`;
  }

  if (list) {
    if (PQ_LISTA_COMPRA.items.length === 0) {
      list.innerHTML = '<p class="text-xs text-secondary">Aún no has añadido ítems a la lista.</p>';
    } else {
      list.innerHTML = PQ_LISTA_COMPRA.items.map((i) => {
        const ingId = Number(i.id_ingrediente);
        const ingName = escapeHtml(i.nombre_ing);
        return `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:var(--pq-surface-1);${i.comprado ? 'opacity:.72;' : ''}">
          <button type="button" onclick="lcToggleComprado(${ingId})" aria-pressed="${Boolean(i.comprado)}" aria-label="${i.comprado ? 'Desmarcar' : 'Marcar como comprado'} ${ingName}" style="width:36px;height:36px;border-radius:10px;border:2px solid ${i.comprado ? '#7ce17b' : 'var(--pq-outline)'};background:${i.comprado ? '#7ce17b' : 'transparent'};cursor:pointer;display:flex;align-items:center;justify-content:center;color:#005313;font-size:16px;font-weight:700;flex-shrink:0;">${i.comprado ? '✓' : ''}</button>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:13px;${i.comprado ? 'text-decoration:line-through;color:var(--pq-on-surface-muted);' : ''}">${ingName}</div>
            <div style="font-size:11px;color:var(--pq-on-surface-muted);">${parseFloat(i.cantidad_sugerida || 0)} ${escapeHtml(i.unidad_medida)}${i.precio_estimado_unitario ? ` · $${parseFloat(i.precio_estimado_unitario).toFixed(2)}` : ''}</div>
          </div>
          <button type="button" class="pq-icon-btn" style="color:var(--pq-danger-text);" onclick="lcQuitarItem(${ingId})" title="Quitar" aria-label="Quitar ${ingName}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
        </div>`;
      }).join('');
    }
  }
}

const lcDetalles = () => PQ_LISTA_COMPRA.items.map((i) => ({
  id_ingrediente: i.id_ingrediente,
  cantidad_sugerida: i.cantidad_sugerida,
  cantidad_comprada: i.comprado ? (i.cantidad_comprada || i.cantidad_sugerida) : 0,
  precio_estimado_unitario: i.precio_estimado_unitario || null,
}));

async function lcGuardarBackend() {
  const detalles = lcDetalles();
  if (PQ_LISTA_COMPRA.id) {
    const res = await apiFetch(`/compras/listas/${PQ_LISTA_COMPRA.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ estado_lista: 'Borrador', detalles }),
    });
    return res?.data;
  }
  const res = await apiFetch('/compras/listas', {
    method: 'POST',
    body: JSON.stringify({ estado_lista: 'Borrador', detalles }),
  });
  PQ_LISTA_COMPRA.id = res?.data?.id_lista;
  return res?.data;
}

async function saveListaCompra() {
  const btn = document.getElementById('lc-save-btn');
  if (btn?.disabled) return;
  if (PQ_LISTA_COMPRA.items.length === 0) { showToast('Agrega al menos un ítem', 'error'); return; }
  if (btn) btn.disabled = true;
  try {
    const data = await lcGuardarBackend();
    if (data?.DetalleListaCompras) {
      PQ_LISTA_COMPRA.items = data.DetalleListaCompras.map(lcMapDetalle);
      lcRender();
    }
    showToast('Lista guardada como borrador ✓', 'success');
  } catch (err) {
    showToast(err.message || 'Error al guardar la lista', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function finalizarListaCompra() {
  const btn = document.getElementById('lc-finish-btn');
  if (btn?.disabled) return;
  if (PQ_LISTA_COMPRA.items.length === 0) { showToast('Agrega al menos un ítem', 'error'); return; }
  if (!PQ_LISTA_COMPRA.items.some((i) => i.comprado)) {
    showToast('Marca al menos un ítem como comprado', 'error');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    await lcGuardarBackend();
    if (!PQ_LISTA_COMPRA.id) { showToast('No se pudo guardar la lista', 'error'); return; }
    await apiFetch(`/compras/listas/${PQ_LISTA_COMPRA.id}/completar`, { method: 'PATCH', body: JSON.stringify({}) });
    showToast('Compra finalizada ✓ lotes creados', 'success');
    cerrarListaCompras();
    renderInventory();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al finalizar la compra', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function cerrarListaCompras() {
  closeView('view-lista-compras');
  openAuthedModule('compras');
}

// ---------- NUEVO INGREDIENTE (paridad con la app móvil) ----------
function openNuevoIngrediente() {
  if (!puedeGestionarCatalogo()) {
    showToast('No tienes permisos para crear ingredientes.', 'error');
    return;
  }
  const nombre = document.getElementById('ni-nombre');
  const unidad = document.getElementById('ni-unidad');
  const minimo = document.getElementById('ni-minimo');
  const categoria = document.getElementById('ni-categoria');
  if (nombre) nombre.value = '';
  if (unidad) unidad.value = '';
  if (minimo) minimo.value = '';
  if (categoria) categoria.value = '';
  openView('view-nuevo-ingrediente');
}

async function saveNuevoIngrediente() {
  const btn = document.getElementById('ni-save-btn');
  if (btn?.disabled) return;
  const nombre = document.getElementById('ni-nombre')?.value.trim();
  const unidad = document.getElementById('ni-unidad')?.value.trim();
  const minimo = parseFloat(document.getElementById('ni-minimo')?.value) || 0;
  const categoria = document.getElementById('ni-categoria')?.value.trim() || null;

  if (!nombre || !unidad) {
    showToast('El nombre y la unidad de medida son obligatorios', 'error');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    await apiFetch('/inventario/ingredientes', {
      method: 'POST',
      body: JSON.stringify({ nombre_ing: nombre, unidad_medida: unidad, stock_minimo: minimo, categoria }),
    });
    closeView('view-nuevo-ingrediente');
    showToast('Ingrediente creado ✓', 'success');
    renderInventory();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al crear el ingrediente', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function openRecetaDetalle(id) {
  const rid = Number(id);
  const body = document.getElementById('pq-module-body');
  body.innerHTML = getLoadingHTML();
  try {
    const res = await apiFetch(`/recetas/${rid}`);
    const r = res?.data || {};
    const ingresos = Array.isArray(r.Ingredientes) ? r.Ingredientes : (Array.isArray(r.RecetaIngredientes) ? r.RecetaIngredientes : []);
    const title = document.getElementById('pq-module-title');
    if (title) title.textContent = r.nombre_receta || 'Receta';
    body.innerHTML = `
      <div style="font-size:13px;color:var(--pq-on-surface-muted);margin-bottom:10px;">${r.instrucciones ? 'Instrucciones: ' + escapeHtml(r.instrucciones) : 'Sin instrucciones registradas.'}</div>
      <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin-bottom:8px;">Ingredientes requeridos</div>
      ${ingresos.length === 0 ? getEmptyHTML('Sin ingredientes asociados.') : ingresos.map(i => `
        <div style="display:flex;justify-content:space-between;padding:8px 12px;border-radius:10px;background:var(--pq-surface-1);margin-bottom:5px;font-size:12px;">
          <span style="font-weight:600;">${escapeHtml(i.Ingrediente?.nombre_ing || i.nombre_ing || `ID ${Number(i.id_ingrediente)}`)}</span>
          <span>${parseFloat(i.cantidad_requerida || 0)} ${escapeHtml(i.Ingrediente?.unidad_medida || '')}</span>
        </div>`).join('')}
      <div style="display:flex;gap:8px;margin-top:12px;">
        <button type="button" onclick="toolReceta(${rid}, 'stock')" style="flex:1;padding:10px;border:0;border-radius:12px;background:#785900;color:#fff;font-weight:600;font-size:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
          <span class="material-symbols-outlined" aria-hidden="true" style="font-size:16px;">inventory</span> Verificar stock
        </button>
        <button type="button" onclick="toolReceta(${rid}, 'costo')" style="flex:1;padding:10px;border:0;border-radius:12px;background:#785900;color:#fff;font-weight:600;font-size:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
          <span class="material-symbols-outlined" aria-hidden="true" style="font-size:16px;">calculate</span> Simular costo
        </button>
      </div>
    `;
  } catch (err) {
    body.innerHTML = getErrorHTML('No se pudo cargar la receta.', `openRecetaDetalle(${rid})`);
  }
}

// ---------- REPORTES (producción / mermas / trazabilidad FEFO) ----------
let PQ_REP = { tab: 'produccion', produccion: null, mermas: null, trazabilidad: null, balance: null, historial: null };

async function openAuthedModuleReportes(initialTab = 'produccion') {
  const body = document.getElementById('pq-rep-body');
  if (body) body.innerHTML = getLoadingHTML();
  const [prod, merm, traz, bal, hist] = await Promise.allSettled([
    apiFetch('/reportes/produccion'),
    apiFetch('/reportes/mermas'),
    apiFetch('/reportes/trazabilidad?limit=50'),
    esAdminODev() ? apiFetch('/reportes/balance-pedidos') : Promise.resolve(null),
    apiFetch('/pedidos?estado_entrega=Entregado&limit=200'),
  ]);
  PQ_REP.produccion = prod.status === 'fulfilled' ? (prod.value?.data || prod.value) : null;
  PQ_REP.mermas = merm.status === 'fulfilled' ? (merm.value?.data || merm.value) : null;
  PQ_REP.trazabilidad = traz.status === 'fulfilled' ? (traz.value?.data || traz.value) : null;
  PQ_REP.balance = bal.status === 'fulfilled' && bal.value ? (bal.value?.data || bal.value) : null;
  PQ_REP.historial = hist.status === 'fulfilled' ? (hist.value?.data?.pedidos || []) : null;
  if (body) body.innerHTML = '';
  const safeTab = (initialTab === 'balance' && !esAdminODev()) ? 'produccion' : initialTab;
  renderReporteTab(safeTab);
}

function renderReporteTab(tab) {
  if (tab === 'balance' && !esAdminODev()) {
    showToast('El balance financiero es solo para administradores.', 'error');
    return;
  }
  PQ_REP.tab = tab;
  document.querySelectorAll('.pq-rep-tab').forEach(b => b.classList.toggle('active', b.dataset.repTab === tab));
  const body = document.getElementById('pq-rep-body');
  if (!body) return;
  const box = (label, valueHTML, sub = '') => `
    <div style="flex:1;min-width:0;padding:12px;border-radius:14px;background:var(--pq-surface-1);text-align:center;">
      <div style="font-family:Poppins,sans-serif;font-weight:700;font-size:20px;">${valueHTML}</div>
      <div style="font-size:11px;color:var(--pq-on-surface-muted);margin-top:2px;">${escapeHtml(label)}</div>
      ${sub ? `<div style="font-size:10px;color:var(--pq-on-surface-muted);margin-top:2px;">${escapeHtml(sub)}</div>` : ''}
    </div>`;

  if (tab === 'produccion') {
    const d = PQ_REP.produccion;
    if (!d) return void (body.innerHTML = getErrorHTML('No se pudo cargar el reporte de producción.', "openAuthedModuleReportes('produccion')"));
    const recetas = Object.entries(d.producidosPorReceta || {}).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...recetas.map(r => r[1]));
    body.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        ${box('Unidades producidas', escapeHtml(d.totalProducido ?? '—'), 'Listo · Cocina · Entregado')}
      </div>
      <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin:4px 0 8px;">Por receta</div>
      ${recetas.length === 0 ? getEmptyHTML('Aún no hay producción registrada.') : recetas.map(([n, c]) => `
        <div style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(n)}</span>
            <span style="font-weight:700;">${Number(c) || 0}</span>
          </div>
          <div style="height:8px;border-radius:999px;background:rgba(255,193,7,.15);overflow:hidden;">
            <div style="height:100%;width:${Math.round((Number(c) || 0) / max * 100)}%;background:#ffc107;border-radius:999px;"></div>
          </div>
        </div>`).join('')}
    `;
  } else if (tab === 'mermas') {
    const d = PQ_REP.mermas;
    if (!d) return void (body.innerHTML = getErrorHTML('No se pudo cargar el reporte de mermas.', "openAuthedModuleReportes('mermas')"));
    const lotes = Array.isArray(d.lotes) ? d.lotes : [];
    body.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        ${box('Lotes vencidos con stock', escapeHtml(d.totalLotesVencidos ?? '—'))}
        ${box('Cantidad perdida', `${parseFloat(d.mermaTotal ?? 0)}`, 'unidades')}
        ${box('Valor en riesgo', fmtMoneyHTML(d.mermaValorEstimado), 'normalizado en USD')}
      </div>
      <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin:4px 0 8px;">Detalle (FEFO)</div>
      ${lotes.length === 0 ? getEmptyHTML('Sin mermas: ningún lote vencido con stock disponible.') : lotes.map(l => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--pq-error-container);color:var(--pq-on-error-container);margin-bottom:5px;font-size:12px;">
          <div style="min-width:0;">
            <div style="font-weight:600;">${escapeHtml(l.Ingrediente?.nombre_ing || `Ingrediente #${Number(l.id_ingrediente)}`)}</div>
            <div style="font-size:11px;opacity:.85;">Lote #${Number(l.id_lote)} · venció ${escapeHtml(String(l.fecha_venc || '').slice(0, 10))}</div>
          </div>
          <div style="font-weight:700;white-space:nowrap;">${parseFloat(l.cantidad_actual || 0)} ${escapeHtml(l.Ingrediente?.unidad_medida || '')}</div>
        </div>`).join('')}
    `;
  } else if (tab === 'trazabilidad') {
    const d = PQ_REP.trazabilidad;
    if (!d) return void (body.innerHTML = getErrorHTML('No se pudo cargar la trazabilidad FEFO.', "openAuthedModuleReportes('trazabilidad')"));
    const regs = Array.isArray(d.registros) ? d.registros : [];
    body.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        ${box('Reposiciones FIFO', escapeHtml(d.totalRegistros ?? '—'))}
        ${box('Ingrediente consumido', `${parseFloat(d.totalConsumido ?? 0)}`, 'unidades')}
        ${box('Violaciones FEFO', `<span style="color:${d.violacionesFEFO ? 'var(--pq-danger-text)' : 'var(--pq-success-text)'};">${Number(d.violacionesFEFO ?? 0)}</span>`, 'lote no más antiguo')}
      </div>
      <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin:4px 0 8px;">Últimos descuentos por pedido</div>
      ${regs.length === 0 ? getEmptyHTML('Sin consumos registrados aún: se generan al pasar un pedido a "En Cocina".') : regs.map(r => {
        const omitidos = Array.isArray(r.lotes_mas_antiguos_omitidos)
          ? r.lotes_mas_antiguos_omitidos.map(l => escapeHtml(l?.id_lote ?? l)).join(', ')
          : '';
        return `
        <div style="padding:9px 12px;border-radius:10px;background:var(--pq-surface-1);margin-bottom:5px;font-size:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.ingrediente || 'Ingrediente')}</span>
            <span style="white-space:nowrap;font-weight:700;">${parseFloat(r.cantidad_consumida || 0)}${r.fefo ? '' : ' ⚠️'}</span>
          </div>
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--pq-on-surface-muted);margin-top:2px;">
            <span>Lote #${escapeHtml(r.lote?.id_lote ?? '?')} · venc. ${escapeHtml(r.lote?.fecha_venc ? String(r.lote.fecha_venc).slice(0, 10) : '?')}</span>
            <span>${r.pedido ? `Pedido #${Number(r.pedido.id_pedido)}` : 'Ajuste manual'} · ${escapeHtml(String(r.fecha_consumo || '').slice(0, 16).replace('T', ' '))}</span>
          </div>
          ${r.fefo ? '' : `<div style="font-size:10px;color:var(--pq-danger-text);margin-top:3px;">No FEFO: se omitieron lotes más antiguos (#${omitidos})</div>`}
        </div>`;
      }).join('')}
    `;
  } else if (tab === 'historial') {
    if (PQ_REP.historial === null) {
      return void (body.innerHTML = getErrorHTML('No se pudo cargar el historial de pedidos.', "openAuthedModuleReportes('historial')"));
    }
    const pedidos = Array.isArray(PQ_REP.historial) ? PQ_REP.historial : [];
    const valorEntregado = pedidos.reduce((s, p) => s + (parseFloat(p.costo_total) || 0), 0);
    body.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        ${box('Pedidos entregados', pedidos.length)}
        ${box('Valor entregado', fmtMoneyHTML(valorEntregado))}
      </div>
      <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin:4px 0 8px;">Historial de pedidos</div>
      ${pedidos.length === 0 ? getEmptyHTML('Aún no hay pedidos entregados.') : pedidos.map(p => {
        const cliente = p.Cliente ? `${p.Cliente.nombre || ''} ${p.Cliente.apellido || ''}`.trim() : 'Cliente general';
        const fecha = p.fecha_entrega ? String(p.fecha_entrega).slice(0, 10) : (p.createdAt ? String(p.createdAt).slice(0, 10) : '—');
        return `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--pq-surface-1);margin-bottom:5px;font-size:12px;">
          <div style="min-width:0;">
            <div style="font-weight:600;">Pedido #${Number(p.id_pedido)} · ${escapeHtml(cliente)}</div>
            <div style="font-size:11px;color:var(--pq-on-surface-muted);">Entrega ${escapeHtml(fecha)} · Pago ${escapeHtml(p.estado_pago || '—')}</div>
          </div>
          <div style="font-weight:700;white-space:nowrap;">${fmtMoneyHTML(p.costo_total)}</div>
        </div>`;
      }).join('')}
    `;
  } else {
    const d = PQ_REP.balance;
    if (!d) return void (body.innerHTML = getErrorHTML('No se pudo cargar el balance de pedidos.', "openAuthedModuleReportes('balance')"));
    body.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        ${box('Ventas totales', fmtMoneyHTML(d.totalVentas), `${Number(d.totalPedidos ?? 0)} pedidos`)}
        ${box('Cobrado', fmtMoneyHTML(d.totalAbonado))}
        ${box('Pendiente por cobrar', `<span style="color:var(--pq-danger-text);">${fmtMoneyHTML(d.balancePendiente)}</span>`)}
      </div>
      <div style="display:flex;gap:8px;">
        ${box('Pagados', escapeHtml(d.pagados ?? '—'), 'Pagado')}
        ${box('Abonados', escapeHtml(d.abonados ?? '—'), 'Abonado')}
        ${box('Pendientes', escapeHtml(d.pendientes ?? '—'), 'Pendiente')}
      </div>
    `;
  }
}

// ---------- CALCULADORA DE PRECIOS ----------
let PQ_CALC = { recetas: [], recetaId: null, costo: null, qty: 1, margin: 35 };

async function openCalculadora() {
  openSheet('sheet-calculadora');
  const body = document.getElementById('pq-calc-body');
  if (PQ_CALC.recetas.length === 0) {
    body.innerHTML = getLoadingHTML();
    try {
      const res = await apiFetch('/recetas?limit=50');
      PQ_CALC.recetas = Array.isArray(res?.data) ? res.data : (res?.data?.recetas || res?.data?.items || []);
    } catch (err) {
      body.innerHTML = getErrorHTML('No se pudo cargar el catálogo de recetas.', 'openCalculadora()');
      return;
    }
  }
  if (PQ_CALC.recetas.length === 0) {
    body.innerHTML = getEmptyHTML('Registra una receta primero para poder calcular su precio.');
    return;
  }
  const options = PQ_CALC.recetas.map(r => {
    const rid = Number(r.id_receta);
    return `<option value="${rid}" ${rid === PQ_CALC.recetaId ? 'selected' : ''}>${escapeHtml(r.nombre_receta)}</option>`;
  }).join('');
  body.innerHTML = `
    <div class="pq-field">
      <span class="material-symbols-outlined" aria-hidden="true">bakery_dining</span>
      <select id="pq-calc-receta" aria-label="Seleccionar producto" onchange="calcRecetaChange()">${options}</select>
      <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 0;">
      <span style="font-size:12px;color:var(--pq-on-surface-muted);font-weight:600;">Cantidad a producir</span>
      <div style="display:flex;align-items:center;gap:10px;">
        <button type="button" onclick="calcQty(-1)" aria-label="Disminuir cantidad" style="width:40px;height:40px;border-radius:10px;border:1px solid var(--pq-outline);background:var(--pq-surface-1);color:var(--pq-on-surface);font-size:18px;font-weight:700;cursor:pointer;">−</button>
        <span id="pq-calc-qty" style="font-family:Poppins,sans-serif;font-weight:700;font-size:16px;min-width:26px;text-align:center;">1</span>
        <button type="button" onclick="calcQty(1)" aria-label="Aumentar cantidad" style="width:40px;height:40px;border-radius:10px;border:0;background:#ffc107;color:#261a00;font-size:18px;font-weight:700;cursor:pointer;">+</button>
      </div>
    </div>
    <div style="margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--pq-on-surface-muted);font-weight:600;margin-bottom:4px;">
        <label for="pq-calc-margin">Margen de ganancia</label><span id="pq-calc-margin-label" style="color:var(--pq-accent-text);font-weight:700;">35%</span>
      </div>
      <input type="range" min="0" max="100" step="5" value="35" id="pq-calc-margin" oninput="calcMargin(this.value)" style="width:100%;accent-color:#ffc107;">
    </div>
    <div id="pq-calc-result"></div>
  `;
  PQ_CALC.recetaId = Number(document.getElementById('pq-calc-receta').value);
  await loadCalcCosto();
}

async function calcRecetaChange() {
  PQ_CALC.recetaId = Number(document.getElementById('pq-calc-receta').value);
  PQ_CALC.qty = 1;
  const qtyEl = document.getElementById('pq-calc-qty');
  if (qtyEl) qtyEl.textContent = '1';
  await loadCalcCosto();
}

async function loadCalcCosto() {
  const resEl = document.getElementById('pq-calc-result');
  if (!resEl) return;
  resEl.innerHTML = getLoadingHTML();
  try {
    const res = await apiFetch(`/recetas/${PQ_CALC.recetaId}/simular-costo`);
    PQ_CALC.costo = res?.data || res;
  } catch (err) {
    PQ_CALC.costo = null;
  }
  renderCalcResult();
}

function calcQty(delta) {
  PQ_CALC.qty = Math.max(1, Math.min(999, PQ_CALC.qty + delta));
  const el = document.getElementById('pq-calc-qty');
  if (el) el.textContent = String(PQ_CALC.qty);
  renderCalcResult();
}

function calcMargin(v) {
  PQ_CALC.margin = Number(v);
  const el = document.getElementById('pq-calc-margin-label');
  if (el) el.textContent = `${v}%`;
  renderCalcResult();
}

function renderCalcResult() {
  const resEl = document.getElementById('pq-calc-result');
  if (!resEl) return;
  const c = PQ_CALC.costo;
  if (!c || !c.costoProduccion) {
    resEl.innerHTML = getEmptyHTML('La receta no tiene lotes con precio de compra todavía: registra lotes para calcular su costo real.');
    return;
  }
  const qty = PQ_CALC.qty;
  const margen = (1 + PQ_CALC.margin / 100);
  const costoU = parseFloat(c.costoProduccion.USD || 0);
  const precioU = costoU * margen;
  const precioMinU = parseFloat(c.precioMinimoRecomendado?.USD || precioU);
  const precioSugU = parseFloat(c.precioSugerido?.USD || precioU);
  const row = (label, v, strong = false) => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid rgba(128,128,128,.16);font-size:12px;">
      <span style="color:var(--pq-on-surface-muted);">${escapeHtml(label)}</span>
      <span style="font-weight:${strong ? 700 : 600};${strong ? 'color:var(--pq-accent-text);' : ''}">${fmtMoneyHTML(v)}</span>
    </div>`;
  resEl.innerHTML = `
    <div style="padding:12px;border-radius:14px;background:var(--pq-surface-1);">
      ${row('Costo por porción', costoU)}
      ${row(`Costo de producir ${qty} ${qty === 1 ? 'porción' : 'porciones'}`, costoU * qty)}
      ${row('Precio mínimo sugerido (20%) por porción', precioMinU)}
      ${row('Precio recomendado por porción (35%)', precioSugU)}
      ${row(`Tu precio con margen ${PQ_CALC.margin}%`, precioU, true)}
      ${row(`Ingreso total si vendes ${qty}`, precioU * qty, true)}
      ${row('Ganancia estimada por porción', precioU - costoU)}
    </div>
    <div style="font-size:10px;color:var(--pq-on-surface-muted);margin-top:6px;">
      Basado en los precios de compra de los lotes más recientes. Tasa BCV usada para bolívares: ${escapeHtml(fmtRate(tasaTrabajo()))} Bs/${escapeHtml(monedaTrabajo())} (${PQ_CURRENCY.tasaBase === 'eur' ? 'euro' : 'dólar'}).
    </div>
  `;
}

// ---------- ESTADO DE API (sidebar) ----------
async function checkApiStatus() {
  const dot = document.getElementById('pq-api-dot');
  const text = document.getElementById('pq-api-text');
  try {
    const res = await fetch(`${getApiBase().replace(/\/api\/?$/, '')}/api/health`, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      if (dot) dot.classList.remove('off');
      if (text) text.textContent = 'API Conectada';
    } else {
      throw new Error('health no ok');
    }
  } catch (err) {
    if (dot) dot.classList.add('off');
    if (text) text.textContent = 'API sin conexión';
  }
}

// ---------- LOGIN: refrescar datos de sesión ----------
function updateDashboardGreeting() {
  const greet = document.getElementById('dashboard-greeting');
  if (!greet) return;
  const nombre = (currentUser?.nombre || '').trim();
  greet.textContent = nombre ? `¡Hola, ${nombre}!` : '¡Hola!';
}

function onSessionReady() {
  initTheme();
  updateDashboardGreeting();
  updateRoleVisibility();
  loadTasa();
  checkAlertBadgesOnLoad();
  // Refresco periódico en el cliente; el backend sincroniza con el BCV cada hora
  if (!window.__pqTasaTimer) {
    window.__pqTasaTimer = setInterval(() => loadTasa(), 10 * 60 * 1000);
  }
  // Con sesión persistida (recarga de página) el MVP no re-renderizaba nada
  renderAll();
}

async function checkAlertBadgesOnLoad() {
  try {
    const res = await apiFetch('/inventario/alertas');
    updateAlertBadges(res?.data?.totalAlertas || 0);
  } catch (err) { /* silencio: las alertas se consultan al abrir el sheet */ }
}

function renderTab(tabId) {
  if (tabId === 'dashboard') renderDashboard();
  else if (tabId === 'inventory') renderInventory();
  else if (tabId === 'orders') renderOrders();
  else if (tabId === 'clients') renderClients();
  else if (tabId === 'profile') renderProfile();
}

function renderAll() {
  renderDashboard();
  renderInventory();
  renderOrders();
  renderClients();
  renderProfile();
  if (document.getElementById('sheet-reportes')?.classList.contains('open')) {
    renderReporteTab(PQ_REP.tab || 'produccion');
  }
  if (document.getElementById('sheet-calculadora')?.classList.contains('open')) {
    renderCalcResult();
  }
}

// ========== RENDER DATA FROM BACKEND APIs ==========

// Helper for UI loading / empty / error state templates
function getLoadingHTML() {
  return `<div class="p-6 text-center"><div class="loader-ring"></div><p class="mt-2 text-sm text-secondary">Cargando datos...</p></div>`;
}

function getEmptyHTML(message = 'No se encontraron registros.') {
  return `<div class="p-6 text-center text-on-surface-variant font-body-sm bg-surface-container-lowest rounded-xl card-shadow">${escapeHtml(message)}</div>`;
}

function getErrorHTML(message, retryFn) {
  return `
    <div class="p-6 text-center bg-error-container/30 rounded-xl border border-error/20 card-shadow">
      <span class="material-symbols-outlined text-error text-3xl mb-1" aria-hidden="true">wifi_off</span>
      <p class="text-error font-semibold text-sm mb-3">${escapeHtml(message)}</p>
      <button type="button" class="px-4 py-2 bg-primary-container text-on-primary-container font-button-text text-xs rounded-xl shadow-sm hover:brightness-95 active:scale-95 transition-all" onclick="${retryFn}">
        Reintentar conexión
      </button>
    </div>
  `;
}

// --- DASHBOARD ---
async function renderDashboard() {
  const container = document.getElementById('dashboard-orders');
  if (!container) return;

  container.innerHTML = getLoadingHTML();

  try {
    const [pedRes, alertRes] = await Promise.all([
      apiFetch('/pedidos?limit=100'),
      apiFetch('/inventario/alertas').catch(() => null),
    ]);
    const pedidos = pedRes?.data?.pedidos || [];

    // KPIs reales
    const hoy = fechaLocalYMD();
    const porCobrar = pedidos
      .filter(p => p.estado_pago !== 'Pagado')
      .reduce((sum, p) => sum + Math.max(0, (parseFloat(p.costo_total) || 0) - (parseFloat(p.monto_abonado) || 0)), 0);
    const entregaHoy = pedidos
      .filter(p => (p.fecha_entrega || '').slice(0, 10) === hoy).length;
    const enCocina = pedidos.filter(p => p.estado_entrega === 'En Cocina').length;
    const stockBajo = alertRes?.data?.stockBajo?.length ?? null;

    const setKpi = (id, val) => { const el = document.getElementById(id); if (el) el.innerHTML = val; };
    // "Pedidos Pendientes" = órdenes aún no entregadas (se excluyen los Entregado, que van al historial).
    setKpi('kpi-pedidos', pedidos.filter(p => p.estado_entrega !== 'Entregado').length);
    setKpi('kpi-stock', stockBajo === null ? '—' : stockBajo);
    setKpi('kpi-porcobrar', fmtMoneyHTML(porCobrar));
    setKpi('kpi-entrega', entregaHoy);
    const badgeCocina = document.getElementById('kpi-cocina-badge');
    if (badgeCocina) badgeCocina.textContent = `${enCocina} en cocina`;

    // Producción activa: aún no entregada
    const activeOrders = pedidos.filter(p => ['Por Preparar', 'En Cocina', 'Listo'].includes(p.estado_entrega));

    if (activeOrders.length === 0) {
      container.innerHTML = getEmptyHTML('No hay producción activa en este momento.');
      return;
    }

    container.innerHTML = activeOrders.map(o => {
      const oid = Number(o.id_pedido || o.id);
      const clienteNombre = o.Cliente ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim() : 'Cliente general';
      const statusClass = o.estado_entrega === 'En Cocina' ? 'production' : o.estado_entrega === 'Listo' ? 'done' : 'pending';
      const totalFmt = fmtMoneyHTML(o.costo_total);
      return `
        <button type="button" class="order-item" onclick="showOrderDetailBackend(${oid})" style="width:100%;text-align:left;cursor:pointer;font:inherit;">
          <div>
            <div class="order-id">#${oid}</div>
            <div class="order-detail">${escapeHtml(clienteNombre)}</div>
            <div style="font-size:11px;color:var(--pq-on-surface-muted);">Total: <span style="display:inline-block;">${totalFmt}</span></div>
          </div>
          <span class="order-status ${statusClass}">${escapeHtml(o.estado_entrega)}</span>
        </button>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = getErrorHTML('Error al cargar datos del dashboard.', 'renderDashboard()');
  }
}

// --- INVENTORY ---
async function renderInventory() {
  const container = document.getElementById('inventory-list');
  if (!container) return;

  container.innerHTML = getLoadingHTML();

  const searchVal = document.getElementById('inventory-search') ? document.getElementById('inventory-search').value.trim() : '';

  try {
    let url = `/inventario/ingredientes?limit=100`;
    if (searchVal) url += `&search=${encodeURIComponent(searchVal)}`;

    const [res, alertRes] = await Promise.all([
      apiFetch(url),
      activeInventoryFilter === 'expiring' ? apiFetch('/inventario/alertas') : Promise.resolve(null),
    ]);
    let items = Array.isArray(res.data) ? res.data : (res.data && res.data.ingredientes ? res.data.ingredientes : []);

    // Apply front filter pills
    if (activeInventoryFilter === 'low') {
      items = items.filter(item => parseFloat(item.stock_actual || 0) <= parseFloat(item.stock_minimo || 0));
    } else if (activeInventoryFilter === 'out') {
      items = items.filter(item => parseFloat(item.stock_actual || 0) <= 0);
    } else if (activeInventoryFilter === 'expiring') {
      const proximos = Array.isArray(alertRes?.data?.proximosAVencer) ? alertRes.data.proximosAVencer : [];
      const idsExp = new Set(proximos.map(a => Number(a.id_ingrediente)).filter(Number.isFinite));
      const nombresExp = new Set(proximos.map(a => String(a.ingrediente || '').toLowerCase()).filter(Boolean));
      items = items.filter(item => {
        const idMatch = idsExp.has(Number(item.id_ingrediente));
        const nameMatch = nombresExp.has(String(item.nombre_ing || item.nombre_ingrediente || '').toLowerCase());
        return idMatch || nameMatch;
      });
    }

    if (items.length === 0) {
      const msg = activeInventoryFilter === 'expiring'
        ? 'No hay ingredientes con lotes próximos a vencer (≤ 7 días).'
        : 'No hay productos en el inventario.';
      container.innerHTML = getEmptyHTML(msg);
      return;
    }

    container.innerHTML = items.map(item => {
      const ingId = Number(item.id_ingrediente);
      const stock = parseFloat(item.stock_actual || 0);
      const minStock = parseFloat(item.stock_minimo || 0);
      const isCritical = stock <= minStock;
      const nombreIng = escapeHtml(item.nombre_ing || item.nombre_ingrediente || 'Ingrediente');
      const unidad = escapeHtml(item.unidad_medida || '');

      return `
        <div class="bg-surface-container-lowest p-3 rounded-xl card-shadow flex flex-col gap-2 relative overflow-hidden">
          <div class="absolute top-0 right-0 w-1.5 h-full ${isCritical ? 'bg-error' : 'bg-tertiary'}"></div>
          <div class="flex items-start justify-between">
            <div class="flex items-center gap-2">
              <div class="w-10 h-10 rounded-lg bg-primary-container/20 flex items-center justify-center">
                <span class="material-symbols-outlined text-primary text-2xl" aria-hidden="true">bakery_dining</span>
              </div>
              <div>
                <h3 class="font-title-sm text-sm text-on-surface">${nombreIng}</h3>
                <p class="font-body-sm text-xs text-outline">Unidad: ${unidad}</p>
              </div>
            </div>
            <div class="text-right">
              <span class="${isCritical ? 'text-error' : 'text-tertiary'} font-label-bold text-xs flex items-center justify-end gap-1">
                <span class="material-symbols-outlined text-sm" aria-hidden="true" style="font-variation-settings:'FILL'1;">${isCritical ? 'warning' : 'check_circle'}</span>
                ${isCritical ? 'Stock Bajo' : 'Óptimo'}
              </span>
              <p class="font-display-lg text-lg ${isCritical ? 'text-error' : 'text-tertiary'}">${stock} ${unidad}</p>
            </div>
          </div>
          <div class="flex items-center justify-between mt-1 pt-2 border-t border-surface-variant">
            <div class="flex items-center gap-1 text-on-surface-variant">
              <span class="material-symbols-outlined text-sm" aria-hidden="true">inventory_2</span>
              <span class="font-body-sm text-xs">Mínimo: ${minStock} ${unidad}</span>
            </div>
            <div class="flex gap-1">
              <button type="button" class="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-surface-container-high text-on-surface-variant hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-90" onclick="openIngredienteDetail(${ingId})" aria-label="Ver lotes de ${nombreIng}">
                <span class="material-symbols-outlined text-sm" aria-hidden="true">visibility</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = getErrorHTML('Error al cargar inventario desde el servidor.', 'renderInventory()');
  }
}

// ---------- LOTES: formulario real (trazabilidad FEFO) ----------
async function cargarIngredientesParaLote() {
  const select = document.getElementById('lot-product');
  if (!select) return;
  select.innerHTML = '<option value="">Cargando ingredientes…</option>';
  try {
    const res = await apiFetch('/inventario/ingredientes?limit=100');
    const items = Array.isArray(res?.data) ? res.data : (res?.data?.ingredientes || []);
    if (items.length === 0) {
      select.innerHTML = '<option value="">Primero registra un ingrediente</option>';
      return;
    }
    select.innerHTML = items.map(i =>
      `<option value="${Number(i.id_ingrediente)}" data-unidad="${escapeHtml(i.unidad_medida || '')}">${escapeHtml(i.nombre_ing)}</option>`
    ).join('');
    select.onchange = () => {
      const opt = select.selectedOptions[0];
      const unitEl = document.getElementById('lot-unit');
      if (unitEl) unitEl.textContent = opt?.dataset.unidad || '';
    };
    select.onchange();
    const hoy = fechaLocalYMD();
    const entryEl = document.getElementById('lot-entry');
    if (entryEl && !entryEl.value) entryEl.value = hoy;
  } catch (err) {
    select.innerHTML = '<option value="">Error al cargar ingredientes</option>';
  }
}

async function saveLote() {
  const btn = document.getElementById('lot-save-btn');
  if (btn?.disabled) return;
  const select = document.getElementById('lot-product');
  const idIngrediente = select?.value;
  const cantidad = parseFloat(document.getElementById('lot-qty')?.value);
  const fechaIngreso = document.getElementById('lot-entry')?.value;
  const fechaVenc = document.getElementById('lot-expiry')?.value;
  const precio = document.getElementById('lot-price')?.value;
  const moneda = document.getElementById('lot-coin')?.value || 'USD';

  if (!idIngrediente) { showToast('Selecciona un ingrediente', 'error'); return; }
  if (!cantidad || cantidad <= 0) { showToast('Cantidad inválida', 'error'); return; }
  if (!fechaIngreso) { showToast('Indica la fecha de ingreso', 'error'); return; }
  if (!fechaVenc) { showToast('Indica la fecha de vencimiento', 'error'); return; }
  if (fechaVenc < fechaIngreso) { showToast('La fecha de vencimiento no puede ser anterior al ingreso', 'error'); return; }

  if (btn) btn.disabled = true;
  try {
    await apiFetch('/inventario/lotes', {
      method: 'POST',
      body: JSON.stringify({
        id_ingrediente: Number(idIngrediente),
        cantidad_actual: cantidad,
        fecha_ingreso: fechaIngreso,
        fecha_venc: fechaVenc,
        precio_compra_unitario: precio && parseFloat(precio) > 0 ? parseFloat(precio) : null,
        moneda,
      }),
    });
    closeView('view-register-lot');
    showToast('Lote registrado ✓ (trazabilidad FEFO)', 'success');
    renderInventory();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al registrar el lote', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- INGREDIENTE: detalle con lotes + ajuste FEFO ----------
async function openIngredienteDetail(id) {
  const ingId = Number(id);
  const title = document.getElementById('pq-ing-title');
  const sub = document.getElementById('pq-ing-sub');
  const body = document.getElementById('pq-ing-body');
  if (!body) return;
  body.innerHTML = getLoadingHTML();
  if (title) title.textContent = 'Ingrediente';
  if (sub) sub.textContent = 'Lotes disponibles y ajuste de stock (FEFO).';
  openSheet('sheet-ingrediente');

  try {
    const res = await apiFetch(`/inventario/ingredientes/${ingId}`);
    const ing = res?.data || {};
    const lotes = ing.LoteIngredientes || [];
    const canAdjust = esAdminODev();
    if (title) title.textContent = ing.nombre_ing || 'Ingrediente';
    if (sub) sub.textContent = `Stock actual: ${(ing.stock_actual ?? 0)} ${ing.unidad_medida || ''} · Mínimo: ${ing.stock_minimo ?? 0}`;

    body.innerHTML = lotes.length === 0
      ? getEmptyHTML('Sin lotes registrados. Usa "Agregar Lote".')
      : `
        <div style="font-weight:700;font-size:12px;text-transform:uppercase;color:var(--pq-on-surface-muted);margin-bottom:8px;">Lotes (procedimiento FEFO)</div>
        ${lotes.map(l => {
          const loteId = Number(l.id_lote);
          const cant = parseFloat(l.cantidad_actual || 0);
          const venc = l.fecha_venc ? String(l.fecha_venc).slice(0, 10) : '—';
          const dias = l.fecha_venc ? Math.ceil((new Date(l.fecha_venc) - new Date()) / 86400000) : null;
          const vencePronto = dias !== null && dias <= 7;
          const precio = l.precio_compra_unitario ? `${monedaFmt(l.precio_compra_unitario, l.moneda)}` : '—';
          return `
          <div style="padding:10px 12px;border-radius:12px;background:var(--pq-surface-1);margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;">
              <div>
                <div style="font-weight:600;font-size:13px;">Lote #${loteId} · ${cant} ${escapeHtml(ing.unidad_medida || '')}</div>
                <div style="font-size:11px;color:var(--pq-on-surface-muted);">Vence ${escapeHtml(venc)}${dias !== null ? ` · ${dias >= 0 ? dias + ' días' : 'VENCIDO'}` : ''} · ${escapeHtml(precio)}</div>
              </div>
              ${vencePronto ? `<span style="font-size:10px;font-weight:700;padding:3px 9px;border-radius:999px;color:${dias < 0 ? 'var(--pq-on-error-container)' : 'var(--pq-warn-text)'};background:${dias < 0 ? 'var(--pq-error-container)' : 'rgba(255,193,7,.18)'};">${dias < 0 ? 'VENCIDO' : 'PRÓXIMO A VENCER'}</span>` : ''}
            </div>
            ${canAdjust ? `
            <div style="display:flex;gap:8px;align-items:center;">
              <input type="number" min="0" step="0.01" placeholder="Cantidad real" aria-label="Cantidad real para lote ${loteId}"
                style="flex:1;padding:9px 10px;border:1px solid var(--pq-outline);border-radius:10px;background:var(--pq-surface);color:var(--pq-on-surface);font-size:12px;"
                id="ajuste-${loteId}">
              <button type="button" id="btn-ajuste-${loteId}" onclick="saveAjuste(${loteId}, ${ingId})"
                style="padding:9px 14px;border:0;border-radius:10px;background:#785900;color:#fff;font-weight:600;font-size:12px;cursor:pointer;white-space:nowrap;">Ajustar</button>
            </div>` : ''}
          </div>`;
        }).join('')}
    `;
  } catch (err) {
    body.innerHTML = getErrorHTML('No se pudo cargar el ingrediente.', `openIngredienteDetail(${ingId})`);
  }
}

function monedaFmt(v, moneda) {
  const num = parseFloat(v || 0);
  if (moneda === 'Bs') return `${num.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs.`;
  if (moneda === 'EUR') return `€ ${num.toFixed(2)}`;
  return `$ ${num.toFixed(2)}`;
}

async function saveAjuste(idLote, idIngrediente) {
  const loteId = Number(idLote);
  const ingId = Number(idIngrediente);
  const btn = document.getElementById(`btn-ajuste-${loteId}`);
  if (btn?.disabled) return;
  const input = document.getElementById(`ajuste-${loteId}`);
  const nuevaCantidad = input ? parseFloat(input.value) : NaN;
  if (isNaN(nuevaCantidad) || nuevaCantidad < 0) {
    showToast('Ingresa la cantidad real del lote', 'error');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch('/inventario/ajuste', {
      method: 'POST',
      body: JSON.stringify({ id_lote: loteId, nueva_cantidad: nuevaCantidad, motivo: 'Ajuste manual desde la web' }),
    });
    const anomalia = res?.data?.anomalia;
    if (anomalia) {
      showToast(`Ajustado, pero ojo: ${anomalia.mensaje}`, 'error');
    } else {
      showToast(`Lote #${loteId} ajustado a ${nuevaCantidad} ✓`, 'success');
    }
    openIngredienteDetail(ingId);
    renderInventory();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al ajustar el lote', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- RECETAS: verificar stock + simular costo ----------
async function toolReceta(id, tipo) {
  const rid = Number(id);
  const safeTipo = tipo === 'stock' ? 'stock' : 'costo';
  const title = document.getElementById('pq-tool-title');
  const sub = document.getElementById('pq-tool-sub');
  const body = document.getElementById('pq-tool-body');
  if (!body) return;
  openSheet('sheet-receta-tool');
  body.innerHTML = getLoadingHTML();

  try {
    if (safeTipo === 'stock') {
      if (title) title.textContent = 'Verificar Stock';
      if (sub) sub.textContent = '¿Ingredientes suficientes para producir esta receta?';
      const [detalleRes, recetaRes] = await Promise.all([
        apiFetch(`/recetas/${rid}/verificar-stock`),
        apiFetch(`/recetas/${rid}`).catch(() => null),
      ]);
      const nombreReceta = recetaRes?.data?.nombre_receta;
      if (nombreReceta && title) title.textContent = `Verificar Stock · ${nombreReceta}`;
      const mapaNombres = new Map(((recetaRes?.data?.RecetaIngredientes) || [])
        .map(ri => [ri.id_ingrediente, ri.Ingrediente?.nombre_ing || ri.Ingrediente?.nombre || null]));
      const d = detalleRes?.data || {};
      const detalles = d.detalles || [];
      if (detalles.length === 0) {
        body.innerHTML = getEmptyHTML('La receta no tiene ingredientes asociados.');
        return;
      }
      body.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;padding:10px 12px;border-radius:12px;background:${d.suficiente ? 'rgba(76,175,80,.14)' : 'var(--pq-error-container)'};">
          <span class="material-symbols-outlined" aria-hidden="true" style="color:${d.suficiente ? 'var(--pq-success-text)' : 'var(--pq-on-error-container)'};">${d.suficiente ? 'check_circle' : 'error'}</span>
          <span style="font-weight:700;font-size:13px;color:${d.suficiente ? 'var(--pq-success-text)' : 'var(--pq-on-error-container)'};">${d.suficiente ? 'Stock suficiente para producir' : 'Stock insuficiente'}</span>
        </div>
        ${detalles.map(x => {
          const ok = x.suficiente !== undefined ? x.suficiente : (parseFloat(x.disponible) >= parseFloat(x.requerido));
          const nombre = x.ingrediente || x.nombre_ing || x.Ingrediente?.nombre_ing || mapaNombres.get(x.id_ingrediente) || `Ingrediente #${Number(x.id_ingrediente)}`;
          return `
          <div style="display:flex;justify-content:space-between;padding:8px 12px;border-radius:10px;background:var(--pq-surface-1);margin-bottom:5px;font-size:12px;">
            <span style="font-weight:600;">${escapeHtml(nombre)}</span>
            <span style="color:${ok ? 'var(--pq-success-text)' : 'var(--pq-danger-text)'};">Requiere ${parseFloat(x.cantidad_requerida ?? x.requerido ?? 0)} · Dispone ${parseFloat(x.disponible ?? 0)}</span>
          </div>`;
        }).join('')}
      `;
    } else {
      if (title) title.textContent = 'Simular Costo';
      if (sub) sub.textContent = 'Calculadora de precios con la tasa BCV vigente.';
      const [costoRes] = await Promise.all([
        apiFetch(`/recetas/${rid}/simular-costo`),
        apiFetch(`/recetas/${rid}`).then(r => {
          const nm = r?.data?.nombre_receta;
          if (nm && title) title.textContent = `Simular Costo · ${nm}`;
        }).catch(() => {}),
      ]);
      const c = costoRes?.data || {};
      const cp = c.costoProduccion || {};
      const pm = c.precioMinimoRecomendado || {};
      const ps = c.precioSugerido || {};
      const fila = (label, usd, bs, strong) => `
        <div style="display:flex;justify-content:space-between;padding:${strong ? '10px' : '8px'} 12px;border-radius:10px;background:var(--pq-surface-1);margin-bottom:5px;font-size:${strong ? '13px' : '12px'};${strong ? 'font-weight:700;border:1px solid rgba(255,193,7,.35);' : ''}">
          <span>${escapeHtml(label)}</span>
          <span>$ ${parseFloat(usd ?? 0).toFixed(2)} · ${parseFloat(bs ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs.</span>
        </div>`;
      body.innerHTML = `
        ${fila('Costo de producción', cp.USD, cp.Bs)}
        ${fila('Precio mínimo (20% margen)', pm.USD, pm.Bs)}
        ${fila('Precio sugerido (35% margen)', ps.USD, ps.Bs, true)}
        <div style="font-size:11px;color:var(--pq-on-surface-muted);margin-top:8px;">Márgenes: mínimo ${escapeHtml(c.margenMinimo || '20%')} · sugerido ${escapeHtml(c.margenSugerido || '35%')}</div>
      `;
    }
  } catch (err) {
    body.innerHTML = getErrorHTML('No se pudo calcular la herramienta.', `toolReceta(${rid}, '${safeTipo}')`);
  }
}

// --- ORDERS ---
async function renderOrders() {
  const container = document.getElementById('orders-list');
  if (!container) return;

  container.innerHTML = getLoadingHTML();

  try {
    let url = '/pedidos?limit=200';
    if (activeOrderFilter !== 'all') {
      const filterMap = {
        'pending': 'Por Preparar',
        'production': 'En Cocina',
        'done': 'Listo'
      };
      if (filterMap[activeOrderFilter]) {
        url += `&estado_entrega=${encodeURIComponent(filterMap[activeOrderFilter])}`;
      }
    }

    const res = await apiFetch(url);
    let orders = res.data && res.data.pedidos ? res.data.pedidos : [];
    // Órdenes: solo pendientes (sin entregados, que van al historial de Reportes).
    orders = orders.filter(o => o.estado_entrega !== 'Entregado');

    const searchVal = document.getElementById('orders-search') ? document.getElementById('orders-search').value.trim().toLowerCase() : '';
    if (searchVal) {
      orders = orders.filter(o => {
        const clientName = o.Cliente ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.toLowerCase() : '';
        const orderId = String(o.id_pedido || o.id);
        const fechaStr = String(o.fecha_entrega || o.fecha_pedido || '').toLowerCase();
        return orderId.includes(searchVal) || clientName.includes(searchVal) || fechaStr.includes(searchVal);
      });
    }

    if (orders.length === 0) {
      container.innerHTML = getEmptyHTML('No hay órdenes pendientes.');
      return;
    }

    const statusMap = {
      'Por Preparar': { label: 'Por Preparar', class: 'bg-[#FFF8E1] text-primary', border: 'border-orange-400' },
      'En Cocina': { label: 'En Cocina', class: 'bg-blue-50 text-blue-600', border: 'border-blue-400' },
      'Listo': { label: 'Listo', class: 'bg-tertiary-container/20 text-tertiary', border: 'border-tertiary-container' },
      'Entregado': { label: 'Entregado', class: 'bg-gray-100 text-gray-600', border: 'border-gray-400' }
    };

    container.innerHTML = orders.map(o => {
      const oid = Number(o.id_pedido || o.id);
      const clientName = o.Cliente ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim() : 'Sin cliente';
      const statusConfig = statusMap[o.estado_entrega] || { label: o.estado_entrega || '—', class: 'bg-gray-100 text-gray-600', border: 'border-gray-300' };
      const fecha = o.fecha_pedido ? new Date(o.fecha_pedido).toLocaleDateString('es-VE') : '—';
      const total = fmtMoneyHTML(o.costo_total);

      return `
        <div class="bg-surface-container-lowest p-3 rounded-xl card-shadow border-l-3 ${statusConfig.border}">
          <div class="flex justify-between items-start mb-2">
            <div class="flex items-center gap-1.5">
              <span class="font-label-bold text-sm text-on-surface">#${oid}</span>
              <span class="${statusConfig.class} px-2 py-0.5 rounded-lg text-xs font-label-bold flex items-center gap-1">
                ${escapeHtml(statusConfig.label)}
              </span>
            </div>
            <span class="text-primary font-title-sm text-sm">${total}</span>
          </div>
          <div class="grid grid-cols-2 gap-y-0.5 text-xs text-on-surface-variant mb-2">
            <span class="font-label-bold">Cliente:</span><span>${escapeHtml(clientName)}</span>
            <span class="font-label-bold">Fecha:</span><span>${escapeHtml(fecha)}</span>
            <span class="font-label-bold">Pago:</span><span>${escapeHtml(o.estado_pago || 'Pendiente')}</span>
          </div>
          <button type="button" class="w-full flex items-center justify-between text-primary font-button-text py-2 border-t border-surface-variant mt-1.5 group text-sm" onclick="showOrderDetailBackend(${oid})">
            Ver Detalle <span class="material-symbols-outlined group-hover:translate-x-1 transition-transform text-sm" aria-hidden="true">arrow_forward</span>
          </button>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = getErrorHTML('Error al obtener órdenes desde el backend.', 'renderOrders()');
  }
}

function puedeAvanzarPedido(estadoActual, siguienteEstado) {
  if (esAdminODev()) return true;
  if (hasRole('cocinero')) {
    return (estadoActual === 'Por Preparar' && siguienteEstado === 'En Cocina') ||
      (estadoActual === 'En Cocina' && siguienteEstado === 'Listo');
  }
  if (hasRole('vendedor')) {
    return estadoActual === 'Listo' && siguienteEstado === 'Entregado';
  }
  return false;
}

function puedeCobrarPedido() {
  return hasRole('admin', 'desarrollador', 'vendedor');
}

async function showOrderDetailBackend(orderId) {
  const oid = Number(orderId);
  const body = document.getElementById('order-detail-body');
  if (!body) return;
  body.innerHTML = getLoadingHTML();
  openView('view-order-detail');
  try {
    const res = await apiFetch(`/pedidos/${oid}`);
    const o = res?.data || {};
    const pid = Number(o.id_pedido || oid);
    const client = o.Cliente || {};
    const clientName = `${client.nombre || ''} ${client.apellido || ''}`.trim() || 'Cliente general';
    const detalles = o.DetallePedidos || o.detalle || [];
    const lineas = detalles.map(d => {
      const precio = d.precio_unitario != null ? parseFloat(d.precio_unitario) : 0;
      const cant = parseFloat(d.cantidad || 0);
      const sub = precio * cant;
      return `<tr>
        <td class="px-3 py-2"><div class="flex items-center gap-2"><span class="material-symbols-outlined text-sm" aria-hidden="true">cake</span> ${escapeHtml(d.Receta?.nombre_receta || `Receta #${Number(d.id_receta)}`)}</div></td>
        <td class="px-3 py-2 text-center">${cant}</td>
        <td class="px-3 py-2 text-right font-semibold">${fmtMoneyHTML(sub)}</td>
      </tr>`;
    }).join('');
    const estadoBadge = (txt, clase) => `<span class="${clase} px-2 py-0.5 rounded-full font-label-bold text-xs">${escapeHtml(txt)}</span>`;
    const seguimiento = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'];
    const idx = seguimiento.indexOf(o.estado_entrega);
    const nextEstado = idx >= 0 && idx < seguimiento.length - 1 ? seguimiento[idx + 1] : null;
    const canAdvance = nextEstado && puedeAvanzarPedido(o.estado_entrega, nextEstado);
    const esPagado = o.estado_pago === 'Pagado';
    const canPay = !esPagado && puedeCobrarPedido();
    const costoTotalNum = parseFloat(o.costo_total || 0);

    body.innerHTML = `
      <div class="flex justify-between items-start gap-2">
        <div>
          <h2 class="font-headline-md text-lg">Pedido #${pid}</h2>
          <p class="font-body-sm text-xs text-on-surface-variant">Creado: ${escapeHtml(o.createdAt ? new Date(o.createdAt).toLocaleDateString('es-VE') : '—')} · Entrega: ${escapeHtml(o.fecha_entrega ? String(o.fecha_entrega).slice(0, 10) : '—')}</p>
        </div>
        ${estadoBadge(o.estado_entrega || '—', 'bg-[#FFF8E1] text-primary')}
      </div>
      <div class="bg-surface-container-lowest rounded-xl card-shadow p-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="flex gap-3"><div class="w-8 h-8 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container"><span class="material-symbols-outlined text-sm" aria-hidden="true">person</span></div>
          <div><p class="font-label-bold text-xs text-on-surface-variant">Cliente</p><p class="font-body-md text-sm font-semibold">${escapeHtml(clientName)}</p><p class="font-body-sm text-xs text-on-surface-variant">${escapeHtml(client.cedula || '')}</p></div></div>
          <div class="flex gap-3"><div class="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed"><span class="material-symbols-outlined text-sm" aria-hidden="true">payments</span></div>
          <div><p class="font-label-bold text-xs text-on-surface-variant">Estado de pago</p><p class="font-body-md text-sm font-semibold ${esPagado ? 'text-tertiary' : 'text-error'}">${escapeHtml(o.estado_pago || 'Pendiente')}</p><p class="font-body-sm text-xs text-on-surface-variant">Abonado: ${fmtMoneyHTML(o.monto_abonado)}</p></div></div>
        </div>
      </div>
      <div class="bg-surface-container-lowest rounded-xl card-shadow overflow-hidden">
        <div class="p-4 border-b border-surface-variant"><h3 class="font-title-sm text-sm">Recetas del Pedido</h3></div>
        <div class="overflow-x-auto"><table class="w-full text-left border-collapse text-sm">
          <thead class="bg-surface-container-low"><tr><th class="px-3 py-2 font-label-bold text-on-surface-variant">Receta</th><th class="px-3 py-2 font-label-bold text-on-surface-variant text-center">Cant.</th><th class="px-3 py-2 font-label-bold text-on-surface-variant text-right">Subtotal</th></tr></thead>
          <tbody>${lineas}</tbody>
        </table></div>
        <div class="p-4 pt-2 border-t border-surface-variant flex justify-between items-center">
          <span class="font-title-sm text-sm">Total</span>
          <span class="font-display-lg text-lg font-bold" style="color:var(--pq-accent-text);">${fmtMoneyHTML(costoTotalNum)}</span>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        ${canAdvance ? `<button type="button" class="bg-primary-container text-on-primary-container h-[44px] px-4 rounded-xl font-button-text text-button-text flex items-center gap-1 text-sm active:scale-95 transition-all" data-pedido-id="${pid}" data-next-estado="${escapeHtml(nextEstado)}" onclick="patchPedido(${pid}, { estado_entrega: this.dataset.nextEstado }, this)"><span class="material-symbols-outlined text-sm" aria-hidden="true">sync_alt</span> Pasar a ${escapeHtml(nextEstado)}</button>` : ''}
        ${canPay ? `<button type="button" class="bg-tertiary text-on-tertiary h-[44px] px-4 rounded-xl font-button-text text-button-text flex items-center gap-1 text-sm active:scale-95 transition-all" onclick="patchPedido(${pid}, { estado_pago: 'Pagado', monto_abonado: ${costoTotalNum} }, this)"><span class="material-symbols-outlined text-sm" aria-hidden="true">done_all</span> Marcar Pagado</button>` : ''}
      </div>
    `;
  } catch (err) {
    body.innerHTML = getErrorHTML('Error al cargar el pedido.', `showOrderDetailBackend(${oid})`);
  }
}

async function patchPedido(id, cambios, btn = null) {
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try {
    await apiFetch(`/pedidos/${Number(id)}/estado`, { method: 'PATCH', body: JSON.stringify(cambios) });
    showToast('Pedido actualizado ✓', 'success');
    showOrderDetailBackend(Number(id));
    renderOrders();
    renderDashboard();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al actualizar el pedido', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- NUEVO PEDIDO (multi-receta, validación de stock real) ----------
let PQ_PEDIDO = { cliente: null, lineas: {} }; // lineas: id_receta → { nombre, cantidad, precio }

async function openSelectClient() {
  openView('view-select-client');
  renderSelectClientList();
}

async function renderSelectClientList() {
  const container = document.getElementById('client-select-list');
  if (!container) return;
  container.innerHTML = getLoadingHTML();
  try {
    const res = await apiFetch('/clientes?limit=100');
    let clientes = Array.isArray(res?.data) ? res.data : (res?.data?.clientes || []);
    PQ_CLIENTES_CACHE = clientes;
    const q = (document.getElementById('select-client-search')?.value || '').trim().toLowerCase();
    if (q) {
      clientes = clientes.filter(c =>
        `${c.nombre || ''} ${c.apellido || ''}`.toLowerCase().includes(q) ||
        (c.cedula || '').toLowerCase().includes(q) ||
        (c.telefono || '').toLowerCase().includes(q));
    }
    if (clientes.length === 0) {
      container.innerHTML = getEmptyHTML('No hay clientes que coincidan.');
      return;
    }
    container.innerHTML = clientes.map(c => {
      const cid = Number(c.id_cliente);
      const nombre = `${c.nombre || ''} ${c.apellido || ''}`.trim();
      const iniciales = (c.nombre || '?').slice(0, 1).toUpperCase() + (c.apellido || '').slice(0, 1).toUpperCase();
      return `
      <button type="button" class="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-surface-container transition-colors cursor-pointer" onclick="selCliente(${cid})">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-full bg-primary-container flex items-center justify-center font-title-sm text-sm text-on-primary-container">${escapeHtml(iniciales)}</div>
          <div><h3 class="font-label-bold text-sm text-on-surface">${escapeHtml(nombre)}</h3><p class="font-body-sm text-xs text-on-surface-variant">${escapeHtml(c.cedula || '—')} • ${escapeHtml(c.telefono || '—')}</p></div>
        </div>
        <span class="material-symbols-outlined text-xs text-outline-variant" aria-hidden="true">chevron_right</span>
      </button>`;
    }).join('');
  } catch (err) {
    container.innerHTML = getErrorHTML('No se pudieron cargar los clientes.', 'openSelectClient()');
  }
}

function startOrderForClient(clienteObj) {
  const c = clienteObj || {};
  PQ_PEDIDO = { cliente: c, lineas: {} };
  const label = document.getElementById('new-order-client');
  if (label) {
    const fullName = `${c.nombre || ''} ${c.apellido || ''}`.trim();
    label.textContent = `Cliente: ${fullName || '#' + (c.id_cliente || '—')}`;
  }
  const pagoSel = document.getElementById('new-order-pago');
  if (pagoSel) pagoSel.value = 'Pendiente';
  const abonoEl = document.getElementById('new-order-abono');
  if (abonoEl) abonoEl.value = '';
  toggleNewOrderAbono();
  openView('view-new-order');
  cargarRecetasPedido();
}

function selCliente(id) {
  const cid = Number(id);
  const cached = PQ_CLIENTES_CACHE.find(x => Number(x.id_cliente) === cid);
  if (cached) {
    startOrderForClient(cached);
    return;
  }
  apiFetch(`/clientes/${cid}`).then(res => {
    startOrderForClient(res?.data || { id_cliente: cid });
  }).catch(() => {
    startOrderForClient({ id_cliente: cid });
  });
}

function toggleNewOrderAbono() {
  const pago = document.getElementById('new-order-pago')?.value;
  const wrap = document.getElementById('new-order-abono-wrap');
  if (wrap) wrap.classList.toggle('hidden', pago !== 'Abonado');
}

async function cargarRecetasPedido() {
  const container = document.getElementById('new-order-recetas');
  if (!container) return;
  container.innerHTML = getLoadingHTML();
  try {
    const res = await apiFetch('/recetas?limit=50');
    const recetas = Array.isArray(res?.data) ? res.data : (res?.data?.recetas || res?.data?.items || []);
    if (recetas.length === 0) {
      container.innerHTML = getEmptyHTML('No hay productos registrados. Crea uno en "Productos".');
      return;
    }
    // fecha de entrega por defecto: mañana
    const manana = fechaLocalYMD(new Date(Date.now() + 86400000));
    const dateEl = document.getElementById('new-order-date');
    if (dateEl && !dateEl.value) dateEl.value = manana;

    PQ_PEDIDO.lineas = {};
    container.innerHTML = recetas.map((r) => {
      const rid = Number(r.id_receta);
      const rName = escapeHtml(r.nombre_receta);
      // Precio de referencia del producto (costo neto, calculado o manual).
      const precio = r.precio_sugerido != null ? parseFloat(r.precio_sugerido) : null;
      const ingCount = r.RecetaIngredientes?.length ?? 0;
      return `
      <div class="product-card bg-surface-container-lowest rounded-xl p-3 card-shadow flex gap-3 items-center" data-receta="${rid}" data-precio="${precio != null ? precio : ''}">
        <div class="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 bg-surface-container flex items-center justify-center"><span class="material-symbols-outlined text-4xl text-primary" aria-hidden="true">cake</span></div>
        <div class="flex-grow" style="min-width:0;">
          <h3 class="font-title-sm text-sm text-on-surface">${rName}</h3>
          <div class="flex items-center gap-1 mt-0.5 flex-wrap">
            <span class="px-2 py-0.5 bg-surface-container rounded-full text-[11px] text-on-surface-variant ${ingCount === 0 ? 'text-error bg-error-container' : ''}" ${ingCount === 0 ? 'title="Receta sin ingredientes: no podrá pasar a En Cocina"' : ''}>${ingCount === 0 ? '⚠ sin ingredientes' : `${ingCount} ingred.`}</span>
            <span class="font-label-bold text-primary text-sm">${precio != null ? fmtMoneyHTML(precio) : 'sin precio'}</span>
          </div>
        </div>
        <div class="flex flex-col items-center bg-surface-container-low rounded-xl p-1 gap-1">
          <button type="button" class="stepper-btn w-9 h-9 flex items-center justify-center rounded-lg text-primary hover:bg-primary-container/20" onclick="pedirLinea(${rid}, 1)" aria-label="Aumentar cantidad de ${rName}"><span class="material-symbols-outlined text-base" aria-hidden="true">add_circle</span></button>
          <span class="font-label-bold py-0.5 text-sm" id="lineacant-${rid}">0</span>
          <button type="button" class="stepper-btn w-9 h-9 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-high" onclick="pedirLinea(${rid}, -1)" aria-label="Disminuir cantidad de ${rName}"><span class="material-symbols-outlined text-base" aria-hidden="true">do_not_disturb_on</span></button>
        </div>
      </div>`;
    }).join('');

    updPedidoFooter();
  } catch (err) {
    container.innerHTML = getErrorHTML('No se pudieron cargar las recetas.', 'cargarRecetasPedido()');
  }
}

function pedirLinea(id, delta) {
  const rid = Number(id);
  const line = PQ_PEDIDO.lineas[rid] || { cantidad: 0 };
  let c = (line.cantidad || 0) + delta;
  if (c < 0) c = 0;
  const card = document.querySelector(`#new-order-recetas [data-receta="${rid}"]`);
  PQ_PEDIDO.lineas[rid] = {
    nombre: card?.querySelector('h3')?.textContent || `Receta ${rid}`,
    cantidad: c,
    precio: parseFloat(card?.dataset.precio) || 0,
  };
  const el = document.getElementById(`lineacant-${rid}`);
  if (el) el.textContent = c;
  updPedidoFooter();
}

function updPedidoFooter() {
  const total = Object.values(PQ_PEDIDO.lineas).reduce((s, l) => s + l.cantidad * (l.precio || 0), 0);
  const el = document.getElementById('new-order-total');
  if (el) el.innerHTML = fmtMoneyHTML(total);
}

// Valida stock multi-receta en el backend (acumulando ingredientes compartidos);
// si el endpoint aún no existe (404), cae a acumulación fail-closed en cliente.
async function validarStockMultiReceta(detalles) {
  try {
    const res = await apiFetch('/pedidos/validar-stock', {
      method: 'POST',
      body: JSON.stringify({ detalles, items: detalles }),
    });
    const d = res?.data || {};
    const lista = Array.isArray(d.faltantes)
      ? d.faltantes
      : (Array.isArray(d.detalles) ? d.detalles.filter(x => x.suficiente === false || parseFloat(x.requerido ?? x.cantidad_requerida ?? 0) > parseFloat(x.disponible ?? 0)) : []);
    if (d.suficiente === false || lista.length > 0) {
      return lista.map(x => ({
        ingrediente: x.ingrediente || x.nombre_ing || `Ingrediente #${Number(x.id_ingrediente) || '?'}`,
        receta: Array.isArray(x.recetas) ? x.recetas.join(', ') : (x.receta || 'pedido acumulado'),
        disponible: parseFloat(x.disponible ?? 0),
        requerido: parseFloat(x.requerido ?? x.cantidad_requerida ?? 0),
      }));
    }
    return [];
  } catch (err) {
    // Solo usar fallback local si el servidor no expone /pedidos/validar-stock (404).
    // Cualquier otro fallo (500, red, 403) es FAIL-CLOSED.
    if (err.status !== 404) throw err;

    const checks = await Promise.all(detalles.map(d =>
      apiFetch(`/recetas/${d.id_receta}/verificar-stock`).then(chk => ({
        chk,
        cantidad: d.cantidad,
        nombre: PQ_PEDIDO.lineas[d.id_receta]?.nombre || `Receta ${d.id_receta}`,
      }))
    ));
    // Acumular requerimientos por id_ingrediente entre todas las recetas del pedido
    const acumulado = new Map();
    for (const { chk, cantidad, nombre } of checks) {
      const dets = chk?.data?.detalles || [];
      for (const x of dets) {
        const key = x.id_ingrediente ?? x.ingrediente;
        const reqPorcion = parseFloat(x.requerido ?? x.cantidad_requerida ?? 0);
        const prev = acumulado.get(key) || {
          ingrediente: x.ingrediente || x.nombre_ing || `Ingrediente #${Number(x.id_ingrediente) || '?'}`,
          recetas: [],
          disponible: parseFloat(x.disponible ?? 0),
          requerido: 0,
        };
        prev.requerido += cantidad * reqPorcion;
        if (!prev.recetas.includes(nombre)) prev.recetas.push(nombre);
        acumulado.set(key, prev);
      }
    }
    return Array.from(acumulado.values())
      .filter(x => x.requerido > x.disponible)
      .map(x => ({
        ingrediente: x.ingrediente,
        receta: x.recetas.join(', '),
        disponible: x.disponible,
        requerido: Math.round(x.requerido * 1000) / 1000,
      }));
  }
}

async function submitNewOrder() {
  const btn = document.getElementById('btn-submit-new-order');
  if (btn?.disabled) return;
  const cliente = PQ_PEDIDO.cliente;
  if (!cliente?.id_cliente) { showToast('Selecciona un cliente primero', 'error'); return; }
  const fechaEntrega = document.getElementById('new-order-date')?.value;
  if (!fechaEntrega) { showToast('Indica la fecha de entrega', 'error'); return; }
  const detalles = Object.entries(PQ_PEDIDO.lineas)
    .filter(([, l]) => l.cantidad > 0)
    .map(([id, l]) => ({ id_receta: Number(id), cantidad: l.cantidad, precio_unitario: l.precio }));

  if (detalles.length === 0) { showToast('Agrega al menos una receta', 'error'); return; }

  const rawPago = document.getElementById('new-order-pago')?.value || 'Pendiente';
  const estadoPago = ['Pendiente', 'Abonado', 'Pagado'].includes(rawPago) ? rawPago : 'Pendiente';
  const totalPedido = detalles.reduce((s, d) => s + d.cantidad * d.precio_unitario, 0);

  let montoAbonado = 0;
  if (estadoPago === 'Pagado') {
    montoAbonado = totalPedido;
  } else if (estadoPago === 'Abonado') {
    const abonoInput = parseFloat(document.getElementById('new-order-abono')?.value);
    if (!Number.isFinite(abonoInput) || abonoInput <= 0) {
      showToast('Ingresa un monto abonado mayor a 0', 'error');
      return;
    }
    if (totalPedido > 0 && abonoInput > totalPedido) {
      showToast('El abono no puede superar el total del pedido', 'error');
      return;
    }
    montoAbonado = abonoInput;
  }

  if (btn) btn.disabled = true;
  showToast('Verificando stock con FIFO…', 'info');

  try {
    const faltantes = await validarStockMultiReceta(detalles);
    if (faltantes.length > 0) {
      const listEl = document.getElementById('stock-error-list');
      if (listEl) {
        listEl.innerHTML = `<ul>${faltantes.map(d => `
          <li class="flex items-start gap-2 mb-2"><span class="material-symbols-outlined text-error text-sm" aria-hidden="true">remove_shopping_cart</span>
          <div class="text-sm"><span class="font-label-bold text-on-surface">${escapeHtml(d.ingrediente)}</span> <span class="text-on-surface-variant text-xs">(para ${escapeHtml(d.receta)})</span><br>
          <span class="text-on-surface-variant">Disponible: <span class="text-error font-semibold">${parseFloat(d.disponible)}</span></span>
          <span class="text-on-surface-variant mx-1">•</span>
          <span class="text-on-surface-variant">Requerido: <span class="text-primary font-semibold">${parseFloat(d.requerido)}</span></span></div></li>`).join('')}</ul>`;
      }
      openView('view-stock-error');
      return;
    }

    const res = await apiFetch('/pedidos', {
      method: 'POST',
      body: JSON.stringify({
        id_cliente: Number(cliente.id_cliente),
        fecha_entrega: fechaEntrega,
        estado_pago: estadoPago,
        monto_abonado: montoAbonado,
        detalles,
      }),
    });
    const pedido = res?.data || {};
    // tarjeta de éxito real
    const idEl = document.getElementById('success-pedido-id');
    if (idEl) idEl.textContent = `PEDIDO #${pedido.id_pedido ?? '—'}`;
    const estEl = document.getElementById('success-pedido-estado');
    if (estEl) estEl.textContent = pedido.estado_entrega || 'Por Preparar';
    const linEl = document.getElementById('success-pedido-lineas');
    if (linEl) linEl.innerHTML = detalles.map(d => `
      <div class="flex items-center gap-2"><span class="material-symbols-outlined text-primary text-sm" aria-hidden="true">cake</span>
      <span class="font-body-md text-sm">${d.cantidad} × ${escapeHtml(PQ_PEDIDO.lineas[d.id_receta]?.nombre || `Receta ${d.id_receta}`)}</span></div>`).join('');
    openView('view-order-success');
    PJ_resetPedido();
    renderOrders();
    renderDashboard();
    showToast('Pedido registrado ✓', 'success');
  } catch (err) {
    showToast(err.message || 'No se pudo validar el stock ni crear el pedido', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function PJ_resetPedido() {
  PQ_PEDIDO = { cliente: null, lineas: {} };
}

// ---------- COMPRAS: completar lista → genera lotes (RF-02) ----------
async function completarLista(idLista) {
  if (!esAdminODev()) {
    showToast('No tienes permisos para completar listas de compra.', 'error');
    return;
  }
  if (!confirm('¿Completar la lista y generar los lotes en inventario?')) return;
  try {
    await apiFetch(`/compras/listas/${Number(idLista)}/completar`, { method: 'PATCH', body: JSON.stringify({}) });
    showToast(`Lista #${Number(idLista)} completada ✓ lotes creados`, 'success');
    openAuthedModule('compras');
    renderInventory();
    checkAlertBadgesOnLoad();
  } catch (err) {
    showToast(err.message || 'Error al completar la lista', 'error');
  }
}

// --- CLIENTS ---
async function renderClients() {
  const container = document.getElementById('clients-list');
  if (!container) return;

  container.innerHTML = getLoadingHTML();

  const searchVal = document.getElementById('clients-search') ? document.getElementById('clients-search').value.trim() : '';

  try {
    let url = '/clientes?limit=100';
    if (searchVal) url += `&search=${encodeURIComponent(searchVal)}`;

    const res = await apiFetch(url);
    const clients = res.data && res.data.clientes ? res.data.clientes : [];
    if (!searchVal) PQ_CLIENTES_CACHE = clients;

    if (clients.length === 0) {
      container.innerHTML = getEmptyHTML('No se encontraron clientes.');
      return;
    }

    container.innerHTML = clients.map(c => {
      const cid = Number(c.id_cliente);
      const name = `${c.nombre || ''} ${c.apellido || ''}`.trim();
      const initial = name ? name.charAt(0).toUpperCase() : 'C';
      const phone = c.telefono || 'Sin teléfono';
      const cedula = c.cedula ? `C.I. ${c.cedula}` : '';

      return `
        <div class="bg-surface-container-lowest p-3 rounded-xl card-shadow flex items-center justify-between group active:scale-[0.99] transition-transform">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-full bg-[#FFC107] flex items-center justify-center text-on-primary-container font-bold text-sm shrink-0">${escapeHtml(initial)}</div>
            <div class="min-w-0">
              <h3 class="font-title-sm text-sm font-semibold text-on-surface truncate">${escapeHtml(name)}</h3>
              <p class="text-xs text-[#757575] flex items-center gap-1"><span class="material-symbols-outlined text-sm" aria-hidden="true">call</span> ${escapeHtml(phone)}</p>
              ${cedula ? `<p class="text-[11px] font-medium text-primary bg-[#FFF8E1] px-2 py-0.5 rounded-full inline-block">${escapeHtml(cedula)}</p>` : ''}
            </div>
          </div>
          <button type="button" class="w-10 h-10 rounded-full flex items-center justify-center text-primary hover:bg-secondary-container transition-colors shrink-0" onclick="showClientHistoryBackend(${cid})" aria-label="Ver historial de ${escapeHtml(name)}">
            <span class="material-symbols-outlined text-sm" aria-hidden="true">arrow_forward_ios</span>
          </button>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = getErrorHTML('Error al cargar la lista de clientes.', 'renderClients()');
  }
}

async function saveNewClient() {
  const btn = document.getElementById('cli-save-btn');
  if (btn?.disabled) return;

  const nombre = document.getElementById('cli-nombre')?.value.trim() || '';
  const apellido = document.getElementById('cli-apellido')?.value.trim() || '';
  const cedula = document.getElementById('cli-cedula')?.value.trim() || '';
  const telefono = document.getElementById('cli-telefono')?.value.trim() || null;
  const direccion = document.getElementById('cli-direccion')?.value.trim() || null;

  const errEl = document.getElementById('cli-cedula-error');
  const errTxt = document.getElementById('cli-cedula-error-text');
  const cedInput = document.getElementById('cli-cedula');
  if (errEl) errEl.classList.add('hidden');
  if (cedInput) cedInput.classList.remove('border-error', 'text-error');

  if (!nombre || !apellido || !cedula) {
    showToast('Nombre, apellido y cédula son obligatorios', 'error');
    return;
  }

  if (btn) btn.disabled = true;
  try {
    const res = await apiFetch('/clientes', {
      method: 'POST',
      body: JSON.stringify({ nombre, apellido, cedula, telefono, direccion }),
    });
    const nuevo = res?.data || null;
    closeView('view-register-client');
    showToast('Cliente registrado ✓', 'success');
    renderClients();
    if (registerClientFromOrder && nuevo?.id_cliente) {
      registerClientFromOrder = false;
      startOrderForClient(nuevo);
    } else if (registerClientFromOrder) {
      registerClientFromOrder = false;
      openSelectClient();
    }
  } catch (err) {
    const msg = err.message || 'No se pudo registrar el cliente';
    if (err.status === 400 || err.status === 409) {
      if (msg.toLowerCase().includes('cédula') || msg.toLowerCase().includes('cedula')) {
        if (errTxt) errTxt.textContent = msg;
        if (errEl) errEl.classList.remove('hidden');
        if (cedInput) cedInput.classList.add('border-error', 'text-error');
      }
    }
    showToast(msg, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function showClientHistoryBackend(clientId) {
  const cid = Number(clientId);
  const body = document.getElementById('client-history-body');
  if (!body) return;
  body.innerHTML = getLoadingHTML();
  openView('view-client-history');

  try {
    const [cliRes, histRes] = await Promise.all([
      apiFetch(`/clientes/${cid}`),
      apiFetch(`/clientes/${cid}/historial`),
    ]);
    const c = cliRes?.data || {};
    const pedidos = Array.isArray(histRes?.data) ? histRes.data : [];
    const fullName = `${c.nombre || ''} ${c.apellido || ''}`.trim() || `Cliente #${cid}`;
    const inicial = fullName.charAt(0).toUpperCase() || 'C';
    const totalGastado = pedidos.reduce((sum, p) => sum + (parseFloat(p.costo_total) || 0), 0);

    // Calcular producto favorito si el backend incluye DetallePedidos + Receta
    const conteoRecetas = new Map();
    for (const p of pedidos) {
      const dets = Array.isArray(p.DetallePedidos) ? p.DetallePedidos : [];
      for (const d of dets) {
        const nm = d.Receta?.nombre_receta;
        if (nm) conteoRecetas.set(nm, (conteoRecetas.get(nm) || 0) + (parseFloat(d.cantidad) || 1));
      }
    }
    const favorito = Array.from(conteoRecetas.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    const ultimaFecha = pedidos[0]?.fecha_pedido
      ? new Date(pedidos[0].fecha_pedido).toLocaleDateString('es-VE')
      : (pedidos[0]?.createdAt ? new Date(pedidos[0].createdAt).toLocaleDateString('es-VE') : '—');

    body.innerHTML = `
      <div class="bg-surface-container-lowest rounded-xl p-4 card-shadow flex flex-col md:flex-row items-center md:items-start gap-4">
        <div class="w-20 h-20 rounded-full bg-primary-container flex items-center justify-center text-on-primary-container font-display-lg text-2xl border-4 border-white shadow-md shrink-0">${escapeHtml(inicial)}</div>
        <div class="flex-1 text-center md:text-left min-w-0">
          <h2 class="font-headline-md text-lg text-on-surface">${escapeHtml(fullName)}</h2>
          <div class="flex flex-col md:flex-row md:flex-wrap md:items-center gap-1.5 text-on-surface-variant font-body-sm text-xs mt-1">
            <div class="flex items-center gap-1 justify-center md:justify-start"><span class="material-symbols-outlined text-sm" aria-hidden="true">phone</span> ${escapeHtml(c.telefono || 'Sin teléfono')}</div>
            <div class="flex items-center gap-1 justify-center md:justify-start"><span class="material-symbols-outlined text-sm" aria-hidden="true">location_on</span> ${escapeHtml(c.direccion || 'Sin dirección')}</div>
            <div class="flex items-center gap-1 justify-center md:justify-start"><span class="material-symbols-outlined text-sm" aria-hidden="true">badge</span> C.I. ${escapeHtml(c.cedula || '—')}</div>
          </div>
          <button type="button" class="mt-3 h-[40px] bg-primary-container text-on-primary-container px-4 rounded-xl font-button-text text-button-text inline-flex items-center gap-1 text-sm shadow-sm hover:brightness-95 active:scale-95 transition-all" id="btn-client-new-order"><span class="material-symbols-outlined text-sm" aria-hidden="true">add</span> Nuevo Pedido</button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-surface-container-low p-3 rounded-xl card-shadow"><p class="text-on-surface-variant text-xs font-label-bold uppercase">Total Pedidos</p><p class="text-headline-md text-lg text-primary font-bold">${pedidos.length}</p></div>
        <div class="bg-surface-container-low p-3 rounded-xl card-shadow"><p class="text-on-surface-variant text-xs font-label-bold uppercase">Total Gastado</p><p class="text-headline-md text-lg text-primary font-bold">${fmtMoneyHTML(totalGastado)}</p></div>
        <div class="bg-surface-container-low p-3 rounded-xl card-shadow"><p class="text-on-surface-variant text-xs font-label-bold uppercase">Producto Favorito</p><p class="text-title-sm text-sm text-on-surface truncate">${escapeHtml(favorito)}</p></div>
        <div class="bg-surface-container-low p-3 rounded-xl card-shadow"><p class="text-on-surface-variant text-xs font-label-bold uppercase">Última Compra</p><p class="text-title-sm text-sm text-on-surface">${escapeHtml(ultimaFecha)}</p></div>
      </div>
      <div class="bg-surface-container-lowest rounded-xl card-shadow overflow-hidden">
        <div class="px-3 py-2 bg-surface-container-high/30 border-b border-outline-variant/10"><h3 class="font-title-sm text-sm text-on-surface">Historial de Pedidos</h3></div>
        ${pedidos.length === 0
          ? `<div class="p-4 text-center text-xs text-on-surface-variant">Este cliente aún no tiene pedidos registrados.</div>`
          : `<div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-sm">
                <thead><tr class="bg-surface-container-low"><th class="px-3 py-2 font-label-bold text-on-surface-variant"># Pedido</th><th class="px-3 py-2 font-label-bold text-on-surface-variant">Fecha</th><th class="px-3 py-2 font-label-bold text-on-surface-variant">Total</th><th class="px-3 py-2 font-label-bold text-on-surface-variant text-right">Estado</th></tr></thead>
                <tbody>
                  ${pedidos.map(p => {
                    const pid = Number(p.id_pedido);
                    const f = p.fecha_pedido ? new Date(p.fecha_pedido).toLocaleDateString('es-VE') : (p.createdAt ? new Date(p.createdAt).toLocaleDateString('es-VE') : '—');
                    return `<tr>
                      <td class="px-3 py-2 font-label-bold"><button type="button" class="text-primary hover:underline" onclick="showOrderDetailBackend(${pid})">#${pid}</button></td>
                      <td class="px-3 py-2">${escapeHtml(f)}</td>
                      <td class="px-3 py-2 font-semibold">${fmtMoneyHTML(p.costo_total)}</td>
                      <td class="px-3 py-2 text-right"><span class="bg-surface-container-high text-on-surface px-2 py-0.5 rounded-full text-xs font-label-bold">${escapeHtml(p.estado_entrega || '—')}</span></td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>`}
      </div>
    `;

    const newOrdBtn = document.getElementById('btn-client-new-order');
    if (newOrdBtn) newOrdBtn.onclick = () => startOrderForClient(c);
  } catch (err) {
    body.innerHTML = getErrorHTML('No se pudo cargar el historial del cliente.', `showClientHistoryBackend(${cid})`);
  }
}

// --- PROFILE ---
async function renderProfile() {
  const nombreEl = document.querySelector('.profile-name');
  const rolEl = document.querySelector('.profile-role');
  const emailEl = document.getElementById('profile-email');
  const phoneEl = document.getElementById('profile-phone');
  const miembroEl = document.getElementById('stat-miembro');
  const pedidosEl = document.getElementById('stat-pedidos');
  const ingEl = document.getElementById('stat-ingredientes');

  // Datos base de la sesión en memoria (instantáneo)
  let user = currentUser;

  try {
    const res = await apiFetch('/auth/perfil');
    const u = res?.data || user || {};
    currentUser = { ...(currentUser || {}), ...u };
    updateDashboardGreeting();
    updateRoleVisibility();
    if (nombreEl) nombreEl.textContent = [u.nombre, u.apellido].filter(Boolean).join(' ') || 'PanQueo';
    if (rolEl) rolEl.textContent = ADMIN_ROL_LABELS[u.rol] || ((u.rol || 'Usuario').charAt(0).toUpperCase() + (u.rol || 'Usuario').slice(1));
    if (emailEl) emailEl.textContent = u.email || '—';
    if (phoneEl) phoneEl.textContent = u.telefono || '—';
    if (miembroEl) miembroEl.textContent = u.createdAt ? new Date(u.createdAt).toLocaleDateString('es-VE') : '—';

    // Estadísticas reales
    if (pedidosEl) {
      apiFetch('/pedidos?limit=100').then(r => {
        const total = r?.data?.total ?? (r?.data?.pedidos || []).length;
        pedidosEl.textContent = total;
      }).catch(() => { pedidosEl.textContent = '—'; });
    }
    if (ingEl) {
      apiFetch('/inventario/ingredientes?limit=100').then(r => {
        const ings = Array.isArray(r?.data) ? r.data : (r?.data?.ingredientes || []);
        ingEl.textContent = ings.length;
      }).catch(() => { ingEl.textContent = '—'; });
    }
  } catch (err) {
    // fallback con datos de sesión local
    if (nombreEl) nombreEl.textContent = user?.nombre || 'PanQueo';
    if (rolEl) rolEl.textContent = ADMIN_ROL_LABELS[user?.rol] || user?.rol || 'Usuario';
    if (emailEl) emailEl.textContent = user?.email || '—';
  }
}

// Guardar cambios de perfil (PUT /auth/perfil)
async function handleUpdateProfile(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const form = e?.target?.closest('form') || document.querySelector('#view-edit-profile form');
  const btn = form?.querySelector('button[type="submit"]');
  if (btn?.disabled) return;
  const original = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; }
  try {
    const nombre = document.getElementById('ep-nombre')?.value.trim();
    const apellido = document.getElementById('ep-apellido')?.value.trim();
    const telefono = document.getElementById('ep-telefono')?.value.trim();
    if (!nombre) { showToast('El nombre es obligatorio', 'error'); return; }

    const res = await apiFetch('/auth/perfil', {
      method: 'PUT',
      body: JSON.stringify({ nombre, apellido, telefono }),
    });
    const u = res?.data || {};
    currentUser = { ...(currentUser || {}), ...u };
    updateDashboardGreeting();

    closeView('view-edit-profile');
    showToast('Perfil actualizado ✓', 'success');
    renderProfile();
  } catch (err) {
    showToast(err.message || 'No se pudo actualizar el perfil', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = original; }
  }
}

function adjustQty(delta) {
  const input = document.getElementById('lot-qty');
  if (input) {
    let val = parseFloat(input.value);
    if (!Number.isFinite(val)) val = 0;
    val = Math.round((val + delta) * 100) / 100;
    if (val < 0.01) val = 0.01;
    input.value = val;
  }
}

// ========== SEGURIDAD (contraseña, MFA, sesiones y auditoría) ==========
let securityMfaState = { habilitado: false, pendiente: false, codigos_restantes: 0 };

function formatFechaHora(valor) {
  if (!valor) return '—';
  try {
    return new Date(valor).toLocaleString('es-VE', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return String(valor);
  }
}

function describirDispositivo(userAgent) {
  const ua = String(userAgent || '');
  if (!ua) return 'Dispositivo desconocido';
  const navegador = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
      : /Chrome\//.test(ua) ? 'Chrome'
        : /Firefox\//.test(ua) ? 'Firefox'
          : /Safari\//.test(ua) ? 'Safari'
            : 'Navegador';
  const sistema = /Windows/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
      : /iPhone|iPad|iOS/.test(ua) ? 'iOS'
        : /Mac OS X/.test(ua) ? 'macOS'
          : /Linux/.test(ua) ? 'Linux'
            : '';
  return sistema ? `${navegador} · ${sistema}` : navegador;
}

async function loadSecurityOverview() {
  await Promise.allSettled([loadMfaState(), loadSessions(), loadAuthEvents()]);
}

async function loadMfaState() {
  try {
    const res = await apiFetch('/auth/mfa/estado');
    securityMfaState = res?.data || securityMfaState;
    renderMfaState();
  } catch (error) {
    showToast('No se pudo consultar el estado de MFA', 'error');
  }
}

function renderMfaState() {
  const { habilitado, pendiente, codigos_restantes: codigos } = securityMfaState;

  const status = document.getElementById('sec-mfa-status');
  if (status) {
    status.textContent = habilitado
      ? `Activa · ${codigos} código${codigos === 1 ? '' : 's'} de recuperación disponible${codigos === 1 ? '' : 's'}`
      : 'Desactivada';
    status.classList.toggle('is-on', Boolean(habilitado));
  }

  document.getElementById('sec-mfa-enabled-actions')?.classList.toggle('hidden', !habilitado);
  document.getElementById('sec-mfa-setup')?.classList.toggle('hidden', Boolean(habilitado));
  document.getElementById('sec-mfa-pending')?.classList.toggle('hidden', !(pendiente && !habilitado));
  document.getElementById('sec-mfa-hint')?.classList.toggle('hidden', Boolean(habilitado));
}

async function startMfaSetup() {
  const input = document.getElementById('sec-mfa-setup-password');
  const password = input?.value || '';
  if (!password) {
    showToast('Confirma tu contraseña para activar MFA', 'error');
    return;
  }

  try {
    const res = await apiFetch('/auth/mfa/iniciar', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    const data = res?.data || {};
    const secreto = document.getElementById('sec-mfa-secret');
    const uri = document.getElementById('sec-mfa-uri');
    if (secreto) secreto.textContent = data.secreto || '';
    if (uri) uri.value = data.otpauth_uri || '';
    document.getElementById('sec-mfa-pending')?.classList.remove('hidden');
    if (input) input.value = '';
    showToast('Escanea o copia el secreto en tu autenticador', 'success');
  } catch (error) {
    showToast(error.message || 'No se pudo iniciar MFA', 'error');
  }
}

async function confirmMfaSetup() {
  const code = document.getElementById('sec-mfa-code')?.value.trim();
  if (!code) {
    showToast('Ingresa el código de 6 dígitos', 'error');
    return;
  }

  try {
    const res = await apiFetch('/auth/mfa/activar', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    const codigos = res?.data?.codigos_recuperacion || [];
    const codeInput = document.getElementById('sec-mfa-code');
    if (codeInput) codeInput.value = '';
    document.getElementById('sec-mfa-pending')?.classList.add('hidden');
    await loadMfaState();
    renderRecoveryCodes(codigos);
    showToast('Verificación en dos pasos activada', 'success');
  } catch (error) {
    showToast(error.message || 'No se pudo activar MFA', 'error');
  }
}

function renderRecoveryCodes(codigos) {
  const cont = document.getElementById('sec-mfa-recovery');
  if (!cont) return;
  cont.textContent = '';
  if (!codigos.length) return;

  const titulo = document.createElement('p');
  titulo.className = 'sec-hint';
  titulo.textContent = 'Guarda estos códigos de recuperación en un lugar seguro. Cada uno sirve una sola vez y no volverán a mostrarse.';
  cont.appendChild(titulo);

  const lista = document.createElement('div');
  lista.className = 'sec-recovery-grid';
  codigos.forEach((codigo) => {
    const item = document.createElement('code');
    item.textContent = codigo;
    lista.appendChild(item);
  });
  cont.appendChild(lista);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'btn btn-secondary btn-sm';
  copyBtn.style.marginTop = '8px';
  copyBtn.textContent = 'Copiar códigos de recuperación';
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(codigos.join('\n'));
      showToast('Códigos copiados al portapapeles', 'success');
    } catch {
      showToast('No se pudo copiar automáticamente; guárdalos manualmente.', 'info');
    }
  };
  cont.appendChild(copyBtn);

  cont.classList.remove('hidden');
}

async function disableMfa() {
  const password = document.getElementById('sec-mfa-disable-password')?.value || '';
  const code = document.getElementById('sec-mfa-disable-code')?.value.trim();
  if (!password || !code) {
    showToast('Confirma tu contraseña e ingresa un código', 'error');
    return;
  }

  try {
    await apiFetch('/auth/mfa/desactivar', {
      method: 'POST',
      body: JSON.stringify({ password, code }),
    });
    document.getElementById('sec-mfa-disable-password').value = '';
    document.getElementById('sec-mfa-disable-code').value = '';
    const rec = document.getElementById('sec-mfa-recovery');
    if (rec) { rec.textContent = ''; rec.classList.add('hidden'); }
    showToast('Verificación en dos pasos desactivada', 'success');
    await loadMfaState();
    await loadAuthEvents();
  } catch (error) {
    showToast(error.message || 'No se pudo desactivar MFA', 'error');
  }
}

async function handleChangePassword() {
  const actual = document.getElementById('sec-pass-actual')?.value || '';
  const nueva = document.getElementById('sec-pass-nueva')?.value || '';
  const confirmar = document.getElementById('sec-pass-confirm')?.value || '';

  if (!actual || !nueva) {
    showToast('Completa los campos de contraseña', 'error');
    return;
  }

  const errorPolitica = validatePasswordLocally(nueva, confirmar);
  if (errorPolitica) {
    showToast(errorPolitica, 'error');
    return;
  }

  try {
    const res = await apiFetch('/auth/cambiar-password', {
      method: 'POST',
      body: JSON.stringify({ password_actual: actual, password_nueva: nueva }),
    });
    ['sec-pass-actual', 'sec-pass-nueva', 'sec-pass-confirm'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    showToast(res?.message || 'Contraseña actualizada', 'success');
    await loadSessions();
    await loadAuthEvents();
  } catch (error) {
    showToast(error.message || 'No se pudo cambiar la contraseña', 'error');
  }
}

async function loadSessions() {
  const cont = document.getElementById('sec-sessions-list');
  if (!cont) return;

  try {
    const res = await apiFetch('/auth/sesiones');
    const sesiones = res?.data || [];
    cont.textContent = '';

    if (!sesiones.length) {
      cont.innerHTML = '<p class="sec-hint">No hay sesiones activas.</p>';
      return;
    }

    sesiones.forEach((sesion) => {
      const row = document.createElement('div');
      row.className = 'sec-session';

      const info = document.createElement('div');
      info.className = 'sec-session-info';

      const titulo = document.createElement('strong');
      titulo.textContent = describirDispositivo(sesion.user_agent);
      info.appendChild(titulo);

      const meta = document.createElement('span');
      meta.textContent = `IP ${sesion.ip || 'desconocida'} · Inicio ${formatFechaHora(sesion.creada_at)} · Expira ${formatFechaHora(sesion.expira_at)}`;
      info.appendChild(meta);

      if (sesion.actual) {
        const badge = document.createElement('span');
        badge.className = 'sec-badge';
        badge.textContent = 'Esta sesión';
        info.appendChild(badge);
      }

      row.appendChild(info);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sec-link-btn';
      btn.textContent = sesion.actual ? 'Cerrar' : 'Revocar';
      btn.onclick = () => revokeSession(sesion.id, sesion.actual);
      row.appendChild(btn);

      cont.appendChild(row);
    });
  } catch (error) {
    cont.innerHTML = '<p class="sec-hint">No se pudieron cargar las sesiones.</p>';
  }
}

async function revokeSession(id, esActual) {
  if (!confirm(esActual ? '¿Cerrar esta sesión ahora?' : '¿Revocar esta sesión?')) return;

  try {
    await apiFetch(`/auth/sesiones/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (esActual) {
      resetSessionState();
      document.getElementById('main-app')?.classList.add('hidden');
      document.getElementById('auth-screen')?.classList.remove('hidden');
      showLogin();
      setAuthNotice('Sesión cerrada.', 'ok');
      return;
    }
    showToast('Sesión revocada', 'success');
    await loadSessions();
    await loadAuthEvents();
  } catch (error) {
    showToast(error.message || 'No se pudo revocar la sesión', 'error');
  }
}

async function handleLogoutAll() {
  if (!confirm('¿Cerrar todas tus sesiones, incluida esta?')) return;

  try {
    await apiFetch('/auth/logout-todos', { method: 'POST' });
  } catch (error) {
    console.warn('[auth] logout-todos:', error.message);
  } finally {
    resetSessionState();
    document.getElementById('main-app')?.classList.add('hidden');
    document.getElementById('auth-screen')?.classList.remove('hidden');
    showLogin();
    setAuthNotice('Cerramos todas tus sesiones.', 'ok');
  }
}

const ETIQUETAS_EVENTO = {
  login_exitoso: 'Inicio de sesión',
  login_fallido: 'Intento fallido',
  login_bloqueado: 'Cuenta bloqueada',
  login_rechazado: 'Inicio rechazado',
  logout: 'Cierre de sesión',
  logout_global: 'Cierre de todas las sesiones',
  registro: 'Registro',
  registro_duplicado: 'Registro duplicado',
  email_verificado: 'Correo verificado',
  verificacion_reenviada: 'Verificación reenviada',
  recuperacion_solicitada: 'Recuperación solicitada',
  password_restablecida: 'Contraseña restablecida',
  password_cambiada: 'Contraseña cambiada',
  cambio_password_rechazado: 'Cambio de contraseña rechazado',
  email_cambiado: 'Correo cambiado',
  mfa_reto: 'Reto MFA',
  mfa_fallido: 'Código MFA inválido',
  mfa_activado: 'MFA activada',
  mfa_desactivado: 'MFA desactivada',
  mfa_recuperacion_usada: 'Código de recuperación usado',
  sesion_revocada: 'Sesión revocada',
};

async function loadAuthEvents() {
  const cont = document.getElementById('sec-events-list');
  if (!cont) return;

  try {
    const res = await apiFetch('/auth/eventos?limit=15');
    const eventos = res?.data || [];
    cont.textContent = '';

    if (!eventos.length) {
      cont.innerHTML = '<p class="sec-hint">Todavía no hay actividad registrada.</p>';
      return;
    }

    eventos.forEach((evento) => {
      const row = document.createElement('div');
      row.className = 'sec-event';

      const punto = document.createElement('span');
      punto.className = `sec-event-dot${evento.exito ? '' : ' is-error'}`;
      row.appendChild(punto);

      const info = document.createElement('div');
      info.className = 'sec-event-info';

      const titulo = document.createElement('strong');
      titulo.textContent = ETIQUETAS_EVENTO[evento.tipo] || evento.tipo;
      info.appendChild(titulo);

      const meta = document.createElement('span');
      meta.textContent = `${formatFechaHora(evento.created_at)}${evento.ip ? ` · IP ${evento.ip}` : ''}`;
      info.appendChild(meta);

      row.appendChild(info);
      cont.appendChild(row);
    });
  } catch (error) {
    cont.innerHTML = '<p class="sec-hint">No se pudo cargar la actividad.</p>';
  }
}
