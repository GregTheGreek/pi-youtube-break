import assert from "node:assert/strict";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

// Test the same standalone source as a folder install. The running SDK's built-in contracts
// must be outside the plugin tree, not below its development node_modules.
const fixture = await mkdtemp(join(tmpdir(), "youtube-break-"));
before(async () => {
	const root = join(import.meta.dirname, "..");
	for (const file of await readdir(root)) {
		if (/\.(tsx?|svg|css)$/.test(file) || file === "plugin.json" || file === "package.json") {
			await copyFile(join(root, file), join(fixture, file));
		}
	}
});
after(() => rm(fixture, { recursive: true, force: true }));

const coding = "/?app=pi.coding.app";

async function inCoding(
	run: (page: OpenedPage) => Promise<void>,
	script: readonly string[] = ["The **preview** is ready."],
) {
	const page = await openPage(
		{ plugins: [fixture, TEST_MODEL_PROVIDER], viewport: DESKTOP, colorScheme: "dark", as: owner },
		context,
	);
	try {
		const store = await thingsStore(page.server.host, context);
		await testModelProvider(page.server, { workspace: store.pi, by: page.as, script }, context);
		// Exercise the real embed lifecycle without contacting YouTube during tests.
		await page.browser.call("Network.enable");
		await page.browser.call("Network.setBlockedURLs", { urls: ["*://www.youtube-nocookie.com/*"] });
		await page.open(coding);
		await page.browser.wait('document.querySelector("[data-providers-name]")?.textContent.includes("faux-1")');
		await run(page);
		await page.browser.leave();
		assert.deepEqual(page.browser.errors, []);
		assert.deepEqual(page.server.errors, []);
	} finally {
		await page.close(context);
	}
}

const exists = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;

it(
	"only embeds YouTube in a visible working thread and tears it down on switch and completion",
	{ skip: BROWSER_SKIP },
	async () => {
		const frame = "[data-youtube-player] iframe";
		const player = exists(frame);
		const work = callAnswer("bash", { command: "sleep 4" });
		await inCoding(
			async ({ browser, server, as }) => {
				const store = await thingsStore(server.host, context);
				const idle = await store.makeWorkspace(
					{
						kind: SessionWorkspace.name,
						workspace: store.pi,
						name: "Idle thread",
						input: {},
						by: { kind: "person", person: as.person },
					},
					context,
				);
				await browser.evaluate(
					`document.addEventListener("securitypolicyviolation", e => {if (e.effectiveDirective === "frame-src") document.body.dataset.blocked = e.blockedURI})`,
				);
				assert.equal(await browser.evaluate(player), null);
				await browser.type("[data-message]", "First run");
				await browser.click("[data-composer-send]");
				await browser.wait(player);
				const current = await browser.evaluate<string>(
					'document.querySelector("[data-coding-session]").dataset.codingSession',
				);
				const first = new URL(await browser.evaluate<string>(`${player}.src`));
				assert.equal(first.origin, "https://www.youtube-nocookie.com");
				assert.equal(first.searchParams.get("enablejsapi"), "1");
				assert.equal(first.searchParams.get("start"), "0");
				assert.equal(
					await browser.evaluate(`getComputedStyle(${exists("[data-youtube-player]")}).position`),
					"fixed",
				);
				const box = await browser.box(frame);
				assert.ok(box.height >= 200 && box.y + box.height <= (await browser.box("[data-composer-field]")).y);
				await browser.click("[data-youtube-next]");
				await browser.wait(`${player} && ${player}.src !== ${JSON.stringify(first.href)}`);
				assert.equal(await browser.evaluate("document.body.dataset.blocked ?? null"), null);
				await browser.click(`[data-coding-row="${idle}"]`);
				await browser.wait(exists(`[data-coding-session="${idle}"]`));
				assert.equal(await browser.evaluate(player), null);
				await browser.click(`[data-coding-row="${current}"]`);
				await browser.wait(player);
				await browser.wait(exists("[data-transcript-answer]"));
				await browser.wait(`!${player}`);
				await browser.type("[data-message]", "Second run");
				await browser.click("[data-composer-send]");
				await browser.wait(player);
				await browser.click("[data-youtube-dismiss]");
				await browser.wait(`!${player}`);
				assert.ok(await browser.evaluate('!!document.querySelector("[data-composer-stop]")'));
				await browser.click("[data-composer-stop]");
			},
			[work, "Done.", work, "Done again."],
		);
	},
);

it("can switch off playback without stopping the run", { skip: BROWSER_SKIP }, async () => {
	await inCoding(
		async ({ browser }) => {
			await browser.type("[data-message]", "A longer run");
			await browser.click("[data-composer-send]");
			const frame = exists("[data-youtube-player] iframe");
			await browser.wait(frame);
			await browser.click("[data-account]");
			await browser.click('[data-me-section="preferences"]');
			const picker = '[data-preference-choice="gwm.youtubebreak.playback"]';
			await browser.settled(picker);
			await browser.click(picker);
			await browser.click('[data-pick-option="off"]');
			await browser.wait(`!${frame}`);
			await browser.wait(exists('[data-youtube-toggle][aria-checked="false"]'));
			await browser.click("[data-me-close]");
			await browser.settled("[data-composer-stop]");
			await browser.click("[data-composer-stop]");
		},
		[callAnswer("bash", { command: "sleep 8" }), "Done."],
	);
});

it(
	"keeps the same frame across working threads and resumes the last video on reload",
	{ skip: BROWSER_SKIP },
	async () => {
		const frame = exists("[data-youtube-player] iframe");
		await inCoding(
			async ({ browser }) => {
				async function send() {
					await browser.wait('document.querySelector("[data-providers-name]")?.textContent.includes("faux-1")');
					await browser.type("[data-message]", "Work");
					await browser.click("[data-composer-send]");
					await browser.wait(frame);
					return browser.evaluate<string>('document.querySelector("[data-coding-session]").dataset.codingSession');
				}
				const a = await send();
				await browser.click("[data-coding-new]");
				await browser.wait(`!${frame} && !document.querySelector('[data-coding-session]')`);
				const b = await send();
				const title = "[data-youtube-player] header span";
				const before = await browser.box(title);
				await browser.drag(title, before.x - 100, before.y + 120);
				const moved = await browser.box(title);
				assert.ok(moved.x < before.x - 80 && moved.y > before.y + 80);
				await browser.evaluate(
					`window.previous=${frame};window.prevWindow=window.previous.contentWindow;undefined`,
				);
				const overlay = "[data-youtube-player]";
				const grip = '[data-youtube-resize="left"]';
				const original = await browser.box(overlay);
				const handle = await browser.box(grip);
				await browser.drag(grip, handle.x - 128, handle.y + 70);
				const enlarged = await browser.box(overlay);
				assert.ok(enlarged.width > original.width + 110 && enlarged.height > original.height + 60);
				assert.ok(Math.abs(enlarged.x + enlarged.width - original.x - original.width) < 1);
				for (const id of [a, b]) {
					await browser.click(`[data-coding-row="${id}"]`);
					await browser.wait(exists(`[data-coding-session="${id}"]`));
					assert.ok(
						await browser.evaluate(`window.previous===${frame} && window.prevWindow===${frame}?.contentWindow`),
					);
				}
				await browser.click("[data-youtube-next]");
				await browser.wait(`window.previous!==${frame} && !!${frame}`);
				assert.deepEqual(await browser.box(overlay), enlarged);
				const url = new URL(await browser.evaluate<string>(`${frame}.src`));
				await browser.evaluate(`(()=>{
    const emit=(event,info)=>window.dispatchEvent(new MessageEvent('message',{origin:'https://www.youtube-nocookie.com',source:${frame}.contentWindow,data:JSON.stringify({event,id:'youtube-break',info})}));
    emit('onReady');emit('infoDelivery',{playerState:1,currentTime:42.75,volume:38,muted:true,playbackRate:1.5});
  })()`);
				await browser.reload();
				await browser.wait(frame);
				const resumed = new URL(await browser.evaluate<string>(`${frame}.src`));
				assert.equal(resumed.pathname, url.pathname);
				assert.equal(resumed.searchParams.get("start"), "42");
				assert.deepEqual(await browser.box(overlay), enlarged);
				const right = '[data-youtube-resize="right"]';
				const rightBox = await browser.box(right);
				await browser.drag(right, rightBox.x - 70, rightBox.y - 35);
				const smaller = await browser.box(overlay);
				assert.ok(smaller.width < enlarged.width - 60 && Math.abs(smaller.x - enlarged.x) < 1);
				await browser.evaluate(`${exists(right)}.focus()`);
				await browser.enter();
				await browser.wait(`${exists(overlay)}.getBoundingClientRect().width===${original.width}`);
			},
			[callAnswer("bash", { command: "sleep 12" }), "Done."],
		);
	},
);

it(
	"toggles all threads from the sidebar, survives reload and works in the phone drawer",
	{ skip: BROWSER_SKIP },
	async () => {
		await inCoding(
			async ({ browser }) => {
				const toggle = "[data-youtube-toggle]";
				const state = (on: boolean) => exists(`${toggle}[aria-checked="${on}"]`);
				const frame = exists("[data-youtube-player] iframe");
				await browser.wait(state(true));
				await browser.type("[data-message]", "Keep working");
				await browser.click("[data-composer-send]");
				await browser.wait(frame);
				await browser.click(toggle);
				await browser.wait(`${state(false)} && !${frame}`);
				await browser.reload();
				await browser.wait(`${state(false)} && !!document.querySelector('[data-composer-stop]')`);
				await browser.click(toggle);
				await browser.wait(`${state(true)} && !!${frame}`);
				await browser.size(PHONE);
				await browser.click("[data-coding-rail-open]");
				await browser.settled(`[data-coding-drawer] ${toggle}`);
				await browser.click(`[data-coding-drawer] ${toggle}`);
				await browser.wait(`${state(false)} && !${frame}`);
			},
			[callAnswer("bash", { command: "sleep 15" }), "Done."],
		);
	},
);
