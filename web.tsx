import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages as chromeMessages } from "@earendil-works/pi-roam/v1/web/chrome";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import {
	PreferenceChoice,
	type PreferenceControlProps,
	preferenceView,
	usePreference,
} from "@earendil-works/pi-roam/v1/web/preferences";
import { LibraryButton, libraryMessages } from "./library.tsx";
import { usePlayback } from "./playback.ts";
import { messages, Playback, youtube } from "./plugin.ts";
import styles from "./toggle.module.css";
import { WorkPlayer } from "./work-player.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, [...messages.translations, ...libraryMessages.translations]);
	self.contribute(CodingRailSections, [
		{ slot: "header", part: youtube.id("work-player"), order: 10, component: PlaybackControl },
	]);
	preferenceView(self, {
		preference: Playback,
		title: messages.message("setting"),
		description: messages.message("description"),
		group: chromeMessages.message("appearance"),
		component: PlaybackPicker,
	});
});

function PlaybackPicker(props: PreferenceControlProps) {
	const [value, set] = usePreference(Playback);
	const { t } = useMessages(messages);
	return (
		<PreferenceChoice
			{...props}
			data={{ "data-preference-choice": Playback.name }}
			value={value}
			onPick={set}
			options={[
				{ value: "on", label: t("on") },
				{ value: "off", label: t("off") },
			]}
		/>
	);
}

// Keep the switch mounted even with no conversation open. Preferences and the
// sidebar write the same personal setting; the overlay's × is temporary.
function PlaybackControl() {
	const [playback, setPlayback] = usePreference(Playback);
	const action = useAction();
	const { t } = useMessages(messages);
	const enabled = playback === "on";
	const player = usePlayback();
	return (
		<>
			<div className={styles.row}>
				<button
					type="button"
					role="switch"
					aria-checked={enabled}
					className={styles.toggle}
					data-youtube-toggle=""
					disabled={action.pending}
					title={t(enabled ? "turnOff" : "turnOn")}
					onClick={() => action.run((ctx) => setPlayback(enabled ? "off" : "on", ctx))}
				>
					<svg aria-hidden="true" width="20" height="16" viewBox="0 0 20 16">
						<path
							fill="currentColor"
							fillRule="evenodd"
							d="M4 1h12q4 0 4 4v6q0 4-4 4H4q-4 0-4-4V5q0-4 4-4ZM8 4.6v6.8L14 8Z"
						/>
					</svg>
					<span>{t("setting")}</span>
					<i aria-hidden="true" />
				</button>
				<LibraryButton
					client={player.client}
					enabled={enabled}
					source={player.source}
					video={player.video}
					shuffle={player.shuffle}
					onShuffle={player.toggleShuffle}
					onSelect={player.select}
					links={player.links}
					onSave={player.saveLink}
					onRemove={player.removeLink}
					onPick={player.pickLink}
				/>
			</div>
			{action.error ? <ErrorLine text={action.error} /> : null}
			{enabled && player.ready ? <WorkPlayer playback={player} /> : null}
		</>
	);
}
