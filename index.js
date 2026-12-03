/**
 * dsh-nav Host half.
 *
 * The browsing column is a pure Client concern; this side mounts that entry and
 * adds the one operation the column cannot perform itself: moving a Workspace's
 * session logs to the OS Recycle Bin when the user asks to clean them up while
 * deleting the Workspace.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'dsh-nav'

/** PowerShell that recycles each path listed in the file it is given. */
const RECYCLE_PS1 = `param([Parameter(Mandatory=$true)][string]$list)
Add-Type -AssemblyName Microsoft.VisualBasic
$bad = 0
foreach ($p in [System.IO.File]::ReadAllLines($list)) {
  try {
    if ([System.IO.Directory]::Exists($p)) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    } elseif ([System.IO.File]::Exists($p)) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    } else { $bad++ }
  } catch { $bad++ }
}
if ($bad -gt 0) { exit 1 }
exit 0
`

/**
 * Move the given files to the Recycle Bin in one PowerShell call.
 * @param paths - absolute paths of the session logs to recycle.
 * @param exec - `execFileSync`-shaped runner, injected so the step is testable.
 * @returns the paths the platform refused to recycle.
 */
export function recyclePaths(paths, exec) {
  if (paths.length === 0) return []
  const directory = mkdtempSync(join(tmpdir(), 'dsh-nav-'))
  const listFile = join(directory, 'sessions.txt')
  const scriptFile = join(directory, 'recycle.ps1')
  writeFileSync(listFile, paths.join('\r\n'), 'utf8')
  writeFileSync(scriptFile, RECYCLE_PS1, 'utf8')
  try {
    exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile, '-list', listFile], { stdio: 'ignore' })
    return []
  } catch {
    return paths
  }
}

/**
 * Register the Recycle Bin command the Workspace picker calls.
 * @param ctx - Host context carrying the command registry and session storage.
 */
export function apply(ctx) {
  // Deferred so a profile without the command registry loses only the purge
  // action, never the browsing column this package exists for.
  ctx.inject(['commands'], (inner) => {
    inner.effect(() => inner.commands.register({
      name: 'nav-purge',
      description: 'Move one Workspace\'s session logs to the Recycle Bin',
      input: { hint: '<workspace path>' },
      recordInput: false,
      handler: async ({ rawInput }) => {
        const cwd = String(rawInput ?? '').trim()
      const single = cwd.startsWith('@')
      const norm = value => String(value).replace(/^session-/, '')
      const normPath = value => String(value).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
      const ids = single ? new Set(cwd.slice(1).split(',').map(value => norm(value.trim())).filter(Boolean)) : undefined
        if (cwd.length === 0) return { kind: 'error', text: 'nav-purge: missing workspace path' }
        const persistence = ctx.get('sessionPersistence')
        if (persistence === undefined) return { kind: 'error', text: 'nav-purge: session storage unavailable' }
        const stored = await persistence.list()
        const targets = []
        for (const snapshot of stored) {
          if (single ? !ids.has(norm(snapshot.header.id)) : normPath(snapshot.header.cwd) !== normPath(cwd)) continue
          const file = snapshot.location?.path
          if (typeof file === 'string' && file.length > 0) targets.push(dirname(file))
        }
        if (targets.length === 0) return { kind: 'success', text: `nav-purge: no stored sessions for ${cwd}` }
        const failed = recyclePaths(targets, execFileSync)
        const recycled = targets.length - failed.length
        return failed.length === 0
          ? { kind: 'success', text: `nav-purge: recycled ${recycled} session log(s)` }
          : { kind: 'error', text: `nav-purge: recycled ${recycled}, failed ${failed.length}` }
      },
    }), 'dsh-nav: purge command')
  })
}
