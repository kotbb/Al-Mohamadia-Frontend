import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function load(path, imports) {
  const compiledModule = { exports: {} };
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  new Function("require", "module", "exports", outputText)((name) => imports[name], compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

test("same-page filters keep the viewport and route changes restore the latest saved URL", () => {
  const storage = new Map();
  const listeners = new Map();
  const paneListeners = new Map();
  const observers = new Set();
  const element = {
    clientHeight: 500,
    scrollHeight: 1200,
    scrollTop: 0,
    children: [{}, {}],
    addEventListener: (name, listener) => paneListeners.set(name, listener),
    removeEventListener: (name) => paneListeners.delete(name),
  };
  let address = new URL("https://shop.test/ar/invoices?page=2");
  const setAddress = (path) => {
    address = new URL(path, address);
    globalThis.location = address;
  };
  const refs = [];
  const effects = [];
  const pending = [];
  let cursor = 0;
  const schedule = (callback, deps) => {
    const index = cursor++;
    if (effects[index]?.deps.every((value, i) => Object.is(value, deps[i]))) return;
    pending.push(() => {
      effects[index]?.cleanup?.();
      effects[index] = { deps, cleanup: callback() };
    });
  };
  const render = (path) => {
    setAddress(path);
    cursor = 0;
    assert.equal(runNavigationScroll().current, element);
    pending.splice(0).forEach((effect) => effect());
  };
  const observe = class {
    constructor(callback) {
      this.callback = callback;
      observers.add(this);
    }
    observe() {}
    disconnect() { observers.delete(this); }
  };
  globalThis.ResizeObserver = observe;
  globalThis.MutationObserver = observe;
  globalThis.sessionStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  globalThis.window = {
    get location() { return address; },
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
  };

  const { useNavigationScroll: runNavigationScroll } = load("app/modules/shared/hooks/use-navigation-scroll.ts", {
    react: {
      useRef() {
        const index = cursor++;
        refs[index] ??= { current: index === 0 ? element : null };
        return refs[index];
      },
      useEffect: schedule,
      useLayoutEffect: schedule,
      useContext: () => null,
    },
    "next/navigation": { usePathname: () => address.pathname, useSearchParams: () => address.searchParams },
    "@/lib/auth/auth-provider": { useAuth: () => ({ user: { id: "shop-user" } }) },
    "../components/navigation-context": {},
  });
  const key = (url) => "al-scroll-v1:shop-user:" + url;
  try {
    render("/ar/invoices?page=2");
    element.scrollTop = 370;
    storage.set(key("/ar/invoices?q=wood"), "90");
    render("/ar/invoices?q=wood");
    assert.equal(element.scrollTop, 370);
    render("/ar/invoices?q=wood&page=2&auditPage=2");
    assert.equal(element.scrollTop, 370);
    // Leave before the URL notification commits, as happens when search flushes on navigation.
    const latest = "/ar/invoices?q=wood&page=2&auditPage=3";
    setAddress(latest);
    listeners.get("app-navigation-leave")(new CustomEvent("app-navigation-leave", { detail: latest }));
    render("/ar/invoices/123");
    assert.equal(storage.get(key(latest)), "370");
    assert.equal(element.scrollTop, 0);

    // Back can change window.location before the source's leave listener runs.
    element.scrollTop = 62;
    setAddress(latest);
    listeners.get("app-navigation-leave")(new CustomEvent("app-navigation-leave", { detail: "/ar/invoices/123" }));
    element.scrollHeight = 600;
    render(latest);
    element.scrollHeight = 1200;
    for (const observer of observers) observer.callback();
    assert.equal(element.scrollTop, 370);
    assert.equal(storage.get(key("/ar/invoices/123")), "62");
    element.scrollTop = 405;
    for (const observer of observers) observer.callback();
    assert.equal(element.scrollTop, 405);
    listeners.get("pagehide")(new Event("pagehide"));
    assert.equal(storage.get(key(latest)), "405");

    // A filter change during delayed restoration cancels the old offset permanently.
    storage.set(key("/ar"), "470");
    element.scrollHeight = 600;
    element.scrollTop = 35;
    render("/ar");
    render("/ar?period=week");
    render("/ar");
    element.scrollHeight = 1200;
    for (const observer of observers) observer.callback();
    assert.equal(element.scrollTop, 35);

    // Locale switches bypass AppHistory but still save the current pane position.
    element.scrollTop = 210;
    paneListeners.get("scroll")();
    render("/en");
    assert.equal(storage.get(key("/ar")), "210");
    render("/ar");
    assert.equal(element.scrollTop, 210);
  } finally {
    for (const effect of effects) effect?.cleanup?.();
    for (const name of ["ResizeObserver", "MutationObserver", "sessionStorage", "window", "location"]) {
      delete globalThis[name];
    }
  }
});

test("list results survive overlap and failure and publish only the successful active request", () => {
  const states = [];
  let cursor = 0;
  let needsRender = false;
  const { useListResult: runListResult } = load("app/modules/shared/hooks/use-list-result.ts", {
    react: {
      useState(initializer) {
        const index = cursor++;
        if (!(index in states)) states[index] = initializer();
        return [states[index], (value) => {
          const next = typeof value === "function" ? value(states[index]) : value;
          needsRender ||= next !== states[index];
          states[index] = next;
        }];
      },
      useCallback: (callback) => callback,
    },
  });
  function render(key, scope = "account-a") {
    let result;
    do {
      cursor = 0;
      needsRender = false;
      result = runListResult(key, scope);
    } while (needsRender);
    return result;
  }

  const prior = { rows: ["old"], total: 19, page: 2 };
  assert.equal(render("initial").hasLoaded, false);
  render("initial").accept(prior);
  assert.equal(render("initial").actionsDisabled, false);
  const slow = render("slow");
  assert.equal(slow.data, prior);
  assert.equal(slow.isRefreshing, true);
  assert.equal(slow.actionsDisabled, true);
  const latest = render("latest");
  slow.accept({ rows: ["ignored"], total: 1, page: 1 });
  latest.fail("Unavailable");
  assert.equal(render("latest").data, prior);
  assert.equal(render("latest").isRefreshing, false);
  assert.equal(render("latest").actionsDisabled, true);
  assert.equal(render("latest").error, "Unavailable");

  const retry = render("latest:retry");
  assert.equal(retry.error, null);
  assert.equal(retry.isRefreshing, true);
  retry.accept({ rows: [], total: 0, page: 1 });
  assert.deepEqual(render("latest:retry").data, { rows: [], total: 0, page: 1 });
  assert.equal(render("latest:retry").actionsDisabled, false);
  assert.equal(render("latest:retry", "account-b").data, null);
});
