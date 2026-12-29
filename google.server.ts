import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const scope = "https://www.googleapis.com/auth/youtube.readonly";
const oauth = "https://oauth2.googleapis.com";

export type GoogleClient = { clientId: string; clientSecret: string };
export type GoogleTokens = { accessToken: string; refreshToken: string; expiresAt: number };
export type PlaylistPage = { items: { id: string; title: string; count: number }[]; next: string };
export type VideoPage = { items: { id: string; title: string; channel: string }[]; next: string };

export class GoogleError extends Error {
	readonly status: number;
	readonly reconnect: boolean;

	constructor(message: string, status = 0, reconnect = false) {
		super(message);
		this.name = "GoogleError";
		this.status = status;
		this.reconnect = reconnect;
	}
}

function nonempty(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

export async function readGoogleClient(): Promise<GoogleClient> {
	try {
		const file = process.env.PI_YOUTUBE_CLIENT_FILE || join(homedir(), ".config/pi/youtube-break/client.json");
		const { client_id, client_secret } = JSON.parse(await readFile(file, "utf8")).installed;
		if (nonempty(client_id) && nonempty(client_secret)) return { clientId: client_id, clientSecret: client_secret };
	} catch {
		// Neither local paths nor JSON parser diagnostics should reach the browser.
	}
	throw new GoogleError("Configure a Google Desktop OAuth client for YouTube Break.");
}

function checkRedirect(redirectUri: string) {
	const url = URL.parse(redirectUri);
	if (
		!url ||
		url.protocol !== "http:" ||
		!["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) ||
		url.username ||
		url.password ||
		url.hash
	)
		throw new GoogleError("Google sign-in requires a loopback callback.");
}

// The caller keeps the verifier server-side and must match and consume state before exchange.
export function startOAuth(client: GoogleClient, redirectUri: string, state = randomBytes(32).toString("base64url")) {
	checkRedirect(redirectUri);
	if (!nonempty(state)) throw new GoogleError("Google sign-in requires a state token.");
	const verifier = randomBytes(32).toString("base64url");
	const params = new URLSearchParams({
		client_id: client.clientId,
		redirect_uri: redirectUri,
		response_type: "code",
		scope,
		access_type: "offline",
		prompt: "consent",
		state,
		code_challenge: createHash("sha256").update(verifier).digest("base64url"),
		code_challenge_method: "S256",
	});
	return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`, state, verifier };
}

// Keep credentials on fixed Google endpoints. Never surface provider text, credentials,
// request URLs, or exceptions from fetch/JSON parsing in errors.
async function request(url: URL | string, init: RequestInit, expectBody = true) {
	let response: Response;
	let body: unknown;
	try {
		response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15_000) });
		body = await response.json().catch(() => null);
	} catch {
		throw new GoogleError("Could not reach Google. Try again.");
	}
	if (!response.ok) {
		const { status } = response;
		if (status === 401 || (body && typeof body === "object" && "error" in body && body.error === "invalid_grant"))
			throw new GoogleError("Please reconnect YouTube.", status, true);
		throw new GoogleError("Google could not complete the YouTube request.", status);
	}
	if (!expectBody) return {};
	if (!body || typeof body !== "object" || Array.isArray(body))
		throw new GoogleError("Google returned an invalid response.");
	return body as Record<string, unknown>;
}

async function tokens(client: GoogleClient, grant: Record<string, string>): Promise<GoogleTokens> {
	const issued = Date.now();
	const data = await request(`${oauth}/token`, {
		method: "POST",
		body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...grant }),
	});
	// Google can omit unchanged scope and refresh token when refreshing an existing grant.
	const grantedScope = data.scope === undefined && grant.refresh_token ? scope : data.scope;
	if (grantedScope !== scope) throw new GoogleError("Please grant read-only YouTube access.", 0, true);
	const refreshToken = data.refresh_token ?? grant.refresh_token;
	if (!nonempty(refreshToken)) throw new GoogleError("Please reconnect YouTube to grant offline access.", 0, true);
	const { access_token, expires_in } = data;
	if (
		!nonempty(access_token) ||
		(data.token_type !== undefined && data.token_type !== "Bearer") ||
		typeof expires_in !== "number" ||
		!Number.isSafeInteger(expires_in) ||
		expires_in <= 0
	)
		throw new GoogleError("Google returned an invalid token response.");
	return { accessToken: access_token, refreshToken, expiresAt: issued + expires_in * 1000 };
}

export async function exchangeCode(client: GoogleClient, redirectUri: string, code: string, verifier: string) {
	checkRedirect(redirectUri);
	return tokens(client, {
		grant_type: "authorization_code",
		redirect_uri: redirectUri,
		code,
		code_verifier: verifier,
	});
}

export async function refreshAccessToken(client: GoogleClient, refreshToken: string) {
	return tokens(client, { grant_type: "refresh_token", refresh_token: refreshToken });
}

export async function revokeToken(token: string): Promise<void> {
	await request(`${oauth}/revoke`, { method: "POST", body: new URLSearchParams({ token }) }, false);
}

type Item = {
	id?: string;
	snippet?: { title?: string; channelTitle?: string };
	contentDetails?: { itemCount?: number; videoId?: string };
	status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string };
};

async function youtube(accessToken: string, resource: string, params: Record<string, string>, pageToken?: string) {
	const url = new URL(`https://youtube.googleapis.com/youtube/v3/${resource}`);
	url.search = new URLSearchParams(params).toString();
	// videos.list by ID does not support pagination parameters.
	if (pageToken !== undefined) {
		url.searchParams.set("maxResults", "50");
		if (pageToken) url.searchParams.set("pageToken", pageToken);
	}
	const { items, nextPageToken } = await request(url, { headers: { Authorization: `Bearer ${accessToken}` } });
	if (!Array.isArray(items)) throw new GoogleError("YouTube returned an invalid page.");
	return { items: items as Item[], next: typeof nextPageToken === "string" ? nextPageToken : "" };
}

const playlistIdPattern = /^[a-zA-Z0-9_-]{1,150}$/;
export async function listPlaylists(accessToken: string, pageToken = ""): Promise<PlaylistPage> {
	const page = await youtube(
		accessToken,
		"playlists",
		{
			part: "snippet,contentDetails",
			mine: "true",
			fields: "nextPageToken,items(id,snippet/title,contentDetails/itemCount)",
		},
		pageToken,
	);
	const items: PlaylistPage["items"] = [];
	for (const item of page.items) {
		const title = item?.snippet?.title;
		const count = item?.contentDetails?.itemCount;
		if (
			nonempty(item?.id) &&
			playlistIdPattern.test(item.id) &&
			nonempty(title) &&
			typeof count === "number" &&
			Number.isSafeInteger(count) &&
			count >= 0
		)
			items.push({ id: item.id, title, count });
	}
	return { items, next: page.next };
}

function isVideoId(id: unknown): id is string {
	return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id);
}

const videoFields = "items(id,snippet(title,channelTitle),status(embeddable,privacyStatus,uploadStatus))";
function playable(items: Item[]) {
	const result: VideoPage["items"] = [];
	for (const item of items) {
		const title = item?.snippet?.title;
		const status = item?.status;
		if (!isVideoId(item?.id) || !nonempty(title)) continue;
		if (
			status?.embeddable !== true ||
			status.privacyStatus === "private" ||
			(status.uploadStatus && status.uploadStatus !== "processed")
		)
			continue;
		const channel = item.snippet?.channelTitle;
		result.push({ id: item.id, title, channel: typeof channel === "string" ? channel : "" });
	}
	return result;
}

export async function listVideos(accessToken: string, playlistId: string, pageToken = ""): Promise<VideoPage> {
	if (playlistId === "likes") {
		const page = await youtube(
			accessToken,
			"videos",
			{
				part: "snippet,status",
				myRating: "like",
				fields: `nextPageToken,${videoFields}`,
			},
			pageToken,
		);
		return { items: playable(page.items), next: page.next };
	}
	if (!playlistIdPattern.test(playlistId)) throw new GoogleError("Invalid playlist ID.");
	const page = await youtube(
		accessToken,
		"playlistItems",
		{
			part: "contentDetails",
			playlistId,
			fields: "nextPageToken,items/contentDetails/videoId",
		},
		pageToken,
	);
	const ids = page.items.map((item) => item?.contentDetails?.videoId).filter(isVideoId);
	if (!ids.length) return { items: [], next: page.next };
	// Batch the whole page, then restore playlist order and repeated entries.
	const details = await youtube(accessToken, "videos", {
		part: "snippet,status",
		id: [...new Set(ids)].join(","),
		fields: videoFields,
	});
	const byId = new Map(playable(details.items).map((video) => [video.id, video]));
	return { items: ids.flatMap((id) => byId.get(id) ?? []), next: page.next };
}
