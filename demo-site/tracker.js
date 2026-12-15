(function initMarketPulseTracker() {
  const STORAGE_KEYS = {
    domain: 'mp_demo_domain',
    email: 'mp_demo_email',
    sessionId: 'mp_demo_session_id',
    apiUrl: 'mp_demo_api_url',
  };

  // Map friendly UI action keys to canonical Activity.eventType enum values
  const EVENT_TYPE_MAP = {
    homepage: 'HOMEPAGE_VISIT',
    product: 'PRODUCT_VISIT',
    pricing: 'PRICING_VISIT',
    brochure: 'BROCHURE_DOWNLOAD',
    contact: 'CONTACT_SUBMIT',
    repeat: 'REPEAT_VISIT',
  };

  function resolveEventType(rawType) {
    return EVENT_TYPE_MAP[rawType] || rawType;
  }

  function generateId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}_${window.crypto.randomUUID()}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function getDefaultApiUrl() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('api');
    if (fromQuery) return fromQuery;

    if (window.location.pathname.startsWith('/demo-site')) {
      return `${window.location.origin}/api/activities`;
    }
    return 'http://localhost:5000/api/activities';
  }

  function getOrCreateSessionId() {
    let sid = sessionStorage.getItem(STORAGE_KEYS.sessionId);
    if (!sid) {
      sid = generateId('sess');
      sessionStorage.setItem(STORAGE_KEYS.sessionId, sid);
    }
    return sid;
  }

  const domainInput = document.getElementById('visitor-domain');
  const emailInput = document.getElementById('visitor-email');
  const apiUrlInput = document.getElementById('api-url');
  const identityForm = document.getElementById('identity-form');
  const newSessionBtn = document.getElementById('new-session-btn');
  const sessionDisplay = document.getElementById('session-id-display');
  const scoreEl = document.getElementById('live-intent-score');
  const badgeEl = document.getElementById('live-intent-badge');
  const companyNameEl = document.getElementById('live-company-name');
  const demoForm = document.getElementById('demo-request-form');
  const demoNameInput = document.getElementById('demo-name');
  const demoEmailInput = document.getElementById('demo-email');
  const demoBranchesSelect = document.getElementById('demo-branches');
  const demoFocusSelect = document.getElementById('demo-focus');
  const replayBtn = document.getElementById('replay-btn');
  const clearLogBtn = document.getElementById('clear-log-btn');
  const telemetryLog = document.getElementById('telemetry-log');

  let lastPayload = null;

  const urlParams = new URLSearchParams(window.location.search);
  const initialDomain = urlParams.get('domain') || sessionStorage.getItem(STORAGE_KEYS.domain) || '';
  const initialEmail = urlParams.get('email') || sessionStorage.getItem(STORAGE_KEYS.email) || '';
  const storedApiUrl = sessionStorage.getItem(STORAGE_KEYS.apiUrl);
  const initialApiUrl =
    storedApiUrl && !storedApiUrl.endsWith('/track') ? storedApiUrl : getDefaultApiUrl();

  domainInput.value = initialDomain;
  emailInput.value = initialEmail;
  apiUrlInput.value = initialApiUrl;
  sessionDisplay.textContent = getOrCreateSessionId();

  function persistVisitorContext() {
    sessionStorage.setItem(STORAGE_KEYS.domain, domainInput.value.trim());
    sessionStorage.setItem(STORAGE_KEYS.email, emailInput.value.trim());
    sessionStorage.setItem(STORAGE_KEYS.apiUrl, apiUrlInput.value.trim());
  }

  function updateScoreCard(companyIntent) {
    if (!companyIntent) return;
    const score = Number(companyIntent.intentScore) || 0;
    const level = companyIntent.intentLevel || 'Low';

    scoreEl.textContent = String(score);
    badgeEl.textContent = `${level} Intent`;
    badgeEl.className = `badge badge-${level.toLowerCase()}`;
    companyNameEl.textContent = `${companyIntent.name} (${companyIntent.domain})${
      companyIntent.spikeTriggered ? ' — Intent Spike Notification Triggered!' : ''
    }`;
  }

  function appendLog(statusKind, title, detailText) {
    const empty = telemetryLog.querySelector('.telemetry-empty');
    if (empty) empty.remove();

    const row = document.createElement('div');
    row.className = `log-entry ${statusKind}`;

    const left = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.textContent = detailText;
    left.appendChild(strong);
    left.appendChild(meta);

    const time = document.createElement('span');
    time.className = 'muted';
    time.textContent = new Date().toLocaleTimeString();

    row.appendChild(left);
    row.appendChild(time);
    telemetryLog.prepend(row);
  }

  async function sendTrackEvent(payload) {
    persistVisitorContext();
    lastPayload = payload;
    replayBtn.disabled = false;

    const endpoint = apiUrlInput.value.trim() || getDefaultApiUrl();
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = await response.json().catch(() => ({}));
      if (response.ok && (body?.data?.duplicate || body?.message === 'duplicate ignored')) {
        appendLog(
          'dup',
          `200 duplicate ignored (Idempotent — Not Reprocessed)`,
          `eventId=${payload.eventId} | score unchanged`
        );
      } else if (response.ok) {
        const intent = body?.data?.companyIntent;
        updateScoreCard(intent);
        appendLog(
          'ok',
          `${response.status} Tracked ${payload.eventType} (+${body?.data?.points ?? 0} pts)`,
          `eventId=${payload.eventId} | page=${payload.pageUrl} | score=${intent?.intentScore ?? '-'}/100 (${intent?.intentLevel ?? '-'})`
        );
      } else {
        appendLog(
          'err',
          `${response.status} Tracking Error`,
          `${body?.message || response.statusText} (domain=${payload.domain || 'none'})`
        );
      }
    } catch (err) {
      appendLog(
        'err',
        'Network Error',
        `Could not reach ${endpoint}. Ensure MarketPulse backend is running.`
      );
    }
  }

  function buildEventPayload(rawEventType, pageUrl, extraMetadata = {}, overrideEmail = '') {
    const domain = domainInput.value.trim();
    const email = (overrideEmail || emailInput.value).trim();

    if (!domain && !email) {
      appendLog(
        'err',
        'Missing Visitor Account Context',
        'Enter a registered Company Domain (e.g. zaverijewels.in) or Work Email in the top bar first.'
      );
      domainInput.focus();
      return null;
    }

    return {
      eventId: generateId('evt'),
      eventType: resolveEventType(rawEventType),
      domain: domain || undefined,
      email: email || undefined,
      pageUrl,
      sessionId: getOrCreateSessionId(),
      occurredAt: new Date().toISOString(),
      metadata: {
        source: 'suvarna_erp_demo_site',
        userAgent: navigator.userAgent,
        ...extraMetadata,
      },
    };
  }

  document.querySelectorAll('[data-track]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rawType = btn.getAttribute('data-track');
      const pageUrl = btn.getAttribute('data-url') || '/';
      const payload = buildEventPayload(rawType, pageUrl);
      if (payload) {
        sendTrackEvent(payload);
      }
    });
  });

  identityForm.addEventListener('submit', (e) => {
    e.preventDefault();
    persistVisitorContext();
    if (emailInput.value.trim() && !demoEmailInput.value.trim()) {
      demoEmailInput.value = emailInput.value.trim();
    }
    const payload = buildEventPayload('homepage', '/');
    if (payload) {
      sendTrackEvent(payload);
    }
  });

  newSessionBtn.addEventListener('click', () => {
    const sid = generateId('sess');
    sessionStorage.setItem(STORAGE_KEYS.sessionId, sid);
    sessionDisplay.textContent = sid;
    appendLog('ok', 'Started New Visitor Session', `sessionId=${sid}`);
  });

  demoForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const workEmail = demoEmailInput.value.trim();
    const payload = buildEventPayload(
      'contact',
      '/demo',
      {
        visitorName: demoNameInput.value.trim(),
        branches: demoBranchesSelect.value,
        primaryInterest: demoFocusSelect.value,
      },
      workEmail
    );
    if (payload) {
      sendTrackEvent(payload);
    }
  });

  replayBtn.addEventListener('click', () => {
    if (lastPayload) {
      sendTrackEvent(lastPayload);
    }
  });

  clearLogBtn.addEventListener('click', () => {
    telemetryLog.innerHTML =
      '<div class="telemetry-empty">Log cleared. Click any action above to track an activity.</div>';
  });

  if (initialDomain || initialEmail) {
    const initialPayload = buildEventPayload('homepage', '/');
    if (initialPayload) {
      sendTrackEvent(initialPayload);
    }
  }
})();
