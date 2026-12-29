import { arr, bool, int, method, obj, PersonId, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { AttemptId, flowOf } from "@earendil-works/pi-roam/v1/auth";
import type { Held } from "@earendil-works/pi-roam/v1/web";
import { youtube } from "./plugin.ts";

// A single, fixed vault anchor. No account state or methods are shared on the Thing itself.
export const Account = youtube.thing("account", {
	version: 1,
	seed: { name: "YouTube Break", input: {} },
	input: obj({}),
	ticks: {},
});
export const flow = flowOf(Account);
export const videoId = str({ pattern: "^[a-zA-Z0-9_-]{11}$" });
export const sourceId = str({ pattern: "^[a-zA-Z0-9_-]{1,150}$" });
export const page = str({ max: 4096 });
const playlist = obj({ id: sourceId, title: str(), count: int() });
const video = obj({ id: videoId, title: str(), channel: str() });
export type Playlist = Static<typeof playlist>;
export type Video = Static<typeof video>;
export const playlistPage = obj({ items: arr(playlist), next: page });
export const videoPage = obj({ items: arr(video), next: page });

// The browser sees only a connection generation, not a Google identifier or token.
export const Library = youtube.remote("library", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { account: str() },
	methods: {
		configured: method(obj({}), bool()),
		connect: method(obj({ attempt: AttemptId })),
		disconnect: method(obj({}), bool()),
		playlists: method(obj({ page }), playlistPage),
		videos: method(obj({ playlist: sourceId, page }), videoPage),
	},
});
export type LibraryClient = Held<typeof Library, readonly ["account"]>;
