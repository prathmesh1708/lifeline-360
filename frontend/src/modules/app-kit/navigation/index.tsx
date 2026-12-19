/**
 * Stack + bottom-tab navigation for the web apps, with the same API and
 * behaviour the mobile apps use (navigate, push, goBack, replace, reset,
 * focus events, nested tabs), on top of React Router:
 *
 * - Every screen has a URL: /app/medicine-store?id=… (params also live in
 *   history state, so a reload keeps them).
 * - The browser / Android back button pops one screen, exactly like the
 *   phone's back gesture.
 * - Screens stay mounted underneath the top one (state and scroll are kept),
 *   and push/pop use the same slide and fade transitions.
 * - Opening a deep link runs the app's splash first (session check), then
 *   lands on the linked screen.
 */
import React, {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/* ------------------------------------------------------------------ Types */

type Params = Record<string, any> | undefined
export type TabState = {
  index: number
  routes: { key: string; name: string; params?: Params }[]
}
type StackRoute = { key: string; name: string; params?: Params; tabState?: TabState }
type Listener = (e: any) => void
type HistOp = {
  kind: 'push' | 'replace' | 'pop'
  count?: number
  url: string
  state: any
}

type ScreenOptions = {
  animation?: string
  presentation?: string
  gestureEnabled?: boolean
  headerShown?: boolean
  orientation?: string
  [k: string]: any
}
type ScreenDef = {
  name: string
  component: React.ComponentType<any>
  options?: ScreenOptions | ((p: any) => ScreenOptions)
  initialParams?: Params
}

export type LinkingConfig = {
  /** URL prefix the app lives under, e.g. '/app'. */
  basePath: string
  /** Screens never restored from a URL (splash, sign-in, alerts…). */
  skip?: string[]
}

/* ------------------------------------------------------------- Utilities */

let keySeq = 0
const newKey = (name: string) => `${name}-${(++keySeq).toString(36)}`
const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

const isScalar = (v: any) =>
  v == null || ['string', 'number', 'boolean'].includes(typeof v)

function queryOf(params: Params) {
  if (!params) return ''
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params))
    if (v != null && isScalar(v) && String(v).length < 80) q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}

function parseQuery(search: string): Params {
  const q = new URLSearchParams(search)
  const out: Record<string, any> = {}
  let any = false
  q.forEach((v, k) => {
    any = true
    out[k] = v === 'true' ? true : v === 'false' ? false : v
  })
  return any ? out : undefined
}

/** Safe copy for history state (drops functions and anything not clonable). */
function cloneable(params: Params) {
  if (!params) return undefined
  try {
    return JSON.parse(JSON.stringify(params))
  } catch {
    return undefined
  }
}

function flattenChildren(children: React.ReactNode): React.ReactElement<any>[] {
  const out: React.ReactElement<any>[] = []
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return
    const el = child as React.ReactElement<any>
    if (el.type === React.Fragment || (el.type as any).__isGroup)
      out.push(...flattenChildren(el.props.children))
    else out.push(el)
  })
  return out
}

/* ---------------------------------------------------------------- Themes */

export const DefaultTheme = {
  dark: false,
  colors: {
    primary: '#007AFF',
    background: '#F2F2F2',
    card: '#FFFFFF',
    text: '#1C1C1E',
    border: '#D8D8D8',
    notification: '#FF3B30',
  },
  fonts: {},
}
export const DarkTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    background: '#010101',
    card: '#121212',
    text: '#E5E5E7',
  },
}

/* --------------------------------------------------------------- Actions */

export const CommonActions = {
  navigate: (name: any, params?: Params) => ({
    type: 'NAVIGATE',
    payload: typeof name === 'string' ? { name, params } : name,
  }),
  reset: (state: any) => ({ type: 'RESET', payload: state }),
  goBack: () => ({ type: 'GO_BACK' }),
  setParams: (params: Params) => ({ type: 'SET_PARAMS', payload: { params } }),
}
export const StackActions = {
  push: (name: string, params?: Params) => ({ type: 'PUSH', payload: { name, params } }),
  replace: (name: string, params?: Params) => ({
    type: 'REPLACE',
    payload: { name, params },
  }),
  pop: (count = 1) => ({ type: 'POP', payload: { count } }),
  popToTop: () => ({ type: 'POP_TO_TOP' }),
  popTo: (name: string, params?: Params) => ({
    type: 'POP_TO',
    payload: { name, params },
  }),
}
export const TabActions = {
  jumpTo: (name: string, params?: Params) => ({
    type: 'NAVIGATE',
    payload: { name, params },
  }),
}

/* ---------------------------------------------------------- The navigator */

type Controller = {
  getRoutes: () => StackRoute[]
  navigate: (name: any, params?: Params) => void
  push: (name: string, params?: Params) => void
  replace: (name: string, params?: Params) => void
  reset: (state: any) => void
  goBack: (fromTab?: boolean) => void
  canGoBack: (fromTab?: boolean) => boolean
  pop: (n?: number) => void
  popToTop: () => void
  popTo: (name: string, params?: Params) => void
  setParams: (key: string, params: Params) => void
  dispatch: (action: any) => void
  addListener: (key: string, type: string, cb: Listener) => () => void
  emit: (key: string, type: string, data?: any) => { defaultPrevented: boolean }
  isFocusedKey: (key: string) => boolean
  navigationFor: (key: string) => any
  getCurrentRoute: () => { key: string; name: string; params?: Params } | undefined
  getRootState: () => any
  tabNames: (container: string) => string[]
}

type ContainerCtx = {
  register: (c: Controller | null) => void
  theme: typeof DefaultTheme
  linking?: LinkingConfig
  notifyState: () => void
}

const ContainerContext = createContext<ContainerCtx | null>(null)
type ScreenCtx = { navigation: any; route: any; focused: boolean; containerKey?: string }
const ScreenContext = createContext<ScreenCtx | null>(null)

/* ------------------------------------------------------- Container + ref */

export type NavigationContainerRef = {
  current: Controller | null
  isReady: () => boolean
  navigate: (name: any, params?: Params) => void
  goBack: () => void
  canGoBack: () => boolean
  reset: (state: any) => void
  dispatch: (action: any) => void
  getCurrentRoute: () => { key: string; name: string; params?: Params } | undefined
  getRootState: () => any
  getState: () => any
}

export function createNavigationContainerRef<_T = any>(): NavigationContainerRef {
  const ref: NavigationContainerRef = {
    current: null,
    isReady: () => ref.current != null,
    navigate: (name, params) => ref.current?.navigate(name, params),
    goBack: () => ref.current?.goBack(),
    canGoBack: () => ref.current?.canGoBack() ?? false,
    reset: (state) => ref.current?.reset(state),
    dispatch: (a) => ref.current?.dispatch(a),
    getCurrentRoute: () => ref.current?.getCurrentRoute(),
    getRootState: () => ref.current?.getRootState(),
    getState: () => ref.current?.getRootState(),
  }
  return ref
}

export function NavigationContainer({
  children,
  theme = DefaultTheme,
  onReady,
  onStateChange,
  linking,
  ref,
}: {
  children: React.ReactNode
  theme?: any
  onReady?: () => void
  onStateChange?: (state: any) => void
  linking?: LinkingConfig
  ref?: any
}) {
  const controller = useRef<Controller | null>(null)
  const readyFired = useRef(false)
  const cbs = useRef({ onReady, onStateChange })
  cbs.current = { onReady, onStateChange }

  const ctx = useMemo<ContainerCtx>(
    () => ({
      theme,
      linking,
      register(c) {
        controller.current = c
        if (ref && typeof ref === 'object') ref.current = c
      },
      notifyState() {
        const c = controller.current
        if (!c) return
        if (!readyFired.current) {
          readyFired.current = true
          cbs.current.onReady?.()
        }
        cbs.current.onStateChange?.(c.getRootState())
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme, linking?.basePath]
  )
  return <ContainerContext.Provider value={ctx}>{children}</ContainerContext.Provider>
}

/* ----------------------------------------------------------------- Hooks */

export function useNavigation<T = any>(): T {
  const s = useContext(ScreenContext)
  if (!s) throw new Error('useNavigation must be used inside a screen')
  return s.navigation
}

export function useRoute<T = any>(): T {
  const s = useContext(ScreenContext)
  if (!s) throw new Error('useRoute must be used inside a screen')
  return s.route
}

export function useIsFocused() {
  return useContext(ScreenContext)?.focused ?? false
}

export function useFocusEffect(effect: () => void | (() => void)) {
  const focused = useIsFocused()
  useEffect(() => {
    if (!focused) return
    const cleanup = effect()
    return typeof cleanup === 'function' ? cleanup : undefined
  }, [focused, effect])
}

export function useNavigationState<T>(selector: (state: any) => T): T {
  const nav = useNavigation<any>()
  return selector(nav.getState())
}

export function useScrollToTop(_ref: any) {}

/* ------------------------------------------------------------ Error guard */

/**
 * Catches a screen that fails to render. A screen opened from a bare link
 * without the details it needs (e.g. /app/booking-detail with no id) just
 * goes back; anything else shows a small "go back" card.
 */
class ScreenBoundary extends Component<
  { children: React.ReactNode; onBack: () => void; name: string; autoBack?: boolean },
  { error: Error | null }
> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    if (this.props.autoBack) {
      setTimeout(() => this.props.onBack(), 0)
      return
    }
    console.error(`[screen ${this.props.name}]`, error)
  }
  render() {
    if (this.state.error && this.props.autoBack) return null
    if (!this.state.error) return this.props.children
    return (
      <div className="ll-screen-error">
        <p className="ll-screen-error-title">This screen couldn’t open</p>
        <p className="ll-screen-error-text">Please go back and try again.</p>
        <button
          type="button"
          className="ll-screen-error-btn"
          onClick={() => {
            this.setState({ error: null })
            this.props.onBack()
          }}
        >
          Go back
        </button>
      </div>
    )
  }
}

/* -------------------------------------------------------- Stack navigator */

const ANIM_MS = 280

function animationFor(opts: ScreenOptions | undefined): string {
  const a = opts?.animation
  if (a && a !== 'default') {
    if (
      [
        'fade',
        'fade_from_bottom',
        'slide_from_bottom',
        'none',
        'slide_from_left',
      ].includes(a)
    )
      return a
    return 'slide_from_right'
  }
  if (
    opts?.presentation === 'modal' ||
    opts?.presentation === 'fullScreenModal' ||
    opts?.presentation === 'formSheet'
  )
    return 'slide_from_bottom'
  if (
    opts?.presentation === 'transparentModal' ||
    opts?.presentation === 'containedTransparentModal'
  )
    return 'fade'
  return 'slide_from_right'
}

function StackNavigator({
  children,
  initialRouteName,
  screenOptions,
  tabGroups = {},
}: {
  children: React.ReactNode
  initialRouteName?: string
  screenOptions?: ScreenOptions
  /** Tab containers and their tab names, e.g. { Main: ['Home', 'Bookings'] }. */
  tabGroups?: Record<string, string[]>
}) {
  const container = useContext(ContainerContext)
  if (!container) throw new Error('Stack.Navigator must be inside NavigationContainer')
  const { linking, theme } = container
  const basePath = linking?.basePath ?? ''

  const screens = useMemo(() => {
    const map = new Map<string, ScreenDef>()
    for (const el of flattenChildren(children)) {
      const p = el.props
      if (p?.name)
        map.set(p.name, {
          name: p.name,
          component: p.component ?? p.getComponent?.() ?? (() => p.children?.({})),
          options: p.options,
          initialParams: p.initialParams,
        })
    }
    return map
  }, [children])

  const tabOwner = useMemo(() => {
    const m = new Map<string, string>()
    for (const [c, names] of Object.entries(tabGroups)) for (const n of names) m.set(n, c)
    return m
  }, [tabGroups])

  const firstName = initialRouteName ?? screens.keys().next().value!

  const location = useLocation()
  const navType = useNavigationType()
  const routerNavigate = useNavigate()

  /* ---------- state (ref is the source of truth so calls in one tick compose) */

  const makeTabState = useCallback(
    (container: string, active?: string, params?: Params): TabState => {
      const names = tabGroups[container] ?? []
      const idx = Math.max(0, active ? names.indexOf(active) : 0)
      return {
        index: idx,
        routes: names.map((n, i) => ({
          key: `${container}/${n}`,
          name: n,
          params: i === idx && params !== undefined ? params : undefined,
        })),
      }
    },
    [tabGroups]
  )

  const makeRoute = useCallback(
    (name: string, params?: Params, nested?: any): StackRoute => {
      if (tabGroups[name]) {
        // A tab container: which tab? (params.screen or a nested state)
        let active: string | undefined = params?.screen
        let tabParams: Params = params?.params
        if (nested?.routes?.length) {
          const r = nested.routes[nested.index ?? nested.routes.length - 1]
          active = r?.name
          tabParams = r?.params
        }
        const key = newKey(name)
        const ts = makeTabState(name, active, tabParams)
        ts.routes = ts.routes.map((r) => ({ ...r, key: `${key}/${r.name}` }))
        return { key, name, tabState: ts }
      }
      const def = screens.get(name)
      return { key: newKey(name), name, params: params ?? def?.initialParams }
    },
    [screens, tabGroups, makeTabState]
  )

  const routesRef = useRef<StackRoute[] | null>(null)
  if (routesRef.current == null) routesRef.current = [makeRoute(firstName)]

  /** Deep link waiting for the splash to finish. */
  const pendingLink = useRef<{ name: string; params?: Params } | null | undefined>(
    undefined
  )
  if (pendingLink.current === undefined) {
    pendingLink.current = null
    const rest = location.pathname.slice(basePath.length).replace(/^\/+|\/+$/g, '')
    if (rest) {
      const all = [...screens.keys(), ...tabOwner.keys()]
      const name = all.find((n) => kebab(n) === rest)
      if (name && !(linking?.skip ?? []).includes(name) && name !== firstName) {
        const st = (location.state as any)?.ll
        pendingLink.current = {
          name,
          params: st?.name === name ? st.params : parseQuery(location.search),
        }
      }
    }
  }

  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const histOps = useRef<HistOp[]>([])
  const depth = useRef<number>((location.state as any)?.ll?.depth ?? 0)
  const enterAnim = useRef(new Map<string, string>())
  const [leaving, setLeaving] = useState<{ route: StackRoute; anim: string }[]>([])
  const listeners = useRef(new Map<string, Map<string, Set<Listener>>>())
  const navCache = useRef(new Map<string, any>())
  const focusedSet = useRef<Set<string>>(new Set())

  const urlOf = useCallback(
    (r: StackRoute | undefined) => {
      if (!r) return basePath || '/'
      if (r.tabState) {
        const t = r.tabState.routes[r.tabState.index]
        return r.tabState.index === 0
          ? basePath || '/'
          : `${basePath}/${kebab(t.name)}${queryOf(t.params)}`
      }
      if (r.name === firstName) return basePath || '/'
      return `${basePath}/${kebab(r.name)}${queryOf(r.params)}`
    },
    [basePath, firstName]
  )

  const histState = useCallback((r: StackRoute | undefined, d: number) => {
    const leaf = r?.tabState ? r.tabState.routes[r.tabState.index] : r
    return { ll: { depth: d, name: leaf?.name, params: cloneable(leaf?.params) } }
  }, [])

  /** Applies a new stack, records the history op and schedules a render. */
  const commit = useCallback(
    (next: StackRoute[], kind: 'push' | 'replace' | 'pop', popCount = 0) => {
      const prev = routesRef.current!
      const prevTop = prev[prev.length - 1]
      // Deep link: once the app reaches a tab home, open the linked screen on top.
      const top0 = next[next.length - 1]
      const link = pendingLink.current
      if (link && top0?.tabState) {
        pendingLink.current = null
        const owner = tabOwner.get(link.name)
        if (owner === top0.name) {
          const ts = top0.tabState
          const i = ts.routes.findIndex((r) => r.name === link.name)
          next = [
            ...next.slice(0, -1),
            {
              ...top0,
              tabState: {
                index: i,
                routes: ts.routes.map((r, k) =>
                  k === i ? { ...r, params: link.params } : r
                ),
              },
            },
          ]
        } else if (screens.has(link.name)) {
          routesRef.current = next
          histOps.current.push({
            kind,
            count: popCount,
            url: urlOf(next[next.length - 1]),
            state: null,
          })
          next = [...next, makeRoute(link.name, link.params)]
          kind = 'push'
          popCount = 0
        }
      }
      routesRef.current = next
      const top = next[next.length - 1]

      // Transitions: a new top slides/fades in; a popped top slides/fades out.
      if (top && top.key !== prevTop?.key) {
        const existed = prev.some((r) => r.key === top.key)
        if (!existed && prev.length) {
          const def = screens.get(top.name)
          const opts = {
            ...screenOptions,
            ...(typeof def?.options === 'function'
              ? def.options({ route: top })
              : def?.options),
          }
          enterAnim.current.set(top.key, animationFor(opts))
        }
        if (existed && prevTop && !next.some((r) => r.key === prevTop.key)) {
          const def = screens.get(prevTop.name)
          const opts = {
            ...screenOptions,
            ...(typeof def?.options === 'function'
              ? def.options({ route: prevTop })
              : def?.options),
          }
          const anim = animationFor(opts)
          if (anim !== 'none') {
            setLeaving((l) => [
              ...l.filter((x) => x.route.key !== prevTop.key),
              { route: prevTop, anim },
            ])
            setTimeout(
              () => setLeaving((l) => l.filter((x) => x.route.key !== prevTop.key)),
              ANIM_MS
            )
          }
        }
      }
      histOps.current.push({ kind, count: popCount, url: urlOf(top), state: null })
      rerender()
    },
    [screens, screenOptions, tabOwner, urlOf, makeRoute]
  )

  /* ---------- actions */

  const controllerRef = useRef<Controller | null>(null)

  const setTab = useCallback(
    (routes: StackRoute[], index: number, tabName: string, params: Params) => {
      const c = routes[index]
      const ts = c.tabState!
      const i = ts.routes.findIndex((r) => r.name === tabName)
      return routes.slice(0, index + 1).map((r, k) =>
        k === index
          ? {
              ...c,
              tabState: {
                index: i,
                routes: ts.routes.map((t, j) =>
                  j === i && params !== undefined ? { ...t, params } : t
                ),
              },
            }
          : r
      )
    },
    []
  )

  const navigate = useCallback(
    (nameOrObj: any, params?: Params, forcePush = false) => {
      let name: string = nameOrObj
      if (typeof nameOrObj === 'object' && nameOrObj) {
        name = nameOrObj.name
        params = nameOrObj.params
      }
      const routes = routesRef.current!
      const containerName = tabGroups[name] ? name : tabOwner.get(name)
      if (containerName) {
        const tabName = tabGroups[name] ? (params?.screen ?? tabGroups[name][0]) : name
        const tabParams = tabGroups[name] ? params?.params : params
        let idx = -1
        for (let i = routes.length - 1; i >= 0; i--)
          if (routes[i].name === containerName) {
            idx = i
            break
          }
        if (idx >= 0) {
          const popped = routes.length - 1 - idx
          commit(
            setTab(routes, idx, tabName, tabParams),
            popped ? 'pop' : 'replace',
            popped
          )
        } else {
          commit(
            [...routes, makeRoute(containerName, { screen: tabName, params: tabParams })],
            'push'
          )
        }
        return
      }
      if (!screens.has(name)) {
        console.warn(`[navigation] No screen named "${name}"`)
        return
      }
      const top = routes[routes.length - 1]
      if (!forcePush && top?.name === name) {
        commit(
          [
            ...routes.slice(0, -1),
            { ...top, params: params !== undefined ? params : top.params },
          ],
          'replace'
        )
        return
      }
      commit([...routes, makeRoute(name, params)], 'push')
    },
    [commit, makeRoute, screens, setTab, tabGroups, tabOwner]
  )

  const goBack = useCallback(
    (fromTab = false) => {
      const routes = routesRef.current!
      const top = routes[routes.length - 1]
      if (fromTab && top?.tabState && top.tabState.index !== 0) {
        commit(
          setTab(routes, routes.length - 1, top.tabState.routes[0].name, undefined),
          'replace'
        )
        return
      }
      if (routes.length > 1) commit(routes.slice(0, -1), 'pop', 1)
    },
    [commit, setTab]
  )

  const resetTo = useCallback(
    (state: any) => {
      const list: any[] = state?.routes ?? []
      const index = state?.index ?? list.length - 1
      const next = list.slice(0, index + 1).map((r) => {
        const owner = tabOwner.get(r.name)
        if (owner) return makeRoute(owner, { screen: r.name, params: r.params })
        return makeRoute(r.name, r.params, r.state)
      })
      if (next.length) commit(next, 'replace')
    },
    [commit, makeRoute, tabOwner]
  )

  const controller = useMemo<Controller>(() => {
    const c: Controller = {
      getRoutes: () => routesRef.current!,
      navigate: (n, p) => navigate(n, p),
      push: (n, p) => navigate(n, p, true),
      replace: (n, p) => {
        const routes = routesRef.current!
        const owner = tabGroups[n] ? n : tabOwner.get(n)
        const r = owner
          ? makeRoute(owner, tabGroups[n] ? p : { screen: n, params: p })
          : makeRoute(n, p)
        commit([...routes.slice(0, -1), r], 'replace')
      },
      reset: resetTo,
      goBack: (fromTab) => goBack(fromTab),
      canGoBack: (fromTab) => {
        const routes = routesRef.current!
        const top = routes[routes.length - 1]
        return (
          routes.length > 1 ||
          Boolean(fromTab && top?.tabState && top.tabState.index !== 0)
        )
      },
      pop: (n = 1) => {
        const routes = routesRef.current!
        const k = Math.min(n, routes.length - 1)
        if (k > 0) commit(routes.slice(0, -k), 'pop', k)
      },
      popToTop: () => {
        const routes = routesRef.current!
        if (routes.length > 1) commit(routes.slice(0, 1), 'pop', routes.length - 1)
      },
      popTo: (name, params) => {
        const routes = routesRef.current!
        let i = -1
        for (let k = routes.length - 1; k >= 0; k--)
          if (routes[k].name === name) {
            i = k
            break
          }
        if (i < 0) return navigate(name, params)
        const next = routes.slice(0, i + 1)
        if (params !== undefined) next[i] = { ...next[i], params }
        commit(next, 'pop', routes.length - 1 - i)
      },
      setParams: (key, params) => {
        const routes = routesRef.current!
        const next = routes.map((r) => {
          if (r.key === key) return { ...r, params: { ...r.params, ...params } }
          if (r.tabState?.routes.some((t) => t.key === key))
            return {
              ...r,
              tabState: {
                ...r.tabState,
                routes: r.tabState.routes.map((t) =>
                  t.key === key ? { ...t, params: { ...t.params, ...params } } : t
                ),
              },
            }
          return r
        })
        commit(next, 'replace')
      },
      dispatch: (action) => {
        if (!action) return
        if (typeof action === 'function') return c.dispatch(action(c.getRootState()))
        const p = action.payload ?? {}
        switch (action.type) {
          case 'NAVIGATE':
            return c.navigate(p.name, p.params)
          case 'PUSH':
            return c.push(p.name, p.params)
          case 'REPLACE':
            return c.replace(p.name, p.params)
          case 'RESET':
            return c.reset(p)
          case 'GO_BACK':
            return c.goBack()
          case 'POP':
            return c.pop(p.count)
          case 'POP_TO_TOP':
            return c.popToTop()
          case 'POP_TO':
            return c.popTo(p.name, p.params)
        }
      },
      addListener: (key, type, cb) => {
        let byType = listeners.current.get(key)
        if (!byType) listeners.current.set(key, (byType = new Map()))
        let set = byType.get(type)
        if (!set) byType.set(type, (set = new Set()))
        set.add(cb)
        return () => {
          set!.delete(cb)
        }
      },
      emit: (key, type, data) => {
        let prevented = false
        const evt = {
          type,
          data,
          target: key,
          defaultPrevented: false,
          preventDefault: () => (prevented = true),
        }
        listeners.current
          .get(key)
          ?.get(type)
          ?.forEach((cb) => cb(evt))
        return { defaultPrevented: prevented }
      },
      isFocusedKey: (key) => focusedSet.current.has(key),
      navigationFor: (key) => {
        let nav = navCache.current.get(key)
        if (nav) return nav
        const isTab = key.includes('/')
        nav = {
          navigate: (n: any, p?: Params) => c.navigate(n, p),
          push: (n: string, p?: Params) => c.push(n, p),
          replace: (n: string, p?: Params) => c.replace(n, p),
          reset: (s: any) => c.reset(s),
          goBack: () => c.goBack(isTab),
          canGoBack: () => c.canGoBack(isTab),
          pop: (n?: number) => c.pop(n),
          popToTop: () => c.popToTop(),
          popTo: (n: string, p?: Params) => c.popTo(n, p),
          setParams: (p: Params) => c.setParams(key, p),
          dispatch: (a: any) => c.dispatch(a),
          addListener: (type: string, cb: Listener) => c.addListener(key, type, cb),
          removeListener: (type: string, cb: Listener) =>
            listeners.current.get(key)?.get(type)?.delete(cb),
          isFocused: () => c.isFocusedKey(key),
          getState: () => c.getRootState(),
          getParent: () => (isTab ? c.navigationFor(key.split('/')[0]) : undefined),
          setOptions: () => {},
          getId: () => undefined,
          emit: (e: { type: string; target?: string; data?: any }) =>
            c.emit(e.target ?? key, e.type, e.data),
          __ctl: c,
        }
        navCache.current.set(key, nav)
        return nav
      },
      getCurrentRoute: () => {
        const routes = routesRef.current!
        const top = routes[routes.length - 1]
        if (!top) return undefined
        if (top.tabState) return top.tabState.routes[top.tabState.index]
        return { key: top.key, name: top.name, params: top.params }
      },
      getRootState: () => {
        const routes = routesRef.current!
        return {
          index: routes.length - 1,
          routeNames: [...screens.keys()],
          routes: routes.map((r) => ({
            key: r.key,
            name: r.name,
            params: r.params,
            state: r.tabState,
          })),
        }
      },
      tabNames: (name) => tabGroups[name] ?? [],
    }
    return c
  }, [commit, goBack, makeRoute, navigate, resetTo, screens, tabGroups, tabOwner])
  controllerRef.current = controller

  useLayoutEffect(() => {
    container.register(controller)
    return () => container.register(null)
  }, [container, controller])

  /* ---------- after every change: focus events, URL, container callbacks */

  const routes = routesRef.current!
  const waitingPop = useRef(false)
  const popTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flushHistory = useCallback(() => {
    while (histOps.current.length && !waitingPop.current) {
      const op = histOps.current.shift()!
      const top = routesRef.current![routesRef.current!.length - 1]
      // The URL of the final state wins for the last op; intermediate ops use their own URL.
      const url = histOps.current.length ? op.url : urlOf(top)
      if (op.kind === 'push') {
        depth.current += 1
        routerNavigate(url, { state: histState(top, depth.current) })
      } else if (op.kind === 'pop' && (op.count ?? 0) > 0 && depth.current > 0) {
        const back = Math.min(op.count!, depth.current)
        depth.current -= back
        waitingPop.current = true
        if (popTimer.current) clearTimeout(popTimer.current)
        popTimer.current = setTimeout(() => {
          waitingPop.current = false
          flushHistory()
        }, 400)
        routerNavigate(-back)
      } else {
        const here = window.location.pathname + window.location.search
        if (
          here !== url ||
          (window.history.state?.usr?.ll?.depth ?? -1) !== depth.current
        ) {
          routerNavigate(url, { replace: true, state: histState(top, depth.current) })
        }
      }
    }
  }, [histState, routerNavigate, urlOf])

  useEffect(() => {
    // Focus / blur events for the screens that just gained or lost focus.
    const now = new Set<string>()
    const top = routes[routes.length - 1]
    if (top) {
      now.add(top.key)
      if (top.tabState) now.add(top.tabState.routes[top.tabState.index].key)
    }
    const before = focusedSet.current
    focusedSet.current = now
    for (const k of before) if (!now.has(k)) controller.emit(k, 'blur')
    for (const k of now) if (!before.has(k)) controller.emit(k, 'focus')
    // Drop listeners and cached navigation objects of removed routes.
    const alive = new Set<string>()
    for (const r of routes) {
      alive.add(r.key)
      r.tabState?.routes.forEach((t) => alive.add(t.key))
    }
    for (const l of leaving) alive.add(l.route.key)
    for (const k of [...navCache.current.keys()])
      if (!alive.has(k)) navCache.current.delete(k)
    for (const k of [...listeners.current.keys()])
      if (!alive.has(k)) listeners.current.delete(k)

    flushHistory()
    container.notifyState()
  })

  /* ---------- browser back / forward */

  const lastLocKey = useRef(location.key)
  useEffect(() => {
    if (location.key === lastLocKey.current) return
    lastLocKey.current = location.key
    if (navType !== 'POP') return
    if (waitingPop.current) {
      waitingPop.current = false
      if (popTimer.current) clearTimeout(popTimer.current)
      if (!histOps.current.length) {
        const top = routesRef.current![routesRef.current!.length - 1]
        const url = urlOf(top)
        if (location.pathname + location.search !== url)
          routerNavigate(url, { replace: true, state: histState(top, depth.current) })
      }
      flushHistory()
      return
    }
    if (!location.pathname.startsWith(basePath)) return
    const newDepth: number = (location.state as any)?.ll?.depth ?? 0
    const routesNow = routesRef.current!
    const top = routesNow[routesNow.length - 1]
    if (newDepth < depth.current) {
      // Back: pop as many screens as entries went back.
      const def = screens.get(top?.name)
      const opts = {
        ...screenOptions,
        ...(typeof def?.options === 'function'
          ? def.options({ route: top })
          : def?.options),
      }
      const n = depth.current - newDepth
      depth.current = newDepth
      if (opts.gestureEnabled === false && routesNow.length > 1) {
        // Screens that block the back gesture (payment in progress, live search) stay put.
        depth.current += 1
        routerNavigate(urlOf(top), { state: histState(top, depth.current) })
        return
      }
      const k = Math.min(n, routesNow.length - 1)
      if (k > 0) {
        commit(routesNow.slice(0, -k), 'replace')
        return
      }
      if (top?.tabState && top.tabState.index !== 0) {
        commit(
          setTab(routesNow, routesNow.length - 1, top.tabState.routes[0].name, undefined),
          'replace'
        )
        return
      }
    } else {
      depth.current = newDepth
    }
    const url = urlOf(top)
    if (location.pathname + location.search !== url)
      routerNavigate(url, { replace: true, state: histState(top, depth.current) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])

  /* ---------- render */

  const routeCache = useRef(
    new Map<
      string,
      { params: Params; route: { key: string; name: string; params: Params } }
    >()
  )

  const renderScreen = (
    r: StackRoute,
    i: number,
    isLeaving: boolean,
    leaveAnim?: string
  ) => {
    const def = screens.get(r.name)
    if (!def) return null
    const top = !isLeaving && i === routes.length - 1
    const visible = isLeaving || i >= routes.length - 2
    const opts = {
      ...screenOptions,
      ...(typeof def.options === 'function' ? def.options({ route: r }) : def.options),
    }
    const transparent =
      opts.presentation === 'transparentModal' ||
      opts.presentation === 'containedTransparentModal'
    const enter = enterAnim.current.get(r.key)
    const cls = `ll-screen${enter && top ? ` ll-enter-${enter}` : ''}${isLeaving ? ` ll-leave-${leaveAnim}` : ''}${visible ? '' : ' ll-hidden'}`
    const C = def.component
    const navigation = controller.navigationFor(r.key)
    let cached = routeCache.current.get(r.key)
    if (!cached || cached.params !== r.params) {
      cached = { params: r.params, route: { key: r.key, name: r.name, params: r.params } }
      routeCache.current.set(r.key, cached)
    }
    const route = cached.route
    return (
      <div
        key={r.key}
        className={cls}
        style={{
          zIndex: isLeaving ? 500 : i + 1,
          background: transparent ? 'transparent' : theme.colors.background,
        }}
        inert={!top || undefined}
        aria-hidden={!top || undefined}
        onAnimationEnd={() => enterAnim.current.delete(r.key)}
      >
        <ScreenContext.Provider
          value={{
            navigation,
            route,
            focused: top,
            containerKey: r.tabState ? r.key : undefined,
          }}
        >
          <ScreenBoundary
            name={r.name}
            onBack={() => controller.goBack()}
            autoBack={r.params === undefined && i > 0}
          >
            <ScreenProps
              C={C}
              navigation={navigation}
              route={route}
              tabState={r.tabState}
            />
          </ScreenBoundary>
        </ScreenContext.Provider>
      </div>
    )
  }

  return (
    <div className="ll-stack">
      {/* One list, not two: React keeps a screen mounted only while its key stays in the same
          list. In a second list a screen sliding away was mounted afresh, so whatever it does
          on opening (placing a call, say) ran again on the way out. */}
      {[
        ...routes.map((r, i) => renderScreen(r, i, false)),
        ...leaving
          .filter((l) => !routes.some((r) => r.key === l.route.key))
          .map((l) => renderScreen(l.route, 0, true, l.anim)),
      ]}
    </div>
  )
}

const TabStateContext = createContext<{
  containerKey: string
  tabState: TabState
} | null>(null)

/** Renders one screen with { navigation, route } props; tab containers also get their tab state. */
const ScreenProps = React.memo(function ScreenProps({
  C,
  navigation,
  route,
  tabState,
}: {
  C: React.ComponentType<any>
  navigation: any
  route: any
  tabState?: TabState
}) {
  if (tabState) {
    return (
      <TabStateContext.Provider value={{ containerKey: route.key, tabState }}>
        <C navigation={navigation} route={route} />
      </TabStateContext.Provider>
    )
  }
  return <C navigation={navigation} route={route} />
})

/* ------------------------------------------------------------ Tab navigator */

export type BottomTabBarProps = {
  state: TabState
  navigation: {
    emit: (e: { type: string; target?: string; canPreventDefault?: boolean }) => {
      defaultPrevented: boolean
    }
    navigate: (name: string, params?: Params) => void
  }
  descriptors: Record<string, any>
  insets: { top: number; bottom: number; left: number; right: number }
}

function TabNavigator({
  children,
  tabBar,
}: {
  children: React.ReactNode
  tabBar?: (p: BottomTabBarProps) => React.ReactNode
  screenOptions?: any
  initialRouteName?: string
  backBehavior?: string
}) {
  const ts = useContext(TabStateContext)
  const parent = useContext(ScreenContext)
  if (!ts || !parent)
    throw new Error(
      'Tab.Navigator must be a screen of Stack.Navigator listed in tabGroups'
    )
  const { tabState, containerKey } = ts
  const parentNav = parent.navigation

  const defs = useMemo(() => {
    const map = new Map<string, ScreenDef>()
    for (const el of flattenChildren(children))
      if (el.props?.name)
        map.set(el.props.name, {
          name: el.props.name,
          component: el.props.component,
          options: el.props.options,
        })
    return map
  }, [children])

  const visited = useRef(new Set<string>())
  const active = tabState.routes[tabState.index]
  if (active) visited.current.add(active.name)

  const barProps: BottomTabBarProps = {
    state: tabState,
    navigation: {
      emit: ({ type, target }) =>
        target ? parentNav.emit({ type, target }) : { defaultPrevented: false },
      navigate: (name, params) => parentNav.navigate(name, params),
    },
    descriptors: {},
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  }

  return (
    <div className="ll-tabs">
      <div className="ll-tab-content">
        {tabState.routes
          .filter((r) => visited.current.has(r.name))
          .map((r) => {
            const def = defs.get(r.name)
            if (!def) return null
            const isActive = r.key === active.key
            const C = def.component
            return (
              <div
                key={r.key}
                className={`ll-tab-screen${isActive ? '' : ' ll-hidden'}`}
                inert={!isActive || undefined}
                aria-hidden={!isActive || undefined}
              >
                <TabScreen
                  containerKey={containerKey}
                  route={r}
                  focused={parent.focused && isActive}
                  C={C}
                />
              </div>
            )
          })}
      </div>
      {tabBar ? tabBar(barProps) : null}
    </div>
  )
}

function TabScreen({
  route,
  focused,
  C,
}: {
  containerKey: string
  route: { key: string; name: string; params?: Params }
  focused: boolean
  C: React.ComponentType<any>
}) {
  const parent = useContext(ScreenContext)!
  // Tab screens share the stack controller; their navigation object is keyed by "<container>/<tab>".
  const navigation = useMemo(() => {
    const p = parent.navigation
    const ctl = p.__ctl as Controller | undefined
    return ctl ? ctl.navigationFor(route.key) : p
  }, [parent.navigation, route.key])
  return (
    <ScreenContext.Provider value={{ navigation, route, focused }}>
      <ScreenBoundary name={route.name} onBack={() => navigation.goBack()}>
        <C navigation={navigation} route={route} />
      </ScreenBoundary>
    </ScreenContext.Provider>
  )
}

/* --------------------------------------------------------------- Factories */

function ScreenMarker(_props: {
  name: string
  component?: React.ComponentType<any>
  options?: any
  initialParams?: Params
  children?: any
  getComponent?: () => any
}) {
  return null
}
function GroupMarker({ children }: { children?: React.ReactNode; screenOptions?: any }) {
  return <>{children}</>
}
;(GroupMarker as any).__isGroup = true

export function createNativeStackNavigator<_T = any>() {
  return { Navigator: StackNavigator, Screen: ScreenMarker, Group: GroupMarker }
}
export const createStackNavigator = createNativeStackNavigator

export function createBottomTabNavigator<_T = any>() {
  return { Navigator: TabNavigator, Screen: ScreenMarker, Group: GroupMarker }
}

/* Types the screens annotate with. */
export type ParamListBase = Record<string, object | undefined>
export type NavigationProp<_A = any, _B = any> = any
export type NativeStackNavigationProp<_A = any, _B = any> = any
export type NativeStackScreenProps<_A = any, _B = any> = { navigation: any; route: any }
export type BottomTabScreenProps<_A = any, _B = any> = { navigation: any; route: any }
export type BottomTabNavigationProp<_A = any, _B = any> = any
export type RouteProp<_A = any, _B = any> = any
export type CompositeNavigationProp<_A = any, _B = any> = any
export type NavigatorScreenParams<_A = any> = any
export type Theme = typeof DefaultTheme
