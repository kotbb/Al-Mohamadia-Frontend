import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function mockHook() {
  const slots = [];
  const effects = [];
  let cursor = 0;
  let dirty = false;
  const translate = (key) => key;
  const describeError = (error) => error.message;
  const react = {
    useDeferredValue: (value) => value,
    useRef(value) {
      const index = cursor++;
      return (slots[index] ??= { current: value });
    },
    useCallback(fn, deps) {
      const index = cursor++;
      if (!slots[index] || deps.some((dep, i) => !Object.is(dep, slots[index].deps[i]))) slots[index] = { fn, deps };
      return slots[index].fn;
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
        effects.push(() => {
          previous?.cleanup?.();
          slots[index] = { cleanup: effect(), deps };
        });
      }
    },
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
      return [
        slots[index],
        (update) => {
          const next = typeof update === "function" ? update(slots[index]) : update;
          if (!Object.is(next, slots[index])) {
            slots[index] = next;
            dirty = true;
          }
        },
      ];
    },
  };
  const stubs = {
    react,
    "next-intl": { useTranslations: () => translate },
    "@/lib/api/use-api-error-message": { useApiErrorMessage: () => describeError },
  };
  const loadModule = (file, dependencies = {}) => {
    const source = readFileSync(file, "utf8");
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const exports = {};
    new Function("exports", "require", js)(exports, (name) => dependencies[name] ?? stubs[name]);
    return exports;
  };
  const render = (run) => {
    let state;
    do {
      cursor = 0;
      effects.length = 0;
      dirty = false;
      state = run();
    } while (dirty);
    for (const effect of effects.splice(0)) effect();
    return state;
  };
  const cleanup = () => {
    for (const slot of slots) slot?.cleanup?.();
  };
  return { loadModule, render, cleanup };
}

test("ledger list requests retain only results from the same dialog scope", async () => {
  const hook = mockHook();
  const { usePersonalLedgerResource } = hook.loadModule(
    "app/modules/personal-ledger/hooks/use-personal-ledger-resource.ts",
  );
  const requests = [];
  const load = (page) => (signal) =>
    new Promise((resolve, reject) => requests.push({ page, signal, resolve, reject }));
  const firstPage = load(1);
  const secondPage = load(2);
  const thirdPage = load(3);
  const render = (request, scope) => hook.render(() => usePersonalLedgerResource(request, 0, true, scope));
  const turn = () => new Promise((resolve) => setTimeout(resolve, 10));
  try {
    assert.equal(render(firstPage, "contact-1").loading, true);
    await turn();
    const old = { items: ["first"], meta: { page: 1, total: 30 } };
    requests[0].resolve(old);
    await turn();
    assert.equal(render(firstPage, "contact-1").data, old);

    const pending = render(secondPage, "contact-1");
    assert.equal(pending.data, old);
    assert.equal(pending.isRefreshing, true);
    assert.equal(pending.actionsDisabled, true);
    await turn();
    render(thirdPage, "contact-1");
    await turn();
    assert.equal(requests[1].signal.aborted, true);
    requests[1].resolve({ items: ["late result"], meta: { page: 2, total: 30 } });
    requests[2].reject(new Error("fetch failed"));
    await turn();

    const failed = render(thirdPage, "contact-1");
    assert.equal(failed.data, old);
    assert.equal(failed.actionsDisabled, true);
    assert.equal(failed.isRefreshing, false);
    assert.equal(failed.error, "fetch failed");
    failed.retry();
    assert.equal(render(thirdPage, "contact-1").isRefreshing, true);
    await turn();
    assert.equal(requests[3].page, 3);
    const empty = { items: [], meta: { page: 3, total: 0 } };
    requests[3].resolve(empty);
    await turn();
    const current = render(thirdPage, "contact-1");
    assert.equal(current.data, empty);
    assert.equal(current.actionsDisabled, false);

    const newScope = render(firstPage, "contact-2");
    assert.equal(newScope.data, null);
    assert.equal(newScope.loading, true);
  } finally {
    hook.cleanup();
  }
});

test("scrollable audit dialog pagination retains the visible page and keeps the main list page independent", async () => {
  const main = mockHook();
  const dialog = mockHook();
  const query = new Map([["page", 3], ["auditPage", 1]]);
  const setters = new Map();
  const requests = [];
  const user = { id: "operator" };
  const dependencies = {
    "@/app/modules/shared/hooks/use-url-state": {
      useUrlState(key, initial) {
        if (!setters.has(key)) {
          setters.set(key, (value) => query.set(key, value));
        }
        return [query.get(key) ?? initial, setters.get(key)];
      },
    },
    "@/lib/auth/auth-provider": { useAuth: () => ({ user, isSuperAdmin: true }) },
    "@/app/modules/audit/services/audit.service": {
      listAuditLogs: (filters, signal) =>
        new Promise((resolve) => requests.push({ filters, signal, resolve })),
    },
    "@/app/modules/audit/utils/audit-catalog": { actionsForViewer: () => [] },
  };
  const load = (instance) => {
    const result = instance.loadModule("app/modules/shared/hooks/use-list-result.ts");
    return instance.loadModule("app/modules/audit/hooks/use-audit-logs.ts", {
      ...dependencies,
      "@/app/modules/shared/hooks/use-list-result": result,
    }).useAuditLogs;
  };
  const mainLogs = load(main);
  const dialogLogs = load(dialog);
  const renderMain = () => main.render(mainLogs);
  const renderDialog = () => dialog.render(() => dialogLogs({ entityId: "supplier", lockedEntityType: "supplier" }));
  const response = (page) => ({ items: [{ id: `log-${page}` }], meta: { page, limit: 10, total: 30 } });
  try {
    renderMain();
    renderDialog();
    assert.deepEqual(requests.map(({ filters }) => [filters.entityId, filters.page]), [[undefined, 3], ["supplier", 1]]);
    requests[0].resolve(response(3));
    requests[1].resolve(response(1));
    await Promise.resolve();
    const first = renderDialog();
    first.setPage(2);
    const pending = renderDialog();
    assert.equal(query.get("page"), 3);
    assert.equal(query.get("auditPage"), 2);
    assert.equal(renderMain().page, 3);
    assert.equal(requests.length, 3);
    assert.equal(pending.page, 1);
    assert.equal(pending.logs[0].id, "log-1");
    assert.equal(pending.actionsDisabled, true);
    assert.equal(pending.isRefreshing, true);

    requests[2].resolve(response(2));
    await Promise.resolve();
    const current = renderDialog();
    assert.equal(current.page, 2);
    assert.equal(current.logs[0].id, "log-2");
    assert.equal(current.actionsDisabled, false);
  } finally {
    main.cleanup();
    dialog.cleanup();
  }
});

test("correcting an out-of-range ledger page does not publish its empty response", async () => {
  const hook = mockHook();
  const resourceModule = hook.loadModule("app/modules/personal-ledger/hooks/use-personal-ledger-resource.ts");
  let filters = { q: "", period: "all", date: "2026-11-28", custom: { from: "", to: "" }, page: 1 };
  const setFilters = (update) => {
    filters = update(filters);
  };
  const requests = [];
  const { usePersonalLedger } = hook.loadModule("app/modules/personal-ledger/hooks/use-personal-ledger.ts", {
    "@/app/modules/shared/hooks/use-url-state": { useUrlState: () => [filters, setFilters] },
    "@/app/modules/invoices/utils/format-invoice-date": { todayIsoDate: () => filters.date },
    "../utils/personal-ledger-form.util": { ledgerDateBounds: () => ({}) },
    "./use-personal-ledger-resource": resourceModule,
    "../services/personal-ledger.service": {
      listPersonalLedgerMovements: ({ page }) =>
        new Promise((resolve) => requests.push({ page, resolve })),
    },
  });
  const turn = () => new Promise((resolve) => setTimeout(resolve, 10));
  const render = () => hook.render(usePersonalLedger);
  try {
    render();
    await turn();
    const first = { items: ["first"], meta: { page: 1, total: 30, limit: 10 } };
    requests[0].resolve(first);
    await turn();
    render().setPage(3);
    render();
    await turn();
    requests[1].resolve({ items: [], meta: { page: 3, total: 11, limit: 10 } });
    await turn();

    const pending = render();
    assert.equal(pending.filters.page, 2);
    assert.equal(pending.resource.data, first);
    assert.equal(pending.resource.isRefreshing, true);
    assert.equal(pending.resource.actionsDisabled, true);
    await turn();
    const corrected = { items: ["last"], meta: { page: 2, total: 11, limit: 10 } };
    requests[2].resolve(corrected);
    await turn();
    assert.deepEqual(requests.map(({ page }) => page), [1, 3, 2]);
    assert.equal(render().resource.data, corrected);
  } finally {
    hook.cleanup();
  }
});
