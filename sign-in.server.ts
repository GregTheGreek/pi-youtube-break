import { listenForLoopbackSignIn } from "@earendil-works/pi-roam/v1/server";
import { type CredentialFlow, returnPageHtml } from "@earendil-works/pi-roam/v1/server/auth";
import { exchangeCode, GoogleError, readGoogleClient, startOAuth } from "./google.server.ts";
import { flow } from "./library-api.ts";
import { messages } from "./plugin.ts";

// A Desktop OAuth client returns to the machine running the browser. Only allow a
// local start. No public callback or manual pasting of an authorization code.
export const googleSignIn: CredentialFlow = {
	flow,
	methods: [{ method: "oauth", label: messages.message("connect"), browser: true }],
	failures: "own",
	async run({ signal, notify }, { browserOrigin, method, thing }) {
		const origin = browserOrigin && URL.parse(browserOrigin);
		if (
			!origin ||
			origin.protocol !== "http:" ||
			!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
			method !== "oauth" ||
			thing !== null
		)
			throw new Error("Connect YouTube from Pi on the computer running the server, using its localhost address.");
		try {
			const client = await readGoogleClient();
			signal.throwIfAborted();
			const { callback, redirectUrl } = await listenForLoopbackSignIn({
				serverUrl: "https://accounts.google.com",
				settings: { callbackUrl: "http://127.0.0.1/oauth2callback" },
				store: { load: () => undefined, save: () => {} },
				renderPage: ({ ok }) => returnPageHtml(ok ? "received" : "failed"),
			});
			let closing: Promise<void> | undefined;
			const close = () => {
				closing ??= callback.close();
			};
			try {
				signal.throwIfAborted();
				signal.addEventListener("abort", close, { once: true });
				const { state, url, verifier } = startOAuth(client, redirectUrl);
				const reply = callback.waitForCallback(state, "/oauth2callback");
				notify({
					type: "auth_url",
					url,
					instructions: "Approve read-only YouTube access in your browser, then return to Pi.",
				});
				const response = await reply;
				if (response.state !== state || (response.iss && response.iss !== "https://accounts.google.com"))
					throw new Error("Invalid Google response");
				signal.throwIfAborted();
				const { refreshToken } = await exchangeCode(client, redirectUrl, response.code, verifier);
				return { clientId: client.clientId, refreshToken };
			} finally {
				signal.removeEventListener("abort", close);
				close();
				await closing;
			}
		} catch (error) {
			// Auth shows our words. Never pass through a provider response or URL.
			throw new Error(error instanceof GoogleError ? error.message : "YouTube sign-in did not finish. Try again.");
		}
	},
};
