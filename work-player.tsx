import { bool, int, num, obj, oneOf, type Static, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ChevronRightIcon,
	CloseIcon,
	createPortal,
	plugin,
	type SlotHandle,
	slotOf,
	useHost,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Floating } from "./floating.tsx";
import { messages, youtube } from "./plugin.ts";
import { connect, embedOrigin } from "./youtube.ts";

const videos = ["4czjS9h4Fpg", "doN4t5NKW-k", "o8TssbmY-GM"] as const;
const bookmark = obj({
	video: oneOf(...videos),
	seconds: int({ min: 0, max: 86400 }),
	volume: int({ min: 0, max: 100 }),
	muted: bool(),
	rate: num({ min: 0.25, max: 4 }),
});
type Bookmark = Static<typeof bookmark>;
const last = plugin(youtube.name).pageSlot<Bookmark>("last", {
	initial: { video: videos[0], seconds: 0, volume: 25, muted: false, rate: 1 },
	stored: { version: 1, schema: bookmark },
});

function onVisibilityChange(change: () => void) {
	document.addEventListener("visibilitychange", change);
	return () => document.removeEventListener("visibilitychange", change);
}

// The Coding rail, unlike a composer, survives thread navigation. Portal out of the
// sidebar so collapsing it or closing the phone drawer never hides the video.
export function WorkPlayer() {
	const route = useRoute();
	const visible = useSyncExternalStore(onVisibilityChange, () => !document.hidden);
	// Rail clicks go through an arrival address before resolving to a target.
	if (route.kind !== "at" && route.kind !== "target") return null;
	const coding =
		(route.kind === "at" && route.from === CodingApp) || (route.face.kind === "app" && route.face.app === CodingApp);
	if (
		!visible ||
		!coding ||
		route.target.kind !== "workspace" ||
		["~new", "~settings", "~inbox"].includes(route.piece[0] ?? "")
	)
		return null;
	return <ThreadWork workspace={route.target.workspace} />;
}

function ThreadWork({ workspace }: { workspace: WorkspaceId }) {
	const held = useWorkspace(workspace, ["info", "activity"]);
	const data = held.kind === "ready" ? held.held.data : undefined;
	const summary = data?.activity.summary as SessionSummary | null;
	const busy = data?.info.kind === SessionWorkspace.name && !!summary && summary.busy > 0;
	const pending = held.kind === "loading";
	const [show, setShow] = useState(false);
	const store = slotOf(useHost(), last);
	const ready = useSyncExternalStore(store.subscribe, store.ready);
	useEffect(() => {
		// Don't flash a player for quick answers. Bridge a cold route's short lookup,
		// but never wait on an idle, refused or failed workspace.
		if (busy && show) return;
		if (!busy && !pending) {
			setShow(false);
			return;
		}
		const timer = setTimeout(() => setShow(busy), busy ? 500 : 350);
		return () => clearTimeout(timer);
	}, [busy, pending, show]);
	return show && ready && (busy || pending) ? createPortal(<Player store={store} />, document.body) : null;
}

function Player({ store }: { store: SlotHandle<Bookmark> }) {
	const { t } = useMessages(messages);
	const [dismissed, dismiss] = useState(false);
	const [{ video, seconds }, setStart] = useState(() => store.read());
	const frame = useRef<HTMLIFrameElement>(null);
	const nextVideo = useCallback(() => {
		const next = videos[(videos.indexOf(video) + 1) % videos.length] ?? videos[0];
		const start = { ...store.read(), video: next, seconds: 0 };
		store.set(start);
		setStart(start);
	}, [store, video]);
	useLayoutEffect(() => {
		if (dismissed || !frame.current) return;
		const saved = store.read();
		return connect(
			frame.current,
			saved,
			(change) => {
				const current = store.read();
				if (current.video === video) store.set({ ...current, ...change });
			},
			nextVideo,
		);
	}, [video, dismissed, store, nextVideo]);
	if (dismissed) return null;
	return (
		<Floating
			controls={
				<>
					<button type="button" onClick={nextVideo} data-youtube-next="">
						{t("nextVideo")} <ChevronRightIcon />
					</button>
					<button
						type="button"
						aria-label={t("closeVideo")}
						title={t("closeVideo")}
						onClick={() => dismiss(true)}
						data-youtube-dismiss=""
					>
						<CloseIcon />
					</button>
				</>
			}
		>
			<iframe
				key={video}
				ref={frame}
				title={`YouTube · ${t("watch")}`}
				src={`${embedOrigin}/embed/${video}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&playsinline=1&rel=0&mute=1&start=${seconds}`}
				referrerPolicy="strict-origin"
				allow="autoplay; encrypted-media; fullscreen"
			/>
		</Floating>
	);
}
