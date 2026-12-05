/* eslint-disable @typescript-eslint/no-explicit-any */

export type JobKind = 'shell' | 'subagent' | 'image' | 'codemode' | string
export type JobStatus = 'running' | 'completed' | 'error' | 'cancelled' | string

export type JobRow = {
	id: string
	kind: JobKind
	status: JobStatus
	/** Display status; shell `timeout` is shown as still running. */
	displayStatus: string
	title: string
	detail?: string
	sessionID: string
	childSessionID?: string
	command?: string
	agent?: string
	path?: string
	model?: string
	started?: number
	completed?: number
	source: 'live' | 'history'
}

export function ageLabel(started?: number) {
	if (!started || !Number.isFinite(started)) return ''
	const sec = Math.max(0, Math.floor((Date.now() - started) / 1000))
	if (sec < 60) return `${sec}s`
	if (sec < 3600) return `${Math.floor(sec / 60)}m`
	return `${Math.floor(sec / 3600)}h`
}

/** Shell timeout stays alive in 2.3.1 — show as running, not failed. */
export function displayStatusFor(kind: string, status: string): string {
	const s = String(status || '').toLowerCase()
	if (s === 'timeout' || (kind === 'shell' && s === 'timeout')) return 'running'
	if (s === 'pending') return 'running'
	return status || 'unknown'
}

export function isRunningStatus(kind: string, status: string): boolean {
	const d = displayStatusFor(kind, status).toLowerCase()
	return d === 'running' || d === 'pending' || d === 'timeout'
}

export function statusColor(
	status: string,
	palette: { error: string; warning: string; success: string; muted: string },
) {
	const s = status.toLowerCase()
	if (s === 'error' || s === 'failed') return palette.error
	if (s === 'running' || s === 'pending' || s === 'timeout' || s === 'active') {
		return palette.warning
	}
	if (s === 'completed' || s === 'succeeded' || s === 'done') return palette.success
	if (s === 'cancelled' || s === 'paused') return palette.muted
	return palette.muted
}

export function dueLabel(at?: number) {
	if (!at || !Number.isFinite(at)) return ''
	const ms = at - Date.now()
	if (ms <= 0) return 'due'
	const sec = Math.floor(ms / 1000)
	if (sec < 60) return `in ${sec}s`
	if (sec < 3600) return `in ${Math.floor(sec / 60)}m`
	if (sec < 86400) return `in ${Math.floor(sec / 3600)}h`
	return `in ${Math.floor(sec / 86400)}d`
}

export function jobFromLive(
	task: {
		id: string
		type: string
		label: string
		agent?: string
	},
	sessionID: string,
): JobRow {
	const kind = task.type
	return {
		id: task.id,
		kind,
		status: 'running',
		displayStatus: 'running',
		title: task.label || task.agent || task.type,
		detail: kind === 'subagent' && task.agent ? task.agent : undefined,
		sessionID,
		childSessionID: kind === 'subagent' ? task.id : undefined,
		agent: task.agent,
		source: 'live',
	}
}

export function jobFromList(j: any, fallbackSessionID: string): JobRow | null {
	const id = String(j?.id ?? '')
	if (!id) return null
	const kind = String(j?.kind ?? '')
	const rawStatus = String(j?.status ?? '')
	const title =
		String(j?.title ?? j?.description ?? j?.command ?? j?.agent ?? j?.path ?? j?.kind ?? '') ||
		String(j?.kind ?? 'job')

	const detailParts: string[] = []
	if (kind === 'shell' && j?.command) detailParts.push(String(j.command))
	if (kind === 'subagent') {
		if (j?.agent) detailParts.push(String(j.agent))
		if (j?.description && j.description !== j.title) detailParts.push(String(j.description))
	}
	if (kind === 'image') {
		if (j?.model) detailParts.push(String(j.model))
		if (j?.path) detailParts.push(String(j.path))
	}

	return {
		id,
		kind,
		status: rawStatus,
		displayStatus: displayStatusFor(kind, rawStatus),
		title,
		detail: detailParts.length ? detailParts.join(' · ') : undefined,
		sessionID: String(j?.sessionID ?? fallbackSessionID),
		childSessionID: j?.childSessionID ? String(j.childSessionID) : undefined,
		command: j?.command ? String(j.command) : undefined,
		agent: j?.agent ? String(j.agent) : undefined,
		path: j?.path ? String(j.path) : undefined,
		model: j?.model ? String(j.model) : undefined,
		started: typeof j?.time?.started === 'number' ? j.time.started : undefined,
		completed: typeof j?.time?.completed === 'number' ? j.time.completed : undefined,
		source: 'history',
	}
}

/** Running count for the jobs pill: live background + listed image/codemode still running. */
export function runningJobCount(
	liveBackground: readonly { id: string; type: string }[],
	listed: readonly JobRow[],
): number {
	const liveIds = new Set(liveBackground.map((t) => t.id))
	let count = liveBackground.length
	for (const row of listed) {
		if (liveIds.has(row.id)) continue
		if (row.kind !== 'image' && row.kind !== 'codemode') continue
		if (!isRunningStatus(row.kind, row.status)) continue
		count += 1
	}
	return count
}

export async function fetchJobList(
	client: any,
	sessionID: string,
	descendants = true,
): Promise<{ supported: boolean; rows: JobRow[] }> {
	const list = client?.experimental?.job?.list
	if (typeof list !== 'function') {
		return { supported: false, rows: [] }
	}
	const res = await list.call(client.experimental.job, {
		sessionID,
		descendants,
	})
	const items = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : []
	const rows = items
		.map((j: any) => jobFromList(j, sessionID))
		.filter((r: JobRow | null): r is JobRow => !!r)
	return { supported: true, rows }
}

export type AutomationStatus = 'active' | 'paused' | 'done' | string

export type AutomationTriggerType = 'at' | 'every' | 'cron' | 'event' | string

export type AutomationRow = {
	id: string
	name: string
	status: AutomationStatus
	triggerType: AutomationTriggerType
	triggerLabel: string
	sessionID?: string
	runCount: number
	nextDueAt?: number
	lastRunAt?: number
	lastOutcome?: string
}

const TIMER_TRIGGER_TYPES = new Set(['at', 'every', 'cron'])

export function isTimerAutomation(row: AutomationRow): boolean {
	return TIMER_TRIGGER_TYPES.has(String(row.triggerType).toLowerCase())
}

export function canRunAutomation(client: any): boolean {
	return typeof client?.experimental?.automation?.run === 'function'
}

export function triggerLabel(trigger: any): string {
	if (!trigger || typeof trigger !== 'object') return 'unknown'
	const type = String(trigger.type ?? '')
	if (type === 'at') return `at ${String(trigger.at ?? '')}`
	if (type === 'every') return `every ${String(trigger.every ?? '')}`
	if (type === 'cron') return `cron ${String(trigger.cron ?? '')}`
	if (type === 'event') {
		const server = String(trigger.server ?? '')
		const event = String(trigger.event ?? '')
		return `event ${server}${server && event ? '/' : ''}${event}`
	}
	return type || 'unknown'
}

export function automationFromList(a: any): AutomationRow | null {
	const id = String(a?.id ?? '')
	if (!id) return null
	const trigger = a?.trigger
	return {
		id,
		name: String(a?.name ?? id),
		status: String(a?.status ?? 'unknown'),
		triggerType: String(trigger?.type ?? ''),
		triggerLabel: triggerLabel(trigger),
		sessionID: a?.sessionID ? String(a.sessionID) : undefined,
		runCount: typeof a?.runCount === 'number' ? a.runCount : 0,
		nextDueAt: typeof a?.nextDueAt === 'number' ? a.nextDueAt : undefined,
		lastRunAt: typeof a?.lastRunAt === 'number' ? a.lastRunAt : undefined,
		lastOutcome: a?.lastOutcome ? String(a.lastOutcome) : undefined,
	}
}

export function activeAutomationCount(rows: readonly AutomationRow[]): number {
	return rows.filter((r) => String(r.status).toLowerCase() === 'active').length
}

export async function fetchAutomationList(
	client: any,
	sessionID: string,
): Promise<{ supported: boolean; rows: AutomationRow[] }> {
	const list = client?.experimental?.automation?.list
	if (typeof list !== 'function') {
		return { supported: false, rows: [] }
	}
	const res = await list.call(client.experimental.automation, { sessionID })
	const items = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : []
	const rows = items
		.map((a: any) => automationFromList(a))
		.filter((r: AutomationRow | null): r is AutomationRow => !!r)
	return { supported: true, rows }
}

export async function runAutomation(client: any, automationID: string): Promise<void> {
	const run = client?.experimental?.automation?.run
	if (typeof run !== 'function') throw new Error('automation.run unavailable')
	await run.call(client.experimental.automation, { automationID })
}

export async function pauseAutomation(client: any, automationID: string): Promise<void> {
	const pause = client?.experimental?.automation?.pause
	if (typeof pause !== 'function') throw new Error('automation.pause unavailable')
	await pause.call(client.experimental.automation, { automationID })
}

export async function resumeAutomation(client: any, automationID: string): Promise<void> {
	const resume = client?.experimental?.automation?.resume
	if (typeof resume !== 'function') throw new Error('automation.resume unavailable')
	await resume.call(client.experimental.automation, { automationID })
}

export async function deleteAutomation(client: any, automationID: string): Promise<void> {
	const del = client?.experimental?.automation?.delete
	if (typeof del !== 'function') throw new Error('automation.delete unavailable')
	await del.call(client.experimental.automation, { automationID })
}
