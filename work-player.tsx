import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { type SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ChevronRightIcon, CloseIcon, createPortal, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Floating } from "./floating.tsx";
import type { PlaybackState } from "./playback.ts";
import { messages } from "./plugin.ts";
import { connect, embedOrigin } from "./youtube.ts";

function onVisibilityChange(change: () => void) {
	document.addEventListener("visibilitychange", change);
	return () => document.removeEventListener("visibilitychange", change);
}

// The Coding rail, unlike a composer, survives thread navigation. Portal out of the
// sidebar so collapsing it or closing the phone drawer never hides the video.
export function WorkPlayer({ playback }: { playback: PlaybackState }) {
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
	return <ThreadWork playback={playback} workspace={route.target.workspace} />;
}

function ThreadWork({ workspace, playback }: { workspace: WorkspaceId; playback: PlaybackState }) {
	const held = useWorkspace(workspace, ["info", "activity"]);
	const data = held.kind === "ready" ? held.held.data : undefined;
	const summary = data?.activity.summary as SessionSummary | null;
	const busy = data?.info.kind === SessionWorkspace.name && !!summary && summary.busy > 0;
	const pending = held.kind === "loading";
	const [show, setShow] = useState(false);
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
	return show && (busy || pending)
		? createPortal(
				<Player key={`${playback.list || playback.video}:${playback.revision}`} playback={playback} />,
				document.body,
			)
		: null;
}

function Player({ playback: { store, nextVideo, pending, list, shuffle } }: { playback: PlaybackState }) {
	const { t } = useMessages(messages);
	const [dismissed, dismiss] = useState(false);
	const [failed, setFailed] = useState(false);
	const [{ video, seconds }] = useState(() => store.read());
	const frame = useRef<HTMLIFrameElement>(null);
	const controls = useRef<ReturnType<typeof connect> | null>(null);
	const next = useCallback(() => {
		if (list) {
			setFailed(false);
			controls.current?.next();
			return;
		}
		void nextVideo().then((ok) => setFailed(!ok));
	}, [nextVideo, list]);
	useLayoutEffect(() => {
		if (dismissed || !frame.current) return;
		const saved = store.read();
		const disconnect = connect(
			frame.current,
			saved,
			(change) => {
				const current = store.read();
				if (list ? current.local === saved.local : current.video === video) store.set({ ...current, ...change });
			},
			next,
			() => setFailed(true),
			list
				? {
						shuffle: !!saved.shuffle,
						onVideo(id) {
							const current = store.read();
							if (current.local === saved.local && current.video !== id)
								store.set({ ...current, video: id, seconds: 0 });
							setFailed(false);
						},
					}
				: undefined,
		);
		controls.current = disconnect;
		return () => {
			controls.current = null;
			disconnect();
		};
	}, [video, dismissed, store, next, list]);
	useLayoutEffect(() => {
		controls.current?.setShuffle(shuffle);
	}, [shuffle]);
	if (dismissed) return null;
	return (
		<Floating
			controls={
				<>
					<button type="button" disabled={pending} onClick={next} data-youtube-next="">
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
			{failed ? <div role="alert">{t("nextFailed")}</div> : null}
			<iframe
				key={video}
				ref={frame}
				title={`YouTube · ${t("watch")}`}
				src={`${embedOrigin}/embed/${video}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&playsinline=1&rel=0&mute=1&start=${seconds}${list ? `&list=${encodeURIComponent(list)}` : ""}`}
				referrerPolicy="strict-origin"
				allow="autoplay; encrypted-media; fullscreen"
			/>
		</Floating>
	);
}
