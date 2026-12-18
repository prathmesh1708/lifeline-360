/**
 * AsyncStorage for the web: the same promise API over localStorage.
 *
 * Every key is written under the scope the mounted app set with
 * setStorageScope(). The three web apps live in one browser origin, and the
 * Driver and Partner apps each have two logins (ambulance / medicine rider,
 * pharmacy / nursing) that must be able to be signed in at the same time, so
 * each login needs its own slot. The mobile apps have one login per install
 * and no URL to read a role from, so this lives on the web side only: the
 * ported stores and api clients keep using their own plain key names.
 *
 * Exactly one app module is mounted at a time (src/routes/AppRoutes.jsx routes
 * to one), and each sets its scope in its entry file before any store or api
 * code runs.
 */

/** "" for an app with a single login, "driver:medicine_delivery" and the like otherwise. */
let scope = ''

/** Set by the mounted app's entry file, before the store provider renders. */
export function setStorageScope(next: string) {
  scope = next
}

export function storageScope(): string {
  return scope
}

/** The real localStorage key for an app-level key name. */
export function scopedKey(key: string): string {
  return scope ? `${scope}/${key}` : key
}

const ls = () => (typeof window === 'undefined' ? null : window.localStorage)

const AsyncStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return ls()?.getItem(scopedKey(key)) ?? null
    } catch {
      return null
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      ls()?.setItem(scopedKey(key), value)
    } catch {
      /* storage full or blocked (private mode) */
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      ls()?.removeItem(scopedKey(key))
    } catch {
      /* ignore */
    }
  },
  async mergeItem(key: string, value: string): Promise<void> {
    const prev = await AsyncStorage.getItem(key)
    const merged = prev
      ? { ...JSON.parse(prev), ...JSON.parse(value) }
      : JSON.parse(value)
    await AsyncStorage.setItem(key, JSON.stringify(merged))
  },
  /** Clears this scope only: another login's slot in the same browser must survive. */
  async clear(): Promise<void> {
    try {
      const s = ls()
      if (!s) return
      for (const k of await AsyncStorage.getAllKeys()) s.removeItem(scopedKey(k))
    } catch {
      /* ignore */
    }
  },
  /** App-level key names in this scope (the scope prefix is stripped back off). */
  async getAllKeys(): Promise<string[]> {
    const s = ls()
    if (!s) return []
    const all = Array.from({ length: s.length }, (_, i) => s.key(i)!).filter(Boolean)
    if (!scope) return all.filter((k) => !k.includes('/'))
    const prefix = `${scope}/`
    return all.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
  },
  async multiGet(keys: string[]): Promise<[string, string | null][]> {
    return Promise.all(
      keys.map(async (k) => [k, await AsyncStorage.getItem(k)] as [string, string | null])
    )
  },
  async multiSet(pairs: [string, string][]): Promise<void> {
    for (const [k, v] of pairs) await AsyncStorage.setItem(k, v)
  },
  async multiRemove(keys: string[]): Promise<void> {
    for (const k of keys) await AsyncStorage.removeItem(k)
  },
}

export default AsyncStorage
