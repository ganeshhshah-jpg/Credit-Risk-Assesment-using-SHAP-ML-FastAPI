/* =========================================================
   Credit Risk Assessment — frontend logic
   Talks to the FastAPI backend (/predict, /health) and
   animates the results panel.
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   Configuration
   Leave API_BASE empty when the FastAPI app serves these
   static files (recommended on Render — same origin).
   For standalone frontend testing against a local API, set:
     const API_BASE = "http://127.0.0.1:8000";
   --------------------------------------------------------- */
const API_BASE = "";

/* Gauge geometry (r = 52) */
const CIRCUMFERENCE = 2 * Math.PI * 52;

/* ---------------------------------------------------------
   Element references
   --------------------------------------------------------- */
const els = {
  form: document.getElementById("riskForm"),
  submitBtn: document.getElementById("submitBtn"),

  // numeric fields
  age: document.getElementById("person_age"),
  income: document.getElementById("person_income"),
  empLength: document.getElementById("person_emp_length"),
  amount: document.getElementById("loan_amnt"),
  rate: document.getElementById("loan_int_rate"),
  ratio: document.getElementById("loan_percent_income"),
  credHist: document.getElementById("cb_person_cred_hist_length"),
  intent: document.getElementById("loan_intent"),
  ratioBadge: document.getElementById("ratioBadge"),

  // result panel
  emptyState: document.getElementById("emptyState"),
  resultContent: document.getElementById("resultContent"),
  resultCard: document.getElementById("resultCard"),
  gauge: document.getElementById("gauge"),
  gaugeFill: document.getElementById("gaugeFill"),
  probValue: document.getElementById("probValue"),
  riskBadge: document.getElementById("riskBadge"),
  riskIcon: document.getElementById("riskIcon"),
  riskLabel: document.getElementById("riskLabel"),
  riskSub: document.getElementById("riskSub"),
  scaleMarker: document.getElementById("scaleMarker"),
  scaleThreshold: document.getElementById("scaleThreshold"),
  thresholdChip: document.getElementById("thresholdChip"),
  metricThreshold: document.getElementById("metricThreshold"),
  metricPrediction: document.getElementById("metricPrediction"),
  metricAmount: document.getElementById("metricAmount"),
  metricIncome: document.getElementById("metricIncome"),
  verdict: document.getElementById("verdict"),

  // misc
  toast: document.getElementById("toast"),
  apiStatus: document.getElementById("apiStatus"),
  apiStatusText: document.getElementById("apiStatusText"),
};

/* Inline SVG icons */
const ICONS = {
  shield:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3l7 3v5c0 4.5-2.9 8.4-7 10-4.1-1.6-7-5.5-7-10V6l7-3z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 12l2 2 4-4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert:
    '<svg viewBox="0 0 24 24" fill="none"><path d="M12 4l9 15.5H3L12 4z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 10v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="currentColor"/></svg>',
};

/* ---------------------------------------------------------
   Field validation config
   --------------------------------------------------------- */
const FIELDS = [
  { el: els.age, label: "Age", min: 18, max: 100, integer: true },
  { el: els.income, label: "Annual income", min: 1, max: 100000000 },
  { el: els.empLength, label: "Employment length", min: 0, max: 60 },
  { el: els.amount, label: "Loan amount", min: 1, max: 100000000 },
  { el: els.rate, label: "Interest rate", min: 0, max: 100 },
  { el: els.ratio, label: "Loan-to-income ratio", min: 0, max: 100 },
  { el: els.credHist, label: "Credit history length", min: 1, max: 60, integer: true },
];

/* ---------------------------------------------------------
   Utilities
   --------------------------------------------------------- */
const fmtMoney = (v) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(v);

const fmtPct = (fraction) => `${(fraction * 100).toFixed(2)}%`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toast(message, type = "error") {
  els.toast.textContent = message;
  els.toast.className = `toast show ${type}`;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    els.toast.classList.remove("show");
  }, 4400);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function countUp(element, to, decimals, duration = 1100) {
  const from = parseFloat(element.textContent) || 0;
  const start = performance.now();

  function frame(now) {
    const t = Math.min((now - start) / duration, 1);
    const value = from + (to - from) * easeOutCubic(t);
    element.textContent = value.toFixed(decimals);
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------
   Field errors
   --------------------------------------------------------- */
function fieldErrorEl(input) {
  return document.querySelector(`[data-error-for="${input.id}"]`);
}

function setFieldError(input, message) {
  const field = input.closest(".field");
  const errorEl = fieldErrorEl(input);
  if (message) {
    field.classList.add("is-invalid");
    if (errorEl) errorEl.textContent = message;
  } else {
    field.classList.remove("is-invalid");
    if (errorEl) errorEl.textContent = "";
  }
}

function clearErrors() {
  FIELDS.forEach(({ el }) => setFieldError(el, ""));
}

function validate() {
  clearErrors();
  let valid = true;

  for (const f of FIELDS) {
    const raw = f.el.value.trim();
    const value = parseFloat(raw);

    if (raw === "" || Number.isNaN(value)) {
      setFieldError(f.el, `${f.label} is required.`);
      valid = false;
      continue;
    }
    if (value < f.min || value > f.max) {
      setFieldError(f.el, `Enter a value between ${f.min} and ${f.max}.`);
      valid = false;
      continue;
    }
    if (f.integer && !Number.isInteger(value)) {
      setFieldError(f.el, `${f.label} must be a whole number.`);
      valid = false;
    }
  }

  return valid;
}

/* ---------------------------------------------------------
   Loan-to-income ratio auto-calculation
   --------------------------------------------------------- */
let ratioManual = false;

function syncRatio() {
  if (ratioManual) return;
  const income = parseFloat(els.income.value);
  const amount = parseFloat(els.amount.value);
  if (income > 0 && amount > 0) {
    const pct = (amount / income) * 100;
    els.ratio.value = pct > 100 ? "100.0" : pct.toFixed(1);
    setFieldError(els.ratio, "");
  }
  els.ratioBadge.textContent = "auto";
  els.ratioBadge.className = "auto-badge is-auto";
}

els.income.addEventListener("input", () => {
  ratioManual = false;
  syncRatio();
});
els.amount.addEventListener("input", () => {
  ratioManual = false;
  syncRatio();
});
els.ratio.addEventListener("input", () => {
  ratioManual = true;
  els.ratioBadge.textContent = "manual";
  els.ratioBadge.className = "auto-badge is-manual";
});

/* ---------------------------------------------------------
   Payload collection
   --------------------------------------------------------- */
function collectPayload() {
  return {
    person_age: parseInt(els.age.value, 10),
    person_income: parseFloat(els.income.value),
    person_home_ownership: document.querySelector(
      'input[name="person_home_ownership"]:checked'
    ).value,
    person_emp_length: parseFloat(els.empLength.value),
    loan_intent: els.intent.value,
    loan_grade: document.querySelector('input[name="loan_grade"]:checked').value,
    loan_amnt: parseFloat(els.amount.value),
    loan_int_rate: parseFloat(els.rate.value),
    loan_percent_income: parseFloat(els.ratio.value) / 100,
    cb_person_default_on_file: document.querySelector(
      'input[name="cb_person_default_on_file"]:checked'
    ).value,
    cb_person_cred_hist_length: parseInt(els.credHist.value, 10),
  };
}

/* ---------------------------------------------------------
   Result rendering
   --------------------------------------------------------- */
function renderResult(data) {
  const probability = Math.min(Math.max(data.default_probability ?? 0, 0), 1);
  const pct = probability * 100;
  const isHigh = data.default_prediction === 1;

  // reveal
  els.emptyState.classList.add("is-hidden");
  els.resultContent.classList.remove("is-hidden");
  els.resultContent.classList.remove("is-revealed");
  void els.resultContent.offsetWidth; // restart animation
  els.resultContent.classList.add("is-revealed");

  // card glow by risk
  els.resultCard.classList.toggle("has-low", !isHigh);
  els.resultCard.classList.toggle("has-high", isHigh);

  // gauge
  els.gauge.classList.toggle("is-low", !isHigh);
  els.gauge.classList.toggle("is-high", isHigh);
  requestAnimationFrame(() => {
    els.gaugeFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - probability));
  });
  countUp(els.probValue, pct, 2, 1150);

  // badge
  els.riskBadge.classList.toggle("low", !isHigh);
  els.riskBadge.classList.toggle("high", isHigh);
  els.riskLabel.textContent = data.result || (isHigh ? "High Risk" : "Low Risk");
  els.riskSub.textContent = isHigh
    ? "Exceeds decision threshold"
    : "Within acceptable range";
  els.riskIcon.innerHTML = isHigh ? ICONS.alert : ICONS.shield;

  // probability scale
  els.scaleMarker.style.left = `${pct}%`;
  const thresholdPct = (data.threshold ?? 0) * 100;
  els.scaleThreshold.style.left = `${Math.min(Math.max(thresholdPct, 0), 100)}%`;

  // metrics
  els.thresholdChip.textContent = fmtPct(data.threshold ?? 0);
  els.metricThreshold.textContent = fmtPct(data.threshold ?? 0);
  els.metricPrediction.textContent = isHigh ? "Default likely" : "Repayment likely";
  els.metricAmount.textContent = fmtMoney(parseFloat(els.amount.value));
  els.metricIncome.textContent = fmtMoney(parseFloat(els.income.value));

  // verdict sentence
  const pStrong = `<strong>${fmtPct(probability)}</strong>`;
  const tStrong = `<strong>${fmtPct(data.threshold ?? 0)}</strong>`;
  els.verdict.innerHTML = isHigh
    ? `The model estimates a ${pStrong} probability of default, which is above the decision threshold of ${tStrong}. This application is classified as <strong>high risk</strong> and may warrant manual review.`
    : `The model estimates a ${pStrong} probability of default — below the decision threshold of ${tStrong}. This application is classified as <strong>low risk</strong>.`;
}

/* ---------------------------------------------------------
   Submit flow
   --------------------------------------------------------- */
async function handleSubmit(event) {
  event.preventDefault();

  if (!validate()) {
    toast("Please fix the highlighted fields and try again.");
    const firstInvalid = document.querySelector(".field.is-invalid input");
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  const payload = collectPayload();

  els.submitBtn.classList.add("is-loading");
  els.submitBtn.disabled = true;

  try {
    const [response] = await Promise.all([
      fetch(`${API_BASE}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      sleep(550), // keep the analyzing state readable
    ]);

    if (!response.ok) {
      let detail = `Server responded with status ${response.status}.`;
      try {
        const err = await response.json();
        if (err.detail) detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      } catch (_) {
        /* non-JSON error body */
      }
      throw new Error(detail);
    }

    const data = await response.json();
    renderResult(data);

    // scroll the result into view on small screens
    if (window.innerWidth <= 1020) {
      els.resultCard.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (error) {
    const message = /fetch|network|failed/i.test(String(error))
      ? "Could not reach the prediction API. Make sure the backend is running and API_BASE is set correctly in app.js."
      : `Prediction failed: ${error.message}`;
    toast(message);
  } finally {
    els.submitBtn.classList.remove("is-loading");
    els.submitBtn.disabled = false;
  }
}

els.form.addEventListener("submit", handleSubmit);

/* ---------------------------------------------------------
   API health indicator
   --------------------------------------------------------- */
function setApiStatus(state, text) {
  els.apiStatus.classList.remove("is-checking", "is-online", "is-offline");
  els.apiStatus.classList.add(`is-${state}`);
  els.apiStatusText.textContent = text;
}

async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { cache: "no-store" });
    if (res.ok) {
      setApiStatus("online", "API online");
    } else {
      setApiStatus("offline", "API error");
    }
  } catch (_) {
    setApiStatus("offline", "API unreachable");
  }
}

/* ---------------------------------------------------------
   Scroll reveal
   --------------------------------------------------------- */
function initReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -30px 0px" }
  );
  items.forEach((el) => observer.observe(el));
}

/* ---------------------------------------------------------
   Init
   --------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", () => {
  initReveal();
  checkHealth();
  els.gaugeFill.style.strokeDashoffset = String(CIRCUMFERENCE);
});
