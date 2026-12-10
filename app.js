/* ==========================================================================
   Calculadora de impacto · Reforma tributaria 2026
   Motor de cálculo, interfaz, gráfico, PDF y compartición.
   Todo se procesa localmente en el navegador.
   ========================================================================== */

(() => {
  "use strict";

  const DEFAULT_STATE = {
    profiles: ["employee"],
    salary: 6500000,
    independentIncome: 0,
    businessCosts: 0,
    dependents: 1,
    companyRevenue: 0,
    companyCosts: 0,
    companyRegime: "ordinary",
    companyActivity: "commerce",
    expenses: [
      { name: "Arriendo", amount: 1500000 },
      { name: "Colegio", amount: 900000 },
      { name: "Plataformas digitales", amount: 120000 },
      { name: "Mercado", amount: 800000 },
      { name: "Transporte", amount: 300000 }
    ],
    inflation: 5.5,
    incomeAdjustment: 5.5,
    uvt2026: 52374,
    uvt2027: 55673,
    smmlv2026: 1750905,
    smmlv2027: 1897981
  };

  const SCENARIOS = {
    single: {
      profiles: ["employee"],
      salary: 4500000,
      independentIncome: 0,
      businessCosts: 0,
      dependents: 0,
      companyRevenue: 0,
      companyCosts: 0,
      expenses: [
        { name: "Arriendo", amount: 1200000, frequency: "monthly" },
        { name: "Mercado", amount: 800000, frequency: "monthly" },
        { name: "Transporte", amount: 250000, frequency: "monthly" }
      ]
    },
    family: {
      profiles: ["employee"],
      salary: 8000000,
      independentIncome: 0,
      businessCosts: 0,
      dependents: 3,
      companyRevenue: 0,
      companyCosts: 0,
      expenses: [
        { name: "Arriendo", amount: 1800000, frequency: "monthly" },
        { name: "Colegio", amount: 900000, frequency: "monthly" },
        { name: "Mercado", amount: 1000000, frequency: "monthly" },
        { name: "Transporte", amount: 300000, frequency: "monthly" },
        { name: "SOAT", amount: 1200000, frequency: "annual" }
      ]
    },
    independent: {
      profiles: ["independent"],
      salary: 0,
      independentIncome: 7000000,
      businessCosts: 1500000,
      dependents: 1,
      companyRevenue: 0,
      companyCosts: 0,
      expenses: [
        { name: "Arriendo u oficina", amount: 900000, frequency: "monthly" },
        { name: "Plataformas digitales", amount: 500000, frequency: "monthly" }
      ]
    },
    company: {
      profiles: ["company"],
      salary: 0,
      independentIncome: 0,
      businessCosts: 0,
      dependents: 0,
      companyRevenue: 40000000,
      companyCosts: 26000000,
      companyRegime: "ordinary",
      companyActivity: "commerce",
      expenses: [{ name: "Arriendo oficina", amount: 1500000, frequency: "monthly" }]
    }
  };

  const STORAGE_KEY = "reforma-calc-state-v1";
  const VALID_PROFILES = ["employee", "independent", "company"];
  const VALID_ACTIVITIES = ["commerce", "shops", "food", "professional"];
  const VALID_FREQUENCIES = ["monthly", "annual"];
  const MAX_EXPENSES = 100;
  const MAX_ENCODED_STATE_LENGTH = 20000;
  const MAX_MONEY = 1e15;

  const PROFILE_LABELS = {
    employee: "Empleado",
    independent: "Independiente",
    company: "Empresa"
  };

  const ACTIVITY_LABELS = {
    commerce: "Comercio, industria y servicios técnicos",
    shops: "Tiendas, minimercados y peluquerías",
    food: "Comidas, bebidas y transporte",
    professional: "Servicios profesionales y consultoría"
  };

  const SIMPLE_BOUNDS = {
    2026: [6000, 15000, 30000, 100000],
    2027: [6000, 15000, 30000, 100000, 130000]
  };

  const SIMPLE_RATES = {
    commerce: {
      2026: [0.016, 0.02, 0.035, 0.045],
      2027: [0.018, 0.022, 0.039, 0.054, 0.066]
    },
    shops: {
      2026: [0.012, 0.028, 0.044, 0.056],
      2027: [0.02, 0.028, 0.081, 0.116, 0.148]
    },
    food: {
      2026: [0.031, 0.034, 0.04, 0.045],
      2027: [0.034, 0.038, 0.055, 0.07, 0.082]
    },
    professional: {
      2026: [0.059, 0.073, 0.12, 0.145],
      2027: [0.059, 0.073, 0.12, 0.145, 0.16]
    }
  };

  const $ = (id) => document.getElementById(id);
  const form = $("calcForm");
  const profilesInputs = Array.from(document.querySelectorAll('input[name="profiles"]'));
  const dialog = $("shareDialog");

  const nfCOP = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  });
  const nfNumber = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

  let chart = null;
  let currentResult = null;
  let currentState = null;
  let lastBadge = "Ejemplo";
  let calcTimer = null;
  let saveTimer = null;
  let toastTimer = null;
  let announceTimer = null;
  let hasCalculated = false;

  /* ------------------------------------------------------------------------
     Utilidades
     ------------------------------------------------------------------------ */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function toNumber(value, fallback = 0) {
    const n =
      typeof value === "number"
        ? value
        : parseFloat(String(value ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : fallback;
  }

  function parseMoney(value) {
    const digits = String(value ?? "").replace(/\D/g, "");
    return digits ? Math.min(Number(digits), MAX_MONEY) : 0;
  }

  function formatCOP(value) {
    const n = Number.isFinite(Number(value)) ? Number(value) : 0;
    return nfCOP.format(Math.round(n)).replace(/\u00a0/g, " ");
  }

  function formatSignedCOP(value, plusForPositive = true) {
    const n = Math.round(Number(value) || 0);
    if (n === 0) return "$ 0";
    const sign = n > 0 ? (plusForPositive ? "+ " : "") : "- ";
    return sign + formatCOP(Math.abs(n));
  }

  function formatPercent(value) {
    return `${toNumber(value).toFixed(1).replace(".", ",")}%`;
  }

  function formatCompact(value) {
    const n = Number(value) || 0;
    const abs = Math.abs(n);
    const sign = n < 0 ? "-" : "";
    if (abs >= 1000000000) {
      return `${sign}$ ${(abs / 1000000000).toFixed(1).replace(".", ",")} mil M`;
    }
    if (abs >= 1000000) {
      return `${sign}$ ${(abs / 1000000).toFixed(0)} M`;
    }
    if (abs >= 1000) {
      return `${sign}$ ${(abs / 1000).toFixed(0)} k`;
    }
    return `${sign}$ ${Math.round(abs)}`;
  }

  function profileLabels(profiles) {
    return profiles.map((p) => PROFILE_LABELS[p]).filter(Boolean).join(" + ");
  }

  function formatMoneyInput(input) {
    const n = parseMoney(input.value);
    if (input.value.trim() === "") return;
    input.value = n === 0 ? "0" : nfNumber.format(n);
  }

  function setMoneyValue(input, value) {
    const n = Math.max(0, Math.round(toNumber(value)));
    input.value = n === 0 ? "0" : nfNumber.format(n);
  }

  function markDirty() {
    lastBadge = "En vivo";
    const badge = $("resultBadge");
    if (badge) badge.textContent = "En vivo";
  }

  function showToast(message) {
    const toast = $("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  /* ------------------------------------------------------------------------
     Estado, URL y almacenamiento local
     ------------------------------------------------------------------------ */

  function normalizeState(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const profiles = Array.isArray(source.profiles)
      ? [...new Set(source.profiles.filter((p) => VALID_PROFILES.includes(p)))]
      : [];

    const expenses = Array.isArray(source.expenses)
      ? source.expenses
          .slice(0, MAX_EXPENSES)
          .map((item) => ({
            name: String(item && item.name ? item.name : "").slice(0, 80),
            amount: clamp(toNumber(item && item.amount), 0, MAX_MONEY),
            frequency: VALID_FREQUENCIES.includes(item && item.frequency)
              ? item.frequency
              : "monthly"
          }))
          .filter((item) => item.name || item.amount > 0)
      : [];

    return {
      profiles,
      salary: clamp(toNumber(source.salary), 0, MAX_MONEY),
      independentIncome: clamp(toNumber(source.independentIncome), 0, MAX_MONEY),
      businessCosts: clamp(toNumber(source.businessCosts), 0, MAX_MONEY),
      dependents: clamp(Math.round(toNumber(source.dependents)), 0, 4),
      companyRevenue: clamp(toNumber(source.companyRevenue), 0, MAX_MONEY),
      companyCosts: clamp(toNumber(source.companyCosts), 0, MAX_MONEY),
      companyRegime: source.companyRegime === "simple" ? "simple" : "ordinary",
      companyActivity: VALID_ACTIVITIES.includes(source.companyActivity)
        ? source.companyActivity
        : "commerce",
      expenses,
      inflation: clamp(toNumber(source.inflation, DEFAULT_STATE.inflation), 0, 50),
      incomeAdjustment: clamp(
        toNumber(source.incomeAdjustment, DEFAULT_STATE.incomeAdjustment),
        0,
        100
      ),
      uvt2026: Math.max(1000, toNumber(source.uvt2026, DEFAULT_STATE.uvt2026)),
      uvt2027: Math.max(1000, toNumber(source.uvt2027, DEFAULT_STATE.uvt2027)),
      smmlv2026: Math.max(1000, toNumber(source.smmlv2026, DEFAULT_STATE.smmlv2026)),
      smmlv2027: Math.max(1000, toNumber(source.smmlv2027, DEFAULT_STATE.smmlv2027))
    };
  }

  function readState() {
    return normalizeState({
      profiles: profilesInputs.filter((input) => input.checked).map((input) => input.value),
      salary: parseMoney($("salary").value),
      independentIncome: parseMoney($("independentIncome").value),
      businessCosts: parseMoney($("businessCosts").value),
      dependents: $("dependents").value,
      companyRevenue: parseMoney($("companyRevenue").value),
      companyCosts: parseMoney($("companyCosts").value),
      companyRegime: $("companyRegime").value,
      companyActivity: $("companyActivity").value,
      expenses: readExpenses(),
      inflation: $("inflation").value,
      incomeAdjustment: $("incomeAdjustment").value,
      uvt2026: parseMoney($("uvt2026").value),
      uvt2027: parseMoney($("uvt2027").value),
      smmlv2026: parseMoney($("smmlv2026").value),
      smmlv2027: parseMoney($("smmlv2027").value)
    });
  }

  function applyState(raw) {
    const state = normalizeState(raw);

    profilesInputs.forEach((input) => {
      input.checked = state.profiles.includes(input.value);
    });

    setMoneyValue($("salary"), state.salary);
    setMoneyValue($("independentIncome"), state.independentIncome);
    setMoneyValue($("businessCosts"), state.businessCosts);
    $("dependents").value = String(state.dependents);
    setMoneyValue($("companyRevenue"), state.companyRevenue);
    setMoneyValue($("companyCosts"), state.companyCosts);
    $("companyRegime").value = state.companyRegime;
    $("companyActivity").value = state.companyActivity;

    renderExpenses(state.expenses);

    $("inflation").value = String(state.inflation);
    $("incomeAdjustment").value = String(state.incomeAdjustment);
    setMoneyValue($("uvt2026"), state.uvt2026);
    setMoneyValue($("uvt2027"), state.uvt2027);
    setMoneyValue($("smmlv2026"), state.smmlv2026);
    setMoneyValue($("smmlv2027"), state.smmlv2027);

    syncProfileUI();
    updateExpenseTotal();
  }

  function encodeState(state) {
    const bytes = new TextEncoder().encode(JSON.stringify(state));
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodeState(encoded) {
    if (typeof encoded !== "string" || encoded.length > MAX_ENCODED_STATE_LENGTH) {
      return null;
    }
    try {
      const padded =
        encoded.replace(/-/g, "+").replace(/_/g, "/") +
        "===".slice((encoded.length + 3) % 4);
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      return null;
    }
  }

  function getShareUrl() {
    const url = new URL(window.location.href);
    url.hash = `s=${encodeState(readState())}`;
    return url.toString();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(readState()));
      } catch (error) {
        /* El navegador puede bloquear localStorage. No pasa nada. */
      }
    }, 450);
  }

  /* ------------------------------------------------------------------------
     Gastos
     ------------------------------------------------------------------------ */

  function expenseTotals(expenses) {
    let monthlyRecurring = 0;
    let annualItems = 0;

    expenses.forEach((item) => {
      const amount = Math.max(0, toNumber(item && item.amount));
      if (item && item.frequency === "annual") {
        annualItems += amount;
      } else {
        monthlyRecurring += amount;
      }
    });

    const annual = monthlyRecurring * 12 + annualItems;
    return {
      monthlyRecurring,
      annualItems,
      monthlyEquivalent: annual / 12,
      annual
    };
  }

  function createExpenseRow(item = {}) {
    const row = document.createElement("div");
    row.className = "expense-row";

    const name = document.createElement("input");
    name.type = "text";
    name.className = "expense-row__name";
    name.placeholder = "Nombre del gasto";
    name.setAttribute("aria-label", "Nombre del gasto");
    name.value = item.name || "";

    const money = document.createElement("div");
    money.className = "money-input";

    const prefix = document.createElement("span");
    prefix.className = "money-input__prefix";
    prefix.setAttribute("aria-hidden", "true");
    prefix.textContent = "$";

    const amount = document.createElement("input");
    amount.type = "text";
    amount.inputMode = "numeric";
    amount.className = "expense-row__amount";
    amount.placeholder = "0";
    amount.value = item.amount ? nfNumber.format(item.amount) : "0";

    const frequency = document.createElement("select");
    frequency.className = "expense-row__frequency";
    frequency.setAttribute("aria-label", "Frecuencia del gasto");
    frequency.innerHTML =
      '<option value="monthly">Mensual</option><option value="annual">Anual</option>';
    frequency.value = item.frequency === "annual" ? "annual" : "monthly";

    money.append(prefix, amount);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button";
    remove.dataset.action = "remove-expense";
    remove.innerHTML = '<svg aria-hidden="true"><use href="#i-trash"></use></svg>';

    const syncLabels = () => {
      const expenseLabel = name.value.trim() || "este gasto";
      amount.setAttribute(
        "aria-label",
        `Monto ${frequency.value === "annual" ? "anual" : "mensual"} de ${expenseLabel}`
      );
      frequency.setAttribute("aria-label", `Frecuencia de ${expenseLabel}`);
      remove.setAttribute("aria-label", `Eliminar ${expenseLabel}`);
    };
    syncLabels();
    name.addEventListener("input", syncLabels);
    frequency.addEventListener("change", syncLabels);

    row.append(name, money, frequency, remove);
    return row;
  }

  function renderExpenses(expenses) {
    const list = $("expenseList");
    list.innerHTML = "";

    if (!expenses.length) {
      const empty = document.createElement("div");
      empty.className = "empty-expenses";
      empty.textContent =
        "Aún no has agregado gastos. Usa una sugerencia o pulsa “Agregar gasto”.";
      list.append(empty);
      return;
    }

    expenses.forEach((item) => list.append(createExpenseRow(item)));
  }

  function readExpenses() {
    return Array.from($("expenseList").querySelectorAll(".expense-row"))
      .map((row) => ({
        name: row.querySelector(".expense-row__name").value.trim(),
        amount: parseMoney(row.querySelector(".expense-row__amount").value),
        frequency:
          row.querySelector(".expense-row__frequency").value === "annual"
            ? "annual"
            : "monthly"
      }))
      .filter((item) => item.name || item.amount > 0);
  }

  function updateExpenseTotal() {
    const totals = expenseTotals(readExpenses());
    $("expenseTotal").textContent = formatCOP(totals.monthlyEquivalent);
    $("expenseAnnualTotal").textContent = formatCOP(totals.annual);
  }

  function addExpense(name = "", amount = 0, focus = "name", frequency = "monthly") {
    const list = $("expenseList");
    const empty = list.querySelector(".empty-expenses");
    if (empty) empty.remove();

    const row = createExpenseRow({ name, amount, frequency });
    list.append(row);
    updateExpenseTotal();

    if (focus === "amount") {
      const input = row.querySelector(".expense-row__amount");
      input.focus();
      input.select();
    } else {
      row.querySelector(".expense-row__name").focus();
    }

    markDirty();
    scheduleCalculate();
    scheduleSave();
  }

  function removeExpense(row) {
    row.remove();
    if (!$("expenseList").querySelector(".expense-row")) {
      renderExpenses([]);
    }
    updateExpenseTotal();
    markDirty();
    scheduleCalculate();
    scheduleSave();
  }

  /* ------------------------------------------------------------------------
     Interfaz del formulario
     ------------------------------------------------------------------------ */

  function syncProfileUI() {
    const profiles = profilesInputs
      .filter((input) => input.checked)
      .map((input) => input.value);
    const hasPersonal = profiles.includes("employee") || profiles.includes("independent");

    document.querySelectorAll("[data-profile]").forEach((element) => {
      element.hidden = !profiles.includes(element.dataset.profile);
    });

    $("personalSection").hidden = !hasPersonal;
    $("companySection").hidden = !profiles.includes("company");
    $("activityField").hidden = $("companyRegime").value !== "simple";

    const note = $("companyRegimeNote").querySelector("p");
    if (note) {
      note.textContent =
        $("companyRegime").value === "simple"
          ? "El SIMPLE sube su tope a 130.000 UVT en 2027 y ajusta las tarifas por actividad. Se calcula sobre los ingresos brutos."
          : "La tarifa general sigue en 35%. Desde 2027 se suma una sobretasa de 5 puntos si la utilidad anual supera 38.000 UVT.";
    }

    profilesInputs.forEach((input) => {
      const card = input.closest(".profile-card");
      if (card) card.classList.toggle("is-selected", input.checked);
    });

    if (profiles.length) $("profileError").hidden = true;
  }

  /* ------------------------------------------------------------------------
     Motor de cálculo
     ------------------------------------------------------------------------ */

  function employeeHealthRate(ratio) {
    if (ratio <= 2) return 0.04;
    if (ratio <= 3) return 0.045;
    if (ratio <= 4) return 0.05;
    if (ratio <= 5) return 0.06;
    if (ratio <= 10) return 0.07;
    if (ratio <= 15) return 0.08;
    if (ratio <= 20) return 0.085;
    return 0.09;
  }

  function independentHealthRate(ratio) {
    if (ratio <= 2) return 0.125;
    if (ratio <= 4) return 0.13;
    if (ratio <= 5) return 0.135;
    if (ratio <= 10) return 0.14;
    if (ratio <= 15) return 0.145;
    if (ratio <= 20) return 0.15;
    return 0.155;
  }

  function incomeTaxInUVT(baseUVT, rulesVersion) {
    if (baseUVT <= 0) return 0;

    if (rulesVersion === "2027") {
      if (baseUVT <= 720) return 0;
      if (baseUVT <= 1090) return (baseUVT - 720) * 0.09;
      if (baseUVT <= 1700) return (baseUVT - 1090) * 0.19 + 33;
      if (baseUVT <= 4100) return (baseUVT - 1700) * 0.28 + 149;
      if (baseUVT <= 8670) return (baseUVT - 4100) * 0.33 + 821;
      return (baseUVT - 8670) * 0.39 + 2329;
    }

    if (baseUVT <= 1090) return 0;
    if (baseUVT <= 1700) return (baseUVT - 1090) * 0.19;
    if (baseUVT <= 4100) return (baseUVT - 1700) * 0.28 + 116;
    if (baseUVT <= 8670) return (baseUVT - 4100) * 0.33 + 788;
    if (baseUVT <= 18970) return (baseUVT - 8670) * 0.35 + 2296;
    if (baseUVT <= 31000) return (baseUVT - 18970) * 0.37 + 5901;
    return (baseUVT - 31000) * 0.39 + 10352;
  }

  function computeContributions(state, monthlyFactor, year, rulesVersion) {
    const smmlv = year === 2027 ? state.smmlv2027 : state.smmlv2026;
    const result = {
      employee: { ibc: 0, healthMonthly: 0, pensionMonthly: 0, healthRate: 0 },
      independent: { ibc: 0, healthMonthly: 0, pensionMonthly: 0, healthRate: 0 },
      healthMonthly: 0,
      pensionMonthly: 0,
      healthAnnual: 0,
      pensionAnnual: 0
    };

    if (state.profiles.includes("employee") && state.salary > 0) {
      const monthlySalary = state.salary * monthlyFactor;
      const ibc = Math.min(monthlySalary, 25 * smmlv);
      const ratio = smmlv > 0 ? ibc / smmlv : 0;
      const healthRate =
        year === 2027 && rulesVersion === "2027" ? employeeHealthRate(ratio) : 0.04;
      const healthMonthly = ibc * healthRate;
      const pensionMonthly = ibc * 0.04;

      result.employee = { ibc, healthMonthly, pensionMonthly, healthRate };
      result.healthMonthly += healthMonthly;
      result.pensionMonthly += pensionMonthly;
    }

    if (state.profiles.includes("independent") && state.independentIncome > 0) {
      const monthlyIncome = state.independentIncome * monthlyFactor;
      const ibc = Math.min(Math.max(monthlyIncome * 0.4, smmlv), 25 * smmlv);
      const ratio = smmlv > 0 ? ibc / smmlv : 0;
      const healthRate =
        year === 2027 && rulesVersion === "2027"
          ? independentHealthRate(ratio)
          : 0.125;
      const healthMonthly = ibc * healthRate;
      const pensionMonthly = ibc * 0.16;

      result.independent = { ibc, healthMonthly, pensionMonthly, healthRate };
      result.healthMonthly += healthMonthly;
      result.pensionMonthly += pensionMonthly;
    }

    result.healthAnnual = result.healthMonthly * 12;
    result.pensionAnnual = result.pensionMonthly * 12;
    return result;
  }

  function computePersonal(state, year, rulesVersion) {
    const hasPersonal =
      state.profiles.includes("employee") || state.profiles.includes("independent");
    const factor = year === 2027 ? 1 + state.incomeAdjustment / 100 : 1;
    const uvt = year === 2027 ? state.uvt2027 : state.uvt2026;

    if (!hasPersonal) {
      return {
        hasPersonal: false,
        factor,
        grossAnnual: 0,
        businessCostsAnnual: 0,
        rentaLiquida: 0,
        contributions: computeContributions(state, factor, year, rulesVersion),
        healthAnnual: 0,
        pensionAnnual: 0,
        exempt25: 0,
        dependentDeduction: 0,
        benefitsCapped: 0,
        taxableBase: 0,
        taxableBaseUVT: 0,
        incomeTax: 0,
        totalTax: 0
      };
    }

    const monthlyGross =
      (state.profiles.includes("employee") ? state.salary : 0) +
      (state.profiles.includes("independent") ? state.independentIncome : 0);
    const grossAnnual = monthlyGross * 12 * factor;
    const businessCostsAnnual = state.profiles.includes("independent")
      ? state.businessCosts * 12 * factor
      : 0;
    const rentaLiquida = Math.max(0, grossAnnual - businessCostsAnnual);

    const contributions = computeContributions(state, factor, year, rulesVersion);
    const healthAnnual = contributions.healthAnnual;
    const pensionAnnual = contributions.pensionAnnual;

    const cap25 = rulesVersion === "2027" ? 630 : 790;
    const comboCap = rulesVersion === "2027" ? 1180 : 1340;
    const dependents = rulesVersion === "2027" ? 0 : clamp(state.dependents, 0, 4);

    const exempt25 = Math.min(rentaLiquida * 0.25, cap25 * uvt);
    const dependentDeduction = dependents * 72 * uvt;

    const benefitsBeforeCap = healthAnnual + pensionAnnual + exempt25;
    const benefitsCapped = Math.min(
      benefitsBeforeCap,
      rentaLiquida * 0.4,
      comboCap * uvt
    );

    const taxableBase = Math.max(0, rentaLiquida - benefitsCapped - dependentDeduction);
    const taxableBaseUVT = uvt > 0 ? taxableBase / uvt : 0;
    const incomeTax = incomeTaxInUVT(taxableBaseUVT, rulesVersion) * uvt;

    return {
      hasPersonal: true,
      factor,
      grossAnnual,
      businessCostsAnnual,
      rentaLiquida,
      contributions,
      healthAnnual,
      pensionAnnual,
      exempt25,
      dependentDeduction,
      benefitsCapped,
      taxableBase,
      taxableBaseUVT,
      incomeTax,
      totalTax: incomeTax + healthAnnual + pensionAnnual
    };
  }

  function simpleRateFor(activity, revenueUVT, rulesVersion) {
    const year = rulesVersion === "2027" ? 2027 : 2026;
    const bounds = SIMPLE_BOUNDS[year];
    const rates = SIMPLE_RATES[activity] || SIMPLE_RATES.commerce;
    const schedule = rates[year];

    let index = bounds.findIndex((bound) => revenueUVT <= bound);
    if (index === -1) index = bounds.length - 1;

    return {
      rate: schedule[index],
      capped: revenueUVT > bounds[bounds.length - 1],
      topBound: bounds[bounds.length - 1]
    };
  }

  function computeCompany(state, year, rulesVersion) {
    const hasCompany = state.profiles.includes("company");
    const factor = year === 2027 ? 1 + state.incomeAdjustment / 100 : 1;
    const uvt = year === 2027 ? state.uvt2027 : state.uvt2026;

    if (!hasCompany) {
      return {
        hasCompany: false,
        factor,
        revenueAnnual: 0,
        costsAnnual: 0,
        profitBeforeTax: 0,
        tax: 0,
        rate: 0,
        surcharge: false,
        capped: false,
        topBound: 0
      };
    }

    const revenueAnnual = state.companyRevenue * 12 * factor;
    const costsAnnual = state.companyCosts * 12 * factor;
    const profitBeforeTax = revenueAnnual - costsAnnual;

    if (state.companyRegime === "simple") {
      const revenueUVT = uvt > 0 ? revenueAnnual / uvt : 0;
      const simple = simpleRateFor(state.companyActivity, revenueUVT, rulesVersion);
      return {
        hasCompany: true,
        factor,
        revenueAnnual,
        costsAnnual,
        profitBeforeTax,
        tax: Math.max(0, revenueAnnual) * simple.rate,
        rate: simple.rate,
        surcharge: false,
        capped: simple.capped,
        topBound: simple.topBound
      };
    }

    const surcharge =
      rulesVersion === "2027" && profitBeforeTax >= 38000 * uvt;
    const rate = surcharge ? 0.4 : 0.35;

    return {
      hasCompany: true,
      factor,
      revenueAnnual,
      costsAnnual,
      profitBeforeTax,
      tax: Math.max(0, profitBeforeTax) * rate,
      rate,
      surcharge,
      capped: false,
      topBound: 0
    };
  }

  function buildScenario(state, year, rulesVersion) {
    const personal = computePersonal(state, year, rulesVersion);
    const company = computeCompany(state, year, rulesVersion);
    const uvt = year === 2027 ? state.uvt2027 : state.uvt2026;
    const smmlv = year === 2027 ? state.smmlv2027 : state.smmlv2026;

    const homeExpenses = expenseTotals(state.expenses);
    const expensesFactor = year === 2027 ? 1 + state.inflation / 100 : 1;
    const expenses = homeExpenses.annual * expensesFactor;

    const incomeBeforeTax = personal.rentaLiquida + company.profitBeforeTax;
    const totalTax = personal.totalTax + company.tax;
    const netDisposable = incomeBeforeTax - totalTax - expenses;

    return {
      year,
      rulesVersion,
      uvt,
      smmlv,
      personal,
      company,
      expenses,
      expenseTotals: homeExpenses,
      grossTotal: personal.grossAnnual + company.revenueAnnual,
      costsTotal: personal.businessCostsAnnual + company.costsAnnual,
      incomeBeforeTax,
      totalTax,
      netDisposable,
      monthlyNet: netDisposable / 12
    };
  }

  function calculate(options = {}) {
    const state = readState();
    const base = buildScenario(state, 2026, "2026");
    const next = buildScenario(state, 2027, "2027");
    const old = buildScenario(state, 2027, "2026");

    const reformImpact = next.totalTax - old.totalTax;
    const inflationImpact = next.expenses - base.expenses;
    const incomeEffect =
      -(next.incomeBeforeTax - base.incomeBeforeTax) + (old.totalTax - base.totalTax);
    const headline = reformImpact + inflationImpact + incomeEffect;

    const result = {
      state,
      base,
      next,
      old,
      reformImpact,
      inflationImpact,
      incomeEffect,
      headline
    };

    currentResult = result;
    currentState = state;
    hasCalculated = true;

    if (options.badge) lastBadge = options.badge;
    renderResults(result, options.badge || lastBadge, Boolean(options.announce));
    renderMiniCards(result);
    renderBreakdown(result);
    renderDetailTable(result);
    renderChartTable(result);
    renderChart(base, next);

    return result;
  }

  function scheduleCalculate() {
    clearTimeout(calcTimer);
    calcTimer = setTimeout(() => calculate(), 180);
  }

  function ensureFresh() {
    clearTimeout(calcTimer);
    return calculate();
  }

  /* ------------------------------------------------------------------------
     Render del panel de resultados
     ------------------------------------------------------------------------ */

  function hasAnyData(state) {
    return (
      state.profiles.length > 0 ||
      state.expenses.length > 0 ||
      state.salary > 0 ||
      state.independentIncome > 0 ||
      state.companyRevenue > 0 ||
      state.companyCosts > 0
    );
  }

  function announceResult(message) {
    const region = $("resultAnnouncement");
    if (!region) return;
    clearTimeout(announceTimer);
    region.textContent = "";
    announceTimer = setTimeout(() => {
      region.textContent = message;
    }, 120);
  }

  function renderResults(result, badge, announce = false) {
    const state = result.state;

    if (!hasAnyData(state)) {
      $("headlineAmount").textContent = "$ 0";
      $("headlineAmount").classList.remove("is-saving");
      $("headlineMonthly").textContent = "$ 0";
      $("headlineNote").textContent =
        "Selecciona cómo generas tus ingresos y completa tus datos para ver la estimación.";
      $("resultBadge").textContent = "Sin datos";
      $("impactReform").textContent = "$ 0";
      $("impactInflation").textContent = "$ 0";
      $("impactIncome").textContent = "$ 0";
      $("headlineLabel").textContent = "Cambio estimado en tu bolsillo";
      $("mobileLabel").textContent = "Impacto anual";
      $("mobileAmount").textContent = "$ 0";
      $("mobileAmount").classList.remove("is-saving", "is-loss");
      if (announce) {
        announceResult(
          "Sin datos. Selecciona cómo generas tus ingresos y completa tus datos para ver la estimación."
        );
      }
      return;
    }

    const headline = result.headline;
    const amount = Math.abs(headline);

    const isSaving = headline < -0.5;
    const isLoss = headline > 0.5;

    $("headlineAmount").textContent = formatCOP(amount);
    $("headlineAmount").classList.toggle("is-saving", isSaving);
    $("headlineLabel").textContent = isLoss
      ? "Pérdida estimada en tu bolsillo"
      : isSaving
        ? "Ganancia estimada en tu bolsillo"
        : "Cambio estimado en tu bolsillo";
    $("headlineMonthly").textContent = formatCOP(amount / 12);
    $("impactReform").textContent = formatSignedCOP(result.reformImpact);
    $("impactInflation").textContent = formatSignedCOP(result.inflationImpact);
    $("impactIncome").textContent = formatSignedCOP(result.incomeEffect);
    $("resultBadge").textContent = badge;

    const hasIncome =
      state.salary > 0 || state.independentIncome > 0 || state.companyRevenue > 0;
    const hasExpenses = result.inflationImpact > 0.5;

    if (!hasIncome && hasExpenses) {
      $("headlineNote").textContent =
        `No registraste ingresos. El cálculo solo refleja la inflación en tus gastos: ` +
        `${formatCOP(result.inflationImpact)} más al año.`;
    } else if (Math.abs(headline) < 1) {
      $("headlineNote").textContent =
        "Tu disponible neto se mantiene prácticamente igual entre 2026 y 2027.";
    } else if (headline > 0) {
      $("headlineNote").textContent =
        `Pierdes ${formatCOP(headline)} al año. La reforma explica ` +
        `${formatCOP(Math.max(0, result.reformImpact))} y la inflación ` +
        `${formatCOP(result.inflationImpact)}; el ajuste de ingresos ` +
        `${result.incomeEffect >= 0 ? "reduce tu disponible en" : "mejora tu disponible en"} ` +
        `${formatCOP(Math.abs(result.incomeEffect))}.`;
    } else {
      $("headlineNote").textContent =
        `Ganas ${formatCOP(amount)} al año. El ajuste de tus ingresos compensa ` +
        `la reforma (${formatSignedCOP(result.reformImpact)}) y la inflación ` +
        `(${formatSignedCOP(result.inflationImpact)}).`;
    }

    $("mobileLabel").textContent = isLoss
      ? "Pérdida anual"
      : isSaving
        ? "Ganancia anual"
        : "Impacto anual";
    $("mobileAmount").textContent = formatCOP(amount);
    $("mobileAmount").classList.toggle("is-saving", isSaving);
    $("mobileAmount").classList.toggle("is-loss", isLoss);

    if (announce) {
      if (Math.abs(headline) < 1) {
        announceResult(
          "Resultado: tu disponible neto se mantiene prácticamente igual entre 2026 y 2027."
        );
      } else {
        announceResult(
          `Resultado: ${headline > 0 ? "pierdes" : "ganas"} ${formatCOP(amount)} al año, ` +
            `equivalentes a ${formatCOP(amount / 12)} al mes.`
        );
      }
    }
  }

  function setMiniDelta(element, delta, kind) {
    element.classList.remove("is-up", "is-down");

    if (delta === null) {
      element.textContent = "No aplica";
      return;
    }

    if (Math.abs(delta) < 0.5) {
      element.textContent = "sin cambio vs. 2026";
      return;
    }

    const isBad = kind === "cost" ? delta > 0 : delta < 0;
    element.classList.add(isBad ? "is-up" : "is-down");
    element.textContent = `${formatSignedCOP(delta)} vs. 2026`;
  }

  function renderMiniCards(result) {
    const state = result.state;
    const hasPersonal =
      state.profiles.includes("employee") || state.profiles.includes("independent");
    const hasCompany = state.profiles.includes("company");

    $("miniIncomeTax").textContent = hasPersonal
      ? formatCOP(result.next.personal.incomeTax)
      : "—";
    $("miniHealth").textContent = hasPersonal
      ? formatCOP(result.next.personal.healthAnnual)
      : "—";
    $("miniCompany").textContent = hasCompany
      ? formatCOP(result.next.company.tax)
      : "—";
    $("miniNet").textContent = formatCOP(result.next.netDisposable / 12);

    setMiniDelta(
      $("miniIncomeTaxDelta"),
      hasPersonal ? result.next.personal.incomeTax - result.base.personal.incomeTax : null,
      "cost"
    );
    setMiniDelta(
      $("miniHealthDelta"),
      hasPersonal ? result.next.personal.healthAnnual - result.base.personal.healthAnnual : null,
      "cost"
    );
    setMiniDelta(
      $("miniCompanyDelta"),
      hasCompany ? result.next.company.tax - result.base.company.tax : null,
      "cost"
    );
    setMiniDelta(
      $("miniNetDelta"),
      result.next.netDisposable / 12 - result.base.netDisposable / 12,
      "benefit"
    );
  }

  function companyDetail(result) {
    const company = result.next.company;
    if (!company.hasCompany) return "";

    if (result.state.companyRegime === "simple") {
      return (
        `SIMPLE · ${ACTIVITY_LABELS[result.state.companyActivity]}` +
        (company.capped
          ? ` · supera el tope de ${nfNumber.format(company.topBound)} UVT`
          : "")
      );
    }

    return company.surcharge
      ? "Renta ordinaria con sobretasa de 5 puntos"
      : "Renta ordinaria";
  }

  function buildBreakdownRows(result) {
    const state = result.state;
    const hasPersonal =
      state.profiles.includes("employee") || state.profiles.includes("independent");
    const hasCompany = state.profiles.includes("company");
    const rows = [];

    if (hasPersonal) {
      rows.push({
        label: "Reforma en renta",
        detail: "Nueva tabla, topes de rentas exentas y dependientes",
        value: result.next.personal.incomeTax - result.old.personal.incomeTax
      });
      rows.push({
        label: "Reforma en salud",
        detail: "Tabla progresiva de aportes para 2027",
        value: result.next.personal.healthAnnual - result.old.personal.healthAnnual
      });
    }

    if (hasCompany) {
      rows.push({
        label: "Reforma en empresa",
        detail: companyDetail(result),
        value: result.next.company.tax - result.old.company.tax
      });
    }

    rows.push({
      label: "Subtotal reforma",
      detail: "Cambios de reglas, a los mismos ingresos",
      value: result.reformImpact,
      sub: true
    });

    if (Math.abs(result.inflationImpact) > 0.5) {
      rows.push({
        label: "Mayor costo de vida",
        detail: `Inflación de ${formatPercent(state.inflation)} sobre tus gastos`,
        value: result.inflationImpact
      });
    }

    if (Math.abs(result.incomeEffect) > 0.5) {
      rows.push({
        label: "Ajuste de ingresos",
        detail: `Tus ingresos crecen ${formatPercent(state.incomeAdjustment)}`,
        value: result.incomeEffect
      });
    }

    rows.push({
      label: "Efecto total en tu bolsillo",
      detail: "Reforma + inflación + ajuste de ingresos",
      value: result.headline,
      total: true
    });

    return rows;
  }

  function makeBreakdownItem(item) {
    const li = document.createElement("li");
    if (item.sub) li.classList.add("is-sub");

    const label = document.createElement("div");
    label.className = "breakdown__label";
    label.textContent = item.label;

    if (item.detail) {
      const detail = document.createElement("small");
      detail.textContent = item.detail;
      label.append(detail);
    }

    const value = document.createElement("strong");
    value.textContent = formatSignedCOP(item.value);

    if (Math.abs(item.value) < 0.5) {
      value.classList.add("is-neutral");
    } else if (item.value < 0) {
      value.classList.add("is-down");
    }

    li.append(label, value);
    return li;
  }

  function renderBreakdown(result) {
    const list = $("breakdownList");
    list.innerHTML = "";
    buildBreakdownRows(result).forEach((item) => list.append(makeBreakdownItem(item)));

    const total = $("breakdownTotal");
    total.textContent = formatSignedCOP(result.headline);
    total.classList.toggle("is-down", result.headline < -0.5);
    total.classList.toggle("is-up", result.headline > 0.5);
  }

  function buildDetailRows(result) {
    const state = result.state;
    const hasPersonal =
      state.profiles.includes("employee") || state.profiles.includes("independent");
    const hasCompany = state.profiles.includes("company");

    return [
      {
        label: "Ingreso bruto",
        a: result.base.grossTotal,
        b: result.next.grossTotal,
        good: "up"
      },
      {
        label: "Costos deducibles",
        a: result.base.costsTotal,
        b: result.next.costsTotal,
        good: "down",
        hide: result.base.costsTotal === 0 && result.next.costsTotal === 0
      },
      {
        label: "Aportes a salud",
        a: result.base.personal.healthAnnual,
        b: result.next.personal.healthAnnual,
        good: "down",
        hide: !hasPersonal
      },
      {
        label: "Aportes a pensión",
        a: result.base.personal.pensionAnnual,
        b: result.next.personal.pensionAnnual,
        good: "down",
        hide: !hasPersonal
      },
      {
        label: "Impuesto de renta",
        a: result.base.personal.incomeTax,
        b: result.next.personal.incomeTax,
        good: "down",
        hide: !hasPersonal
      },
      {
        label: "Impuesto de empresa",
        a: result.base.company.tax,
        b: result.next.company.tax,
        good: "down",
        hide: !hasCompany
      },
      {
        label: "Gastos del hogar",
        a: result.base.expenses,
        b: result.next.expenses,
        good: "down",
        hide: result.base.expenses === 0 && result.next.expenses === 0
      },
      {
        label: "Disponible neto anual",
        a: result.base.netDisposable,
        b: result.next.netDisposable,
        good: "up",
        total: true
      },
      {
        label: "Disponible neto mensual",
        a: result.base.netDisposable / 12,
        b: result.next.netDisposable / 12,
        good: "up",
        total: true
      }
    ].filter((row) => !row.hide);
  }

  function renderDetailTable(result) {
    const tbody = $("detailTable").querySelector("tbody");
    tbody.innerHTML = "";

    buildDetailRows(result).forEach((row) => {
      const tr = document.createElement("tr");
      if (row.total) tr.classList.add("is-total");

      const label = document.createElement("td");
      label.textContent = row.label;

      const before = document.createElement("td");
      before.textContent = formatCOP(row.a);

      const after = document.createElement("td");
      after.textContent = formatCOP(row.b);

      const delta = row.b - row.a;
      const difference = document.createElement("td");
      difference.textContent = formatSignedCOP(delta);

      if (Math.abs(delta) >= 0.5) {
        const isGood = row.good === "up" ? delta > 0 : delta < 0;
        difference.classList.add(isGood ? "is-down" : "is-up");
      }

      tr.append(label, before, after, difference);
      tbody.append(tr);
    });
  }

  function renderChartTable(result) {
    const tbody = $("chartTable").querySelector("tbody");
    tbody.innerHTML = "";

    const rows = [
      ["Ingreso bruto", result.base.grossTotal, result.next.grossTotal],
      ["Impuestos y aportes", result.base.totalTax, result.next.totalTax],
      ["Gastos", result.base.expenses, result.next.expenses],
      ["Disponible neto", result.base.netDisposable, result.next.netDisposable]
    ];

    rows.forEach((row) => {
      const tr = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = row[0];
      const before = document.createElement("td");
      before.textContent = formatCOP(row[1]);
      const after = document.createElement("td");
      after.textContent = formatCOP(row[2]);
      tr.append(label, before, after);
      tbody.append(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Gráfico
     ------------------------------------------------------------------------ */

  function renderChart(base, next) {
    const canvas = $("comparisonChart");
    const empty = $("chartEmpty");
    const hasData =
      base.grossTotal > 0 ||
      next.grossTotal > 0 ||
      base.expenses > 0 ||
      next.expenses > 0;

    if (!hasData) {
      canvas.hidden = true;
      empty.hidden = false;
      if (chart) {
        chart.destroy();
        chart = null;
      }
      return;
    }

    if (typeof Chart === "undefined") {
      canvas.hidden = true;
      empty.hidden = false;
      const message = empty.querySelector("p");
      if (message) message.textContent = "No se pudo cargar el gráfico.";
      return;
    }

    canvas.hidden = false;
    empty.hidden = true;

    const data2026 = [
      base.grossTotal,
      base.totalTax,
      base.expenses,
      base.netDisposable
    ];
    const data2027 = [
      next.grossTotal,
      next.totalTax,
      next.expenses,
      next.netDisposable
    ];
    const labels = ["Ingreso bruto", "Impuestos y aportes", "Gastos", "Disponible neto"];

    if (!chart) {
      chart = new Chart(canvas.getContext("2d"), {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "2026",
              data: data2026,
              backgroundColor: "#b5c7e9",
              borderColor: "#b5c7e9",
              borderWidth: 0,
              borderRadius: 4,
              maxBarThickness: 34,
              categoryPercentage: 0.62,
              barPercentage: 0.82
            },
            {
              label: "2027",
              data: data2027,
              backgroundColor: "#004884",
              borderColor: "#004884",
              borderWidth: 0,
              borderRadius: 4,
              maxBarThickness: 34,
              categoryPercentage: 0.62,
              barPercentage: 0.82
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 350 },
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "#00315c",
              padding: 10,
              cornerRadius: 8,
              titleFont: { family: "Work Sans", size: 12 },
              bodyFont: { family: "Work Sans", size: 12 },
              callbacks: {
                label: (context) =>
                  `${context.dataset.label}: ${formatCOP(context.parsed.y)}`
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: {
                color: "#5a6b7d",
                font: { family: "Work Sans", size: 11 },
                maxRotation: 0,
                autoSkip: false
              }
            },
            y: {
              beginAtZero: true,
              grid: { color: "#e6edf5" },
              border: { display: false },
              ticks: {
                color: "#5a6b7d",
                font: { family: "Work Sans", size: 10 },
                callback: (value) => formatCompact(value)
              }
            }
          }
        }
      });
    } else {
      chart.data.datasets[0].data = data2026;
      chart.data.datasets[1].data = data2027;
      chart.update();
    }
  }

  /* ------------------------------------------------------------------------
     PDF
     ------------------------------------------------------------------------ */

  function downloadPdf() {
    const result = currentResult || ensureFresh();
    const state = result.state;

    if (!hasAnyData(state)) {
      showToast("Completa tus datos antes de descargar el PDF.");
      return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
      showToast("No se pudo cargar el generador de PDF.");
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });

    const pageW = doc.internal.pageSize.getWidth();
    const margin = 15;
    const contentW = pageW - margin * 2;

    const colors = {
      blue: [0, 72, 132],
      dark: [27, 42, 58],
      gray: [90, 107, 125],
      light: [230, 239, 253],
      pale: [242, 247, 253],
      line: [214, 224, 234],
      green: [6, 132, 96],
      red: [168, 5, 33],
      white: [255, 255, 255],
      warm: [255, 248, 225]
    };

    const setColor = (color) => doc.setTextColor(color[0], color[1], color[2]);
    const setFill = (color) => doc.setFillColor(color[0], color[1], color[2]);
    const setDraw = (color) => doc.setDrawColor(color[0], color[1], color[2]);

    const today = new Intl.DateTimeFormat("es-CO", {
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(new Date());

    function pageHeader() {
      setFill(colors.blue);
      doc.rect(0, 0, pageW, 12, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("Impacto de la reforma tributaria 2026 · Comparación 2026 vs 2027", margin, 7.6);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.text("Estimación informativa", pageW - margin, 7.6, { align: "right" });
    }

    function addPage() {
      doc.addPage();
      pageHeader();
      return 20;
    }

    function ensureSpace(y, height) {
      return y + height > 280 ? addPage() : y;
    }

    function sectionTitle(title, y) {
      y = ensureSpace(y, 12);
      setFill(colors.blue);
      doc.rect(margin, y, 3, 5, "F");
      setColor(colors.blue);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.text(title, margin + 6, y + 4.2);
      return y + 9;
    }

    function drawBullets(items, y, size = 8) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(size);
      setColor(colors.dark);

      items.forEach((text) => {
        const lines = doc.splitTextToSize(text, contentW - 6);
        y = ensureSpace(y, lines.length * 4 + 3);
        doc.text("•", margin, y);
        doc.text(lines, margin + 4, y);
        y += lines.length * 4 + 1.2;
      });

      return y + 2;
    }

    function bulletBlockHeight(items, size) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(size);
      return items.reduce((height, text) => {
        const lines = doc.splitTextToSize(text, contentW - 6);
        return height + lines.length * 4 + 1.2;
      }, 2);
    }

    function sectionWithBullets(title, items, y, size = 8) {
      if (y + 9 + bulletBlockHeight(items, size) > 280) y = addPage();
      y = sectionTitle(title, y);
      return drawBullets(items, y, size);
    }

    function drawTableHeader(y) {
      setFill(colors.light);
      doc.rect(margin, y, contentW, 8, "F");
      setColor(colors.blue);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.text("Concepto", margin + 2, y + 5.4);
      doc.text("2026", margin + 74 + 36 - 2, y + 5.4, { align: "right" });
      doc.text("2027", margin + 74 + 72 - 2, y + 5.4, { align: "right" });
      doc.text("Diferencia", pageW - margin - 2, y + 5.4, { align: "right" });
      return y + 8;
    }

    function drawTable(rows, y) {
      y = drawTableHeader(y);

      rows.forEach((row) => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        const labelLines = doc.splitTextToSize(row.label, 70);
        const rowHeight = Math.max(7.2, labelLines.length * 3.8 + 3);

        if (y + rowHeight > 280) {
          y = addPage();
          y = drawTableHeader(y);
        }

        if (row.total) {
          setFill(colors.pale);
          doc.rect(margin, y, contentW, rowHeight, "F");
        }

        setDraw(colors.line);
        doc.setLineWidth(0.2);
        doc.line(margin, y, pageW - margin, y);

        setColor(colors.dark);
        doc.setFont("helvetica", row.total ? "bold" : "normal");
        doc.setFontSize(8);
        doc.text(labelLines, margin + 2, y + 5);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text(row.before, margin + 74 + 36 - 2, y + 5, { align: "right" });
        doc.text(row.after, margin + 74 + 72 - 2, y + 5, { align: "right" });

        const delta = row.delta;
        if (Math.abs(delta) < 0.5) {
          setColor(colors.gray);
        } else {
          const isGood = row.good === "up" ? delta > 0 : delta < 0;
          setColor(isGood ? colors.green : colors.red);
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text(row.difference, pageW - margin - 2, y + 5, { align: "right" });

        y += rowHeight;
      });

      return y + 2;
    }

    function drawKeyValueTable(rows, y) {
      rows.forEach((row) => {
        y = ensureSpace(y, 9);

        if (row.total) {
          setFill(colors.pale);
          doc.rect(margin, y, contentW, 8, "F");
        }

        setDraw(colors.line);
        doc.setLineWidth(0.2);
        doc.line(margin, y, pageW - margin, y);

        setColor(colors.dark);
        doc.setFont("helvetica", row.total ? "bold" : "normal");
        doc.setFontSize(8);
        doc.text(row.label, margin + 1, y + 5.2);

        if (Math.abs(row.value) < 0.5) {
          setColor(colors.gray);
        } else {
          setColor(row.value < 0 ? colors.green : colors.red);
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text(formatSignedCOP(row.value), pageW - margin - 1, y + 5.2, {
          align: "right"
        });

        y += 8;
      });

      return y + 2;
    }

    /* Portada ----------------------------------------------------------------- */

    setFill(colors.blue);
    doc.rect(0, 0, pageW, 34, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.text("Impacto de la reforma tributaria 2026", margin, 15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text("Comparación 2026 vs 2027 · Estimación informativa", margin, 22);
    doc.setFontSize(8);
    doc.setTextColor(201, 219, 242);
    doc.text("Proyecto de Ley 477 de 2026 · Ponencia para primer debate", margin, 28);
    doc.text(`Generado el ${today}`, pageW - margin, 28, { align: "right" });

    let y = 42;
    setFill(colors.blue);
    doc.roundedRect(margin, y, contentW, 50, 4, 4, "F");

    doc.setTextColor(201, 219, 242);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("CAMBIO ESTIMADO EN TU BOLSILLO", margin + 6, y + 9);

    doc.setTextColor(255, 209, 102);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(24);
    doc.text(formatCOP(Math.abs(result.headline)), margin + 6, y + 22);

    doc.setTextColor(219, 232, 248);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
      `Al año · equivale a ${formatCOP(Math.abs(result.headline) / 12)} al mes`,
      margin + 6,
      y + 30
    );

    doc.setFontSize(7.8);
    const summaryLine =
      result.headline > 0.5
        ? `Pierdes ${formatCOP(result.headline)} al año frente a 2026.`
        : result.headline < -0.5
          ? `Ganas ${formatCOP(Math.abs(result.headline))} al año frente a 2026.`
          : "Tu disponible neto se mantiene prácticamente igual.";
    doc.text(doc.splitTextToSize(summaryLine, contentW - 12), margin + 6, y + 37);

    y += 56;

    const boxWidth = (contentW - 6) / 3;
    [
      ["Solo por la reforma", formatSignedCOP(result.reformImpact)],
      ["Inflación en gastos", formatSignedCOP(result.inflationImpact)],
      ["Ajuste de ingresos", formatSignedCOP(result.incomeEffect)]
    ].forEach((box, index) => {
      const x = margin + index * (boxWidth + 3);
      setFill(colors.light);
      doc.roundedRect(x, y, boxWidth, 18, 2, 2, "F");
      setColor(colors.gray);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.text(box[0], x + 4, y + 6);
      setColor(colors.blue);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(box[1], x + 4, y + 13);
    });

    y += 24;
    y = sectionTitle("Resumen anual", y);

    const detailRows = buildDetailRows(result).map((row) => {
      const delta = row.b - row.a;
      return {
        label: row.label,
        before: formatCOP(row.a),
        after: formatCOP(row.b),
        delta,
        difference: formatSignedCOP(delta),
        good: row.good,
        total: Boolean(row.total)
      };
    });

    y = drawTable(detailRows, y);

    y = ensureSpace(y, 24);
    setFill(colors.warm);
    doc.roundedRect(margin, y, contentW, 19, 2, 2, "F");
    doc.setTextColor(120, 80, 0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.text(
      doc.splitTextToSize(
        "Aviso: el Proyecto de Ley 477 de 2026 aún está en trámite y puede cambiar. " +
          "Esta herramienta es informativa e independiente; no es un sitio oficial del " +
          "Gobierno de Colombia ni constituye asesoría tributaria.",
        contentW - 8
      ),
      margin + 4,
      y + 5
    );

    /* Página 2 ---------------------------------------------------------------- */

    y = addPage();
    y = sectionTitle("Comparación visual 2026 vs 2027", y);

    if (chart && chart.canvas) {
      try {
        const image = chart.toBase64Image("image/png", 1);
        const ratio = chart.canvas.height / chart.canvas.width;
        const imageWidth = 150;
        const imageHeight = Math.min(90, imageWidth * ratio);
        const imageX = (pageW - imageWidth) / 2;
        setFill(colors.white);
        doc.rect(imageX, y, imageWidth, imageHeight, "F");
        doc.addImage(image, "PNG", imageX, y, imageWidth, imageHeight);
        y += imageHeight + 6;
      } catch (error) {
        setColor(colors.gray);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text("No fue posible incluir el gráfico en el PDF.", margin, y + 5);
        y += 12;
      }
    } else {
      setColor(colors.gray);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text("No hay datos suficientes para generar el gráfico.", margin, y + 5);
      y += 12;
    }

    y = sectionTitle("Desglose del efecto", y);
    y = drawKeyValueTable(
      buildBreakdownRows(result).map((row) => ({
        label: row.label,
        value: row.value,
        total: Boolean(row.total)
      })),
      y
    );

    const assumptions = [
      `Perfil: ${profileLabels(state.profiles) || "Sin perfil definido"} · Régimen de empresa: ${companyDetail(result) || "No aplica"}.`,
      `UVT 2026: ${formatCOP(state.uvt2026)} · UVT 2027: ${formatCOP(state.uvt2027)} · SMMLV 2026: ${formatCOP(state.smmlv2026)} · 2027 estimado: ${formatCOP(state.smmlv2027)}.`,
      `Inflación 2027: ${formatPercent(state.inflation)} · Ajuste de ingresos: ${formatPercent(state.incomeAdjustment)} · Dependientes: ${state.dependents}. La deducción de 72 UVT por dependiente se elimina en 2027.`,
      `Gastos del hogar 2026: ${formatCOP(result.base.expenseTotals.monthlyEquivalent)}/mes y ${formatCOP(result.base.expenseTotals.annual)}/año. Los anuales se usan completos y solo se dividen entre 12 para el equivalente mensual.`,
      "Cifras anuales en pesos colombianos. No incluye parafiscales del empleador, ICA, GMF, dividendos, impuesto al patrimonio ni ganancias ocasionales."
    ];
    y = sectionWithBullets("Supuestos del cálculo", assumptions, y);

    const sources = [
      "estatuto.co y Deloitte · Ponencia para primer debate del PL 477 de 2026.",
      "Actualícese y El Tiempo · Tabla de renta y aportes a salud.",
      "DIAN · Proyecto de resolución de UVT 2027 ($55.673).",
      "BBVA Research y Bancolombia · Inflación 2027 (5,4%–5,5%).",
      "Infobae · Segundo debate citado para el 14 de diciembre de 2026.",
      "Fuentes consultadas el 10 de diciembre de 2026. El texto de primer debate sigue vigente."
    ];
    y = sectionWithBullets("Fuentes consultadas", sources, y, 7.5);

    /* Pie de página ----------------------------------------------------------- */

    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page += 1) {
      doc.setPage(page);
      setDraw(colors.line);
      doc.setLineWidth(0.2);
      doc.line(margin, 286, pageW - margin, 286);
      setColor(colors.gray);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.text(
        "Herramienta independiente · No es un sitio oficial del Gobierno de Colombia ni asesoría tributaria.",
        margin,
        291
      );
      doc.text(`Página ${page} de ${totalPages}`, pageW - margin, 291, {
        align: "right"
      });
    }

    doc.save("impacto-reforma-2026-2027.pdf");
    showToast("PDF descargado con tu estimación.");
  }

  /* ------------------------------------------------------------------------
     Compartir
     ------------------------------------------------------------------------ */

  function buildSummary(url) {
    const result = currentResult || ensureFresh();
    const amount = formatCOP(Math.abs(result.headline));
    const totalLabel =
      result.headline > 0.5
        ? "Pérdida total al año"
        : result.headline < -0.5
          ? "Ganancia total al año"
          : "Cambio total al año";
    const text = [
      "Impacto estimado de la reforma tributaria 2026 (2026 → 2027)",
      `• Solo por la reforma: ${formatSignedCOP(result.reformImpact)} al año`,
      `• Inflación en gastos: ${formatSignedCOP(result.inflationImpact)} al año`,
      `• Ajuste de ingresos: ${formatSignedCOP(result.incomeEffect)} al año`,
      `• ${totalLabel}: ${amount}`
    ].join("\n");

    const short =
      result.headline > 0.5
        ? `Con la reforma tributaria, mi bolsillo tendría ${amount} menos al año.`
        : result.headline < -0.5
          ? `Con la reforma tributaria, mi bolsillo tendría ${amount} más al año.`
          : "Con la reforma tributaria, mi bolsillo quedaría prácticamente igual.";

    return {
      text,
      short,
      full: `${text}\n\nCalcula tu caso: ${url}`,
      social: `${short} ${url}`
    };
  }

  function openShareDialog() {
    ensureFresh();
    const url = getShareUrl();
    const summary = buildSummary(url);

    $("shareText").textContent = summary.short;
    $("shareUrl").value = url;

    $("shareWhatsapp").href =
      "https://wa.me/?text=" + encodeURIComponent(summary.full);
    $("shareX").href =
      "https://twitter.com/intent/tweet?text=" +
      encodeURIComponent(summary.short) +
      "&url=" +
      encodeURIComponent(url);
    $("shareFacebook").href =
      "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url);
    $("shareLinkedin").href =
      "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(url);

    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    document.body.classList.add("modal-open");
  }

  function closeShareDialog() {
    if (typeof dialog.close === "function" && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
    document.body.classList.remove("modal-open");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.append(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        textarea.remove();
        return ok;
      } catch (fallbackError) {
        return false;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Eventos
     ------------------------------------------------------------------------ */

  form.addEventListener("input", (event) => {
    const target = event.target;

    if (target.matches('input[type="text"]') && target.closest(".money-input")) {
      formatMoneyInput(target);
    }

    if (target.name === "profiles" || target.id === "companyRegime") {
      syncProfileUI();
    }

    if (target.closest("#expenseList")) {
      updateExpenseTotal();
    }

    markDirty();
    scheduleCalculate();
    scheduleSave();
  });

  form.addEventListener("change", (event) => {
    const target = event.target;
    if (
      target.name === "profiles" ||
      target.id === "companyRegime" ||
      target.id === "dependents"
    ) {
      syncProfileUI();
    }
    if (target.closest("#expenseList")) {
      updateExpenseTotal();
    }
    markDirty();
    scheduleCalculate();
    scheduleSave();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const state = readState();

    if (!state.profiles.length) {
      $("profileError").hidden = false;
      $("resultAnnouncement").textContent = "";
      $("profileError").scrollIntoView({ behavior: "smooth", block: "center" });
      showToast("Selecciona al menos una forma de generar ingresos.");
      profilesInputs[0].focus();
      return;
    }

    $("profileError").hidden = true;
    clearTimeout(calcTimer);
    calculate({ badge: "Calculado", announce: true });
    $("results").scrollIntoView({ behavior: "smooth", block: "start" });
    $("results").focus({ preventScroll: true });
  });

  $("expenseList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action='remove-expense']");
    if (!button) return;
    const row = button.closest(".expense-row");
    if (row) removeExpense(row);
  });

  $("addExpense").addEventListener("click", () => {
    const list = $("expenseList");
    const emptyRow = Array.from(list.querySelectorAll(".expense-row")).find(
      (row) =>
        !row.querySelector(".expense-row__name").value.trim() &&
        parseMoney(row.querySelector(".expense-row__amount").value) === 0
    );

    if (emptyRow) {
      emptyRow.querySelector(".expense-row__name").focus();
      return;
    }

    addExpense();
  });

  document.querySelectorAll(".chip[data-expense]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const name = chip.dataset.expense;
      const list = $("expenseList");
      const existing = Array.from(list.querySelectorAll(".expense-row__name")).find(
        (input) => input.value.trim().toLowerCase() === name.toLowerCase()
      );

      if (existing) {
        const amount = existing.closest(".expense-row").querySelector(".expense-row__amount");
        amount.focus();
        amount.select();
        showToast(`Ya tienes “${name}”. Ajusta el monto.`);
        return;
      }

      addExpense(
        name,
        0,
        "amount",
        chip.dataset.expenseFrequency === "annual" ? "annual" : "monthly"
      );
    });
  });

  $("btnReset").addEventListener("click", () => {
    applyState(DEFAULT_STATE);
    clearTimeout(calcTimer);
    lastBadge = "Ejemplo";
    calculate({ badge: "Ejemplo" });
    scheduleSave();
    showToast("Ejemplo restaurado.");
  });

  $("btnExampleHero").addEventListener("click", () => {
    applyState(DEFAULT_STATE);
    clearTimeout(calcTimer);
    lastBadge = "Ejemplo";
    calculate({ badge: "Ejemplo" });
    scheduleSave();
    $("calculadora").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.querySelectorAll("[data-scenario]").forEach((button) => {
    button.addEventListener("click", () => {
      const scenario = SCENARIOS[button.dataset.scenario];
      if (!scenario) return;
      applyState({ ...DEFAULT_STATE, ...scenario });
      clearTimeout(calcTimer);
      lastBadge = "Escenario";
      calculate({ badge: "Escenario", announce: true });
      scheduleSave();
      showToast("Escenario cargado. Edítalo con tus datos.");
    });
  });

  $("btnClearExample").addEventListener("click", () => {
    applyState({
      profiles: [],
      salary: 0,
      independentIncome: 0,
      businessCosts: 0,
      dependents: 0,
      companyRevenue: 0,
      companyCosts: 0,
      companyRegime: "ordinary",
      companyActivity: "commerce",
      expenses: [],
      inflation: DEFAULT_STATE.inflation,
      incomeAdjustment: DEFAULT_STATE.incomeAdjustment,
      uvt2026: DEFAULT_STATE.uvt2026,
      uvt2027: DEFAULT_STATE.uvt2027,
      smmlv2026: DEFAULT_STATE.smmlv2026,
      smmlv2027: DEFAULT_STATE.smmlv2027
    });
    clearTimeout(calcTimer);
    lastBadge = "Sin datos";
    calculate({ badge: "Sin datos" });
    scheduleSave();
    showToast("Datos borrados. Selecciona cómo generas tus ingresos.");
    profilesInputs[0].focus();
  });

  $("btnRestoreParams").addEventListener("click", () => {
    setMoneyValue($("uvt2026"), DEFAULT_STATE.uvt2026);
    setMoneyValue($("uvt2027"), DEFAULT_STATE.uvt2027);
    setMoneyValue($("smmlv2026"), DEFAULT_STATE.smmlv2026);
    setMoneyValue($("smmlv2027"), DEFAULT_STATE.smmlv2027);
    markDirty();
    scheduleCalculate();
    scheduleSave();
    showToast("Parámetros de referencia restaurados.");
  });

  $("btnPdf").addEventListener("click", () => {
    ensureFresh();
    downloadPdf();
  });

  $("btnEdit").addEventListener("click", () => {
    $("calculadora").scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => {
      $("formTitle").focus({ preventScroll: true });
    }, 320);
  });

  $("mobileDetailLink").addEventListener("click", () => {
    window.setTimeout(() => {
      $("results").focus({ preventScroll: true });
    }, 320);
  });

  [$("btnShare"), $("btnShareForm"), $("btnShareResult")].forEach((button) => {
    button.addEventListener("click", openShareDialog);
  });

  $("btnCopySummary").addEventListener("click", async () => {
    const result = ensureFresh();
    const url = getShareUrl();
    const summary = buildSummary(url);
    const ok = await copyText(`${summary.text}\n\nCalcula tu caso: ${url}`);
    showToast(ok ? "Resumen copiado." : "No se pudo copiar el resumen.");
    if (ok && result.headline < -0.5) {
      showToast("Resumen copiado: tu estimación es un alivio.");
    }
  });

  $("btnCloseShare").addEventListener("click", closeShareDialog);

  $("btnCopyLink").addEventListener("click", async () => {
    const ok = await copyText($("shareUrl").value);
    showToast(ok ? "Enlace copiado." : "No se pudo copiar el enlace.");
  });

  $("btnNativeShare").addEventListener("click", async () => {
    const url = getShareUrl();
    const summary = buildSummary(url);

    if (navigator.share) {
      try {
        await navigator.share({
          title: "Calculadora de impacto · Reforma tributaria 2026",
          text: summary.short,
          url
        });
        closeShareDialog();
      } catch (error) {
        if (error.name !== "AbortError") {
          showToast("No se pudo abrir el menú de compartir.");
        }
      }
      return;
    }

    const ok = await copyText(url);
    showToast(ok ? "Enlace copiado." : "No se pudo copiar el enlace.");
  });

  dialog.addEventListener("close", () => {
    document.body.classList.remove("modal-open");
  });

  dialog.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    const outside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (outside) closeShareDialog();
  });

  document.querySelectorAll(".money-input input").forEach((input) => {
    input.addEventListener("blur", () => {
      if (input.value.trim() === "") {
        input.value = "0";
        markDirty();
        scheduleCalculate();
        scheduleSave();
      }
    });
  });

  if ("IntersectionObserver" in window) {
    const summary = $("mobileSummary");
    const detailLink = $("mobileDetailLink");
    new IntersectionObserver(
      (entries) => {
        const concealed = entries.some((entry) => entry.isIntersecting);
        summary.classList.toggle("is-concealed", concealed);
        summary.toggleAttribute("inert", concealed);
        detailLink.tabIndex = concealed ? -1 : 0;
      },
      { threshold: 0.12 }
    ).observe($("results"));
  }

  /* ------------------------------------------------------------------------
     Inicio
     ------------------------------------------------------------------------ */

  function init() {
    let initialState = null;
    let restored = false;

    if (window.location.hash.startsWith("#s=")) {
      initialState = decodeState(window.location.hash.slice(3));
      restored = Boolean(initialState);
    }

    if (!initialState) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && saved.length <= 100000) {
          initialState = JSON.parse(saved);
          restored = Boolean(initialState);
        }
      } catch (error) {
        /* Sin almacenamiento local disponible. */
      }
    }

    applyState(initialState || DEFAULT_STATE);
    calculate({ badge: restored ? "Restaurado" : "Ejemplo" });
    lastBadge = restored ? "Restaurado" : "Ejemplo";

    if (restored) {
      showToast("Recuperamos tu última estimación.");
    }
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {
        /* Sin conexión segura o sin soporte: la página sigue funcionando. */
      });
    });
  }

  init();
})();
