// Calls the @involvex/oh-my-gui server plugin's DashboardRpc over HTTP.
// POST /api/rpc/oh-my-gui/<method>?location[directory]=...

const RPC_ID = 'oh-my-gui'
const STALE_MS = 4000

/**
 * @typedef {{ ok: boolean, loading: boolean, error: string | null, output: any, attempt: number, fetchedAt: number }} Entry
 * @typedef {Record<string, Entry>} Cache
 */

function key(method, sessionId) {
	return method + ':' + sessionId
}

function pathFor(Server, directory, method) {
	return (
		'/api/rpc/' + RPC_ID + '/' + method + '?location%5Bdirectory%5D=' + Server.EncodeUri(directory)
	)
}

/**
 * @param {any} res
 * @returns {[any, string | null]}
 */
function parseOutput(res) {
	if (!res || !res.ok) {
		let msg = res && res.error
		if (typeof msg !== 'string' || msg === '') {
			msg = 'HTTP ' + (res ? res.status : 0)
		}
		return [null, msg]
	}
	const json = res.json
	if (json == null || typeof json !== 'object') {
		return [null, 'empty response']
	}
	let output = json.output
	if (output == null && json.data != null && typeof json.data === 'object') {
		output = json.data.output
	}
	if (output == null) {
		// Some servers unwrap and return the method output as the body.
		if (json.sessionID != null || json.ok != null || json.rows != null) {
			return [json, null]
		}
		return [null, 'missing output']
	}
	return [output, null]
}

const rpc = {}

/** @returns {Entry} */
rpc.empty = function () {
	return {
		ok: false,
		loading: false,
		error: null,
		output: null,
		attempt: 0,
		fetchedAt: 0,
	}
}

/**
 * @param {Cache} cache
 * @param {string} method
 * @param {string} sessionId
 * @returns {Entry}
 */
rpc.get = function (cache, method, sessionId) {
	const entry = cache[key(method, sessionId)]
	if (entry == null) {
		return rpc.empty()
	}
	return entry
}

/**
 * Starts a fetch when missing, stale, or forced. Safe to call from render (spawns work).
 * @param {Cache} cache
 * @param {any} Server
 * @param {any} changed
 * @param {string} method
 * @param {string} sessionId
 * @param {string} directory
 * @param {any} input
 * @param {boolean} [force]
 * @returns {Entry}
 */
rpc.ensure = function (cache, Server, changed, method, sessionId, directory, input, force) {
	if (sessionId === '' || directory === '') {
		return rpc.empty()
	}
	const k = key(method, sessionId)
	const entry = cache[k]
	const now = Date.now()
	if (entry && entry.loading) {
		return entry
	}
	const fresh = entry && entry.ok && now - entry.fetchedAt < STALE_MS
	if (fresh && !force) {
		return entry
	}

	const attempt = entry ? entry.attempt + 1 : 1
	/** @type {Entry} */
	const nextEntry = {
		ok: entry ? entry.ok : false,
		loading: true,
		error: entry ? entry.error : null,
		output: entry ? entry.output : null,
		attempt,
		fetchedAt: entry ? entry.fetchedAt : 0,
	}
	cache[k] = nextEntry
	// Handlers (force refresh) need an immediate redraw; render-time fetches must not
	// Fire mid-frame — the current paint already sees loading/output from nextEntry.
	if (force) {
		changed.Fire()
	}

	task.spawn(async () => {
		const res = (await Server.RequestAsync('POST', pathFor(Server, directory, method), {
			input,
		})) || {
			ok: false,
			status: 0,
			text: '',
			error: 'no response',
		}
		const current = cache[k]
		if (current == null || current.attempt !== attempt) {
			return
		}
		const [output, err] = parseOutput(res)
		cache[k] = {
			ok: output != null,
			loading: false,
			error: err,
			output,
			attempt,
			fetchedAt: Date.now(),
		}
		changed.Fire()
	})

	return nextEntry
}

module.exports = rpc
