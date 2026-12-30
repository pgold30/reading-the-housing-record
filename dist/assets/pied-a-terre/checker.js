(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const hashQuery = window.location.hash.startsWith("#q=")
    ? new URLSearchParams(window.location.hash.slice(1)).get("q")
    : null;
  const initialQuery = hashQuery || params.get("q");
  const apiBase = (
    window.PIED_A_TERRE_API_BASE ||
    ""
  ).replace(/\/+$/, "");

  const recoveryForm = document.getElementById("reportRecoveryForm");
  if (recoveryForm) {
    const output = document.getElementById("reportRecoveryStatus");
    recoveryForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = recoveryForm.querySelector("button");
      const data = new FormData(recoveryForm);
      button.disabled = true;
      output.textContent = "Checking…";
      try {
        const result = await fetch("https://api.nychousingdata.com/v1/report/recover", {
          method: "POST",
          cache: "no-store",
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: data.get("email"), bbl: data.get("bbl") }),
        });
        if (result.ok) {
          const payload = await result.json().catch(() => ({}));
          output.textContent = "";
          if (payload && typeof payload.download_url === "string" &&
              payload.download_url.startsWith("https://api.nychousingdata.com/v1/report/")) {
            const note = document.createElement("p");
            note.textContent = payload.message || "Your report is ready.";
            const link = document.createElement("a");
            link.href = payload.download_url;
            link.className = "btn btn-primary";
            link.rel = "noopener";
            link.textContent = "Download your report (PDF)";
            output.append(note, link);
          } else {
            output.textContent = (payload && payload.message) ||
              "If a paid report matches, you will get a download link.";
          }
          recoveryForm.reset();
        } else if (result.status === 429) {
          output.textContent = "Too many attempts. Please try again in an hour.";
        } else {
          output.textContent = "Report recovery is unavailable right now. Please try again later.";
        }
      } catch (_error) {
        output.textContent = "Could not reach the report service. Please try again.";
      } finally {
        button.disabled = false;
      }
    });
    return;
  }

  const els = {
    searchInput: document.getElementById("parcelSearch"),
    clearBtn: document.getElementById("clearSearchBtn"),
    acList: document.getElementById("autocompleteList"),
    statusBadge: document.getElementById("statusBadge"),
    citywideMeta: document.getElementById("citywideMeta"),
    examplePills: document.getElementById("examplePills"),
    errorBanner: document.getElementById("errorBanner"),
    paymentBanner: document.getElementById("paymentBanner"),
    paymentBannerText: document.getElementById("paymentBannerText"),
    paymentRecovery: document.getElementById("paymentRecovery"),
    paymentDownloadBtn: document.getElementById("paymentDownloadBtn"),
    citywidePanel: document.getElementById("citywidePanel"),
    citywideStatsGrid: document.getElementById("citywideStatsGrid"),
    resultSection: document.getElementById("resultSection"),
    answerBlock: document.getElementById("answerBlock"),
    searchForm: document.getElementById("searchForm"),
    parcelBadges: document.getElementById("parcelBadges"),
    parcelAddressTitle: document.getElementById("parcelAddressTitle"),
    parcelSubline: document.getElementById("parcelSubline"),
    verdictCallout: document.getElementById("verdictCallout"),
    paidReportBox: document.getElementById("paidReportBox"),
    paidReportBuyBtn: document.getElementById("paidReportBuyBtn"),
    bundleReview: document.getElementById("bundleReview"),
    bundleToggle: document.getElementById("bundleToggle"),
    bundleDetails: document.getElementById("bundleDetails"),
    bundleLots: document.getElementById("bundleLots"),
    bundleForm: document.getElementById("bundleForm"),
    bundleLotInput: document.getElementById("bundleLotInput"),
    bundleStatus: document.getElementById("bundleStatus"),
    copyCitationBtn: document.getElementById("copyCitationBtn"),
    reportPreviewBtn: document.getElementById("reportPreviewBtn"),
    reportCheckoutBtn: document.getElementById("reportCheckoutBtn"),
    partnerInquiryBtn: document.getElementById("partnerInquiryBtn"),
    primaryKpiGrid: document.getElementById("primaryKpiGrid"),
    cliffDetails: document.getElementById("cliffDetails"),
    assessmentDetails: document.getElementById("assessmentDetails"),
    coopCalculatorCard: document.getElementById("coopCalculatorCard"),
    coopForm: document.getElementById("coopForm"),
    unitSharesInput: document.getElementById("unitSharesInput"),
    totalSharesInput: document.getElementById("totalSharesInput"),
    sharePctInput: document.getElementById("sharePctInput"),
    coopEstimateOutput: document.getElementById("coopEstimateOutput"),
    loadBlockUnitsBtn: document.getElementById("loadBlockUnitsBtn"),
    buildingContextSummary: document.getElementById("buildingContextSummary"),
    blockUnitsTableWrap: document.getElementById("blockUnitsTableWrap"),
    acrisSalesWrap: document.getElementById("acrisSalesWrap"),
    disclaimersList: document.getElementById("disclaimersList"),
  };

  let checkoutPending = false;
  let currentParcel = null;
  let lastAnswerCtx = null;
  let lastCoopEstimate = null;
  let lastCoopShareMeta = null;
  let bundleReview = null;
  // Listings warranting review. The paired roll entries do not establish joint assessment.
  const possibleCompanionLots = new Map([
    ["1011381009", "1011381010"],
    ["1011381010", "1011381009"],
  ]);
  let acMatches = [];
  let activeAcIndex = -1;
  let debounceTimer = null;
  let partnerCfg = { enabled: false, url: "", label: "" };
  let reportCfg = {
    recoveryEnabled: false,
    enabled: false,
    dynamic: false,
    previewEnabled: true,
    priceUsd: 39,
    url: "",
    label: "",
    mode: "paid",
    freeEnabled: false,
    turnstileSiteKey: "",
  };
  let apiFlags = {
    evidenceGated: true,
    bulkRequiresKey: true,
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtUsd(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/A";
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(Number(value));
  }

  function fmtPct(value, digits) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/A";
    }
    return `${Number(value).toFixed(digits ?? 2)}%`;
  }

  function fmtNum(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return "N/A";
    }
    return new Intl.NumberFormat("en-US").format(Number(value));
  }

  async function apiRequest(path, options) {
    const opts = options || {};
    const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
    const res = await fetch(`${apiBase}${path}`, Object.assign({}, opts, { headers }));
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (_err) {
      data = { detail: text };
    }
    if (!res.ok) {
      const err = new Error(typeof data.detail === "string" ? data.detail : `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function apiGet(path) {
    return apiRequest(path);
  }

  function apiPost(path, body) {
    return apiRequest(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function showError(message) {
    els.errorBanner.textContent = message;
    els.errorBanner.hidden = false;
  }

  function clearError() {
    els.errorBanner.hidden = true;
    els.errorBanner.textContent = "";
  }

  // REPORT_MODE=free_email on the API: the full report is free in exchange for an email.
  function isFreeMode() {
    return reportCfg.mode === "free_email" && reportCfg.freeEnabled;
  }

  function reportNoun() {
    return isFreeMode() ? "free full report" : `$${reportCfg.priceUsd} report`;
  }

  function unlockLabel() {
    return isFreeMode() ? "Get the free full report" : `Get the full report ($${reportCfg.priceUsd})`;
  }

  function applyFreeModeCopy() {
    document.querySelectorAll("[data-free-text]").forEach(function (el) {
      el.textContent = el.getAttribute("data-free-text");
    });
    document.querySelectorAll("[data-free-aria]").forEach(function (el) {
      el.setAttribute("aria-label", el.getAttribute("data-free-aria"));
    });
  }

  function applyPaidModeCopy() {
    const priceLabel = "$" + reportCfg.priceUsd;
    document.querySelectorAll("[data-paid-text]").forEach(function (el) {
      const txt = el.getAttribute("data-paid-text");
      el.textContent = txt.replace(/\$79\b/g, priceLabel);
    });
    document.querySelectorAll("[data-paid-aria]").forEach(function (el) {
      const aria = el.getAttribute("data-paid-aria");
      el.setAttribute("aria-label", aria.replace(/\$79\b/g, priceLabel));
    });
  }

  async function initHealthAndSummary() {
    try {
      const health = await apiGet("/health");
      if (health.db_ready) {
        els.statusBadge.textContent = "Search available";
        els.statusBadge.title = `${fmtNum(health.parcel_count)} properties (${health.dataset_version})`;
        els.statusBadge.className = "status-pill ok";
      } else {
        els.statusBadge.textContent = "Data temporarily unavailable";
        els.statusBadge.className = "status-pill err";
      }
      partnerCfg = {
        enabled: Boolean(health.partner_inquiry_enabled && health.partner_inquiry_url),
        url: health.partner_inquiry_url || "",
        label: health.partner_inquiry_label || "Request report information",
      };
      reportCfg = {
        enabled: Boolean(health.report_checkout_enabled && health.report_checkout_url),
        recoveryEnabled: Boolean(health.report_recovery_enabled),
        dynamic: Boolean(health.report_dynamic_checkout_enabled),
        previewEnabled: health.report_preview_enabled !== false,
        priceUsd: health.report_price_usd || 39,
        url: health.report_checkout_url || "",
        label: health.report_button_label || "Download Public-Record Assessment Report ($79)",
        mode: health.report_mode === "free_email" ? "free_email" : "paid",
        freeEnabled: Boolean(health.free_report_enabled),
        turnstileSiteKey: typeof health.turnstile_site_key === "string" ? health.turnstile_site_key : "",
      };
      if (isFreeMode()) {
        applyFreeModeCopy();
      } else {
        applyPaidModeCopy();
      }
      apiFlags = {
        evidenceGated: health.evidence_gating_enabled !== false,
        bulkRequiresKey: health.bulk_requires_api_key !== false,
      };
      if (health.parcel_count >= 1000 && els.examplePills) {
        const curated = [
          { bbl: "1011714520", label: "1 WEST END AVE, Apt 20A (Condo)" },
          { bbl: "1011230029", label: "101-105 CENTRAL PARK WEST (Co-op)" },
          { bbl: "1012460142", label: "324 WEST 85 STREET (Townhouse)" },
        ];
        els.examplePills.innerHTML = curated
          .map(function (c) {
            return `<button class="preset-pill" type="button" data-bbl="${escapeHtml(c.bbl)}">${escapeHtml(c.label)}</button>`;
          })
          .join("");
        els.examplePills.querySelectorAll(".preset-pill").forEach(function (btn) {
          btn.addEventListener("click", function () {
            loadParcel(btn.getAttribute("data-bbl"));
          });
        });
      }
    } catch (err) {
      els.statusBadge.textContent = "Lookup temporarily unavailable";
      els.statusBadge.className = "status-pill err";
      showError("Try again in a minute. You can still browse the guides below.");
      return;
    }

    try {
      const summary = await apiGet("/v1/stats/cliff-summary");
      const city = summary.citywide || {};
      if (city.parcel_count > 0) {
        els.citywideMeta.textContent = `${fmtNum(city.above_threshold_count)} homes reach the city’s value cutoff`;
        els.citywideStatsGrid.innerHTML = `
          <p class="stats-line"><strong>${fmtNum(city.above_threshold_count)}</strong> condos, co-ops and houses reach the value cutoff on the 2026–27 city list, out of <strong>${fmtNum(city.in_scope_count)}</strong> covered homes in New York City.</p>
        `;
        els.citywidePanel.hidden = false;
      }
    } catch (_err) {
      // Optional summary card silently skipped if index not built yet
    }

    if (!els.examplePills.children.length) {
      try {
        const sampleQueries = ["WEST", "BEAVER", "BEACH"];
        const pillButtons = [];
        for (const q of sampleQueries) {
          const res = await apiGet(`/v1/autocomplete?q=${encodeURIComponent(q)}&limit=1`);
          if (res.results && res.results.length > 0) {
            const item = res.results[0];
            pillButtons.push(
              `<button class="preset-pill" type="button" data-bbl="${escapeHtml(item.bbl)}">${escapeHtml(item.full_address)} (${escapeHtml(item.bldg_class || "NYC")})</button>`
            );
          }
        }
        els.examplePills.innerHTML = pillButtons.join("");
        els.examplePills.querySelectorAll(".preset-pill").forEach(function (btn) {
          btn.addEventListener("click", function () {
            loadParcel(btn.getAttribute("data-bbl"));
          });
        });
      } catch (_err) {
        // No sample pills needed if empty DB
      }
    }
  }

  let suggestionVersion = 0;
  let parcelVersion = 0;

  function dismissSuggestions() {
    clearTimeout(debounceTimer);
    suggestionVersion++;
    renderAutocomplete([]);
  }

  function renderAutocomplete(items) {
    els.searchInput.removeAttribute("aria-activedescendant");
    acMatches = items;
    activeAcIndex = -1;
    if (!items.length) {
      els.acList.hidden = true;
      els.acList.innerHTML = "";
      els.searchInput.setAttribute("aria-expanded", "false");
      return;
    }

    els.acList.innerHTML = items
      .map(function (item, idx) {
        const reviewRequired = possibleCompanionLots.has(item.bbl);
        const coop = item.property_kind === "coop_building" || item.property_kind === "condop_coop_building";
        const right = reviewRequired
          ? '<div class="ac-sub">Possible combined residence</div>'
          : coop
            ? `<div><strong>${item.coop_apt ? `Apt ${escapeHtml(item.coop_apt)}` : "Co-op"}</strong></div>
               <div class="ac-sub">${item.coop_apt ? "DOF apartment value" : "Pick or estimate your apartment"}</div>`
            : `<div><strong>${fmtUsd(item.finmkttot)}</strong></div>
               <div class="ac-sub">${fmtPct(item.statutory_rate_pct)}</div>`;
        return `
          <li class="autocomplete-item" role="option" id="parcel-option-${idx}" data-index="${idx}" aria-selected="false">
            <div>
              <div class="ac-main">${escapeHtml(item.full_address)}</div>
              <div class="ac-sub">${escapeHtml(item.borough_name)} · BBL ${escapeHtml(item.bbl)} · Class ${escapeHtml(item.bldg_class || "?")}</div>
            </div>
            <div class="ac-right">
              ${right}
            </div>
          </li>
        `;
      })
      .join("");

    els.acList.querySelectorAll(".autocomplete-item").forEach(function (row) {
      row.addEventListener("mousedown", function (evt) {
        evt.preventDefault();
        const idx = Number(row.getAttribute("data-index"));
        if (acMatches[idx]) {
          selectMatch(acMatches[idx]);
        }
      });
    });

    els.acList.hidden = false;
    els.searchInput.setAttribute("aria-expanded", "true");
  }

  function selectMatch(item) {
    dismissSuggestions();
    els.searchInput.value = item.coop_apt ? `${item.full_address}, Apt ${item.coop_apt}` : item.full_address;
    els.clearBtn.hidden = false;
    loadParcel(item.bbl, item.coop_apt || undefined);
  }

  function updateAcHighlight() {
    const rows = els.acList.querySelectorAll(".autocomplete-item");
    rows.forEach(function (row, idx) {
      row.setAttribute("aria-selected", idx === activeAcIndex ? "true" : "false");
      if (idx === activeAcIndex) {
        els.searchInput.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView({ block: "nearest" });
      }
    });
  }

  async function runAutocomplete(query) {
    const version = ++suggestionVersion;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      renderAutocomplete([]);
      return true;
    }
    if (/^150\s+columbus(?:\s+(?:avenue|ave\.?))?\s*,?\s+(?:#\s*|(?:apt\.?|unit)\s+)?5ab$/i.test(trimmed)) {
      renderAutocomplete([{bbl: "1011381009", full_address: "150 Columbus Avenue #5AB", borough_name: "Manhattan", bldg_class: "R4"}]);
      return true;
    }
    try {
      const data = await apiGet(`/v1/autocomplete?q=${encodeURIComponent(trimmed)}&limit=10`);
      if (version !== suggestionVersion) return false;
      renderAutocomplete(data.results || []);
      return true;
    } catch (_err) {
      if (version !== suggestionVersion) return false;
      renderAutocomplete([]);
      showError("Search is unavailable right now. Please try again in a minute.");
      return false;
    }
  }

  function buildSourcePage() {
    const path = window.location.pathname || "/pied-a-terre/";
    const utm = (new URLSearchParams(window.location.search).get("utm_source") || "").toLowerCase();
    return /^[a-z0-9_-]{1,32}$/.test(utm) ? `${path}?utm_source=${utm}` : path;
  }

  function normalizeBblInput(raw) {
    const trimmed = String(raw || "").trim();
    const digits = trimmed.replace(/\D/g, "");
    if (/^[1-5]\d{9}$/.test(digits) && !trimmed.includes("-")) return digits;
    const parts = trimmed.split(/[\s-]+/).filter(Boolean);
    if (parts.length === 3 && /^[1-5]$/.test(parts[0]) && /^\d{1,5}$/.test(parts[1]) && /^\d{1,4}$/.test(parts[2])) {
      return parts[0] + parts[1].padStart(5, "0") + parts[2].padStart(4, "0");
    }
    return /^[1-5]\d{9}$/.test(digits) ? digits : null;
  }

  function phase1CondoBand(value) {
    if (!Number.isFinite(value) || value < 1000000) return { rate: 0, label: "Below $1M entry threshold" };
    if (value <= 3000000) return { rate: 4.0, label: "$1M – $3M (4.0%)" };
    if (value <= 5000000) return { rate: 5.25, label: "Over $3M – $5M (5.25%)" };
    return { rate: 6.5, label: "Over $5M (6.5%)" };
  }

  function renderBundleLots() {
    const lotValues = Array.from(bundleReview.lots.values());
    const items = lotValues.map(function (lot) {
      const basis = lot.parcel.bbl === bundleReview.bbl ? "Selected lot" : "Additional lot";
      return `<li>${basis}: ${escapeHtml(lot.parcel.full_address)} (BBL ${escapeHtml(lot.parcel.bbl)}) · ${fmtUsd(lot.assessment.finmkttot)}</li>`;
    });
    if (lotValues.length >= 2) {
      const total = lotValues.reduce(function (sum, lot) {
        return sum + (Number.isFinite(Number(lot.assessment.finmkttot)) ? Number(lot.assessment.finmkttot) : 0);
      }, 0);
      const band = phase1CondoBand(total);
      const est = band.rate > 0 ? Math.round(total * band.rate / 100) : 0;
      items.push(`<li class="bundle-total"><strong>Combined total (${lotValues.length} lots): ${fmtUsd(total)}</strong> · ${escapeHtml(band.label)}${est > 0 ? ` · ${fmtUsd(est)}/yr if non-primary` : ""}</li>`);
    }
    els.bundleLots.innerHTML = items.join("");
  }

  async function lookUpBundleLot(rawBbl) {
    const review = bundleReview;
    if (!review?.enabled || review.loading) return;
    const bbl = normalizeBblInput(rawBbl);
    if (!bbl || review.lots.has(bbl)) {
      els.bundleStatus.textContent = "Enter a different 10-digit BBL (hyphens allowed, e.g. 1-01138-1010).";
      return;
    }
    review.loading = true;
    els.bundleStatus.textContent = "Looking up the lot…";
    try {
      const data = await apiGet(`/v1/parcel/${encodeURIComponent(bbl)}`);
      if (data.parcel.bbl !== bbl || !Number.isFinite(data.assessment.finmkttot)) {
        throw new Error("The returned parcel or value could not be verified.");
      }
      if (bundleReview !== review) return;
      review.lots.set(bbl, data);
      els.bundleLotInput.value = "";
      els.bundleStatus.textContent = "";
      renderBundleLots();
    } catch {
      if (bundleReview === review) {
        els.bundleStatus.textContent = "Could not verify this lot on the city roll. Check the BBL and try again.";
      }
    } finally {
      review.loading = false;
    }
  }

  function renderParcel(data) {
    currentParcel = data;
    lastCoopEstimate = data.coop_default_estimate || null;
    lastCoopShareMeta = null;
    clearError();
    els.resultSection.hidden = false;

    const p = data.parcel;
    const scope = data.scope;
    const assess = data.assessment;
    const exp = data.exposure;
    const newParcel = bundleReview?.bbl !== p.bbl;
    if (newParcel) {
      const companion = possibleCompanionLots.get(p.bbl);
      bundleReview = { bbl: p.bbl, companion, enabled: Boolean(companion), lots: new Map([[p.bbl, data]]) };
      els.bundleLotInput.value = companion || "";
      els.bundleStatus.textContent = "";
    }
    const eligibleForReview = scope.schedule_type === "condo_coop";
    const needsReview = eligibleForReview && bundleReview.enabled;
    els.bundleReview.hidden = !eligibleForReview;
    els.bundleDetails.hidden = !needsReview;
    els.bundleToggle.checked = needsReview;
    els.bundleToggle.disabled = Boolean(bundleReview.companion);
    if (needsReview) renderBundleLots();

    const coopUnits = scope.is_coop_building ? (data.coop_units || null) : null;
    const dofUnit = Boolean(data.coop_default_estimate && data.coop_default_estimate.allocation_method === "dof_unit_value");
    const needsApt = Boolean(coopUnits && !coopUnits.selected);
    const badges = [
      `<span class="badge badge-blue">${escapeHtml(propertyKind(scope, p))} · Tax Class ${escapeHtml(p.curtaxclass || "?")}</span>`,
    ];
    if (needsReview) {
      badges.push('<span class="badge badge-blue">Combined residence needs review</span>');
    } else if (scope.is_coop_building && dofUnit) {
      badges.push('<span class="badge badge-blue">Value from DOF\'s apartment record</span>');
    } else if (scope.is_coop_building && !needsApt) {
      badges.push('<span class="badge badge-blue">Equal-share estimate</span>');
    }
    if (assess.has_protest_code) {
      badges.push(`<span class="badge badge-blue">Prior value protest on record</span>`);
    }

    els.parcelBadges.innerHTML = badges.join("");
    els.parcelAddressTitle.textContent = dofUnit ? `${p.full_address}, Apt ${coopUnits.selected}` : p.full_address;
    els.parcelSubline.textContent = `${p.borough_name || ""} · ZIP ${p.zip_code || "N/A"} · Block ${p.block}, Lot ${p.lot} (BBL ${p.bbl})`;

    const displayExposure = scope.is_coop_building && data.coop_default_estimate
      ? data.coop_default_estimate.exposure
      : exp;
    const reportApplies = !needsReview && !needsApt && Boolean(
      displayExposure.above_entry_threshold || (scope.is_coop_building && !dofUnit && exp.above_entry_threshold)
    );

    if (els.verdictCallout) {
      els.verdictCallout.className = "verdict-box";
      const message = !scope.in_scope
        ? escapeHtml(scope.scope_reason)
        : dofUnit
          ? `DOF's July 24, 2026 roll lists apartment ${escapeHtml(coopUnits.selected)} at its own market value, used here.`
          : needsApt
            ? `DOF lists its own value for ${fmtNum(coopUnits.count)} apartments in this building. Pick yours above to see it.`
        : scope.is_coop_building
          ? "The roll records a building value. Any displayed unit amount assumes equal shares."
          : displayExposure.above_entry_threshold
            ? "At or above the threshold, the Phase 1 rate applies to the whole value."
            : "The recorded value is below the entry threshold.";
      const warning = exp.unusual_value_flag ? ` <strong>${escapeHtml(exp.unusual_value_note)}.</strong>` : "";
      const inPhaseWindow = !scope.is_coop_building && displayExposure.above_entry_threshold
        && Number.isFinite(assess.finmkttot) && assess.finmkttot < exp.entry_threshold + 50000;
      const boundary = inPhaseWindow
        ? ' Some November bills for values up to $50,000 above the threshold were lower than this amount. The city <a href="https://nychousingdata.com/stories/first-second-home-tax-bills/#december-billing-corrections">began correcting them on December 2</a>, so check your account for a second surcharge entry.'
        : "";
      const belowNote = !reportApplies && exp.in_scope && !needsApt
        ? `<p>No ${isFreeMode() ? "unit" : `$${reportCfg.priceUsd} unit`} report is needed because this parcel sits below the statutory threshold. For a building-wide summary, see <a href="./for-buildings/">For Buildings &amp; Boards</a>.</p>`
        : "";
      els.verdictCallout.innerHTML = `<p>${message}${boundary}${warning}</p>${belowNote}<p>Public-record data, not legal, tax or appraisal advice. This report does not suggest any value to claim or whether to appeal.</p>`;
      if (needsReview) {
        els.verdictCallout.textContent = "Confirm which apartments the city treats as one residence before estimating the surcharge.";
      }
      els.verdictCallout.hidden = false;
    }

    if (els.paidReportBox) {
      const canBuy = reportApplies && (reportCfg.dynamic || reportCfg.enabled);
      els.paidReportBox.hidden = true;
      if (canBuy && els.paidReportBuyBtn) {
        els.paidReportBuyBtn.textContent = unlockLabel();
      }
    }

    if (reportApplies && reportCfg.previewEnabled) {
      els.reportPreviewBtn.href = `${apiBase}/v1/report/sample.pdf`;
      els.reportPreviewBtn.textContent = "See a sample report";
      els.reportPreviewBtn.hidden = false;
    } else {
      els.reportPreviewBtn.hidden = true;
    }

    if (isFreeMode()) {
      els.reportCheckoutBtn.hidden = true;
    } else if (reportApplies && reportCfg.dynamic) {
      els.reportCheckoutBtn.href = "#";
      els.reportCheckoutBtn.removeAttribute("target");
      els.reportCheckoutBtn.removeAttribute("rel");
      els.reportCheckoutBtn.textContent = reportCfg.label;
      els.reportCheckoutBtn.hidden = false;
    } else if (reportApplies && reportCfg.enabled) {
      const sep = reportCfg.url.includes("?") ? "&" : "?";
      els.reportCheckoutBtn.href = `${reportCfg.url}${sep}client_reference_id=${encodeURIComponent(p.bbl)}&bbl=${encodeURIComponent(p.bbl)}`;
      els.reportCheckoutBtn.setAttribute("target", "_blank");
      els.reportCheckoutBtn.setAttribute("rel", "noopener");
      els.reportCheckoutBtn.textContent = reportCfg.label;
      els.reportCheckoutBtn.hidden = false;
    } else {
      els.reportCheckoutBtn.hidden = true;
    }

    if (partnerCfg.enabled) {
      els.partnerInquiryBtn.href = `${partnerCfg.url}${partnerCfg.url.includes("?") ? "&" : "?"}bbl=${encodeURIComponent(p.bbl)}`;
      els.partnerInquiryBtn.textContent = partnerCfg.label;
      els.partnerInquiryBtn.hidden = false;
    } else {
      els.partnerInquiryBtn.hidden = true;
    }

    const surchargeNote = dofUnit
      ? `Apartment ${coopUnits.selected}, DOF value, if non-primary`
      : scope.is_coop_building
      ? `Illustrative equal-split unit (${fmtNum(p.coop_apts || p.units || 1)} units) if non-primary`
      : `If covered and non-primary (${exp.band_label})`;

    els.primaryKpiGrid.innerHTML = `
      <div class="kpi-box">
        <div class="kpi-label">DOF Final Market Value</div>
        <div class="kpi-value">${fmtUsd(assess.finmkttot)}</div>
        <div class="kpi-note">YoY vs prior roll: ${assess.yoy_mkt_change_pct !== null ? fmtPct(assess.yoy_mkt_change_pct) : "N/A"}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Phase 1 Statutory Rate</div>
        <div class="kpi-value">${fmtPct(displayExposure.statutory_rate_pct)}</div>
        <div class="kpi-note">${escapeHtml(displayExposure.band_label)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Illustrative Annual Surcharge</div>
        <div class="kpi-value">${fmtUsd(displayExposure.annual_surcharge_if_non_primary)}</div>
        <div class="kpi-note">${escapeHtml(surchargeNote)}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Phase 1 Two-Year Total</div>
        <div class="kpi-value">${fmtUsd(displayExposure.phase1_two_year_total)}</div>
        <div class="kpi-note">TC107 deadline: ${escapeHtml(scope.tc107_deadline_label)}</div>
      </div>
    `;

    els.primaryKpiGrid.hidden = true;
    els.cliffDetails.closest(".cliff-card").hidden = needsReview;
    if (needsApt) els.primaryKpiGrid.innerHTML = "";
    renderCliffPanel(scope, displayExposure, needsApt);
    renderAssessmentPanel(p, assess, scope);
    renderCoopPanel(p, scope, needsApt ? null : data.coop_default_estimate);
    if (needsReview) els.coopCalculatorCard.hidden = true;
    renderBuildingContext(p, data.building_context, Boolean(data.evidence_gated), scope.is_coop_building);
    renderAcrisSales(data.acris_sales, scope.is_coop_building);
    renderIncomeContext(data.income_context);
    renderDisclaimers(data.disclaimers);
    const collapseMobile = Boolean(window.matchMedia && window.matchMedia("(max-width: 760px)").matches);
    els.resultSection.querySelectorAll("details.card-accordion").forEach((det) => {
      det.open = !collapseMobile;
    });
    if (needsReview) {
      els.resultSection.querySelectorAll(".locked-box").forEach((box) => { box.hidden = true; });
    }

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("bbl", p.bbl);
    if (coopUnits && coopUnits.selected) nextUrl.searchParams.set("apt", coopUnits.selected);
    else nextUrl.searchParams.delete("apt");
    nextUrl.searchParams.delete("session_id");
    nextUrl.searchParams.delete("checkout");
    window.history.replaceState({}, "", nextUrl.toString());
    lastAnswerCtx = { p, scope, assess, exp, displayExposure, reportApplies, needsReview, coopEstimate: data.coop_default_estimate, coopUnits, dofUnit, needsApt };
    renderAnswer(lastAnswerCtx);
    if (newParcel && needsReview && bundleReview.companion) {
      lookUpBundleLot(bundleReview.companion);
    }
  }

  function renderCliffPanel(scope, exp, needsApt) {
    if (!exp.in_scope) {
      els.cliffDetails.innerHTML = `<div class="callout-box callout-info">${escapeHtml(scope.scope_reason)}</div>`;
      return;
    }
    if (needsApt) {
      // DOF lists each apartment's own value here, so a building average would mislead.
      els.cliffDetails.innerHTML = `
        <table class="kv-table">
          <tr><th>Property type</th><td>Co-op (Class 2)</td></tr>
          <tr><th>Surcharge line</th><td>${fmtUsd(exp.entry_threshold)} per apartment</td></tr>
        </table>
        <div class="callout-box callout-info">Pick your apartment above to see its city value, rate and any charge. Apartments in the same co-op can fall on different sides of the line.</div>`;
      return;
    }
    const cliff = exp.cliff;
    const next = exp.next_threshold_above;
    const rows = [
      `<tr><th>Property type</th><td>${exp.schedule_type === "house_1_to_3" ? "1–3 family house (Class 1)" : "Condo or co-op (Class 2)"}</td></tr>`,
      `<tr><th>Surcharge line</th><td>${fmtUsd(exp.entry_threshold)}</td></tr>`,
      `<tr><th>Rate band</th><td>${escapeHtml(exp.band_label)}</td></tr>`,
    ];
    if (exp.phase1_two_year_total) {
      rows.push(`<tr><th>Two-year total if not a primary residence (July 2026–June 2028)</th><td>${fmtUsd(exp.phase1_two_year_total)}</td></tr>`);
    }
    if (cliff) {
      rows.push(
        `<tr><th>Lower edge of this rate band</th><td>${fmtUsd(cliff.next_lower_bracket_boundary)}</td></tr>`
      );
    }
    if (next) {
      rows.push(
        `<tr><th>Room before the ${fmtPct(next.next_rate_pct)} band</th><td>${fmtUsd(next.headroom_dollars)} (${fmtPct(next.headroom_pct)})</td></tr>`
      );
    }

    const dofApt = currentParcel && currentParcel.coop_default_estimate && currentParcel.coop_default_estimate.allocation_method === "dof_unit_value";
    const callout = scope.is_coop_building && !dofApt
      ? '<div class="callout-box callout-info">The bracket shown uses an equal-share unit estimate. Enter actual unit shares below if available.</div>'
      : "";
    const unusual = exp.unusual_value_flag
      ? `<div class="callout-box callout-warn">${escapeHtml(exp.unusual_value_note || "unusual value; check the parcel class")}</div>`
      : "";
    els.cliffDetails.innerHTML = `<table class="kv-table">${rows.join("")}</table>${callout}${unusual}`;
  }

  function renderAssessmentPanel(p, assess, scope) {
    const unitRow = scope.is_coop_building
      ? `<tr><th>Units / co-op apartments</th><td>${p.units ?? "N/A"} / ${p.coop_apts ?? "N/A"}</td></tr>`
      : `<tr><th>Residential units</th><td>${p.units ?? "N/A"}</td></tr>`;
    const protestVal = assess.protest_details_gated
      ? `Yes — code &amp; attorney group in the ${reportNoun()}`
      : `${escapeHtml(assess.protest_1 || "None")} / ${escapeHtml(assess.attorney_group1 || "None")}`;
    els.assessmentDetails.innerHTML = `
      <table class="kv-table">
        <tr><th>Assessment roll</th><td>${escapeHtml(p.year)} / Period ${escapeHtml(p.period)} (Final)</td></tr>
        <tr><th>Last year's market value</th><td>${fmtUsd(assess.pymkttot)}</td></tr>
        <tr><th>Assessed value</th><td>${fmtUsd(assess.finacttot)}</td></tr>
        <tr><th>Taxable value</th><td>${fmtUsd(assess.fintxbtot)}</td></tr>
        <tr><th>Assessed value as share of market value</th><td>${assess.assessed_to_market_ratio !== null ? fmtPct(assess.assessed_to_market_ratio * 100, 2) : "N/A"}</td></tr>
        <tr><th>Year built / floor area</th><td>${p.yrbuilt || "N/A"} / ${p.gross_sqft ? fmtNum(p.gross_sqft) : "N/A"} sqft</td></tr>
        ${unitRow}
        <tr><th>Past value protest</th><td>${protestVal}</td></tr>
        <tr><th>Form TC107 deadline</th><td>${escapeHtml(scope.tc107_deadline_label)}</td></tr>
      </table>
    `;
  }

  function renderCoopPanel(p, scope, defaultEstimate) {
    if (!scope.is_coop_building) {
      els.coopCalculatorCard.hidden = true;
      els.coopEstimateOutput.innerHTML = "";
      return;
    }
    els.coopCalculatorCard.hidden = false;
    els.unitSharesInput.value = "";
    els.totalSharesInput.value = "";
    els.sharePctInput.value = "";
    if (defaultEstimate) {
      renderCoopEstimateOutput(defaultEstimate);
    } else {
      els.coopEstimateOutput.innerHTML = "";
    }
  }

  function renderCoopEstimateOutput(estimate, shareMeta) {
    const exp = estimate.exposure;
    const cliff = exp.cliff;
    const bldgVal = Number(estimate.building_market_value);
    let bracketNote = "";
    if (Number.isFinite(bldgVal) && bldgVal > 0 && estimate.allocation_method !== "dof_unit_value") {
      const thresholds = [1000000, 3000000, 5000000];
      const parts = thresholds.map(function (t) {
        const pct = (t / bldgVal) * 100;
        const shareStr = shareMeta && Number.isFinite(shareMeta.totalShares) && shareMeta.totalShares > 0
          ? ` (${fmtNum(Math.ceil((t / bldgVal) * shareMeta.totalShares))} of ${fmtNum(shareMeta.totalShares)} shares)`
          : "";
        return `${pct.toFixed(3)}% = ${fmtUsd(t)}${shareStr}`;
      });
      bracketNote = `<p class="muted-line" style="margin-top:10px">At this building's FY2027 roll value (${fmtUsd(bldgVal)}), pure arithmetic puts the brackets at: ${escapeHtml(parts.join(" · "))}. Public-record division only; not valuation advice.</p>`;
    }
    els.coopEstimateOutput.innerHTML = `
      <div class="stats-grid">
        <div class="kpi-box">
          <div class="kpi-label">Apartment value</div>
          <div class="kpi-value">${fmtUsd(estimate.estimated_unit_market_value)}</div>
          <div class="kpi-note">${estimate.allocation_method === "dof_unit_value" ? `Apartment ${escapeHtml(estimate.aptno)} on DOF's July 24, 2026 roll` : `${fmtPct(estimate.ownership_pct, 3)} of ${fmtUsd(estimate.building_market_value)} (${({ equal_apartment_fallback: "equal shares", unit_shares: "your shares", share_pct: "your share" })[estimate.allocation_method] || "estimate"})`}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Rate</div>
          <div class="kpi-value">${fmtPct(exp.statutory_rate_pct)}</div>
          <div class="kpi-note">${escapeHtml(exp.band_label)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Yearly charge if not a primary residence</div>
          <div class="kpi-value">${fmtUsd(exp.annual_surcharge_if_non_primary)}</div>
          <div class="kpi-note">${cliff ? `At or above the ${fmtUsd(exp.entry_threshold)} entry threshold` : `Below the ${fmtUsd(exp.entry_threshold)} entry threshold`}</div>
        </div>
      </div>
      ${bracketNote}
    `;
  }

  function renderIncomeContext(ic) {
    let card = document.getElementById("incomeCompsCard");
    const comps = ic && Array.isArray(ic.comparables) ? ic.comparables : (ic && Array.isArray(ic.comps) ? ic.comps : []);
    if (!ic || (!ic.subject && !comps.length)) {
      if (card) card.hidden = true;
      return;
    }
    if (!card) {
      card = document.createElement("article");
      card.id = "incomeCompsCard";
      card.className = "card income-card";
      const caveats = els.resultSection.querySelector(".caveats-card");
      if (caveats) els.resultSection.insertBefore(card, caveats);
      else els.resultSection.appendChild(card);
    }
    const fmtSf = (v) => v != null && Number.isFinite(Number(v)) ? `$${Number(v).toFixed(2)}/sf` : "N/A";
    const subj = ic.subject || {};
    const ry = ic.report_year || subj.report_year || "";
    const staleNote = ry && Number(ry) <= 2021
      ? ` <span class="badge badge-blue">Report year ${escapeHtml(ry)}</span>`
      : "";
    const multiNote = ic.multiple_residential_sections && ic.section
      ? ` Multiple residential sections matched this condo; section ${escapeHtml(ic.section)} is shown.`
      : "";
    const subjRow = (subj.gross_income_per_sqft != null || subj.expense_per_sqft != null || subj.market_value_per_sqft != null)
      ? `<p class="muted-line">DOF published inputs${ry ? ` (report year ${escapeHtml(ry)})` : ""}${staleNote}: Gross income ${fmtSf(subj.gross_income_per_sqft)} · Expenses ${fmtSf(subj.expense_per_sqft)} · Market value ${fmtSf(subj.market_value_per_sqft)}.${multiNote}</p>`
      : `<p class="muted-line">DOF published rental-building comparisons${ry ? ` (report year ${escapeHtml(ry)})` : ""}${staleNote}.${multiNote}</p>`;
    const compRows = comps.map(function (c) {
      return `<tr>
        <td>${escapeHtml(c.address || c.bbl || "-")}</td>
        <td>${c.year_built ? escapeHtml(Math.round(Number(c.year_built))) : "-"}</td>
        <td>${c.total_units != null ? fmtNum(Math.round(Number(c.total_units))) : "-"}</td>
        <td>${c.distance_miles != null ? `${Number(c.distance_miles).toFixed(2)} mi` : "-"}</td>
        <td>${fmtSf(c.gross_income_per_sqft)}</td>
        <td>${fmtSf(c.expense_per_sqft)}</td>
      </tr>`;
    }).join("");
    const tableHtml = compRows
      ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Comparable rental</th><th>Built</th><th>Units</th><th>Distance</th><th>Income/sf</th><th>Expense/sf</th></tr></thead><tbody>${compRows}</tbody></table></div>`
      : "";
    card.innerHTML = `<details class="card-accordion" open><summary class="card-accordion-summary">DOF published rental comps${ry ? ` (${escapeHtml(ry)})` : ""}</summary><div class="card-accordion-body">${subjRow}${tableHtml}<p class="small-note" style="margin-top:8px">Published public records only. This tool does not suggest what value to claim on Form TC107.</p></div></details>`;
    card.hidden = false;
  }

  function renderBuildingContext(p, ctx, evidenceGated, isCoop) {
    els.blockUnitsTableWrap.hidden = true;
    els.blockUnitsTableWrap.innerHTML = "";
    // Condos are grouped by building; co-ops and houses are grouped by tax block.
    const byBlock = String(ctx.grouping || "").startsWith("block:");
    document.getElementById("buildingCardTitle").textContent = byBlock ? "On your block" : "Your building";
    document.getElementById("buildingCardNote").textContent = byBlock
      ? "Homes and buildings on the same tax block. A co-op building counts once."
      : "Compare other units in the same condo building.";
    els.loadBlockUnitsBtn.textContent = byBlock ? "Show properties on this block" : "Show units in this building";
    const hideBulk = Boolean(evidenceGated || apiFlags.bulkRequiresKey);
    els.loadBlockUnitsBtn.hidden = hideBulk;

    let extraHtml = "";
    if (evidenceGated) {
      extraHtml = `
        <div class="locked-box">
          <div><strong>In the ${reportNoun()}:</strong> ${byBlock ? "city values for up to 12 other properties on the block" : "city values for up to 12 other units in the building"}, to compare with yours.</div>
          <button type="button" class="btn-primary btn-sm js-unlock-pdf">${unlockLabel()}</button>
        </div>
      `;
    } else if (apiFlags.bulkRequiresKey) {
      extraHtml = `<p class="muted-line" style="margin-top:10px">Block-level unit exports are available for full-building audits or via B2B API key (<a href="#for-firms">see below</a>).</p>`;
    }

    els.buildingContextSummary.innerHTML = `
      <table class="kv-table">
        <tr><th>${byBlock ? "Properties on this block" : "Properties in this building"}</th><td>${fmtNum(ctx.parcel_count)}</td></tr>
        <tr><th>At or over the line</th><td>${fmtNum(ctx.above_threshold_parcels ?? ctx.above_threshold_count)}</td></tr>
        <tr><th>Near a rate line</th><td>${fmtNum(ctx.near_boundary_parcels ?? ctx.near_boundary_count)}</td></tr>
        ${isCoop ? "" : `<tr><th>Yearly surcharge if none is a primary residence</th><td>${fmtUsd(ctx.total_illustrative_annual_surcharge)}</td></tr>`}
      </table>
      ${extraHtml}
    `;
  }

  function renderAcrisSales(acris, isCoop) {
    // A co-op lot carries the whole building's value, so a ratio to one apartment's sale means nothing.
    const showRatio = Boolean(acris && acris.finmkttot_to_last_sale_ratio && !isCoop);
    if (acris && acris.gated) {
      const ratioNote = showRatio
        ? `<p class="muted-line">Latest DOF Market Value / Last Sale Ratio: <strong>${Number(acris.finmkttot_to_last_sale_ratio).toFixed(2)}x</strong> (${fmtNum(acris.sale_count)} indexed parcel sale${acris.sale_count === 1 ? "" : "s"})</p>`
        : isCoop
        ? `<p class="muted-line">Recorded sales found for this building: ${Number(acris.sale_count) >= 10 ? "10 or more" : fmtNum(acris.sale_count || 0)}.</p>`
        : `<p class="muted-line">${fmtNum(acris.sale_count || 0)} direct parcel sale(s) plus building/ZIP comparable sales indexed in this roll.</p>`;
      els.acrisSalesWrap.innerHTML = `
        ${ratioNote}
        <div class="locked-box">
          <div><strong>In the ${reportNoun()}:</strong> each recorded sale with its date, price and deed number, up to 8 sales nearby, and what changes in July 2028.</div>
          <button type="button" class="btn-primary btn-sm js-unlock-pdf">${unlockLabel()}</button>
        </div>
      `;
      return;
    }
    if (!acris || !acris.recent_sales || acris.recent_sales.length === 0) {
      els.acrisSalesWrap.innerHTML = `
        <p class="muted-line">
          No ACRIS residential sales linked to BBL ${escapeHtml(currentParcel.parcel.bbl)} in this index
          (optional <code>sales.csv.gz</code> + <code>links.csv.gz</code> linkage applies when loaded at build time).
        </p>
      `;
      return;
    }
    const ratioNote = showRatio
      ? `<p class="muted-line">Latest DOF Market Value / Last Sale Ratio: <strong>${Number(acris.finmkttot_to_last_sale_ratio).toFixed(2)}x</strong></p>`
      : "";
    const rows = acris.recent_sales
      .map(function (sale) {
        const financing =
          sale.financed === null
            ? "Unlinked"
            : sale.financed
            ? `${sale.cema ? "CEMA Mortgage" : "Mortgage"} (${fmtUsd(sale.mortgage_amount)})`
            : "Cash / No Mtge";
        return `
          <tr>
            <td>${escapeHtml(sale.sale_date || "N/A")}</td>
            <td><strong>${fmtUsd(sale.sale_price)}</strong></td>
            <td>${escapeHtml(financing)}</td>
            <td><code>${escapeHtml(sale.deed_document_id || "-")}</code></td>
          </tr>
        `;
      })
      .join("");
    els.acrisSalesWrap.innerHTML = `
      ${ratioNote}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Sale Date</th><th>Sale Price</th><th>Financing</th><th>Deed record</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderDisclaimers(disclaimers) {
    const items = Object.values(disclaimers || {});
    els.disclaimersList.innerHTML = items
      .map(function (line) {
        return `<li>${escapeHtml(line)}</li>`;
      })
      .join("");
  }

  function propertyKind(scope, p) {
    if (scope.is_coop_building) return "Co-op building";
    if (scope.schedule_type === "condo_coop") return "Condo unit";
    if (scope.in_scope) return "1–3 family house";
    return `Building class ${p.bldg_class || "N/A"}`;
  }

  let stickyBuy = null;
  let answerVisible = true;
  function updateStickyBuy(text) {
    if (!stickyBuy) {
      stickyBuy = document.createElement("div");
      stickyBuy.className = "sticky-buy";
      stickyBuy.hidden = true;
      stickyBuy.innerHTML = `<span class="sticky-buy-text"></span><button type="button" class="btn-primary js-unlock-pdf">Get the report ($${reportCfg.priceUsd})</button>`;
      document.body.appendChild(stickyBuy);
      if ("IntersectionObserver" in window && els.answerBlock) {
        new IntersectionObserver(function (entries) {
          answerVisible = entries[0].isIntersecting;
          stickyBuy.hidden = !stickyBuy.dataset.on || answerVisible;
        }).observe(els.answerBlock);
      }
    }
    stickyBuy.dataset.on = text ? "1" : "";
    stickyBuy.querySelector(".sticky-buy-text").textContent = text;
    stickyBuy.hidden = !text || answerVisible;
  }

  document.addEventListener("click", function (evt) {
    const again = evt.target.closest && evt.target.closest(".js-search-again");
    if (!again) return;
    evt.preventDefault();
    els.searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
    els.searchInput.focus({ preventScroll: true });
    els.searchInput.select();
  });

  function reminderLinks(isoDate, p) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
    if (!m) return "";
    const day = m[1] + m[2] + m[3];
    const next = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10).replace(/-/g, "");
    const title = "File NYC Form TC107 (pied-à-terre tax appeal)";
    const details = "Deadline to file Form TC107 with the NYC Tax Commission. Guide and official form: https://nychousingdata.com/tc107-guide/";
    const gcal = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) +
      "&dates=" + day + "/" + next + "&details=" + encodeURIComponent(details);
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NYC Housing Data//TC107//EN", "BEGIN:VEVENT",
      "UID:tc107-" + day + "@nychousingdata.com", "DTSTAMP:20261205T000000Z", "DTSTART;VALUE=DATE:" + day, "DTEND;VALUE=DATE:" + next,
      "SUMMARY:" + title, "DESCRIPTION:" + details,
      "BEGIN:VALARM", "TRIGGER:-P14D", "ACTION:DISPLAY", "DESCRIPTION:" + title, "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const icsHref = "data:text/calendar;charset=utf-8," + encodeURIComponent(ics);
    const addr = p && p.full_address ? p.full_address : "my property";
    const mail = "mailto:loschi.pablo@gmail.com?subject=" + encodeURIComponent("Remind me before the TC107 deadline") +
      "&body=" + encodeURIComponent("Please email me two weeks before the TC107 appeal deadline for " + addr + ".");
    return `<span class="answer-remind">Remind me: <a href="${gcal}" target="_blank" rel="noopener">Google Calendar</a><span aria-hidden="true"> · </span><a href="${icsHref}" download="tc107-deadline.ics">Apple or Outlook</a><span aria-hidden="true"> · </span><a href="${mail}">by email</a></span>`;
  }

  function renderAnswer(ctx) {
    if (!els.answerBlock) return;
    const { p, scope, assess, exp, displayExposure, reportApplies, needsReview, coopEstimate, coopUnits, dofUnit, needsApt } = ctx;
    let state = "below";
    let headline = "Below the line: no surcharge on this value";
    const zeroRoll = exp.in_scope && !needsReview && !needsApt && !scope.is_coop_building && Number(assess.finmkttot) === 0;
    if (needsReview) { state = "review"; headline = "Check first: this home may combine apartments"; }
    else if (!exp.in_scope) { state = "out"; headline = "Outside the surcharge"; }
    else if (needsApt) { state = "review"; headline = "Co-op: pick your apartment"; }
    else if (zeroRoll) { state = "review"; headline = "Listed at $0 on FY2027 roll — verify construction/CO status under § 1351(g)"; }
    else if (dofUnit) { state = displayExposure.above_entry_threshold ? "over" : "below"; headline = displayExposure.above_entry_threshold ? "Over the line" : "Below the line: no surcharge on this value"; }
    else if (scope.is_coop_building) { state = displayExposure.above_entry_threshold ? "over" : "below"; headline = coopEstimate && (coopEstimate.allocation_method === "unit_shares" || coopEstimate.allocation_method === "share_pct") ? (displayExposure.above_entry_threshold ? "Over the line (from your shares)" : "Below the line (from your shares)") : "Co-op: estimate from your shares"; }
    else if (displayExposure.above_entry_threshold) { state = "over"; headline = "Over the line"; }
    const value = scope.is_coop_building && coopEstimate ? coopEstimate.estimated_unit_market_value : assess.finmkttot;
    const isCustomShare = coopEstimate && (coopEstimate.allocation_method === "unit_shares" || coopEstimate.allocation_method === "share_pct");
    const valueLabel = dofUnit ? `Apt ${coopUnits.selected} market value (DOF)` : isCustomShare ? `Estimated unit value (${fmtPct(coopEstimate.ownership_pct, 3)} share)` : scope.is_coop_building ? "Estimated unit value (equal shares)" : "City market value";
    const picker = coopUnits ? `
      <div class="apt-picker">
        <label for="coopAptSelect">${needsApt ? "DOF lists its own value for each apartment here. Your apartment:" : "Another apartment:"}</label>
        <select id="coopAptSelect"><option value="">Choose…</option>${coopUnits.aptnos.map(function (a) { return `<option value="${escapeHtml(a)}"${a === coopUnits.selected ? " selected" : ""}>${escapeHtml(a)}</option>`; }).join("")}</select>
      </div>` : "";
    const freeOffer = isFreeMode() && reportApplies;
    const canBuy = !freeOffer && reportApplies && els.reportCheckoutBtn && !els.reportCheckoutBtn.hidden;
    const stats = exp.in_scope && !needsReview && !needsApt ? `
      <dl class="answer-stats">
        <div><dt>${escapeHtml(valueLabel)}</dt><dd>${fmtUsd(value)}</dd></div>
        <div><dt>Surcharge cutoff</dt><dd>${fmtUsd(displayExposure.entry_threshold)}</dd></div>
        <div><dt>Surcharge rate</dt><dd>${fmtPct(displayExposure.statutory_rate_pct)}</dd></div>
        <div><dt>Estimated charge per year if not a primary residence</dt><dd>${fmtUsd(displayExposure.annual_surcharge_if_non_primary)}</dd></div>
      </dl>` : "";
    const bbl = String(p.bbl || "");
    const billLabel = scope.is_coop_building ? "Open the co-op building’s NYC tax bill" : "Open the official NYC tax bill";
    const billNote = scope.is_coop_building
      ? "The city bills the co-op. Ask your board or managing agent about your apartment’s charge."
      : needsReview
        ? "This bill is for the selected tax lot. Check which apartments the city counts together."
        : "Open a statement to see the charges as of its date.";
    const billParams = new URLSearchParams({
      LMparent: "20", UseSearch: "no", jur: "65", mode: "soa_docs", pin: bbl, taxyr: "2027"
    });
    const billUrl = new URL("https://a836-pts-access.nyc.gov/care/datalets/datalet.aspx");
    billUrl.search = billParams;
    const historyUrl = new URL(billUrl);
    historyUrl.searchParams.set("mode", "acc_hist_summ");
    const bill = /^[1-5]\d{9}$/.test(bbl) ? `
      <div class="answer-bill">
        <a href="${escapeHtml(billUrl)}" target="_blank" rel="noopener">${billLabel}</a>
        <p>${billNote} <a class="answer-history" href="${escapeHtml(historyUrl.href)}" target="_blank" rel="noopener">Check for later charges</a>.</p>
      </div>` : "";
    const nearBelow = stats && state === "below" && Number.isFinite(value) &&
      value >= 0.9 * displayExposure.entry_threshold && value < displayExposure.entry_threshold
      ? '<p class="answer-note">Values close to the line can change on appeal or in next year\'s roll.</p>' : "";
    const deadlineShort = String(scope.tc107_deadline_label || "").replace(/\s*\(.*\)$/, "");
    const thumb = `
        <a class="answer-thumb" href="${apiBase}/v1/report/sample.pdf" target="_blank" rel="noopener" aria-label="Open a sample report">
          <img src="../assets/pied-a-terre/sample-unit-page1.png?v=20261204free" alt="" width="935" height="1210" loading="lazy">
        </a>`;
    const freeForm = freeOffer ? `
      <form class="free-report-form" id="freeReportForm" novalidate>
        <label class="free-report-label" for="freeReportEmail">Live values above are instant with no email needed. Want the free two-page PDF? Your email:</label>
        <div class="free-report-row">
          <input id="freeReportEmail" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" required placeholder="you@example.com">
          <button type="submit" class="btn-primary">Get the free report</button>
        </div>
        <p class="free-report-sample"><a class="answer-sample" href="${apiBase}/v1/report/sample.pdf" target="_blank" rel="noopener">Preview sample 2-page PDF first</a></p>
        <label class="free-report-consent"><input type="checkbox" name="consent"> Email me before the ${escapeHtml(deadlineShort || "appeal")} appeal deadline (you can unsubscribe any time)</label>
        ${reportCfg.turnstileSiteKey ? '<div class="free-report-turnstile" id="freeReportTurnstile"></div>' : ""}
        <p class="free-report-status" id="freeReportStatus" role="status" aria-live="polite"></p>
        <p class="free-report-trust">Built from the city's own records by Pablo Loschi, an independent researcher (<a href="../papers/">published work</a>). No owner names, no phone number, no sales calls.</p>
        <p class="free-report-privacy">I use your email to give you this report. Only if you tick the box, I also email you before the deadline; that email may mention paid services from this site. <a href="../privacy/#report-emails">Privacy</a></p>
      </form>
      <p class="answer-why">If the city's value looks too high, an appeal on Form TC107 by <strong>${escapeHtml(deadlineShort)}</strong> can lower or remove the charge. The Tax Commission considers primary residence only if you also challenge the value, or after the Department of Finance has ruled on your exemption application. The full report gathers the public records for it, free. It does not suggest a value to claim or promise an outcome.</p>
      <div class="answer-offer">
        ${thumb}
        <div class="answer-offer-body">
          <ul class="answer-includes">
            <li>How DOF valued the building and the rentals it compared it with</li>
            <li>Recorded sales and other units' city values</li>
            <li>A TC107 checklist to print</li>
          </ul>
          <div class="answer-cta"><a class="answer-sample" href="${apiBase}/v1/report/sample.pdf" target="_blank" rel="noopener">See a sample report</a></div>
          <p class="answer-compare">Filing services charge $1,000 or more to handle a case for you. This report is free and gives you the public records to file Form TC107 yourself, or to hand to your accountant or lawyer.</p>
          <p class="answer-proof">Checked against <a href="../stories/first-second-home-tax-bills/">200 public November 2026 tax bills</a>.</p>
          <p class="answer-trust">Two-page PDF from public NYC records · No payment · Questions? <a href="mailto:loschi.pablo@gmail.com?subject=Pied-%C3%A0-terre%20report%20question">Email Pablo</a></p>
        </div>
      </div>` : "";
    const cta = canBuy ? `
      <p class="answer-why">If the city's value looks too high, an appeal on Form TC107 by <strong>${escapeHtml(deadlineShort)}</strong> can lower or remove the charge. The Tax Commission considers primary residence only if you also challenge the value, or after the Department of Finance has ruled on your exemption application. The report gathers the public records for it. It does not suggest a value to claim or promise an outcome.</p>
      <div class="answer-offer">
        <a class="answer-thumb" href="${apiBase}/v1/report/sample.pdf" target="_blank" rel="noopener" aria-label="Open a sample report">
          <img src="../assets/pied-a-terre/sample-unit-page1.png?v=20261204free" alt="" width="935" height="1210" loading="lazy">
        </a>
        <div class="answer-offer-body">
          <ul class="answer-includes">
            <li>How DOF valued the building and the rentals it compared it with</li>
            <li>Recorded sales and other units' city values</li>
            <li>A TC107 checklist to print</li>
          </ul>
          <div class="answer-cta">
            <button type="button" class="btn-primary js-unlock-pdf">Get the full report ($${reportCfg.priceUsd})</button>
            <a class="answer-sample" href="${apiBase}/v1/report/sample.pdf" target="_blank" rel="noopener">See a sample report</a>
          </div>
          <p class="answer-compare">Filing services charge $1,000 or more to handle a case for you. This report costs $${reportCfg.priceUsd} and gives you the public records to file Form TC107 yourself, or to hand to your accountant or lawyer.</p>
          <p class="answer-proof">Checked against <a href="../stories/first-second-home-tax-bills/">200 public November 2026 tax bills</a>.</p>
          <p class="answer-trust">Two-page PDF from public NYC records · Secure payment by Stripe · <a href="../refunds/">Refund policy</a> · Questions? <a href="mailto:loschi.pablo@gmail.com?subject=Pied-%C3%A0-terre%20report%20question">Email Pablo</a></p>
        </div>
      </div>` : "";
    const nextSteps = !canBuy && !freeOffer && !needsApt && !needsReview ? `
      <p class="answer-next"><a href="#parcelSearch" class="js-search-again">Check another address</a><span aria-hidden="true"> · </span><a href="got-a-bill/">Got a bill? What to check</a><span aria-hidden="true"> · </span><a href="../notice-of-property-value/">January Notice of Property Value</a></p>` : "";
    const deadline = exp.in_scope && scope.tc107_deadline_label
      ? `<p class="answer-deadline">Appeal deadline (Form TC107): <strong>${escapeHtml(scope.tc107_deadline_label)}</strong>${reminderLinks(scope.tc107_deadline, p)}<span aria-hidden="true"> · </span><a href="../notice-of-property-value/">January Notice of Property Value guide</a></p>` : "";
    const note = state === "out" ? `<p class="answer-note">${escapeHtml(scope.scope_reason || "")}</p>` : "";
    [els.reportCheckoutBtn, els.reportPreviewBtn].forEach(function (b) { if (b) b.classList.toggle("dup-hidden", !!(canBuy || freeOffer)); });
    updateStickyBuy(canBuy ? `${fmtUsd(displayExposure.annual_surcharge_if_non_primary)}/yr if not a primary residence` : "");
    els.answerBlock.className = `answer-block answer-${state}`;
    els.answerBlock.querySelector(".answer-body").innerHTML = `<p class="answer-status">${escapeHtml(headline)}</p>${note}${picker}${stats}${bill}${nearBelow}${deadline}${freeOffer ? freeForm : cta}${nextSteps}`;
    const freeFormEl = document.getElementById("freeReportForm");
    if (freeFormEl) {
      freeFormEl.addEventListener("submit", submitFreeReport);
      mountTurnstile();
    }
    const aptSelect = document.getElementById("coopAptSelect");
    if (aptSelect) {
      aptSelect.addEventListener("change", function () {
        if (aptSelect.value) loadParcel(p.bbl, aptSelect.value);
      });
    }
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    els.answerBlock.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    els.answerBlock.focus({ preventScroll: true });
  }

  async function loadParcel(bbl, apt) {
    dismissSuggestions();
    const version = ++parcelVersion;
    els.resultSection.hidden = true;
    try {
      clearError();
      const aptQuery = apt ? `?apt=${encodeURIComponent(apt)}` : "";
      const data = await apiGet(`/v1/parcel/${encodeURIComponent(bbl)}${aptQuery}`);
      if (version === parcelVersion) renderParcel(data);
    } catch (err) {
      if (version === parcelVersion) showError("Couldn’t load this property. Check the address or lot number and try again.");
    }
  }

  els.bundleToggle.addEventListener("change", function () {
    bundleReview.enabled = els.bundleToggle.checked;
    renderParcel(currentParcel);
  });

  els.bundleForm.addEventListener("submit", function (event) {
    event.preventDefault();
    lookUpBundleLot(els.bundleLotInput.value.trim());
  });

  els.searchInput.addEventListener("input", function () {
    els.clearBtn.hidden = !els.searchInput.value.trim();
    dismissSuggestions();
    clearError();
    parcelVersion++;
    els.resultSection.hidden = true;
    debounceTimer = setTimeout(function () {
      runAutocomplete(els.searchInput.value);
    }, 140);
  });

  els.searchInput.addEventListener("keydown", function (evt) {
    if (evt.key === "Escape") {
      evt.preventDefault();
      dismissSuggestions();
      return;
    }
    if (els.acList.hidden || !acMatches.length) return;
    if (evt.key === "ArrowDown") {
      evt.preventDefault();
      activeAcIndex = (activeAcIndex + 1) % acMatches.length;
      updateAcHighlight();
    } else if (evt.key === "ArrowUp") {
      evt.preventDefault();
      activeAcIndex = (activeAcIndex - 1 + acMatches.length) % acMatches.length;
      updateAcHighlight();
    } else if (evt.key === "Enter") {
      evt.preventDefault();
      const chosen = acMatches[activeAcIndex >= 0 ? activeAcIndex : 0];
      if (chosen) {
        selectMatch(chosen);
      }

    }
  });

  if (els.searchForm) {
    els.searchForm.addEventListener("submit", async function (evt) {
      evt.preventDefault();
      clearTimeout(debounceTimer);
      clearError();
      const q = els.searchInput.value.trim();
      if (!q) { els.searchInput.focus(); return; }
      if (/^[1-5]\d{9}$/.test(q.replace(/\D/g, "")) && /^[\d\s-]+$/.test(q)) {
        const norm = normalizeBblInput(q);
        if (norm) { els.acList.hidden = true; loadParcel(norm); return; }
      }
      if (!els.acList.hidden && acMatches.length) { selectMatch(acMatches[activeAcIndex >= 0 ? activeAcIndex : 0]); return; }
      if (!await runAutocomplete(q)) return;
      if (acMatches.length >= 1) {
        selectMatch(acMatches[0]);
      } else {
        showError("No match found. Try the street number and name, add the apartment, or use the 10-digit tax lot number on your city notice.");
      }
    });
  }

  els.clearBtn.addEventListener("click", function () {
    els.searchInput.value = "";
    els.searchInput.dispatchEvent(new Event("input"));
    dismissSuggestions();
    els.searchInput.focus();
  });

  document.addEventListener("click", function (evt) {
    if (!evt.target.closest(".search-shell")) {
      dismissSuggestions();
    }
  });

  els.coopForm.addEventListener("submit", async function (evt) {
    evt.preventDefault();
    if (!currentParcel) {
      return;
    }
    const qs = new URLSearchParams({ bbl: currentParcel.parcel.bbl });
    const pct = els.sharePctInput.value.trim();
    const uShares = els.unitSharesInput.value.trim();
    const tShares = els.totalSharesInput.value.trim();

    if (pct) {
      qs.set("share_pct", pct);
    } else if (uShares && tShares) {
      qs.set("unit_shares", uShares);
      qs.set("total_shares", tShares);
    }

    try {
      clearError();
      const data = await apiGet(`/v1/coop-estimate?${qs.toString()}`);
      lastCoopEstimate = data.estimate;
      lastCoopShareMeta = tShares ? { totalShares: Number(tShares) } : null;
      renderCoopEstimateOutput(data.estimate, lastCoopShareMeta);
      if (lastAnswerCtx && currentParcel && lastAnswerCtx.p.bbl === currentParcel.parcel.bbl) {
        const estExp = data.estimate.exposure;
        lastAnswerCtx = Object.assign({}, lastAnswerCtx, {
          displayExposure: estExp,
          coopEstimate: data.estimate,
          dofUnit: false,
          needsApt: false,
        });
        renderCliffPanel(lastAnswerCtx.scope, estExp, false);
        renderAnswer(lastAnswerCtx);
      }
    } catch (err) {
      showError(`Co-op calculation error: ${err.message}`);
    }
  });

  els.loadBlockUnitsBtn.addEventListener("click", async function () {
    if (!currentParcel) {
      return;
    }
    const p = currentParcel.parcel;
    try {
      clearError();
      const res = await apiGet(
        `/v1/building-units/${encodeURIComponent(p.boro)}/${encodeURIComponent(p.block)}?limit=25`
      );
      const rows = (res.units || [])
        .map(function (u) {
          return `
            <tr>
              <td><button class="unit-link" type="button" data-bbl="${escapeHtml(u.bbl)}">${escapeHtml(u.full_address)}</button></td>
              <td>${escapeHtml(u.bldg_class || "-")}</td>
              <td>${fmtUsd(u.finmkttot)}</td>
              <td>${fmtPct(u.statutory_rate_pct)}</td>
              <td>${u.near_boundary ? "Yes" : "No"}</td>
            </tr>
          `;
        })
        .join("");

      els.blockUnitsTableWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr><th>Unit</th><th>Class</th><th>City value</th><th>Rate</th><th>Near a rate line</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
      els.blockUnitsTableWrap.hidden = false;
      els.blockUnitsTableWrap.querySelectorAll(".unit-link").forEach(function (btn) {
        btn.addEventListener("click", function () {
          loadParcel(btn.getAttribute("data-bbl"));
        });
      });
    } catch (err) {
      showError(`Could not load block units: ${err.message}`);
    }
  });

  els.copyCitationBtn.addEventListener("click", async function () {
    if (!currentParcel) {
      return;
    }
    const p = currentParcel.parcel;
    const dofUnit = currentParcel.coop_default_estimate && currentParcel.coop_default_estimate.allocation_method === "dof_unit_value";
    const aptSel = currentParcel.coop_units && currentParcel.coop_units.selected;
    const activeEst = lastCoopEstimate || currentParcel.coop_default_estimate;
    const useUnit = currentParcel.scope.is_coop_building && activeEst && (dofUnit || activeEst.allocation_method === "unit_shares" || activeEst.allocation_method === "share_pct");
    const addr = dofUnit && aptSel ? `${p.full_address}, Apt ${aptSel}` : p.full_address;
    const val = useUnit ? activeEst.estimated_unit_market_value : currentParcel.assessment.finmkttot;
    const exp = useUnit ? activeEst.exposure : currentParcel.exposure;
    const valLabel = dofUnit ? `DOF Apt ${aptSel} market value` : useUnit ? `Estimated unit value (${fmtPct(activeEst.ownership_pct, 3)} share)` : `NYC DOF ${p.year} Final Roll market value`;
    const text = [
      `${addr} (${p.borough_name}, BBL ${p.bbl})`,
      `${valLabel}: ${fmtUsd(val)} (${exp.band_label})`,
      `Source: ${currentParcel.citation.source_label} — ${window.location.href}`,
    ].join(" | ");
    try {
      await navigator.clipboard.writeText(text);
      els.copyCitationBtn.textContent = "Copied!";
      setTimeout(function () {
        els.copyCitationBtn.textContent = "Copy link";
      }, 1800);
    } catch (_err) {
      showError(`Citation text ready: ${text}`);
    }
  });

  // Cloudflare Turnstile: only loaded when the API reports a site key, and only when the free form is shown.
  let turnstileWidgetId = null;
  let turnstileScriptPromise = null;
  function loadTurnstileScript() {
    if (window.turnstile) return Promise.resolve();
    if (!turnstileScriptPromise) {
      turnstileScriptPromise = new Promise(function (resolve, reject) {
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.onload = resolve;
        s.onerror = function () { turnstileScriptPromise = null; reject(new Error("check unavailable")); };
        document.head.appendChild(s);
      });
    }
    return turnstileScriptPromise;
  }
  function mountTurnstile() {
    const box = document.getElementById("freeReportTurnstile");
    turnstileWidgetId = null;
    if (!box || !reportCfg.turnstileSiteKey) return;
    loadTurnstileScript().then(function () {
      if (!document.body.contains(box) || !window.turnstile) return;
      turnstileWidgetId = window.turnstile.render(box, { sitekey: reportCfg.turnstileSiteKey, theme: "light" });
    }).catch(function () {
      const st = document.getElementById("freeReportStatus");
      if (st) st.textContent = "The person check could not load. Please reload the page and try again.";
    });
  }

  let freePending = false;
  async function submitFreeReport(evt) {
    evt.preventDefault();
    const form = evt.currentTarget;
    const statusEl = form.querySelector(".free-report-status");
    const input = form.querySelector('input[name="email"]');
    const button = form.querySelector('button[type="submit"]');
    const email = input.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      statusEl.textContent = "Please enter a valid email address.";
      input.focus();
      return;
    }
    if (freePending || !currentParcel) return;
    let turnstileToken;
    if (reportCfg.turnstileSiteKey) {
      turnstileToken = window.turnstile && turnstileWidgetId !== null ? window.turnstile.getResponse(turnstileWidgetId) : "";
      if (!turnstileToken) {
        statusEl.textContent = "Please complete the check above, then press the button again.";
        return;
      }
    }
    freePending = true;
    button.disabled = true;
    statusEl.textContent = "Preparing your report…";
    try {
      const data = await apiPost("/v1/report/free", {
        bbl: currentParcel.parcel.bbl,
        apt: (currentParcel.coop_units && currentParcel.coop_units.selected) || undefined,
        email: email,
        consent_deadline_emails: form.querySelector('input[name="consent"]').checked,
        source_page: buildSourcePage(),
        turnstile_token: turnstileToken,
      });
      const url = data && data.download_url;
      const allowed = ["https://api.nychousingdata.com/v1/report/"];
      if (/^https?:\/\//.test(apiBase)) allowed.push(`${apiBase}/v1/report/`);
      if (typeof url !== "string" || !allowed.some(function (prefix) { return url.startsWith(prefix); })) {
        throw new Error("the download link is missing");
      }
      statusEl.textContent = "";
      const note = document.createElement("span");
      note.className = "free-report-ready";
      note.textContent = data.message || "Your report is ready.";
      const link = document.createElement("a");
      link.href = url;
      link.className = "btn-primary free-report-download";
      link.rel = "noopener";
      link.textContent = "Download your report (PDF)";
      statusEl.append(note, link);
      form.querySelector(".free-report-row").hidden = true;
      form.querySelector(".free-report-consent").hidden = true;
      form.querySelector(".free-report-label").hidden = true;
      link.focus({ preventScroll: true });
    } catch (err) {
      statusEl.textContent = err.status === 429 || err.status === 422 || err.status === 403
        ? err.message
        : `Could not prepare the report: ${err.message}. Please try again.`;
    } finally {
      freePending = false;
      button.disabled = false;
      if (turnstileWidgetId !== null && window.turnstile) window.turnstile.reset(turnstileWidgetId);
    }
  }

  els.resultSection.addEventListener("click", function (evt) {
    if (evt.target.closest(".js-unlock-pdf") && isFreeMode()) {
      const field = document.getElementById("freeReportEmail");
      if (field) {
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        field.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        field.focus({ preventScroll: true });
      }
      return;
    }
    if (evt.target.closest(".js-unlock-pdf") && els.reportCheckoutBtn && !els.reportCheckoutBtn.hidden) {
      els.reportCheckoutBtn.click();
    }
  });

  els.reportCheckoutBtn.addEventListener("click", async function (evt) {
    if (bundleReview?.enabled) {
      evt.preventDefault();
      return;
    }
    if (!currentParcel || !reportCfg.dynamic) {
      return;
    }
    evt.preventDefault();
    if (checkoutPending) return;
    checkoutPending = true;
    const origLabel = els.reportCheckoutBtn.textContent;
    els.reportCheckoutBtn.textContent = "Opening Stripe Checkout...";
    els.reportCheckoutBtn.setAttribute("aria-disabled", "true");
    try {
      clearError();
      const returnUrl = window.location.origin + window.location.pathname;
      const data = await apiPost("/v1/checkout/report", {
        bbl: currentParcel.parcel.bbl,
        return_url: returnUrl,
        coop_apt: (currentParcel.coop_units && currentParcel.coop_units.selected) || undefined,
      });
      if (data && data.checkout_url) {
        window.location.href = data.checkout_url;
        return;
      }
      throw new Error("Missing checkout_url from server.");
    } catch (err) {
      showError(`Could not start PDF checkout: ${err.message}`);
      els.reportCheckoutBtn.textContent = origLabel;
      els.reportCheckoutBtn.removeAttribute("aria-disabled");
    } finally {
      checkoutPending = false;
    }
  });

  async function verifyStripeSession(sessionId) {
    try {
      const res = await apiGet(
        `/v1/report/verify-session?session_id=${encodeURIComponent(sessionId)}`
      );
      if (res && res.paid && res.bbl) {
        await loadParcel(res.bbl, res.coop_apt || params.get("apt"));
        els.paymentBannerText.textContent = `Payment verified for BBL ${res.bbl}. Your Public-Record Assessment Report is ready.`;
        els.paymentDownloadBtn.href = `${apiBase}${res.download_url}`;
        els.paymentRecovery.hidden = !reportCfg.recoveryEnabled;
        els.paymentBanner.hidden = false;
      } else {
        showError("Stripe checkout session is not marked as paid yet. If you need another link, use the recovery page when email recovery is available.");
      }
    } catch (err) {
      showError(`Could not verify Stripe session: ${err.message}`);
    }
  }

  if (params.has("session_id") || params.has("q") || hashQuery !== null) {
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("session_id");
    cleanUrl.searchParams.delete("q");
    if (hashQuery !== null) cleanUrl.hash = "";
    window.history.replaceState({}, "", cleanUrl);
  }

  initHealthAndSummary().then(function () {
    const checkoutSessionId = params.get("session_id");
    const initialBbl = params.get("bbl");
    if (checkoutSessionId) {
      verifyStripeSession(checkoutSessionId);
    } else if (initialBbl) {
      loadParcel(initialBbl, params.get("apt"));
    } else if (initialQuery) {
      els.searchInput.value = initialQuery.slice(0, 120);
      els.searchInput.focus();
      if (els.searchForm && typeof els.searchForm.requestSubmit === "function") {
        els.searchForm.requestSubmit();
      } else {
        els.searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
})();
