import assert from "node:assert/strict";
import { it } from "node:test";
import { linkText, parseLinks } from "../links.ts";

const list = "PLabc1234_aBcD-5678";
const first = "4czjS9h4Fpg",
	second = "doN4t5NKW-k";
const watch = `https://www.youtube.com/watch?v=${first}`;
const url = `https://www.youtube.com/playlist?list=${list}`;
it("only keeps the playlist ID across desktop, mobile, watch and embed share URLs", () => {
	for (const raw of [
		url,
		` ${url}&si=private `,
		`${watch}&list=${list}&index=9`,
		`youtube.com/playlist?list=${list}`,
		`https://music.youtube.com/playlist?list=${list}`,
		`https://www.youtube-nocookie.com/embed/videoseries?list=${list}`,
		`https://youtu.be/${second}?list=${list}`,
	]) {
		const parsed = parseLinks(raw);
		assert.deepEqual(parsed, { key: `p-${list}`, list, videos: [] });
		assert.equal(linkText({ ...parsed, title: "Test" }), url);
	}
});
it("normalizes individual and multi-video links without leaking extra query parameters", () => {
	for (const raw of [
		watch,
		`youtu.be/${first}?t=50`,
		`https://m.youtube.com/shorts/${first}`,
		`https://www.youtube.com/live/${first}`,
		`https://www.youtube-nocookie.com/embed/${first}`,
	])
		assert.deepEqual(parseLinks(raw), { key: `v-${first}`, list: "", videos: [first] });
	const q = parseLinks(`${watch}\n\nhttps://youtu.be/${second}?si=private\r\n${watch}`);
	assert.ok(q);
	assert.deepEqual(q.videos, [first, second]);
	assert.deepEqual(parseLinks(linkText({ ...q, title: "Test" })), q);
});
it("rejects unsupported domains, malformed IDs, mixed lists and excessive queues", () => {
	for (const raw of [
		"",
		`https://example.com/watch?v=${first}`,
		`https://youtube.com.example.org/watch?v=${first}`,
		`https://user@youtube.com/watch?v=${first}`,
		"https://youtu.be/bad",
		`${watch}%26bad`,
		`${url}%2Fbad`,
		`${watch}\n${url}`,
		`${url}\n${url}`,
		`javascript:alert(1)`,
		`https://www.youtube.com/playlist?list=WL`,
		`${watch}\n`.repeat(101),
	])
		assert.equal(parseLinks(raw), undefined, raw);
});
