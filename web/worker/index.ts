// meteorite: the Worker in front of the gateway interface (STAGE2-22, D-088).
// Static files come from the assets binding; only /api, /topup and /account reach this code.

interface Env {
	GATEWAY_ORIGIN: string
	BACKEND_ORIGIN: string
}

function forward(request: Request, origin: string): Promise<Response> {
	const url = new URL(request.url)
	const target = new URL(url.pathname + url.search, origin)
	const headers = new Headers(request.headers)
	headers.delete('host')
	// The gateway trusts these two headers only from the proxies listed in TRUSTED_PROXIES.
	const client = request.headers.get('cf-connecting-ip')
	if (client) {
		headers.set('x-forwarded-for', client)
		headers.set('x-real-ip', client)
	}
	return fetch(new Request(target, { ...request, headers, redirect: 'manual' }))
}

export default {
	fetch(request: Request, env: Env): Promise<Response> {
		const { pathname } = new URL(request.url)
		if (pathname.startsWith('/api/')) return forward(request, env.GATEWAY_ORIGIN)
		return forward(request, env.BACKEND_ORIGIN)
	},
}
