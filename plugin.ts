import { oneOf, plugin } from "@earendil-works/pi-roam/v1";

export const youtube = plugin("gwm.youtubebreak");
export const Playback = youtube.preference<"on" | "off">("playback", {
	version: 1,
	schema: oneOf("on", "off"),
	default: "on",
});
export const messages = youtube.messages({
	en: {
		setting: "YouTube Break",
		description:
			"Resume YouTube while the open Coding thread is working. Sound starts at 25% and remembers your changes.",
		on: "On",
		connect: "Connect YouTube",
		nextFailed: "Cannot load the next video. Retry or choose a different playlist.",
		turnOn: "Enable YouTube Break for all threads",
		turnOff: "Disable YouTube Break for all threads",
		off: "Off",
		watch: "While Pi works",
		nextVideo: "Next video",
		closeVideo: "Dismiss player",
		resize: "Resize video — drag or use arrow keys. Double-click to reset.",
	},
	de: {
		setting: "YouTube Break",
		description:
			"YouTube fortsetzen, während Pi im geöffneten Coding-Thread arbeitet. Anfangslautstärke: 25 %. Änderungen werden gespeichert.",
		on: "An",
		connect: "YouTube verbinden",
		nextFailed: "Nächstes Video nicht verfügbar. Erneut versuchen oder andere Playlist wählen.",
		turnOn: "YouTube Break für alle Threads aktivieren",
		turnOff: "YouTube Break für alle Threads deaktivieren",
		off: "Aus",
		watch: "Während Pi arbeitet",
		nextVideo: "Nächstes Video",
		closeVideo: "Player schließen",
		resize: "Videogröße ändern – ziehen oder Pfeiltasten verwenden. Doppelklick zum Zurücksetzen.",
	},
});
