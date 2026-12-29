import assert from "node:assert/strict";
import { it } from "node:test";
import { advance, makeQueue } from "../queue.ts";

const noFetch = async () => {
	throw new Error("unexpected fetch");
};
it("sequential play continues across pages and wraps without loading the same pages again", async () => {
	const q = makeQueue(["A", "B"], "two", false, "B");
	const seen: string[] = [];
	const next = await advance(q, "B", false, async (page) => {
		seen.push(page);
		return page === "two" ? { items: [], next: "three" } : { items: [{ id: "C" }], next: "" };
	});
	assert.deepEqual(seen, ["two", "three"]);
	assert.equal(next.order[next.index], "C");
	const first = await advance(next, "C", false, noFetch);
	assert.equal(first.order[first.index], "A");
});
it("restores the selected entry after a reload and copes with a removed video", async () => {
	const load = async (page: string) =>
		page ? { items: [{ id: "B" }, { id: "C" }], next: "" } : { items: [{ id: "A" }], next: "second" };
	for (const [id, expected] of [
		["B", "C"],
		["missing", "A"],
	] as const) {
		const next = await advance(undefined, id, false, load);
		assert.equal(next.order[next.index], expected);
	}
});
it("shuffles without repetition then resumes normal order when switched off", async () => {
	let q = makeQueue(["A", "B", "C"], "", false, "B");
	const seen = ["B"];
	for (let i = 0; i < 2; i++) {
		q = await advance(q, seen.at(-1) ?? "", true, noFetch);
		seen.push(q.order[q.index] ?? "");
	}
	assert.equal(new Set(seen).size, 3);
	const ordered = await advance(q, seen[2] ?? "", false, noFetch);
	assert.deepEqual(ordered.order, ["A", "B", "C"]);
});
it("bounds unusable page retries and repeats a single playable item", async () => {
	const q = makeQueue(["A"], "", false, "A");
	assert.equal((await advance(q, "A", false, noFetch)).index, 0);
	await assert.rejects(advance(undefined, "A", false, async () => ({ items: [], next: "same" })));
});
