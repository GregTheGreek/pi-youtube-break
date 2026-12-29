import { num, obj, type Static } from "@earendil-works/pi-roam/v1";
import { plugin, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent, useRef } from "react";
import { messages, youtube } from "./plugin.ts";
import styles from "./work-player.module.css";

// Width zero follows the responsive default; offsets are relative to the top right.
const schema = obj({ width: num({ min: 0 }), x: num({ max: 0 }), y: num({ min: -1 }) });
type Layout = Static<typeof schema>;
const layout = plugin(youtube.name).pageSlot<Layout>("overlay", {
	initial: { width: 0, x: -16, y: -1 },
	stored: { version: 1, schema },
});

type Corner = "left" | "right";
function resized(box: DOMRect, corner: Corner, delta: number): Layout {
	const maxWidth = Math.min(window.innerWidth - 16, ((window.innerHeight - 72) * 16) / 9);
	const width = Math.max(264, Math.min(Math.round(box.width + delta), maxWidth));
	// Hold the opposite edge still until the viewport forces the overlay to shift.
	const right = corner === "left" ? box.right : box.left + width;
	return { width, x: Math.min(-8, Math.max(width + 8 - window.innerWidth, right - window.innerWidth)), y: box.top };
}

export function Floating({ controls, children }: { controls: ReactNode; children: ReactNode }) {
	const { t } = useMessages(messages);
	const [saved, setSaved] = usePageSlot(layout);
	const panel = useRef<HTMLElement>(null);
	const style = {
		"--offset-x": `${saved.x}px`,
		"--offset-y": saved.y < 0 ? undefined : `${saved.y}px`,
		"--player-width": saved.width ? `${saved.width}px` : undefined,
	} as CSSProperties;
	function drag(event: ReactPointerEvent<HTMLElement>, corner?: Corner) {
		const player = panel.current;
		if (!player || !event.isPrimary || event.button !== 0 || (!corner && (event.target as Element).closest("button")))
			return;
		const handle = event.currentTarget;
		const box = player.getBoundingClientRect();
		handle.setPointerCapture(event.pointerId);
		let next: Layout | undefined;
		// Preview without writing to browser storage at pointer frequency. Only the
		// user's gesture changes the saved layout, not a viewport resize or reload.
		const move = (e: PointerEvent) => {
			if (e.pointerId !== event.pointerId) return;
			const dx = e.clientX - event.clientX,
				dy = e.clientY - event.clientY;
			if (corner) {
				const horizontal = corner === "left" ? -dx : dx;
				const vertical = (dy * 16) / 9;
				next = resized(box, corner, Math.abs(horizontal) >= Math.abs(vertical) ? horizontal : vertical);
				player.style.setProperty("--player-width", `${next.width}px`);
			} else {
				next = {
					width: saved.width,
					x: Math.min(-8, Math.max(box.width + 8 - window.innerWidth, box.right + dx - window.innerWidth)),
					y: Math.max(0, Math.min(window.innerHeight - box.height - 8, box.top + dy)),
				};
			}
			player.style.setProperty("--offset-x", `${next.x}px`);
			player.style.setProperty("--offset-y", `${next.y}px`);
		};
		handle.addEventListener("pointermove", move);
		handle.addEventListener(
			"lostpointercapture",
			() => {
				handle.removeEventListener("pointermove", move);
				if (next) setSaved(next);
			},
			{ once: true },
		);
	}
	return (
		<section ref={panel} className={styles.player} aria-label={t("watch")} data-youtube-player="" style={style}>
			<header onPointerDown={(event) => drag(event)}>
				<span>{t("watch")}</span>
				{controls}
			</header>
			{children}
			<div className={styles.grips}>
				{(["left", "right"] as const).map((corner) => (
					<button
						type="button"
						key={corner}
						data-youtube-resize={corner}
						aria-label={t("resize")}
						title={t("resize")}
						onPointerDown={(event) => drag(event, corner)}
						onDoubleClick={() => setSaved(layout.initial)}
						onKeyDown={(event) => {
							if (!panel.current) return;
							if (event.key === "Enter" || event.key === " ") {
								event.preventDefault();
								setSaved(layout.initial);
								return;
							}
							const delta =
								event.key === "ArrowUp" || event.key === "ArrowLeft"
									? -24
									: event.key === "ArrowDown" || event.key === "ArrowRight"
										? 24
										: 0;
							if (!delta) return;
							event.preventDefault();
							setSaved(resized(panel.current.getBoundingClientRect(), corner, delta));
						}}
					/>
				))}
			</div>
		</section>
	);
}
