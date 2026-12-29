// Use the embed's message channel directly: YouTube code only runs in its own
// cross-origin frame, never as a script in the Pi page.
export const embedOrigin = "https://www.youtube-nocookie.com";
type Progress = { seconds: number; volume: number; muted: boolean; rate: number };

export function connect(
	frame: HTMLIFrameElement,
	saved: Progress,
	save: (change: Partial<Progress>) => void,
	ended: () => void,
	failed?: () => void,
	playlist?: { shuffle: boolean; onVideo: (video: string) => void },
) {
	const id = "youtube-break";
	const send = (message: object) =>
		frame.contentWindow?.postMessage(JSON.stringify({ ...message, id, channel: "widget" }), embedOrigin);
	const command = (func: string, ...args: (number | string | boolean)[]) => send({ event: "command", func, args });
	let ready = false;
	let skipOnReady = false;
	let shuffled = playlist?.shuffle ?? false;
	let playingId = "";
	let nextId = "";
	let started = false;
	let fallback = false;
	let finished = false;
	const current = { ...saved };
	function receive(event: MessageEvent) {
		if (
			finished ||
			event.origin !== embedOrigin ||
			event.source !== frame.contentWindow ||
			typeof event.data !== "string"
		)
			return;
		let message: { id?: string; event?: string; info?: Record<string, unknown> };
		try {
			message = JSON.parse(event.data);
		} catch {
			return;
		}
		if (message?.id !== id) return;
		if (message.event === "onError") {
			failed?.();
			return;
		}
		if (playlist && (message.event === "initialDelivery" || message.event === "infoDelivery")) {
			const data = message.info?.videoData as { video_id?: unknown } | undefined;
			const id = data?.video_id;
			if (typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id)) nextId = id;
		}
		if (message.event === "onReady" && !ready) {
			ready = true;
			clearInterval(timer);
			command("addEventListener", "onAutoplayBlocked");
			command("addEventListener", "onError");
			// The embed is cued, not autoplaying at YouTube's initial volume.
			command("setVolume", saved.volume);
			command(saved.muted ? "mute" : "unMute");
			if (saved.rate !== 1) command("setPlaybackRate", saved.rate);
			if (playlist) {
				command("setLoop", true);
				if (shuffled) command("setShuffle", true);
				if (skipOnReady) command("nextVideo");
			}
			command("playVideo");
			return;
		}
		if (!ready) return;
		if (message.event === "onAutoplayBlocked" && !started && !saved.muted && !fallback) {
			// Policy is not a user preference. Retry once without sound.
			fallback = true;
			command("mute");
			command("playVideo");
			return;
		}
		const info = message.info;
		if (message.event !== "infoDelivery" || !info) return;
		// Native playlists advance inside the same frame, including user selections
		// made with YouTube's own playlist menu. Never advance twice on end.
		if (playlist && info.playerState === 0) {
			started = false;
			return;
		}
		if (info.playerState === 0 && started) {
			finished = true;
			ended();
			return;
		}
		if (info.playerState === 1) started = true;
		// A cued video reports time zero and the embed's defaults before it seeks.
		if (!started) return;
		if (playlist && nextId && playingId !== nextId) {
			if (info.playerState !== 1) return;
			playingId = nextId;
			playlist.onVideo(playingId);
			current.seconds = 0;
		}
		const change: Partial<Progress> = {};
		if (
			typeof info.volume === "number" &&
			Number.isInteger(info.volume) &&
			info.volume >= 0 &&
			info.volume <= 100 &&
			info.volume !== current.volume
		)
			change.volume = info.volume;
		if (info.muted === false) fallback = false;
		if (!fallback && typeof info.muted === "boolean" && info.muted !== current.muted) change.muted = info.muted;
		const rate = info.playbackRate;
		if (typeof rate === "number" && rate >= 0.25 && rate <= 4 && rate !== current.rate) change.rate = rate;
		const time = info.currentTime;
		if (typeof time === "number" && time >= 0 && time <= 86400 && Math.floor(time) !== current.seconds)
			change.seconds = Math.floor(time);
		if (Object.keys(change).length) {
			Object.assign(current, change);
			save(change);
		}
	}
	window.addEventListener("message", receive);
	// The frame can load before its player is ready to receive commands.
	let attempts = 0;
	const timer = setInterval(() => {
		send({ event: "listening" });
		if (++attempts === 60) clearInterval(timer);
	}, 250);
	return Object.assign(
		() => {
			clearInterval(timer);
			window.removeEventListener("message", receive);
		},
		{
			next() {
				if (!playlist) return;
				if (ready) command("nextVideo");
				else skipOnReady = true;
			},
			setShuffle(value: boolean) {
				if (shuffled === value) return;
				shuffled = value;
				if (ready && playlist) command("setShuffle", value);
			},
		},
	);
}
