import {
	allow,
	BACKGROUND_CONTEXT,
	bool,
	type Context,
	checkValue,
	constant,
	deny,
	eq,
	type FacetHost,
	invalid,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	until,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { AttemptId } from "@earendil-works/pi-roam/v1/auth";
import { OneThing, People, PersonsRemoved, thingServer } from "@earendil-works/pi-roam/v1/server";
import { saveSignInCredential } from "@earendil-works/pi-roam/v1/server/auth";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	GoogleError,
	listPlaylists,
	listVideos,
	readGoogleClient,
	refreshAccessToken,
	revokeToken,
} from "./google.server.ts";
import { Account, flow, Library, page, playlistPage, sourceId, videoPage } from "./library-api.ts";
import { youtube } from "./plugin.ts";

// Only opaque vault references persist here. The named query deliberately omits even those references.
const Connections = youtube.table("connections", {
	version: 1,
	columns: { person: PersonId, account: str(), token: str() },
	key: ["person"],
});
const Accounts = youtube.local("accounts", {
	version: 1,
	params: {},
	members: {
		connections: queries(obj({ account: str() }), { one: obj({ person: PersonId }) }),
		connect: method(obj({ person: PersonId, attempt: AttemptId })),
		disconnect: method(obj({ person: PersonId }), bool()),
		playlists: method(obj({ person: PersonId, page }), playlistPage),
		videos: method(obj({ person: PersonId, playlist: sourceId, page }), videoPage),
	},
});

const Credential = obj({ clientId: str({ min: 1 }), refreshToken: str({ min: 1 }) });
function credential(value: unknown) {
	if (checkValue(Credential, value) !== undefined) throw invalid("args", "Please reconnect YouTube.");
	return value as Static<typeof Credential>;
}
function decode(bytes: Uint8Array) {
	try {
		return credential(JSON.parse(new TextDecoder().decode(bytes)));
	} catch {
		// JSON parser errors may contain credential text.
		throw invalid("args", "Please reconnect YouTube.");
	}
}

// A person's tabs, refreshes and removal share one queue. Never wait on a different person's Google request.
function personQueue() {
	const pending = new Map<PersonId, Promise<void>>();
	return async function run<T>(person: PersonId, ctx: Context, work: () => Promise<T>) {
		const previous = pending.get(person);
		const done = Promise.withResolvers<void>();
		pending.set(person, done.promise);
		try {
			await previous;
			ctx.abortSignal?.throwIfAborted();
			return await work();
		} catch (error) {
			if (error instanceof GoogleError) throw invalid("args", error.message);
			throw error;
		} finally {
			done.resolve();
			if (pending.get(person) === done.promise) pending.delete(person);
		}
	};
}

export function serveAccounts(host: FacetHost<PiRoamPrincipal>) {
	thingServer(host, Account, { implement: () => ({}) });
	host.serve(
		Accounts,
		(_params, self) => {
			const connections = self.table(Connections);
			const anchor = self.get(OneThing, { kind: Account.name });
			const secrets = self.get(Secrets, {});
			const people = self.get(People, {});
			const run = personQueue();
			const access = new Map<
				PersonId,
				{ account: string; clientId: string; accessToken: string; expiresAt: number }
			>();
			const read = (person: PersonId, ctx: Context) => self.tx((tx) => tx.get(connections, { person }), ctx);
			const anchorId = (ctx: Context) => until(anchor.thing, (id) => id !== "", ctx);

			// Reconcile interrupted writes before accepting callers. keepOnly applies to the WHOLE Thing, not one login.
			self.open(
				async (ctx) => {
					const tokens: string[] = [];
					const removed: PersonId[] = [];
					for await (const { person, token } of connections.rows(query(Connections), ctx)) {
						if (await people.named({ person }, ctx)) tokens.push(token);
						else removed.push(person); // A removal while this plugin was disabled.
					}
					if (removed.length)
						await self.tx(async (tx) => {
							for (const person of removed) tx.delete(connections, { person });
						}, ctx);
					const thing = anchor.thing.value;
					if (thing !== "") await secrets.keepOnly({ thing, tokens }, ctx);
				},
				() => access.clear(),
			);

			// Remove even unreadable vault entries. Only a person's explicit disconnect calls Google.
			const forget = (person: PersonId, revoke: boolean, ctx: Context) =>
				run(person, ctx, async () => {
					access.delete(person);
					const row = await read(person, ctx);
					if (!row) return true;
					const binding = { thing: await anchorId(ctx), token: row.token };
					const token = revoke
						? await withSecret(secrets, binding, (bytes) => decode(bytes).refreshToken, ctx).catch(
								() => undefined,
							)
						: undefined;
					// Drop the selection first. If shutdown interrupts vault cleanup, the next open finishes it.
					await self.tx((tx) => tx.delete(connections, { person }), ctx);
					await secrets.remove(binding, BACKGROUND_CONTEXT);
					if (!revoke) return true;
					if (!token) return false;
					return revokeToken(token).then(
						() => true,
						() => false,
					);
				});
			self.contribute(PersonsRemoved, async (persons, ctx) => {
				for (const person of persons) await forget(person, false, ctx);
			});

			const request = <T>(person: PersonId, ctx: Context, fetchPage: (token: string) => Promise<T>) =>
				run(person, ctx, async () => {
					const row = await read(person, ctx);
					if (!row) throw invalid("args", "Connect YouTube first.");
					const client = await readGoogleClient();
					const cached = access.get(person);
					if (
						cached?.account === row.account &&
						cached.clientId === client.clientId &&
						cached.expiresAt > Date.now() + 60_000
					) {
						try {
							return await fetchPage(cached.accessToken);
						} catch (error) {
							// A cached access token can expire early. Retry once after refreshing it.
							if (!(error instanceof GoogleError && error.status === 401)) throw error;
						}
					}
					access.delete(person);
					const binding = { thing: await anchorId(ctx), token: row.token };
					const saved = await withSecret(secrets, binding, decode, ctx);
					if (saved.clientId !== client.clientId)
						throw invalid("args", "The Google client changed. Please reconnect YouTube.");
					const { accessToken, expiresAt, refreshToken } = await refreshAccessToken(client, saved.refreshToken);
					if (refreshToken !== saved.refreshToken) {
						const value = Buffer.from(JSON.stringify({ clientId: client.clientId, refreshToken }));
						try {
							// Google may have retired the old token even if the requesting tab went away.
							await secrets.replace({ ...binding, value }, BACKGROUND_CONTEXT);
						} finally {
							value.fill(0);
						}
					}
					ctx.abortSignal?.throwIfAborted();
					access.set(person, { account: row.account, clientId: client.clientId, accessToken, expiresAt });
					return fetchPage(accessToken);
				});

			return {
				connections: self.queries(
					connections,
					{ reads: ["account"], map: ({ account }) => ({ account }) },
					{
						one: ({ person }: { person: PersonId }) => query(Connections).where((row) => eq(row.person, person)),
					},
				),
				connect: ({ person, attempt }, ctx) =>
					run(person, ctx, async () => {
						const thing = await anchorId(ctx);
						if (!(await people.named({ person }, ctx)))
							throw invalid("args", "This person is no longer on this Pi.");
						const { clientId } = await readGoogleClient();
						const { token } = await saveSignInCredential(
							{ person, attempt, thing, flow, binding: "unbound" },
							(result) => {
								const value = credential(result);
								if (value.clientId !== clientId)
									throw invalid("args", "The Google client changed. Please reconnect YouTube.");
								return { value, metadata: null };
							},
							ctx,
						);
						const previous = await self.tx(async (tx) => {
							const old = await tx.get(connections, { person });
							tx.put(connections, { person, token, account: uuidv7() });
							return old?.token;
						}, ctx);
						access.delete(person);
						// A new grant may be for the same Google account: revoking its predecessor can revoke both grants.
						if (previous) await secrets.remove({ thing, token: previous }, ctx).catch(() => undefined);
						return null;
					}),
				disconnect: ({ person }, ctx) => forget(person, true, ctx),
				playlists: ({ person, page }, ctx) => request(person, ctx, (token) => listPlaylists(token, page)),
				videos: ({ person, playlist, page }, ctx) =>
					request(person, ctx, (token) => listVideos(token, playlist, page)),
			};
		},
		{ untraced: true },
	);

	host.serve(
		Library,
		(_params, _principal, { person }, self) => {
			const accounts = self.get(Accounts, {});
			const connection = self.liveQuery(accounts.connections.one, { person }, { first: 1 });
			return {
				account: self.derive([connection], ([{ rows }]) => rows[0]?.account ?? ""),
				configured: () =>
					readGoogleClient().then(
						() => true,
						() => false,
					),
				connect: ({ attempt }, ctx) => accounts.connect({ person, attempt }, ctx),
				disconnect: (_, ctx) => accounts.disconnect({ person }, ctx),
				playlists: ({ page }, ctx) => accounts.playlists({ person, page }, ctx),
				videos: ({ playlist, page }, ctx) => accounts.videos({ person, playlist, page }, ctx),
			};
		},
		{
			admit: (_, p) =>
				constant(p.kind === "person" ? allow({ person: p.person }) : deny("Only people can connect YouTube.")),
		},
	);
}
