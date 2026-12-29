import assert from "node:assert/strict";
import { it } from "node:test";
import { connect, embedOrigin } from "../youtube.ts";

it("sets volume before play and doesn't turn browser autoplay restrictions into a saved mute", (t) => {
	const page = new EventTarget();
	Object.defineProperty(globalThis, "window", { value: page, configurable: true });
	const commands: unknown[][] = [];
	const contentWindow = {
		postMessage: (data: string, target: string) => {
			assert.equal(target, embedOrigin);
			const { func, args } = JSON.parse(data);
			if (func) commands.push([func, ...args]);
		},
	};
	function send(event: string, info?: object, origin = embedOrigin) {
		page.dispatchEvent(
			Object.assign(new Event("message"), {
				source: contentWindow,
				origin,
				data: JSON.stringify({ event, id: "youtube-break", info }),
			}),
		);
	}
	const settings = { volume: 25, muted: false, rate: 1, seconds: 45 };
	let ends = 0;
	const disconnect = connect(
		{ contentWindow } as unknown as HTMLIFrameElement,
		settings,
		(change) => Object.assign(settings, change),
		() => ends++,
	);
	t.after(disconnect);
	t.after(() => Reflect.deleteProperty(globalThis, "window"));
	send("onReady", undefined, "https://example.com");
	assert.equal(commands.length, 0);
	send("onReady");
	assert.deepEqual(commands.slice(-3), [["setVolume", 25], ["unMute"], ["playVideo"]]);
	send("onAutoplayBlocked");
	assert.deepEqual(commands.slice(-2), [["mute"], ["playVideo"]]);
	send("infoDelivery", { currentTime: 0, playerState: 3, volume: 100 });
	assert.equal(settings.seconds, 45);
	send("infoDelivery", { playerState: 1, muted: true, currentTime: 45.2 });
	assert.equal(settings.muted, false);
	send("infoDelivery", { volume: 34, muted: false, playbackRate: 1.25, currentTime: 47.9 });
	send("infoDelivery", { muted: true });
	assert.deepEqual(settings, { volume: 34, muted: true, rate: 1.25, seconds: 47 });
	send("infoDelivery", { playerState: 0 });
	send("infoDelivery", { playerState: 0 });
	assert.equal(ends, 1);
});

it("lets native playlists handle Next, automatic transitions and shuffle without double advancement", (t) => {
	const page = new EventTarget();
	Object.defineProperty(globalThis, "window", { value: page, configurable: true });

	const commands: unknown[][] = [];
	const contentWindow = {
		postMessage: (payload: string) => {
			const { func, args } = JSON.parse(payload);
			if (func) commands.push([func, ...args]);
		},
	};
	function send(event: string, info?: object) {
		page.dispatchEvent(
			Object.assign(new Event("message"), {
				origin: embedOrigin,
				source: contentWindow,
				data: JSON.stringify({ event, info, id: "youtube-break" }),
			}),
		);
	}
	const saved = { volume: 25, muted: true, rate: 1, seconds: 0 };
	const videos: string[] = [];
	const link = connect(
		{ contentWindow } as unknown as HTMLIFrameElement,
		saved,
		(change) => Object.assign(saved, change),
		() => assert.fail("native advancement duplicated"),
		undefined,
		{ shuffle: false, onVideo: (id) => videos.push(id) },
	);
	t.after(link);
	t.after(() => Reflect.deleteProperty(globalThis, "window"));
	link.next();
	link.setShuffle(true);
	send("initialDelivery", { videoData: { video_id: "4czjS9h4Fpg" } });
	send("onReady");
	assert.deepEqual(commands.slice(-4), [["setLoop", true], ["setShuffle", true], ["nextVideo"], ["playVideo"]]);
	send("infoDelivery", { playerState: 1, currentTime: 13 });
	send("infoDelivery", { playerState: 0 });
	send("infoDelivery", { playerState: 1, currentTime: 3, videoData: { video_id: "doN4t5NKW-k" } });
	assert.deepEqual(videos, ["4czjS9h4Fpg", "doN4t5NKW-k"]);
	assert.equal(saved.seconds, 3);
	link.setShuffle(false);
	link.next();
	assert.deepEqual(commands.slice(-2), [["setShuffle", false], ["nextVideo"]]);
});
