// Only copied to a disposable Pi in the account integration test. The real
// loopback handler receives the response; no Google page or credential needed.
import { randomUUID } from "node:crypto";
export class GoogleError extends Error {}
export const readGoogleClient = async () => ({ clientId: "test-only", clientSecret: "never-in-the-page" });
export function startOAuth(_client: unknown, redirectUrl: string) {
	const state = randomUUID();
	const callback = new URL(redirectUrl);
	callback.searchParams.set("state", state);
	callback.searchParams.set("code", "one-use");
	return { state, url: callback.href, verifier: "test-verifier" };
}
export async function exchangeCode(_client: unknown, _redirect: string, code: string, verifier: string) {
	if (code !== "one-use" || verifier !== "test-verifier") throw new Error("invalid test exchange");
	return { refreshToken: "server-only-refresh" };
}
export async function refreshAccessToken(_client: unknown, refreshToken: string) {
	if (refreshToken !== "server-only-refresh") throw new Error("wrong token");
	return { accessToken: "server-only-bearer", refreshToken, expiresAt: Date.now() + 3600000 };
}
export async function revokeToken(token: string) {
	if (token !== "server-only-refresh") throw new Error("wrong revocation");
}
export async function listPlaylists(token: string, page: string) {
	if (token !== "server-only-bearer") throw new Error("no access");
	return {
		items: [{ id: page ? "PLtwo" : "PLone", title: page ? "Travel" : "My space playlist", count: 2 }],
		next: page ? "" : "next",
	};
}
export async function listVideos(token: string, source: string, page: string) {
	if (token !== "server-only-bearer") throw new Error("no access");
	const id = source === "likes" ? "LikeVideo01" : page ? "DemoVideo02" : "DemoVideo01";
	return {
		items: [{ id, title: page ? "The second video" : "The first video", channel: "Example" }],
		next: page || source === "likes" ? "" : "next",
	};
}
