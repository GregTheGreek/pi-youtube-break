export const starter = ["4czjS9h4Fpg", "doN4t5NKW-k", "o8TssbmY-GM"] as const;

export type Queue = { ids: readonly string[]; next: string; order: readonly string[]; index: number; shuffle: boolean };
type VideoPage = { items: readonly { id: string }[]; next: string };

// Shuffle without replacement within each fetched batch. Don't fetch a whole
// channel's likes just to pick the next track. Preserve the selected video.
export function makeQueue(ids: readonly string[], next: string, shuffle: boolean, current?: string): Queue {
	const order = [...new Set(ids)];
	if (shuffle) {
		for (let i = order.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			const left = order[i],
				right = order[j];
			if (left && right) {
				order[i] = right;
				order[j] = left;
			}
		}
		if (current && order.includes(current)) {
			order.splice(order.indexOf(current), 1);
			order.unshift(current);
		}
	}
	return { ids, next, order, index: current ? order.indexOf(current) : -1, shuffle };
}

export async function advance(
	queue: Queue | undefined,
	current: string,
	shuffle: boolean,
	load: (page: string) => Promise<VideoPage>,
): Promise<Queue> {
	let q = queue;
	// A saved bookmark contains just two IDs, not a copy of someone's library.
	// Rebuild on first Next after a reload and skip pages with no playable items.
	if (!q) {
		let page = "";
		const ids: string[] = [];
		for (let n = 0; n < 24; n++) {
			const result = await load(page);
			ids.push(...result.items.map((item) => item.id));
			page = result.next;
			if (!page || ids.includes(current)) break;
		}
		q = makeQueue(ids, page, shuffle, current);
	}
	if (q.shuffle !== shuffle) q = makeQueue(q.ids, q.next, shuffle, current);
	if (q.index + 1 < q.order.length) return { ...q, index: q.index + 1 };
	let page = q.next;
	for (let n = 0; page && n < 12; n++) {
		const result = await load(page);
		const ids = result.items.map((item) => item.id).filter((id) => !q.ids.includes(id));
		page = result.next;
		if (ids.length) {
			const fresh = makeQueue(ids, page, shuffle);
			return { ...fresh, ids: [...q.ids, ...ids], order: [...q.order, ...fresh.order], index: q.order.length };
		}
	}
	if (!q.ids.length || page) throw new Error("No available videos");
	const cycle = makeQueue(q.ids, "", shuffle);
	if (shuffle && cycle.order[0] === current && cycle.order.length > 1) {
		const order = cycle.order.slice(1);
		order.push(current);
		return { ...cycle, order, index: 0 };
	}
	return { ...cycle, index: 0 };
}
