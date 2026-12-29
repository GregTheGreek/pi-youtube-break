import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import {
	exchangeCode,
	GoogleError,
	listPlaylists,
	listVideos,
	readGoogleClient,
	refreshAccessToken,
	revokeToken,
	startOAuth,
} from "../google.server.ts";

const client = { clientId: "desktop-id", clientSecret: "fake-client-secret" };
const redirect = "http://127.0.0.1:57231/sign-in";
const scope = "https://www.googleapis.com/auth/youtube.readonly";
const grant = {
	access_token: "fake-access",
	refresh_token: "fake-refresh",
	scope,
	token_type: "Bearer",
	expires_in: 3600,
};

// Inspect requests outside the mock so errors sanitized by the transport can't hide assertions.
function mockGoogle(t: TestContext, ...responses: (Response | Error)[]) {
	const requests: Request[] = [];
	t.mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
		requests.push(new Request(url, init));
		const response = responses.shift();
		if (!response || response instanceof Error) throw response;
		return response;
	});
	t.after(() => {
		assert.equal(responses.length, 0);
		for (const request of requests) {
			assert.equal(request.redirect, "error");
			assert.doesNotMatch(request.url, /fake-/);
		}
	});
	return requests;
}

it("reads only Desktop client credentials from the configured file and hides paths and parser errors", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "fake-desktop-"));
	const file = join(dir, "client.json");
	const previous = process.env.PI_YOUTUBE_CLIENT_FILE;
	t.after(async () => {
		if (previous === undefined) delete process.env.PI_YOUTUBE_CLIENT_FILE;
		else process.env.PI_YOUTUBE_CLIENT_FILE = previous;
		await rm(dir, { recursive: true, force: true });
	});
	process.env.PI_YOUTUBE_CLIENT_FILE = file;
	const installed = {
		client_id: client.clientId,
		client_secret: client.clientSecret,
		token_uri: "https://example.com",
	};
	for (const input of ["", "fake-malformed", JSON.stringify({ web: installed }), '{"installed":{"client_id":"x"}}']) {
		if (input) await writeFile(file, input);
		await assert.rejects(readGoogleClient(), safeError(0, false));
	}
	await writeFile(file, JSON.stringify({ installed }));
	assert.deepEqual(await readGoogleClient(), client);
});

it("uses fresh S256 PKCE and state, offline consent and only the read-only scope", () => {
	const first = startOAuth(client, redirect);
	const second = startOAuth(client, redirect);
	assert.notEqual(first.state, second.state);
	assert.notEqual(first.verifier, second.verifier);
	assert.match(first.verifier, /^[A-Za-z0-9_-]{43,128}$/);
	assert.doesNotMatch(first.url, /fake-/);
	assert.ok(!first.url.includes(first.verifier));
	const url = new URL(first.url);
	assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
	assert.deepEqual(Object.fromEntries(url.searchParams), {
		client_id: client.clientId,
		redirect_uri: redirect,
		response_type: "code",
		scope,
		access_type: "offline",
		prompt: "consent",
		state: first.state,
		code_challenge: createHash("sha256").update(first.verifier).digest("base64url"),
		code_challenge_method: "S256",
	});
	const supplied = startOAuth(client, redirect, "a+b/c=");
	assert.equal(new URL(supplied.url).searchParams.get("state"), "a+b/c=");
	assert.throws(() => startOAuth(client, "http://localhost@example.org"), GoogleError);
});

it("exchanges a code, preserves or rotates the refresh token and revokes by form POST", async (t) => {
	const requests = mockGoogle(
		t,
		Response.json(grant),
		Response.json({ access_token: "second", expires_in: 3600 }),
		Response.json({ ...grant, refresh_token: "fake-rotated" }),
		new Response(null),
	);
	const before = Date.now();
	const tokens = await exchangeCode(client, redirect, "fake-code", "fake-verifier");
	assert.equal(tokens.accessToken, grant.access_token);
	assert.equal(tokens.refreshToken, grant.refresh_token);
	assert.ok(tokens.expiresAt >= before + 3_600_000 && tokens.expiresAt <= Date.now() + 3_600_000);
	const refreshed = await refreshAccessToken(client, tokens.refreshToken);
	assert.equal(refreshed.accessToken, "second");
	assert.equal(refreshed.refreshToken, grant.refresh_token);
	const rotated = await refreshAccessToken(client, refreshed.refreshToken);
	assert.equal(rotated.refreshToken, "fake-rotated");
	await revokeToken(rotated.refreshToken);
	for (const [i, req] of requests.entries()) {
		assert.equal(req.method, "POST");
		assert.equal(req.url, `https://oauth2.googleapis.com/${i === 3 ? "revoke" : "token"}`);
		assert.match(req.headers.get("content-type") ?? "", /^application\/x-www-form-urlencoded/);
	}
	const credentials = { client_id: client.clientId, client_secret: client.clientSecret };
	assert.deepEqual(Object.fromEntries(await requests[0].formData()), {
		...credentials,
		grant_type: "authorization_code",
		redirect_uri: redirect,
		code: "fake-code",
		code_verifier: "fake-verifier",
	});
	assert.deepEqual(Object.fromEntries(await requests[1].formData()), {
		...credentials,
		grant_type: "refresh_token",
		refresh_token: grant.refresh_token,
	});
	assert.deepEqual(Object.fromEntries(await requests[3].formData()), { token: rotated.refreshToken });
});

function safeError(status: number, reconnect: boolean) {
	return (error: unknown) => {
		assert.ok(error instanceof GoogleError);
		assert.equal(error.status, status);
		assert.equal(error.reconnect, reconnect);
		assert.doesNotMatch(`${error} ${JSON.stringify(error)}`, /fake-/);
		assert.equal(error.cause, undefined);
		return true;
	};
}

it("rejects incomplete grants and scope changes", async (t) => {
	mockGoogle(
		t,
		Response.json({ ...grant, refresh_token: undefined }),
		Response.json({ ...grant, scope: undefined }),
		Response.json({ ...grant, scope: `${scope} other` }),
		Response.json({ ...grant, expires_in: -1 }),
		Response.json({ ...grant, token_type: "unknown" }),
		Response.json({ ...grant, scope: "other" }),
	);
	for (const reconnect of [true, true, true, false, false])
		await assert.rejects(exchangeCode(client, redirect, "fake-code", "fake-verifier"), safeError(0, reconnect));
	await assert.rejects(refreshAccessToken(client, grant.refresh_token), safeError(0, true));
});

it("distinguishes reauthorization from temporary failures without forwarding upstream text", async (t) => {
	mockGoogle(
		t,
		Response.json({ error: "invalid_grant", error_description: "fake-refresh" }, { status: 400 }),
		new Response("fake-access", { status: 401 }),
		Response.json({ error: { message: "fake-access" } }, { status: 403 }),
		new Response("fake-body"),
		new Error("fake-secret"),
	);
	await assert.rejects(refreshAccessToken(client, grant.refresh_token), safeError(400, true));
	await assert.rejects(listPlaylists(grant.access_token), safeError(401, true));
	await assert.rejects(listPlaylists(grant.access_token), safeError(403, false));
	await assert.rejects(listVideos(grant.access_token, "likes"), safeError(0, false));
	await assert.rejects(revokeToken(grant.refresh_token), safeError(0, false));
});

function apiQuery(request: Request, resource: string) {
	assert.equal(request.method, "GET");
	assert.equal(request.headers.get("authorization"), `Bearer ${grant.access_token}`);
	const url = new URL(request.url);
	assert.equal(url.origin + url.pathname, `https://youtube.googleapis.com/youtube/v3/${resource}`);
	return url.searchParams;
}

it("pages the connected person's own playlists and emits only id, title and count", async (t) => {
	const requests = mockGoogle(
		t,
		Response.json({
			items: [{ id: "PL1", snippet: { title: "Road", thumbnails: {} }, contentDetails: { itemCount: 0 } }, null],
			nextPageToken: "a+b/c=",
		}),
		Response.json({ items: [] }),
	);
	const first = await listPlaylists(grant.access_token);
	assert.deepEqual(first, { items: [{ id: "PL1", title: "Road", count: 0 }], next: "a+b/c=" });
	assert.deepEqual(await listPlaylists(grant.access_token, first.next), { items: [], next: "" });
	const query = apiQuery(requests[0], "playlists");
	assert.equal(query.get("mine"), "true");
	assert.equal(query.get("maxResults"), "50");
	assert.ok(!query.has("pageToken"));
	assert.equal(apiQuery(requests[1], "playlists").get("pageToken"), first.next);
});

const a = "123456789_A";
const b = "123456789-B";
const c = "1234567890C";
const video = (id: string, status: object = {}) => ({
	id,
	snippet: { title: id, channelTitle: "Studio" },
	status: { embeddable: true, ...status },
});
const expected = (id: string) => ({ id, title: id, channel: "Studio" });

it("batches video IDs once, keeps playlist order and duplicates, and skips unavailable videos", async (t) => {
	const requests = mockGoogle(
		t,
		Response.json({
			items: [b, a, c, b, "1234567890D", "invalid"].map((videoId) => ({ contentDetails: { videoId } })),
			nextPageToken: "next",
		}),
		Response.json({ items: [video(a), video(b), video(c, { embeddable: false })] }),
		Response.json({ items: [{}], nextPageToken: "more" }),
	);
	assert.deepEqual(await listVideos(grant.access_token, "PL1", "cursor"), {
		items: [expected(b), expected(a), expected(b)],
		next: "next",
	});
	const query = apiQuery(requests[0], "playlistItems");
	assert.equal(query.get("playlistId"), "PL1");
	assert.equal(query.get("pageToken"), "cursor");
	const details = apiQuery(requests[1], "videos");
	assert.equal(details.get("id"), [b, a, c, "1234567890D"].join(","));
	assert.ok(!details.has("pageToken") && !details.has("maxResults"));
	assert.deepEqual(await listVideos(grant.access_token, "PL1", "next"), { items: [], next: "more" });
	assert.equal(requests.length, 3);
});

it("uses videos.list(myRating=like) directly and retains cursors on fully filtered pages", async (t) => {
	const requests = mockGoogle(
		t,
		Response.json({
			items: [
				video(a, { privacyStatus: "private" }),
				video(b, { uploadStatus: "rejected" }),
				video(c, { embeddable: undefined }),
			],
			nextPageToken: "more",
		}),
		Response.json({ items: [video(c, { privacyStatus: "unlisted" })] }),
	);
	assert.deepEqual(await listVideos(grant.access_token, "likes"), { items: [], next: "more" });
	assert.deepEqual(await listVideos(grant.access_token, "likes", "more"), { items: [expected(c)], next: "" });
	const query = apiQuery(requests[1], "videos");
	assert.equal(query.get("myRating"), "like");
	assert.equal(query.get("pageToken"), "more");
	assert.ok(!query.has("id"));
});
