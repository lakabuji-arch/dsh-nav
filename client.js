/**
 * dsh-nav Client half: the browsing column.
 *
 * Scope is deliberately narrow. It replaces `sidebar.workspaces` to decide
 * WHICH workspaces and sessions are worth a row, and nothing else: the session
 * page, the conversation and every native context menu stay DSH's own.
 *
 * Data comes from the root hooks the owning plugins already provide:
 * `useSessions` (SessionListState with `parentId`, `running`, `retainedBy`)
 * and `useWorkspaces` (items, archivedSessionIds).
 *
 * @module dsh-nav/client
 */

window.__ModuleLoader__.load({
  id: 'dsh-nav',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React

    const NS = 'nav'
    /** Sessions shown before the first fold: the last three days. */
    const RECENT_DAYS = 3
    /** Sessions the default view shows at most; the rest fold behind one click. */
    const SESSION_LIMIT = 5
    /** Sessions one picker card lists before the card only links its workspace. */
    const PICKER_SESSIONS = 6
    /** Workspaces shown in the column before the rest move to the picker. */
    const WORKSPACE_LIMIT = 5
    const DAY = 24 * 60 * 60 * 1000
    const RECENT_WINDOW = 2 * DAY
    const LAST_SEEN_KEY = 'dsh-nav/last-seen'
    const PURGED_KEY = 'dsh-nav/purged'

    const DICT = {
      zh: {
        all: '全部工作区',
        sessions: '会话',
        empty: '暂无会话',
        quiet: '今天没有活动',
        fold: (n) => `展开其余 ${n} 个`,
        collapse: '收起',
        remove: '从列表移出',
        running: '运行中',
        needInput: '待选择',
        startHere: '＋ 在这里开始新会话',
        archivedTitle: '已归档会话',
        archivedEmpty: '还没有归档的会话',
        restore: '恢复',
        deleteOne: '删除',
        deleteSession: '删除会话（归档后日志移到回收站）',
        deleteSessionBody: '删除这个会话？会话会先归档，日志移到回收站，可从回收站还原。',
        done: '已完成',
        today: '今日',
        pickerTitle: '全部工作区',
        pickerHint: '选择一个工作区，它的会话会出现在左侧',
        close: '关闭',
        addWorkspace: '＋ 添加工作区',
        deleteWorkspace: '删除工作区',
        deleteBody: (title) => `删除工作区「${title}」的登记？目录和会话记录都会保留。`,
        deleteArchive: '同时归档这些会话（可在「显示归档」里恢复，日志仍留在磁盘上）',
        deletePurge: '同时删除会话日志（先归档隐藏，再把日志移到回收站，可从回收站还原）',
        cancel: '取消',
        noSession: '这个工作区还没有会话',
      },
      en: {
        all: 'All workspaces',
        sessions: 'Sessions',
        empty: 'No sessions',
        quiet: 'Nothing today',
        fold: (n) => `${n} more`,
        collapse: 'Collapse',
        remove: 'Remove from list',
        running: 'Running',
        needInput: 'Needs you',
        startHere: '+ Start a session here',
        archivedTitle: 'Archived sessions',
        archivedEmpty: 'No archived sessions yet',
        restore: 'Restore',
        deleteOne: 'Delete',
        deleteSession: 'Delete session',
        deleteSessionBody: 'Delete this session? It is archived first and its log moved to the Recycle Bin.',
        done: 'Done',
        today: 'Today',
        pickerTitle: 'All workspaces',
        pickerHint: 'Pick a workspace to show its sessions on the left',
        close: 'Close',
        addWorkspace: '+ Add workspace',
        deleteWorkspace: 'Delete workspace',
        deleteBody: (title) => `Remove the "${title}" registration? The folder and session logs stay.`,
        deleteArchive: 'Also archive these sessions (recoverable from "Show archived"; logs stay on disk)',
        deletePurge: 'Also delete the session logs (archived first, then moved to the Recycle Bin)',
        cancel: 'Cancel',
        noSession: 'This workspace has no sessions yet',
      },
    }

    const CSS = `
.nvw { display:flex; flex-direction:column; min-height:0; height:100%; color:var(--dsw-alias-label-primary); }
.nvw-head { display:flex; align-items:center; gap:6px; padding:6px 8px 8px; }
.nvw-all { display:flex; align-items:center; gap:7px; flex:1; min-width:0; padding:5px 7px; border:1px solid transparent; border-radius:6px; background:transparent; color:var(--dsw-alias-label-primary); font-size:12.5px; text-align:left; cursor:pointer; }
.nvw-all:hover { background:var(--dsw-alias-bg-layer-2); }
.nvw-all[aria-expanded="true"] { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l1); }
.nvw-glyph { flex:none; width:12px; height:12px; background:linear-gradient(currentColor,currentColor) left top/5px 5px no-repeat,linear-gradient(currentColor,currentColor) right top/5px 5px no-repeat,linear-gradient(currentColor,currentColor) left bottom/5px 5px no-repeat,linear-gradient(currentColor,currentColor) right bottom/5px 5px no-repeat; color:var(--dsw-alias-label-secondary); }
.nvw-scroll { flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; padding:0 4px 8px; }
.nvw-ws { position:relative; display:flex; align-items:center; gap:6px; padding:5px 26px 5px 6px; border-top:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-primary); font-size:12.5px; font-weight:600; }
.nvw-scroll > div:first-child .nvw-ws { border-top:0; }
.nvw-chev { flex:none; width:9px; height:9px; color:var(--dsw-alias-label-secondary); }
.nvw-name { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:left; }
.nvw-count { flex:none; font-size:10.5px; font-weight:400; color:var(--dsw-alias-label-secondary); }
.nvw-x { position:absolute; right:2px; top:50%; transform:translateY(-50%); display:none; width:18px; height:18px; padding:0; border:0; border-radius:4px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1; cursor:pointer; }
.nvw-ws:hover .nvw-x, .nvw-ws:focus-within .nvw-x { display:block; }
.nvw-x:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); }
.nvw-s { display:flex; align-items:center; gap:7px; width:100%; padding:4px 6px 4px 22px; border:1px solid transparent; border-radius:6px; background:transparent; color:var(--dsw-alias-label-primary); font-size:12.5px; text-align:left; cursor:pointer; }
.nvw-s:hover { background:var(--dsw-alias-bg-layer-2); }
.nvw-s[data-current="true"] { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l1); }
.nvw-dot { flex:none; width:6px; height:6px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); }
.nvw-dot[data-running="true"] { background:var(--dsw-alias-brand-primary); }
.nvw-dot[data-state="running"] { background:var(--dsw-alias-brand-primary); animation:nvw-pulse 1.1s ease-in-out infinite; }
.nvw-dot[data-state="question"] { width:7px; height:7px; border-radius:2px; background:var(--dsw-alias-state-warning-primary,#e8a13a); }
.nvw-dot[data-state="done"] { background:var(--dsw-alias-state-success-primary,#3fb950); }
@keyframes nvw-pulse { 0%,100% { opacity:1; } 50% { opacity:.35; } }
.nvw-badge { flex:none; margin-left:auto; padding:0 5px; border-radius:5px; font-size:10px; line-height:15px; white-space:nowrap; }
.nvw-badge[data-kind="question"] { background:var(--dsw-alias-state-warning-primary,#e8a13a); color:#1b1300; font-weight:600; }
.nvw-s[data-state="question"] .nvw-title { font-weight:600; }
.nvw-title { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.nvw-kids { flex:none; font-size:10.5px; color:var(--dsw-alias-label-secondary); }
.nvw-fold { display:flex; align-items:center; gap:6px; width:100%; padding:3px 6px 3px 22px; border:0; background:transparent; color:var(--dsw-alias-label-secondary); font-size:11px; text-align:left; cursor:pointer; }
.nvw-fold:hover { color:var(--dsw-alias-label-primary); }
.nvw-row-x { margin-left:auto; flex:none; width:16px; text-align:center; border-radius:4px; color:var(--dsw-alias-label-tertiary); font-size:12px; opacity:0; cursor:pointer; }
.nvw-s:hover .nvw-row-x { opacity:1; }
.nvw-row-x:hover { color:var(--dsw-alias-state-error-primary); background:var(--dsw-alias-bg-layer-2); }
.nvw-archived { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:8px; margin-top:22px; padding-top:16px; border-top:1px solid var(--dsw-alias-border-l1); }
.nvw-archived h2 { grid-column:1 / -1; margin:0 0 4px; font-size:12px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.nvw-archived small { grid-column:1 / -1; }
.nvw-archived-row { display:flex; align-items:center; gap:10px; padding:7px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-1); font-size:12px; }
.nvw-archived-row:hover { border-color:var(--dsw-alias-border-l2,var(--dsw-alias-border-l1)); }
.nvw-archived-row .nvw-title { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--dsw-alias-label-tertiary); }
.nvw-restore { flex:none; padding:2px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:5px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:11px; cursor:pointer; }
.nvw-restore:hover { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); }
.nvw-restore-danger:hover { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
.nvw-start { width:100%; color:var(--dsw-alias-brand-primary); background:transparent; border:0; text-align:left; cursor:pointer; font-size:12px; padding:5px 0; }
.nvw-start:hover { text-decoration:underline; }
.nvw-empty { padding:10px 8px; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.nvw-picker { box-sizing:border-box; display:flex; flex-direction:column; gap:14px; padding:22px 26px; background:var(--dsw-alias-bg-base); border-left:1px solid var(--dsw-alias-border-l1); box-shadow:-6px 0 18px rgba(0,0,0,.12); color:var(--dsw-alias-label-primary); }
.nvw-picker h1 { margin:0; font-size:20px; font-weight:650; }
.nvw-picker p { margin:0; font-size:12px; color:var(--dsw-alias-label-secondary); }
.nvw-cards { display:grid; grid-template-columns:repeat(auto-fill,minmax(210px,1fr)); gap:12px; align-content:start; align-items:start; padding-bottom:24px; }
.nvw-card { display:flex; flex-direction:column; gap:6px; min-height:150px; padding:13px 14px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; background:var(--dsw-alias-bg-layer-1); color:inherit; text-align:left; cursor:default; transition:border-color .15s ease, box-shadow .15s ease; }
.nvw-card:hover { border-color:var(--dsw-alias-border-l2,var(--dsw-alias-border-l1)); box-shadow:0 2px 10px rgba(0,0,0,.18); }
.nvw-card-open:hover .nvw-name, .nvw-card-open:hover b { color:var(--dsw-alias-brand-primary); }
.nvw-card-sessions { max-height:124px; overflow-y:auto; overscroll-behavior:contain; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; padding:3px; scrollbar-width:none; }
.nvw-card-sessions::-webkit-scrollbar { width:6px; height:6px; }
.nvw-card-sessions::-webkit-scrollbar-thumb { border-radius:3px; background:transparent; transition:background .2s ease; }
.nvw-card-sessions::-webkit-scrollbar-track { background:transparent; }
.nvw-card-sessions:hover::-webkit-scrollbar-thumb { background:color-mix(in srgb, var(--dsw-alias-label-tertiary) 45%, transparent); }
.nvw-card-sessions:active::-webkit-scrollbar-thumb { background:var(--dsw-alias-label-tertiary); }
.nvw-card-sessions[data-fade="true"]::after { content:''; position:sticky; bottom:-3px; display:block; height:22px; margin-top:-22px; pointer-events:none; background:linear-gradient(to top, var(--dsw-alias-bg-layer-1) 18%, transparent); }

.nvw-card:hover { border-color:var(--dsw-alias-brand-primary); }
.nvw-card b { font-size:13px; font-weight:600; }
.nvw-card small { font-size:11px; color:var(--dsw-alias-label-secondary); }
.nvw-picker-actions { display:flex; align-items:center; gap:8px; }
.nvw-add { padding:4px 9px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:transparent; color:var(--dsw-alias-label-primary); font-size:11px; cursor:pointer; }
.nvw-add:hover { border-color:var(--dsw-alias-brand-primary); }
.nvw-card-head { display:flex; align-items:center; gap:6px; }
.nvw-card-open { display:flex; flex-direction:column; gap:2px; flex:1; min-width:0; padding:0; border:0; background:transparent; color:inherit; text-align:left; cursor:pointer; }
.nvw-card-x { flex:none; width:18px; height:18px; padding:0; border:0; border-radius:4px; background:transparent; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1; cursor:pointer; }
.nvw-card-x:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); }
.nvw-card-sessions { display:flex; flex-direction:column; gap:1px; margin-top:6px; }
.nvw-card-s { display:flex; align-items:center; gap:6px; width:100%; padding:3px 4px; border:1px solid transparent; border-radius:5px; background:transparent; color:inherit; font-size:12px; text-align:left; cursor:pointer; }
.nvw-card-s:hover { background:var(--dsw-alias-bg-layer-2); }
.nvw-card-s[data-current="true"] { background:var(--dsw-alias-bg-layer-2); border-color:var(--dsw-alias-border-l1); }
.nvw-card-quiet { font-size:11px; color:var(--dsw-alias-label-secondary); }
.nvw-picker-head { position:sticky; top:0; z-index:2; display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding-bottom:12px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-base); }
.nvw-close { padding:4px 9px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-secondary); font-size:11px; cursor:pointer; }
.nvw-confirm { position:fixed; inset:0; z-index:9; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.35); }
.nvw-confirm-box { width:min(420px,calc(100vw - 48px)); padding:16px 18px; border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-layer-1); box-shadow:0 12px 32px rgba(0,0,0,.28); }
.nvw-confirm-box h2 { margin:0 0 6px; font-size:13px; font-weight:600; }
.nvw-confirm-box p { margin:0 0 12px; font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); }
.nvw-confirm-check { display:flex; align-items:flex-start; gap:8px; margin-bottom:14px; font-size:12px; line-height:18px; color:var(--dsw-alias-label-primary); cursor:pointer; }
.nvw-confirm-check input { margin:2px 0 0; }
.nvw-confirm-actions { display:flex; justify-content:flex-end; gap:8px; }
.nvw-confirm-actions button { padding:5px 12px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:transparent; color:var(--dsw-alias-label-primary); font-size:12px; cursor:pointer; }
.nvw-confirm-actions button.nvw-danger { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
`

    /** Shared navigation state between the column and the picker layer. */
    const nav = { pickerOpen: false }
    const listeners = new Set()
    function setNav(patch) {
      Object.assign(nav, patch)
      for (const listener of listeners) listener()
    }
    function useNav() {
      const [, bump] = useState(0)
      useEffect(() => {
        const listener = () => bump((value) => value + 1)
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }, [])
      return nav
    }

    /** Remembered local choices; survives reloads, degrades silently if blocked. */
    function readSeen() {
      try {
        const raw = window.localStorage.getItem(LAST_SEEN_KEY)
        if (raw === null) return { selected: {}, removed: {} }
        const parsed = JSON.parse(raw)
        return {
          selected: typeof parsed?.selected === 'object' && parsed.selected !== null ? parsed.selected : {},
          removed: typeof parsed?.removed === 'object' && parsed.removed !== null ? parsed.removed : {},
        }
      } catch { return { selected: {}, removed: {} } }
    }
    function writeSeen(next) {
      try { window.localStorage.setItem(LAST_SEEN_KEY, JSON.stringify(next)) } catch { /* storage unavailable */ }
    }

    function startOfToday() {
      const now = new Date()
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    }

    /** 9px chevron drawn as a rotated box edge — no font symbol needed. */
    function Chevron(props) {
      return h('span', {
        className: 'nvw-chev',
        'aria-hidden': 'true',
        style: {
          display: 'inline-block',
          width: '6px',
          height: '6px',
          border: 'solid currentColor',
          borderWidth: props.open ? '0 1.5px 1.5px 0' : '1.5px 1.5px 0 0',
          transform: props.open ? 'rotate(45deg) translate(-1px,-1px)' : 'rotate(-45deg)',
        },
      })
    }

    function titleOf(row, id) {
      const title = row === undefined ? '' : String(row.displayTitle ?? row.title ?? '')
      return title.length > 0 ? title : String(id).slice(0, 8)
    }

    /** Stand-in for the slot's context-menu hook when the owner does not provide it. */
    const NO_MENU = () => ({ getTriggerProps: () => ({}) })

    function WorkspacePicker(props) {
      const { dict } = props
      const useWorkspaces = typeof props.useWorkspaces === 'function' ? props.useWorkspaces : () => ({ items: [] })
      const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => ({ byId: {} })
      const state = useNav()
      const byId = useSessions((snapshot) => snapshot.byId)
      const workspaceState = useWorkspaces((snapshot) => snapshot)
      const [frame, setFrame] = useState(undefined)
      const [removeTarget, setRemoveTarget] = useState(null)
      const [removeArchive, setRemoveArchive] = useState(false)
      const [removePurge, setRemovePurge] = useState(false)

      // Sit exactly over the main column, and only while the picker is open.
      useEffect(() => {
        const measure = () => {
          const anchor = document.querySelector('.nvw')
          if (anchor === null) return
          const limit = window.innerWidth * 0.5
          let edge = 0
          let node = anchor
          while (node !== null && node !== document.body) {
            const box = node.getBoundingClientRect()
            if (box.width > 0 && box.width < limit) edge = Math.round(box.right)
            node = node.parentElement
          }
          const top = Math.max(0, Math.round(anchor.getBoundingClientRect().top ?? 0)) || 0
          const next = { x: edge, y: top, w: Math.max(0, Math.round(window.innerWidth - edge)), h: Math.max(0, Math.round(window.innerHeight - top)) }
          setFrame((current) => current !== undefined && current.x === next.x && current.y === next.y && current.w === next.w && current.h === next.h ? current : next)
        }
        measure()
        window.addEventListener('resize', measure)
        return () => window.removeEventListener('resize', measure)
      }, [state.pickerOpen])

      useEffect(() => {
        if (!state.pickerOpen) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setNav({ pickerOpen: false }) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [state.pickerOpen])

      if (!state.pickerOpen || frame === undefined) return null
      const archivedKey = new Map(Object.keys(byId).map((key) => [String(key).replace(/^session-/, ''), key]))
      const purged = readPurged()
      const archivedRows = [...new Set(workspaceState?.archivedSessionIds ?? [])].filter((id) => !purged.has(String(id)))
        .map((id) => archivedKey.get(String(id).replace(/^session-/, '')))
        .filter((id) => id !== undefined)
      const archived = new Set(workspaceState?.archivedSessionIds ?? [])
      const cards = (workspaceState?.items ?? []).map((workspace) => {
        const live = workspace.sessionIds.filter((id) => !archived.has(id) && byId[id] !== undefined)
        const mains = live.filter((id) => byId[id]?.parentId === undefined)
        const ordered = mains.slice().sort((left, right) =>
          (byId[right]?.updatedAt ?? 0) - (byId[left]?.updatedAt ?? 0))
        const head = h('div', { className: 'nvw-card-head' },
          h('button', {
            type: 'button',
            className: 'nvw-card-open',
            onClick: () => {
              rememberSelection(workspace.workspaceId)
              setNav({ pickerOpen: false, focusWorkspace: workspace.workspaceId })
            },
          },
            h('b', null, workspace.title),
            h('small', null, String(live.length))),
          h('button', {
            type: 'button',
            className: 'nvw-card-x',
            title: dict.deleteWorkspace,
            onClick: () => {
              const current = Object.values(byId).find((row) => (row?.retainedBy?.mainView ?? 0) > 0)
              setRemoveTarget({
                workspaceId: workspace.workspaceId,
                title: workspace.title,
                path: workspace.path,
                agentId: current?.id,
                sessionIds: live,
              })
            },
          }, '×'))
        const sessions = ordered.length === 0
          ? h('small', { className: 'nvw-card-quiet' }, dict.noSession)
          : h('div', { className: 'nvw-card-sessions', 'data-fade': ordered.length > 5 ? 'true' : 'false' },
            ordered.slice(0, PICKER_SESSIONS).map((id) => h('button', {
              key: id,
              type: 'button',
              className: 'nvw-card-s',
              'data-current': (byId[id]?.retainedBy?.mainView ?? 0) > 0 ? 'true' : 'false',
              onClick: () => {
                rememberSelection(workspace.workspaceId)
                setNav({ pickerOpen: false })
                props.onOpen(id)
              },
            },
              h('i', { className: 'nvw-dot', 'data-running': byId[id]?.running === true ? 'true' : 'false', 'aria-hidden': 'true' }),
              h('span', { className: 'nvw-title' }, titleOf(byId[id] ?? {}, id)))))
        return h('div', { key: workspace.workspaceId, className: 'nvw-card', title: workspace.path }, head, sessions)
      })
      return h('div', {
        className: 'nvw-picker',
        style: { position: 'fixed', left: `${frame.x}px`, top: `${frame.y}px`, width: `${frame.w}px`, bottom: 0, zIndex: 6, overflowY: 'auto', overflowX: 'hidden' },
      },
        h('div', { className: 'nvw-picker-head' },
          h('div', null,
            h('h1', null, dict.pickerTitle),
            h('p', null, dict.pickerHint)),
          h('div', { className: 'nvw-picker-actions' },
            h('button', {
              type: 'button',
              className: 'nvw-add',
              onClick: () => { props.workspaceActions.add() },
            }, dict.addWorkspace),
            h('button', { type: 'button', className: 'nvw-close', onClick: () => setNav({ pickerOpen: false }) }, dict.close))),
        h('div', { className: 'nvw-cards' }, cards),
        h('div', { className: 'nvw-archived' },
          h('h2', null, dict.archivedTitle),
          archivedRows.length === 0
            ? h('small', { className: 'nvw-card-quiet' }, dict.archivedEmpty)
            : archivedRows.map((id) => h('div', { key: id, className: 'nvw-archived-row' },
              h('span', { className: 'nvw-title' }, byId[id] === undefined ? String(id).slice(0, 8) + '…' : titleOf(byId[id], id)),
              h('button', {
                type: 'button',
                className: 'nvw-restore',
                onClick: () => { props.workspaceActions.unarchive(id) },
              }, dict.restore),
              h('button', {
                type: 'button',
                className: 'nvw-restore nvw-restore-danger',
                onClick: () => { props.workspaceActions.removeSession(id, Object.values(byId).find((row) => (row?.retainedBy?.mainView ?? 0) > 0)?.id) },
              }, dict.deleteOne)))),
        removeTarget === null ? null : h('div', {
          className: 'nvw-confirm',
          role: 'dialog',
          'aria-modal': 'true',
          onClick: (event) => { if (event.target === event.currentTarget) setRemoveTarget(null) },
        },
          h('div', { className: 'nvw-confirm-box' },
            h('h2', null, `${dict.deleteWorkspace}「${removeTarget.title}」`),
            h('p', null, dict.deleteBody(removeTarget.title)),
            h('label', { className: 'nvw-confirm-check' },
              h('input', {
                type: 'checkbox',
                checked: removeArchive,
                onChange: (event) => {
                  setRemoveArchive(event.target.checked)
                  if (event.target.checked) setRemovePurge(false)
                },
              }),
              h('span', null, dict.deleteArchive)),
            h('label', { className: 'nvw-confirm-check' },
              h('input', {
                type: 'checkbox',
                checked: removePurge,
                onChange: (event) => {
                  setRemovePurge(event.target.checked)
                  if (event.target.checked) setRemoveArchive(true)
                },
              }),
              h('span', null, dict.deletePurge)),
            h('div', { className: 'nvw-confirm-actions' },
              h('button', { type: 'button', onClick: () => setRemoveTarget(null) }, dict.cancel),
              h('button', {
                type: 'button',
                className: 'nvw-danger',
                onClick: () => {
                  const target = removeTarget
                  setRemoveTarget(null)
                  if (target !== null) {
                    void props.workspaceActions.remove(target.workspaceId, target.title, {
                      confirmed: true,
                      archive: removeArchive,
                      purge: removePurge,
                      sessionIds: target.sessionIds,
                      path: target.path,
                      agentId: target.agentId,
                    })
                  }
                },
              }, dict.deleteWorkspace)))))
    }

    function readPurged() {
      try {
        const raw = window.localStorage?.getItem(PURGED_KEY)
        const list = raw === null || raw === undefined ? [] : JSON.parse(raw)
        return new Set(Array.isArray(list) ? list.map(String) : [])
      } catch { return new Set() }
    }
    function rememberPurged(id) {
      try {
        const set = readPurged()
        set.add(String(id))
        window.localStorage?.setItem(PURGED_KEY, JSON.stringify([...set]))
      } catch { /* storage unavailable */ }
    }
    let seenCache = readSeen()
    function rememberSelection(workspaceId) {
      // Picking a workspace always wins over an earlier removal, otherwise the
      // × would be a one-way door.
      const removed = { ...seenCache.removed }
      delete removed[workspaceId]
      seenCache = { ...seenCache, removed, selected: { ...seenCache.selected, [workspaceId]: Date.now() } }
      writeSeen(seenCache)
      setNav({ revision: (nav.revision ?? 0) + 1 })
    }
    function rememberRemoval(workspaceId) {
      seenCache = { ...seenCache, removed: { ...seenCache.removed, [workspaceId]: Date.now() } }
      writeSeen(seenCache)
      setNav({ revision: (nav.revision ?? 0) + 1 })
    }

    function Sidebar(props) {
      const { dict } = props
      const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => ({ byId: {} })
      const useSessionStatus = typeof props.useSessionStatus === 'function' ? props.useSessionStatus : () => new Map()
      const useWorkspaces = typeof props.useWorkspaces === 'function' ? props.useWorkspaces : () => ({ items: [] })
      const byId = useSessions((snapshot) => snapshot.byId)
      const statuses = useSessionStatus((snapshot) => snapshot)
      const workspaceState = useWorkspaces((snapshot) => snapshot)
      const navState = useNav()
      const revision = navState.revision ?? 0
      const [expanded, setExpanded] = useState({})
      const [folded, setFolded] = useState({})
      // The column is a slot entry, so the owner's menu hooks arrive as props;
      // calling the fallback unconditionally keeps the hook order stable.
      const { getTriggerProps } = (props.useContextMenu ?? NO_MENU)()

      const archived = useMemo(() => new Set(workspaceState?.archivedSessionIds ?? []), [workspaceState])
      const items = workspaceState?.items ?? []
      const today = startOfToday()
      const now = Date.now()

      // Which workspaces earn a row: recent activity, or picked by hand today.
      const rows = useMemo(() => {
        const scored = []
        for (const workspace of items) {
          if (seenCache.removed[workspace.workspaceId] !== undefined) continue
          const live = workspace.sessionIds.filter((id) => !archived.has(id) && byId[id] !== undefined)
          let latest = 0
          for (const id of live) latest = Math.max(latest, byId[id]?.updatedAt ?? 0)
          const pickedAt = seenCache.selected[workspace.workspaceId] ?? 0
          const recent = latest > 0 && now - latest < RECENT_WINDOW
          const pickedToday = pickedAt >= today
          if (!recent && !pickedToday) continue
          scored.push({ workspace, live, pickedAt, latest })
        }
        scored.sort((left, right) => right.pickedAt - left.pickedAt || right.latest - left.latest)
        return scored.slice(0, WORKSPACE_LIMIT)
      }, [items, byId, archived, now, today, revision])

      const open = navState.focusWorkspace
      // A row states its own condition: a Session waiting on the user outranks
      // running work, and a finished-but-unseen run is quieter than both.
      const stateOf = (id) => {
        const status = statuses?.get?.(id)
        if (status?.pendingInteraction !== undefined) return 'question'
        if (status?.running === true || byId[id]?.running === true) return 'running'
        if (status?.completionUnread === true) return 'done'
        return 'idle'
      }
      const sessionRow = (id) => {
        const row = byId[id] ?? {}
        const current = (row.retainedBy?.mainView ?? 0) > 0
        const kids = Object.values(byId).filter((candidate) => candidate.parentId === id).length
        const state = stateOf(id)
        return h('button', {
          key: id,
          type: 'button',
          className: 'nvw-s',
          'data-current': current ? 'true' : 'false',
          'data-state': state,
          ...getTriggerProps({ kind: 'session', value: { sessionId: id, displayTitle: titleOf(row, id) } }),
          onClick: () => { props.onOpen(id) },
          title: id,
        },
          h('i', { className: 'nvw-dot', 'data-running': row.running === true ? 'true' : 'false', 'data-state': state, 'aria-hidden': 'true' }),
          h('span', { className: 'nvw-title' }, titleOf(row, id)),
          state === 'question' ? h('span', { className: 'nvw-badge', 'data-kind': 'question' }, dict.needInput) : null,
          h('span', {
            className: 'nvw-row-x',
            role: 'button',
            title: dict.deleteSession,
            onClick: (event) => { event.stopPropagation(); event.preventDefault(); props.workspaceActions.removeSession(id, Object.values(byId).find((row) => (row?.retainedBy?.mainView ?? 0) > 0)?.id) },
          }, '×'),
          kids > 0 ? h('span', { className: 'nvw-kids' }, String(kids)) : null)
      }

      return h('div', { className: 'nvw' },
        h('style', null, CSS),
        h('div', { className: 'nvw-head' },
          h('button', {
            type: 'button',
            className: 'nvw-all',
            'aria-expanded': navState.pickerOpen ? 'true' : 'false',
            onClick: () => setNav({ pickerOpen: !navState.pickerOpen }),
          },
            h('span', { className: 'nvw-glyph', 'aria-hidden': 'true' }),
            h('span', { className: 'nvw-name' }, dict.all))),
        h('div', { className: 'nvw-scroll' },
          rows.length === 0 ? h('div', { className: 'nvw-empty' }, dict.empty) : null,
          rows.map(({ workspace, live }) => {
            const isOpen = open === workspace.workspaceId ? true : (expanded[workspace.workspaceId] ?? true)
            const showAll = folded[workspace.workspaceId] === true
            // Two levels, never a filter: level 1 is the last three days
            // (running always included) capped at five, level 2 is everything
            // else behind one more click. Nothing is ever dropped from the tree.
            const mains = live.filter((id) => byId[id]?.parentId === undefined)
            const cutoff = now - RECENT_DAYS * DAY
            const ordered = mains.slice().sort((left, right) =>
              (byId[right]?.updatedAt ?? 0) - (byId[left]?.updatedAt ?? 0))
            const recent = ordered.filter((id) => {
              const row = byId[id] ?? {}
              return row.running === true || (row.updatedAt ?? 0) >= cutoff
            })
            const window = recent.slice(0, SESSION_LIMIT)
            const shown = showAll ? ordered : window
            const rest = ordered.length - window.length
            const nothing = mains.length === 0
            return h('div', { key: workspace.workspaceId, className: 'nvw-group' },
              h('div', {
                className: 'nvw-ws',
                role: 'button',
                tabIndex: 0,
                'aria-expanded': isOpen ? 'true' : 'false',
                onClick: () => {
                  // Folding the whole group also forgets "show the rest", so the
                  // next open lands back on the default three-day window.
                  if (isOpen) setFolded((prev) => ({ ...prev, [workspace.workspaceId]: false }))
                  setExpanded((prev) => ({ ...prev, [workspace.workspaceId]: !isOpen }))
                },
                onKeyDown: (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  if (isOpen) setFolded((prev) => ({ ...prev, [workspace.workspaceId]: false }))
                  setExpanded((prev) => ({ ...prev, [workspace.workspaceId]: !isOpen }))
                },
              },
                h(Chevron, { open: isOpen }),
                h('span', { className: 'nvw-name' }, workspace.title),
                h('span', { className: 'nvw-count' }, String(live.length)),
                h('button', {
                  type: 'button',
                  className: 'nvw-x',
                  title: dict.remove,
                  onClick: (event) => { event.stopPropagation(); rememberRemoval(workspace.workspaceId) },
                }, '×')),
              isOpen
                ? h('div', null,
                  live.length === 0
                    ? h('button', {
                      type: 'button',
                      className: 'nvw-empty nvw-start',
                      style: { paddingLeft: '22px' },
                      onClick: () => { props.workspaceActions.start(workspace.workspaceId) },
                    }, dict.startHere)
                    : nothing ? h('div', { className: 'nvw-empty', style: { paddingLeft: '22px' } }, dict.quiet) : null,
                  shown.map((id) => sessionRow(id)),
                  !showAll && rest > 0
                    ? h('button', {
                      type: 'button',
                      className: 'nvw-fold',
                      onClick: () => setFolded((prev) => ({ ...prev, [workspace.workspaceId]: true })),
                    }, h(Chevron, { open: true }), h('span', null, dict.fold(rest)))
                    : null,
                  showAll && rest > 0
                    ? h('button', {
                      type: 'button',
                      className: 'nvw-fold',
                      onClick: () => setFolded((prev) => ({ ...prev, [workspace.workspaceId]: false })),
                    }, h(Chevron, { open: false }), h('span', null, dict.collapse))
                    : null)
                : null)
          })))
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'workspaces', 'remote', 'remote.commands'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), `${NS}: dictionaries`)
        const pickDict = () => {
          try {
            const snapshot = ctx.locale.getLocale()
            const raw = typeof snapshot === 'string' ? snapshot : (snapshot?.locale ?? snapshot?.id ?? '')
            return String(raw).toLowerCase().startsWith('en') ? DICT.en : DICT.zh
          } catch { return DICT.zh }
        }
        const onOpen = (id) => {
          try { ctx.get('uiWorkspace')?.openSession(id) } catch (error) { console.warn('dsh-nav: openSession failed', error) }
        }
        // Workspace transport: the picker adds and removes Host registrations
        // directly, the same operations the built-in browser injects.
        const workspaceActions = {
          add: async () => {
            try {
              const path = await ctx.uiWorkspace.pickDirectory()
              if (typeof path !== 'string' || path.length === 0) return
              await ctx.get('workspaces')?.create({ path })
              setNav({ revision: (nav.revision ?? 0) + 1 })
            } catch (error) { console.warn('dsh-nav: add workspace failed', error) }
          },
          removeSession: async (sessionId, agentId) => {
            const dict = pickDict()
            if (typeof window.confirm === 'function' && !window.confirm(dict.deleteSessionBody)) return
            try { await ctx.get('uiWorkspace')?.archiveSession(sessionId) } catch (error) { console.warn('dsh-nav: archive before delete failed', error) }
            try {
              const result = await ctx.get('remote')?.commands?.execute(agentId ?? sessionId, '/nav-purge @' + sessionId, [])
              if (result === undefined) { console.warn('dsh-nav: delete session skipped, command surface unavailable'); return }
              if (result.ok === false) { console.warn('dsh-nav: delete session failed', result.error); return }
              rememberPurged(sessionId)
              setNav({ revision: (nav.revision ?? 0) + 1 })
            } catch (error) { console.warn('dsh-nav: delete session failed', error) }
          },
          unarchive: async (sessionId) => {
            try { await ctx.get('uiWorkspace')?.unarchiveSession(sessionId); setNav({ revision: (nav.revision ?? 0) + 1 }) } catch (error) { console.warn('dsh-nav: unarchive failed', error) }
          },
          start: async (workspaceId) => {
            try { await ctx.get('uiWorkspace')?.startSession(workspaceId) } catch (error) { console.warn('dsh-nav: start session failed', error) }
          },
          remove: async (workspaceId, title, options) => {
            const dict = pickDict()
            if (options?.confirmed !== true) {
              const message = typeof dict.deleteBody === 'function' ? dict.deleteBody(title) : dict.deleteWorkspace
              if (typeof window.confirm === 'function' && !window.confirm(message)) return
            }
            try {
              if (options?.archive === true) {
                const ids = Array.isArray(options.sessionIds) ? options.sessionIds : []
                for (const id of ids) {
                  try { await ctx.get('uiWorkspace')?.archiveSession(id) } catch (error) { console.warn('dsh-nav: archive session failed', id, error) }
                }
              }
              if (options?.purge === true && typeof options.path === 'string' && typeof options.agentId === 'string') {
                try {
                  const result = await ctx.get('remote')?.commands?.execute(options.agentId, `/nav-purge ${options.path}`, [])
                  if (result !== undefined && result.ok === false) console.warn('dsh-nav: purge failed', result.error)
                } catch (error) { console.warn('dsh-nav: purge failed', error) }
              }
              await ctx.get('workspaces')?.delete(workspaceId)
              setNav({ revision: (nav.revision ?? 0) + 1 })
            } catch (error) { console.warn('dsh-nav: delete workspace failed', error) }
          },
        }
        ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register({
          name: 'sidebar.workspaces',
          priority: -1,
          inject: () => ({ dict: pickDict(), onOpen, workspaceActions }),
        }, Sidebar))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'nav-picker',
          order: 6,
          inject: () => ({ dict: pickDict(), onOpen, workspaceActions }),
        }, WorkspacePicker))
      },
    }
  },
})
