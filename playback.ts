import { arr, bool, int, num, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useAction, useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Library, sourceId, videoId } from "./library-api.ts";
import type { SavedLink } from "./links.ts";
import { youtube } from "./plugin.ts";
import { advance, makeQueue, type Queue, starter } from "./queue.ts";

const linkKey = str({ min: 1, max: 1210 });
const savedLinks = plugin(youtube.name).pageSlot<readonly SavedLink[]>("links", {
	initial: [],
	stored: {
		version: 1,
		schema: arr(
			obj({
				key: linkKey,
				title: str({ max: 80 }),
				list: str({ pattern: "^[a-zA-Z0-9_-]{0,128}$" }),
				videos: arr(videoId),
			}),
		),
	},
});
const bookmark = obj({
	local: opt(linkKey),
	video: videoId,
	seconds: int({ min: 0, max: 86400 }),
	volume: int({ min: 0, max: 100 }),
	muted: bool(),
	rate: num({ min: 0.25, max: 4 }),
	shuffle: opt(bool()),
	personal: opt(obj({ account: str(), source: sourceId, chosen: int() })),
});
type Bookmark = Static<typeof bookmark>;
const last = plugin(youtube.name).pageSlot<Bookmark>("last", {
	initial: { video: starter[0], seconds: 0, volume: 25, muted: false, rate: 1 },
	stored: { version: 1, schema: bookmark },
});
const lifetime = 7 * 24 * 60 * 60 * 1000;
function publicBookmark({ volume, muted, rate, shuffle = false }: Bookmark) {
	return { ...last.initial, volume, muted, rate, shuffle };
}

export function usePlayback() {
	const host = useHost();
	const store = slotOf(host, last);
	const linkStore = slotOf(host, savedLinks);
	const links = useSyncExternalStore(linkStore.subscribe, linkStore.read);
	const linksReady = useSyncExternalStore(linkStore.subscribe, linkStore.ready);
	const ready = useSyncExternalStore(store.subscribe, store.ready);
	const saved = useSyncExternalStore(store.subscribe, store.read);
	const held = useHeld(Library, {}, ["account"]);
	const client = held.kind === "ready" ? held.held : undefined;
	const account = client?.data.account;
	const queue = useRef<Queue | undefined>(undefined);
	const [revision, restart] = useState(0);
	const action = useAction(client);
	const { personal, video, shuffle = false } = saved;
	const linked = links.find((item) => item.key === saved.local);
	const source = saved.local ? `local:${saved.local}` : (personal?.source ?? "");
	const valid = personal
		? personal.account === account && !!account && personal.chosen + lifetime > Date.now()
		: saved.local
			? !!linked && (!!linked.list || linked.videos.includes(video))
			: starter.some((id) => id === video);
	// Never play a previous account's selection while admission is pending. Drop
	// personal IDs on disconnect, reconnect, or expiry without losing audio settings.
	useEffect(() => {
		if (ready && linksReady && !valid && (!personal || account !== undefined)) {
			queue.current = undefined;
			store.set(publicBookmark);
		}
	}, [ready, linksReady, valid, personal, account, store]);
	useEffect(() => {
		if (!personal || !valid) return;
		const timer = setTimeout(
			() => {
				if (store.read().personal === personal) {
					queue.current = undefined;
					store.set(publicBookmark);
				}
			},
			Math.max(0, personal.chosen + lifetime - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [personal, valid, store]);
	function pickLink(entry: SavedLink) {
		const now = store.read();
		if (now.local === entry.key) return;
		const video = entry.list ? "videoseries" : entry.videos[0];
		if (!video) return;
		queue.current = entry.list ? undefined : makeQueue(entry.videos, "", !!now.shuffle, video);
		store.set({ ...publicBookmark(now), local: entry.key, video });
		restart((n) => n + 1);
	}
	function saveLink(entry: SavedLink) {
		const previous = linkStore.read();
		const saved = linkStore.set([entry, ...previous.filter((item) => item.key !== entry.key)]);
		if (!saved) {
			linkStore.set(previous);
			return false;
		}
		pickLink(entry);
		return true;
	}
	function removeLink(key: string) {
		linkStore.set((items) => items.filter((item) => item.key !== key));
		if (store.read().local === key) {
			queue.current = undefined;
			store.set(publicBookmark);
			restart((n) => n + 1);
		}
	}
	function select(playlist: string, id: string, ids: string[], next: string) {
		if (!ids.includes(id) || (playlist && !account)) return;
		const base = publicBookmark(store.read());
		queue.current = makeQueue(ids, next, base.shuffle, id);
		store.set({
			...base,
			video: id,
			...(playlist && account ? { personal: { account, source: playlist, chosen: Date.now() } } : {}),
		});
		restart((n) => n + 1);
	}
	const nextVideo = useCallback(async () => {
		const before = store.read();
		const original = queue.current;
		const local = before.local ? linkStore.read().find((item) => item.key === before.local) : undefined;
		if (before.local && (!local || local.list)) return false;
		const result = await action.run((ctx) =>
			advance(
				original ??
					(before.personal ? undefined : makeQueue(local?.videos ?? starter, "", !!before.shuffle, before.video)),
				before.video,
				!!before.shuffle,
				async (page) => {
					if (!client || !before.personal || before.personal.account !== client.data.account)
						throw new Error("Disconnected");
					return client.plain.videos({ playlist: before.personal.source, page }, ctx);
				},
			),
		);
		if (result.kind === "busy") return true;
		if (result.kind !== "done") return false;
		const now = store.read();
		if (
			original !== queue.current ||
			now.video !== before.video ||
			now.local !== before.local ||
			now.personal !== before.personal
		)
			return true;
		const id = result.value.order[result.value.index];
		if (!id) return false;
		queue.current = result.value;
		store.set({ ...now, video: id, seconds: 0 });
		restart((n) => n + 1);
		return true;
	}, [client, store, linkStore, action.run]);
	return {
		store,
		client,
		revision,
		source,
		video,
		shuffle,
		ready: ready && linksReady && valid,
		links,
		saveLink,
		pickLink,
		removeLink,
		list: linked?.list ?? "",
		select,
		nextVideo,
		pending: action.pending,
		toggleShuffle: () => store.set((b) => ({ ...b, shuffle: !b.shuffle })),
	};
}
export type PlaybackState = ReturnType<typeof usePlayback>;
