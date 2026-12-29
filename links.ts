export type SavedLink = { key: string; title: string; list: string; videos: readonly string[] };
const hosts = new Set([
	"youtube.com",
	"www.youtube.com",
	"m.youtube.com",
	"music.youtube.com",
	"youtube-nocookie.com",
	"www.youtube-nocookie.com",
]);
const validVideo = /^[\w-]{11}$/;
const validList = /^[\w-]{10,128}$/;

// Only IDs cross the paste boundary. Never fetch a pasted URL or forward share,
// tracking, start-time, or sign-in parameters to the embed.
function parseOne(text: string) {
	let url: URL;
	try {
		url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
	} catch {
		return;
	}
	const { hostname, username, password, pathname, port, searchParams } = url;
	const short = hostname === "youtu.be";
	if ((!short && !hosts.has(hostname)) || username || password || port) return;
	const path = pathname.replace(/\/$/, "");
	const video = short
		? path.slice(1)
		: path === "/watch"
			? searchParams.get("v")
			: path.match(/^\/(?:shorts|embed|live)\/([\w-]+)$/)?.[1];
	if (video || (!short && (path === "/playlist" || path === "/watch"))) {
		const list = searchParams.get("list");
		if (list && validList.test(list) && !list.startsWith("RD")) return { list };
	}
	if (video && video !== "videoseries" && validVideo.test(video)) return { video };
}

export function parseLinks(text: string): Omit<SavedLink, "title"> | undefined {
	const lines = text
		.split(/\r?\n/)
		.map((s) => s.trim())
		.filter(Boolean);
	if (!lines.length || lines.length > 100) return;
	const videos: string[] = [];
	for (const line of lines) {
		const parsed = parseOne(line);
		if (!parsed) return;
		if (parsed.list)
			return lines.length === 1 ? { key: `p-${parsed.list}`, list: parsed.list, videos: [] } : undefined;
		if (!parsed.video) return;
		if (!videos.includes(parsed.video)) videos.push(parsed.video);
	}
	return { key: `${videos.length === 1 ? "v" : "q"}-${videos.join(".")}`, list: "", videos };
}

export function linkText({ list, videos }: SavedLink) {
	return list
		? `https://www.youtube.com/playlist?list=${list}`
		: videos.map((id) => `https://youtu.be/${id}`).join("\n");
}
