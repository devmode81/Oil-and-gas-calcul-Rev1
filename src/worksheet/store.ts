import type { StoredItem } from "./types";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface HistoryStore {
  save(item: StoredItem): void;
  list(): StoredItem[];
  get(id: string): StoredItem | undefined;
  remove(id: string): void;
}

export class InMemoryStore implements HistoryStore {
  private items = new Map<string, StoredItem>();
  constructor(private cap = 50) {}
  save(item: StoredItem): void {
    this.items.set(item.id, item);
    if (this.items.size > this.cap) {
      const sorted = [...this.items.values()].sort((a, b) => a.createdAt - b.createdAt);
      while (this.items.size > this.cap) this.items.delete(sorted.shift()!.id);
    }
  }
  list(): StoredItem[] {
    return [...this.items.values()].sort((a, b) => b.createdAt - a.createdAt);
  }
  get(id: string): StoredItem | undefined {
    return this.items.get(id);
  }
  remove(id: string): void {
    this.items.delete(id);
  }
}

export class LocalStorageStore implements HistoryStore {
  constructor(
    private key = "oilgas.history",
    private storage: StorageLike = (globalThis as any).localStorage,
    private cap = 50,
  ) {}
  private read(): StoredItem[] {
    try {
      const parsed = JSON.parse(this.storage.getItem(this.key) ?? "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (i): i is StoredItem =>
          i !== null &&
          typeof i === "object" &&
          typeof i.id === "string" &&
          typeof i.title === "string" &&
          typeof i.createdAt === "number",
      );
    } catch {
      return [];
    }
  }
  private write(items: StoredItem[]): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(items));
    } catch {
      /* quota/unavailable: degrade silently */
    }
  }
  save(item: StoredItem): void {
    let items = this.read().filter((i) => i.id !== item.id);
    items.push(item);
    if (items.length > this.cap) {
      items = items.sort((a, b) => a.createdAt - b.createdAt).slice(-this.cap);
    }
    this.write(items);
  }
  list(): StoredItem[] {
    return this.read().sort((a, b) => b.createdAt - a.createdAt);
  }
  get(id: string): StoredItem | undefined {
    return this.read().find((i) => i.id === id);
  }
  remove(id: string): void {
    this.write(this.read().filter((i) => i.id !== id));
  }
}
