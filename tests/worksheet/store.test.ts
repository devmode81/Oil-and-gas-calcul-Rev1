import { describe, it, expect } from "vitest";
import { InMemoryStore, LocalStorageStore } from "../../src/worksheet/store";
import type { StoredItem } from "../../src/worksheet/types";

function item(id: string, t: number): StoredItem {
  return { id, title: id, createdAt: t, kind: "calc", payload: { calcId: "x", inputs: {}, result: {} as any } };
}

describe("InMemoryStore", () => {
  it("saves, lists newest-first, gets and removes", () => {
    const s = new InMemoryStore();
    s.save(item("a", 1));
    s.save(item("b", 2));
    expect(s.list().map((i) => i.id)).toEqual(["b", "a"]);
    expect(s.get("a")?.id).toBe("a");
    s.remove("a");
    expect(s.get("a")).toBeUndefined();
  });

  it("caps to the newest N items", () => {
    const s = new InMemoryStore(2);
    s.save(item("a", 1));
    s.save(item("b", 2));
    s.save(item("c", 3));
    expect(s.list().map((i) => i.id)).toEqual(["c", "b"]);
  });
});

function makeStorage(initial?: string) {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set("test.key", initial);
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: () => null,
    length: 0,
  };
}

describe("LocalStorageStore", () => {
  it("persists through a Storage-like backend", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    };
    const s = new LocalStorageStore("test.key", storage);
    s.save(item("a", 1));
    s.save(item("b", 2));
    expect(s.list().map((i) => i.id)).toEqual(["b", "a"]);
    s.remove("a");
    expect(s.get("a")).toBeUndefined();
  });

  it("caps to the newest N items", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: () => null,
      length: 0,
    };
    const s = new LocalStorageStore("cap.key", storage, 2);
    s.save(item("a", 1));
    s.save(item("b", 2));
    s.save(item("c", 3));
    expect(s.list().map((i) => i.id)).toEqual(["c", "b"]);
  });

  it("returns [] and does not throw when storage contains a non-array JSON value", () => {
    const s = new LocalStorageStore("test.key", makeStorage('{"not":"an array"}'));
    expect(s.list()).toEqual([]);
  });

  it("returns [] and does not throw when storage contains garbage", () => {
    const s = new LocalStorageStore("test.key", makeStorage("garbage"));
    expect(s.list()).toEqual([]);
  });
});
