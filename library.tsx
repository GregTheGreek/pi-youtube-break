import type { Context } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ArrowBackIcon,
	CheckIcon,
	ChevronRightIcon,
	CloseIcon,
	createPortal,
	EditIcon,
	ErrorLine,
	LinkIcon,
	PublicIcon,
	useAction,
	useComponent,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { SignInForm, SignInResume } from "@earendil-works/pi-roam/v1/web/auth";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./library.module.css";
import { flow, type LibraryClient, type Playlist, type Video } from "./library-api.ts";
import { linkText, parseLinks, type SavedLink } from "./links.ts";
import { youtube } from "./plugin.ts";
import { starter } from "./queue.ts";

const starterVideos = [
	{
		id: starter[0],
		title: "Perseverance Rover’s Descent and Touchdown on Mars (Official NASA Video)",
		channel: "NASA",
	},
	{ id: starter[1], title: "Departing Space Station Commander Provides Tour of Orbital Laboratory", channel: "NASA" },
	{ id: starter[2], title: "Wringing out Water on the ISS - for Science!", channel: "Canadian Space Agency" },
];

const messages = youtube.messages(
	{
		en: {
			library: "YouTube library",
			close: "Close library",
			back: "All playlists",
			shuffle: "Shuffle",
			enabled: "Your selection plays while Pi works.",
			disabled: "Playback is off. Choose a queue now, then turn on YouTube Break in the sidebar to play it.",
			starter: "Starter playlist",
			add: "Add playlist",
			saved: "Saved in this browser",
			edit: (title: string) => `Edit ${title}`,
			rename: "Rename playlist",
			links: "YouTube links",
			name: "Name (optional)",
			save: "Save and use",
			playlist: "YouTube playlist",
			instructions: "Paste one public or unlisted playlist link, or up to 100 video links, one per line.",
			browser: "Saved only in this browser. No sign-in required.",
			invalid: "Enter one YouTube playlist URL or 1–100 YouTube video URLs, one per line. Don’t mix the two.",
			failed: "Couldn’t save in this browser. Check available space and site storage permissions.",
			remove: "Remove",
			confirmRemove: (title: string) => `Remove “${title}” from this browser?`,
			keep: "Keep",

			public: "Public",
			count: (n: number) => `${n} ${n === 1 ? "video" : "videos"}`,
			likes: "Liked Videos",
			playlists: "Your playlists",
			use: "Use playlist",
			loading: "Loading…",
			more: "More",
			retry: "Try again",
			unavailable: "YouTube sign-in is unavailable.",
			emptyPlaylists: "No personal playlists found.",
			emptyVideos: "No playable videos found.",
			emptyPage: "No available items on this page.",
			connect: "Connect YouTube",
			intro: "Browse your playlists and Liked Videos with read-only access.",
			setup: "Create a",
			desktop: "Google OAuth Desktop client",
			path: "and save its JSON on the computer running Pi at",
			local: "Sign in on the Pi host using its local address (http://localhost or http://127.0.0.1).",
			disconnect: "Disconnect",
			confirm: "Disconnect YouTube and remove Pi’s access to your library?",
			cancel: "Cancel",
			revoke: "Disconnected from Pi. Google could not confirm revocation. Remove access in Google permissions.",
			permissions: "Google permissions",
			terms: "YouTube Terms",
			privacy: "Google Privacy Policy",
		},
		de: {
			library: "YouTube-Mediathek",
			close: "Mediathek schließen",
			back: "Alle Playlists",
			shuffle: "Zufallsmix",
			enabled: "Deine Auswahl läuft, während Pi arbeitet.",
			disabled:
				"Wiedergabe ist aus. Wähle jetzt eine Playlist und aktiviere YouTube Break in der Seitenleiste, um sie abzuspielen.",
			starter: "Starter-Playlist",
			add: "Playlist hinzufügen",
			saved: "In diesem Browser gespeichert",
			edit: (title: string) => `„${title}“ bearbeiten`,
			rename: "Playlist umbenennen",
			links: "YouTube-Links",
			name: "Name (optional)",
			save: "Speichern und verwenden",
			playlist: "YouTube-Playlist",
			instructions:
				"Füge einen Link zu einer öffentlichen oder nicht gelisteten Playlist ein oder bis zu 100 Videolinks, einen pro Zeile.",
			browser: "Nur in diesem Browser gespeichert. Keine Anmeldung erforderlich.",
			invalid:
				"Gib eine YouTube-Playlist-URL oder 1–100 YouTube-Video-URLs ein, eine pro Zeile. Mische die beiden Arten nicht.",
			failed: "Speichern fehlgeschlagen. Prüfe den freien Speicherplatz und die Website-Berechtigungen.",
			remove: "Entfernen",
			confirmRemove: (title: string) => `„${title}“ aus diesem Browser entfernen?`,
			keep: "Behalten",

			public: "Öffentlich",
			count: (n: number) => `${n} ${n === 1 ? "Video" : "Videos"}`,
			likes: "Videos, die mir gefallen",
			playlists: "Deine Playlists",
			use: "Playlist verwenden",
			loading: "Wird geladen…",
			more: "Mehr",
			retry: "Erneut versuchen",
			unavailable: "Anmeldung bei YouTube nicht verfügbar.",
			emptyPlaylists: "Keine eigenen Playlists gefunden.",
			emptyVideos: "Keine abspielbaren Videos gefunden.",
			emptyPage: "Keine verfügbaren Einträge auf dieser Seite.",
			connect: "YouTube verbinden",
			intro: "Durchsuche deine Playlists und Videos mit „Mag ich“-Bewertung. Pi erhält nur Lesezugriff.",
			setup: "Erstelle einen",
			desktop: "Google OAuth-Desktopclient",
			path: "und speichere die JSON-Datei auf dem Pi-Host unter",
			local: "Melde dich auf dem Pi-Host über dessen lokale Adresse an (http://localhost oder http://127.0.0.1).",
			disconnect: "Trennen",
			confirm: "YouTube trennen und Pi den Zugriff auf deine Mediathek entziehen?",
			cancel: "Abbrechen",
			revoke:
				"Verbindung zu Pi getrennt. Google hat den Widerruf nicht bestätigt. Entferne den Zugriff in den Google-Berechtigungen.",
			permissions: "Google-Berechtigungen",
			terms: "YouTube-Nutzungsbedingungen",
			privacy: "Google-Datenschutzerklärung",
		},
	},
	"library",
);

export { messages as libraryMessages };

type Props = {
	client: LibraryClient | undefined;
	enabled: boolean;
	source: string;
	video: string;
	shuffle: boolean;
	links: readonly SavedLink[];
	onSave: (entry: SavedLink) => boolean;
	onRemove: (key: string) => void;
	onPick: (entry: SavedLink) => void;
	onShuffle: () => void;
	onSelect: (source: string, video: string, ids: string[], next: string) => void;
};

function PlaylistIcon() {
	return (
		<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
			<path d="M2 4h16v1.7H2zm0 5h9v1.7H2zm0 5h9v1.7H2zm11-6 6 4.5-6 4.5z" />
		</svg>
	);
}

export function LibraryButton(props: Props) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const [revoke, setRevoke] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const backdrop = useRef(false);
	const title = useId();
	const close = () => setOpen(false);
	useLayoutEffect(() => {
		if (!open) return;
		const panel = dialog.current!;
		const trigger = button.current!;
		const position = () => {
			const rect = trigger.getBoundingClientRect();
			panel.style.setProperty("--anchor-x", `${rect.right + 12}px`);
			panel.style.setProperty("--anchor-y", `${rect.top}px`);
		};
		position();
		panel.showModal();
		window.addEventListener("resize", position);
		return () => {
			window.removeEventListener("resize", position);
			panel.close();
			trigger.focus({ preventScroll: true });
		};
	}, [open]);
	return (
		<>
			<button
				ref={button}
				type="button"
				className={styles.trigger}
				data-youtube-library=""
				title={t("library")}
				aria-label={t("library")}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(true)}
			>
				<PlaylistIcon />
			</button>
			{open &&
				createPortal(
					<dialog
						ref={dialog}
						className={styles.dialog}
						data-youtube-dialog=""
						aria-labelledby={title}
						onKeyDown={(event) => event.stopPropagation()}
						onCancel={(event) => {
							event.preventDefault();
							close();
						}}
						onPointerDown={(event) => {
							backdrop.current = event.target === event.currentTarget;
						}}
						onClick={(event) => {
							event.stopPropagation();
							if (backdrop.current && event.target === event.currentTarget) close();
						}}
					>
						<header className={styles.header}>
							<h2 id={title}>{t("library")}</h2>
							<button
								type="button"
								className={styles.button}
								data-youtube-shuffle=""
								aria-pressed={props.shuffle}
								onClick={props.onShuffle}
							>
								<svg
									aria-hidden="true"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.7"
									strokeLinejoin="round"
									strokeLinecap="round"
								>
									<path d="M2 5h1q3 0 4.5 2.2M2 15h1c6 0 7-10 12-10h3m-3-3 3 3-3 3m-3 5q1 2 3 2h3m-3-3 3 3-3 3" />
								</svg>
								{t("shuffle")}
							</button>
							<button
								type="button"
								className={styles.icon}
								aria-label={t("close")}
								onClick={close}
								data-youtube-close=""
							>
								<CloseIcon />
							</button>
						</header>
						<p className={props.enabled ? styles.hint : styles.off}>
							{t(props.enabled ? "enabled" : "disabled")}
						</p>
						{/* A change of account drops every private page, including any request still in flight. */}
						<Browse
							key={props.client?.data.account ?? ""}
							{...props}
							revoke={revoke}
							onRevoke={setRevoke}
							onPick={(entry) => {
								props.onPick(entry);
								close();
							}}
							onSave={(entry) => {
								if (!props.onSave(entry)) return false;
								close();
								return true;
							}}
							onSelect={(...selection) => {
								props.onSelect(...selection);
								close();
							}}
						/>
						<footer className={styles.footer}>
							<a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
								{t("permissions")}
							</a>
							<a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
								{t("terms")}
							</a>
							<a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
								{t("privacy")}
							</a>
						</footer>
					</dialog>,
					document.body,
				)}
		</>
	);
}

type Choice = Pick<Playlist, "id" | "title">;

function Browse({
	client,
	source,
	video,
	links,
	onPick,
	onSave,
	onRemove,
	onSelect,
	revoke,
	onRevoke,
}: Props & { revoke: boolean; onRevoke: (value: boolean) => void }) {
	const { t } = useMessages(messages);
	const [view, choose] = useState<Choice | { edit: SavedLink | undefined }>();
	const choice = view && "id" in view ? view : undefined;
	const add = useRef<HTMLButtonElement>(null);
	const back = useRef<HTMLButtonElement>(null);
	const previous = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		if (view) back.current?.focus();
		else if (previous.current) {
			const target = previous.current.isConnected ? previous.current : add.current;
			target?.focus();
		}
	}, [view]);
	const row = (list: Choice, detail?: string) => (
		<button
			type="button"
			className={styles.row}
			key={list.id}
			data-youtube-playlist={list.id}
			aria-current={source === list.id}
			onClick={(event) => {
				previous.current = event.currentTarget;
				choose(list);
			}}
		>
			<span className={styles.tile}>{list.id ? <PlaylistIcon /> : <PublicIcon />}</span>
			<span className={styles.label}>
				<bdi>{list.title}</bdi>
				{detail && <small>{detail}</small>}
			</span>
			{source === list.id && <CheckIcon />}
			<ChevronRightIcon />
		</button>
	);
	const videos = ({ items, next }: Page<Video>) => {
		if (!choice || !items.length) return null;
		const select = (id: string) =>
			onSelect(
				choice.id,
				id,
				items.map((item) => item.id),
				next,
			);
		const current = source === choice.id ? items.findIndex((item) => item.id === video) : -1;
		return (
			<>
				<button
					type="button"
					className={styles.use}
					onClick={() => select(items[0].id)}
					data-youtube-use-playlist=""
				>
					<PlaylistIcon />
					{t("use")}
				</button>
				{items.map((item, index) => (
					<button
						type="button"
						key={`${item.id}:${index}`}
						className={styles.row}
						data-youtube-video={item.id}
						aria-current={current === index}
						onClick={() => select(item.id)}
					>
						<span className={styles.number}>{current === index ? <CheckIcon /> : index + 1}</span>
						<span className={styles.label}>
							<bdi>{item.title}</bdi>
							{item.channel && <small dir="auto">{item.channel}</small>}
						</span>
					</button>
				))}
			</>
		);
	};
	return (
		<>
			{/* Keep the index mounted: Back restores its pages, focus and scroll position. */}
			<div className={styles.body} hidden={!!view}>
				<button
					ref={add}
					type="button"
					className={styles.use}
					data-youtube-add=""
					onClick={(event) => {
						previous.current = event.currentTarget;
						choose({ edit: undefined });
					}}
				>
					<AddIcon />
					{t("add")}
				</button>
				{links.length > 0 && (
					<section className={styles.saved}>
						<h3>{t("saved")}</h3>
						{links.map((entry) => {
							const current = source === `local:${entry.key}`;
							return (
								<div key={entry.key} className={styles.savedRow}>
									<button
										type="button"
										data-youtube-saved={entry.key}
										className={styles.row}
										aria-current={current}
										onClick={() => onPick(entry)}
									>
										<span className={styles.tile}>
											<LinkIcon />
										</span>
										<span className={styles.label}>
											<bdi>{entry.title}</bdi>
											<small>{entry.list ? t("playlist") : t("count", entry.videos.length)}</small>
										</span>
										{current && <CheckIcon />}
									</button>
									<button
										type="button"
										className={styles.icon}
										data-youtube-edit={entry.key}
										aria-label={t("edit", entry.title)}
										title={t("edit", entry.title)}
										onClick={(event) => {
											previous.current = event.currentTarget;
											choose({ edit: entry });
										}}
									>
										<EditIcon />
									</button>
								</div>
							);
						})}
					</section>
				)}
				{row({ id: "", title: t("starter") }, `${t("public")} · ${t("count", starter.length)}`)}
				<section className={styles.personal}>
					{client?.data.account ? (
						<>
							<Disconnect client={client} onRevoke={onRevoke} />
							{row({ id: "likes", title: t("likes") })}
							<Pages<Playlist>
								client={client}
								kind="playlists"
								fetchPage={(page, ctx) => client.plain.playlists({ page }, ctx)}
							>
								{({ items }) => items.map((list) => row(list, t("count", list.count)))}
							</Pages>
						</>
					) : (
						<>
							{revoke && (
								<p role="alert" className={styles.warning}>
									{t("revoke")}
								</p>
							)}
							{client ? <Connect client={client} /> : <p>{t("unavailable")}</p>}
						</>
					)}
				</section>
			</div>
			{view && "edit" in view && (
				<LinkEditor
					entry={view.edit}
					links={links}
					onSave={onSave}
					onCancel={() => choose(undefined)}
					onRemove={(key) => {
						onRemove(key);
						choose(undefined);
					}}
				/>
			)}
			{choice && (
				<div className={styles.body}>
					<div className={styles.nav}>
						<button
							type="button"
							className={styles.icon}
							aria-label={t("back")}
							title={t("back")}
							ref={back}
							data-youtube-back=""
							onClick={() => choose(undefined)}
						>
							<ArrowBackIcon />
						</button>
						<h3 title={choice.title}>
							<bdi>{choice.title}</bdi>
						</h3>
					</div>
					{choice.id && client ? (
						<Pages<Video>
							client={client}
							kind="videos"
							fetchPage={(page, ctx) => client.plain.videos({ playlist: choice.id, page }, ctx)}
						>
							{videos}
						</Pages>
					) : (
						videos({ items: starterVideos, next: "" })
					)}
				</div>
			)}
		</>
	);
}

function LinkEditor({
	entry,
	links,
	onSave,
	onRemove,
	onCancel,
}: Pick<Props, "links" | "onSave" | "onRemove"> & { entry: SavedLink | undefined; onCancel: () => void }) {
	const { t } = useMessages(messages);
	const [confirm, setConfirm] = useState(false);
	const [error, setError] = useState<"invalid" | "failed">();
	const urls = useRef<HTMLTextAreaElement>(null);
	const name = useRef<HTMLInputElement>(null);
	const hint = useId();
	const alert = useId();
	useLayoutEffect(() => {
		if (entry) name.current?.select();
		else urls.current?.focus();
	}, [entry]);
	function save() {
		const parsed = entry ?? parseLinks(urls.current!.value);
		if (!parsed) {
			setError("invalid");
			urls.current?.focus();
			return;
		}
		const fallback = `${parsed.list ? t("playlist") : t("count", parsed.videos.length)} · ${(parsed.list || parsed.videos[0]).slice(-8)}`;
		const title =
			name.current!.value.trim() || (!entry && links.find((link) => link.key === parsed.key)?.title) || fallback;
		if (!onSave({ ...parsed, title })) setError("failed");
	}
	return (
		<div className={styles.body}>
			<form
				className={styles.editor}
				onSubmit={(event) => {
					event.preventDefault();
					if (!confirm) save();
				}}
			>
				<h3>{t(entry ? "rename" : "add")}</h3>
				<p id={hint}>{entry ? t("saved") : t("instructions")}</p>
				<label>
					{t("links")}
					<textarea
						ref={urls}
						data-youtube-links=""
						aria-describedby={error === "invalid" ? alert : hint}
						aria-invalid={error === "invalid"}
						readOnly={!!entry}
						defaultValue={entry ? linkText(entry) : ""}
						placeholder="https://www.youtube.com/playlist?list=…"
						rows={entry ? 2 : 3}
						spellCheck={false}
						autoCapitalize="none"
						autoComplete="off"
						onInput={() => setError(undefined)}
					/>
				</label>
				<label>
					{t("name")}
					<input
						ref={name}
						type="text"
						dir="auto"
						maxLength={80}
						defaultValue={entry?.title}
						data-youtube-name=""
						autoComplete="off"
					/>
				</label>
				{!entry && <p>{t("browser")}</p>}
				{error && (
					<p role="alert" id={alert} className={styles.warning}>
						{t(error)}
					</p>
				)}
				<div className={styles.actions}>
					<button type="button" className={styles.button} onClick={onCancel} data-youtube-cancel="">
						{t("cancel")}
					</button>
					<button type="submit" className={styles.use} data-youtube-save="" disabled={confirm}>
						{t("save")}
					</button>
				</div>
				{entry && (
					<div className={styles.remove}>
						<button
							type="button"
							className={styles.button}
							aria-expanded={confirm}
							onClick={() => setConfirm(!confirm)}
							data-youtube-remove=""
						>
							{t(confirm ? "keep" : "remove")}
						</button>
						{confirm && (
							<div className={styles.confirm}>
								<p role="alert">{t("confirmRemove", entry.title)}</p>
								<button
									type="button"
									className={styles.button}
									data-youtube-confirm-remove=""
									onClick={() => onRemove(entry.key)}
								>
									{t("remove")}
								</button>
							</div>
						)}
					</div>
				)}
			</form>
		</div>
	);
}

// One request on mount, including under StrictMode. More and Retry are explicit presses.
function useInitialLoad(load: () => void) {
	const started = useRef(false);
	useEffect(() => {
		if (started.current) return;
		started.current = true;
		load();
	}, [load]);
}

type Page<T> = { items: readonly T[]; next: string };
function Pages<T>({
	client,
	kind,
	fetchPage,
	children,
}: {
	client: LibraryClient;
	kind: "videos" | "playlists";
	fetchPage: (page: string, ctx: Context) => Promise<Page<T>>;
	children: (page: Page<T>) => ReactNode;
}) {
	const { t } = useMessages(messages);
	const action = useAction(client);
	const [page, setPage] = useState<Page<T>>();
	const [empty, setEmpty] = useState(false);
	const more = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const focus = useRef<number | undefined>(undefined);
	async function load() {
		const result = await action.run((ctx) => fetchPage(page?.next ?? "", ctx));
		if (result.kind !== "done") return;
		const { items, next } = result.value;
		if (items.length && document.activeElement === more.current) focus.current = page?.items.length ?? 0;
		setEmpty(!items.length);
		setPage({ items: [...(page?.items ?? []), ...items], next });
	}
	useInitialLoad(load);
	useLayoutEffect(() => {
		if (page && focus.current !== undefined) {
			list.current
				?.querySelectorAll<HTMLButtonElement>("[data-youtube-playlist], [data-youtube-video]")
				[focus.current]?.focus();
			focus.current = undefined;
		}
	}, [page]);
	return (
		<div ref={list}>
			{page && children(page)}
			{action.error ? (
				<ErrorLine text={action.error} />
			) : !page || action.pending ? (
				<output>{t("loading")}</output>
			) : !page.items.length && !page.next ? (
				<output>{t(kind === "videos" ? "emptyVideos" : "emptyPlaylists")}</output>
			) : empty && page.next ? (
				<output>{t("emptyPage")}</output>
			) : null}
			{action.error || page?.next ? (
				<button
					ref={more}
					type="button"
					className={styles.more}
					data-youtube-more={kind}
					aria-disabled={action.pending}
					onClick={() => {
						if (!action.pending) void load();
					}}
				>
					{t(action.error ? "retry" : "more")}
				</button>
			) : null}
		</div>
	);
}

function Connect({ client }: { client: LibraryClient }) {
	const { t } = useMessages(messages);
	const config = useAction(client);
	const [configured, setConfigured] = useState<boolean>();
	async function check() {
		setConfigured(undefined);
		const result = await config.run((ctx) => client.plain.configured({}, ctx));
		if (result.kind === "done") setConfigured(result.value);
	}
	useInitialLoad(check);
	const local = location.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
	const body = (
		<>
			<p>{t("intro")}</p>
			{config.error ? (
				<ErrorLine text={config.error} />
			) : configured === undefined || config.pending ? (
				<output>{t("loading")}</output>
			) : (
				<>
					{!configured && (
						<p data-youtube-setup="">
							{t("setup")}{" "}
							<a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">
								{t("desktop")}
							</a>{" "}
							{t("path")} <code>~/.config/pi/youtube-break/client.json</code>
						</p>
					)}
					{configured && local ? <Authorize client={client} retry={check} /> : <p>{t("local")}</p>}
				</>
			)}
			{(config.error || configured === false) && (
				<button type="button" className={styles.button} disabled={config.pending} onClick={check}>
					{t("retry")}
				</button>
			)}
		</>
	);
	if (configured === false)
		return (
			<details className={styles.connect}>
				<summary>{t("connect")}</summary>
				{body}
			</details>
		);
	return (
		<div className={styles.connect}>
			<h3>{t("connect")}</h3>
			{body}
		</div>
	);
}

function Authorize({ client, retry }: { client: LibraryClient; retry: () => void }) {
	const { t } = useMessages(messages);
	const Form = useComponent(SignInForm);
	const connect = useAction(client);
	if (!Form) return <p>{t("unavailable")}</p>;
	if (connect.error)
		return (
			<>
				<ErrorLine text={connect.error} />
				<button type="button" className={styles.button} onClick={retry}>
					{t("retry")}
				</button>
			</>
		);
	return (
		<SignInResume value="started-here">
			<Form
				flow={flow}
				name="YouTube"
				label={t("connect")}
				onDone={(attempt) => void connect.run((ctx) => client.plain.connect({ attempt }, ctx))}
			/>
			{connect.pending && <output>{t("loading")}</output>}
		</SignInResume>
	);
}

function Disconnect({ client, onRevoke }: { client: LibraryClient; onRevoke: (value: boolean) => void }) {
	const { t } = useMessages(messages);
	const action = useAction(client);
	const [confirm, setConfirm] = useState(false);
	async function disconnect() {
		const result = await action.run((ctx) => client.plain.disconnect({}, ctx));
		if (result.kind === "done") onRevoke(!result.value);
	}
	return (
		<>
			<div className={styles.nav}>
				<h3>{t("playlists")}</h3>
				<button
					type="button"
					className={styles.button}
					data-youtube-disconnect=""
					aria-expanded={confirm}
					disabled={action.pending}
					onClick={() => setConfirm(!confirm)}
				>
					{t(confirm ? "cancel" : "disconnect")}
				</button>
			</div>
			{confirm && (
				<div className={styles.confirm}>
					<p role="alert">{t("confirm")}</p>
					<ErrorLine text={action.error} />
					<button
						type="button"
						className={styles.button}
						data-youtube-confirm=""
						disabled={action.pending}
						onClick={disconnect}
					>
						{t(action.pending ? "loading" : "disconnect")}
					</button>
				</div>
			)}
		</>
	);
}
